import React, { useState, useMemo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Copy, WrapText } from "lucide-react";
import "katex/dist/katex.min.css";
import { stripCanvasCues } from "../shared/canvas-lesson.mjs";

// Reserve room during fraction layout. The stylesheet keeps the visible rule thin.
const fractionMacros = {
  "\\frac": "\\genfrac{}{}{0.115em}{}{#1}{#2}",
  "\\dfrac": "\\genfrac{}{}{0.115em}{0}{#1}{#2}",
  "\\tfrac": "\\genfrac{}{}{0.115em}{1}{#1}{#2}",
};

import { prepareMarkdown, streamingTail } from "./markdown.js";
function bindCanvasCues() {
  return function visit(node) {
    if (!node.children) return;
    if (["paragraph", "heading"].includes(node.type)) {
      const keys = [];
      while (node.children[0]?.type === "link") {
        const link = node.children[0];
        const id = /^#canvas-([a-z0-9-]{1,75})$/.exec(link.url)?.[1];
        if (!id || link.children?.[0]?.value !== "看图") break;
        keys.push(id);
        node.children.shift();
        const next = node.children[0];
        if (next?.type === "text") {
          next.value = next.value.trimStart();
          if (!next.value) node.children.shift();
        }
      }
      if (keys.length)
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, "data-narration-key": keys.join(" ") } };
    }
    node.children.forEach(visit);
  };
}
function containInvalidMath() {
  function visit(node) {
    if (node.properties?.className?.includes("katex-error")) {
      node.tagName = "span";
      node.properties = { className: ["formula-original"], title: "这条公式无法排版，已保留原文" };
    }
    node.children?.forEach(visit);
  }
  return visit;
}
function CodeBlock({ raw, language, streaming }) {
  const [wrap, setWrap] = useState(false),
    [copy, setCopy] = useState("");
  const [hljs, setHighlighter] = useState(null);
  React.useEffect(() => {
    if (!language || streaming || raw.length >= 50000) return;
    let active = true;
    import("highlight.js/lib/common").then(module => {
      if (active) setHighlighter(() => module.default);
    }).catch(() => {});
    return () => { active = false; };
  }, [language, streaming, raw.length]);
  const colored = useMemo(
    () =>
      !streaming && language && hljs?.getLanguage(language) && raw.length < 50000
        ? hljs.highlight(raw, { language, ignoreIllegals: true }).value
        : null,
    [streaming, language, raw, hljs],
  );
  return (
    <div className="code-card">
      <div className="code-head">
        <span>{language || "纯文本"}</span>
        <button
          type="button"
          aria-label="切换代码换行"
          aria-pressed={wrap}
          onClick={() => setWrap(!wrap)}
        >
          <WrapText size={14} />
        </button>
        <button
          type="button"
          aria-label="复制代码"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(raw);
              setCopy("已复制");
            } catch {
              setCopy("复制失败");
            }
          }}
        >
          {copy || <Copy size={14} />}
        </button>
      </div>
      <pre className={wrap ? "wrapped" : ""}>
        {colored ? (
          <code dangerouslySetInnerHTML={{ __html: colored }} />
        ) : (
          <code>{raw}</code>
        )}
      </pre>
    </div>
  );
}
export default function Answer({
  text,
  streaming = false,
  citations = [],
  openSource,
  showSource = false,
}) {
  const [complete, pending] = useMemo(() => {
    const markdown = prepareMarkdown(showSource ? stripCanvasCues(text) : text, streaming, showSource);
    return streaming ? streamingTail(markdown) : [markdown, ""];
  }, [text, streaming, showSource]);
  return (
    <div className="answer">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath, bindCanvasCues]}
        rehypePlugins={[
          [
            rehypeKatex,
            {
              trust: false,
              maxExpand: 500,
              strict: "ignore",
              throwOnError: false,
              errorColor: "#66534a",
              macros: fractionMacros,
            },
          ],
          containInvalidMath,
        ]}
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          pre: ({ node, children }) => {
            const child = node.children[0];
            if (child?.tagName !== "code") return <pre>{children}</pre>;
            const raw = child.children
              .map((n) => n.value || "")
              .join("")
              .replace(/\n$/, "");
            const lastLine = complete
              .slice(
                node.position?.start.offset ?? 0,
                node.position?.end.offset ?? 0,
              )
              .trimEnd()
              .split("\n")
              .at(-1);
            const closed = /^(?: {0,3})(?:`{3,}|~{3,})$/.test(lastLine || "");
            return (
              <CodeBlock
                raw={raw}
                language={
                  child.properties.className
                    ?.find((x) => x.startsWith("language-"))
                    ?.slice(9) || ""
                }
                streaming={streaming && !closed}
              />
            );
          },
          a: ({ href, children }) => {
            if (href?.startsWith("#canvas-") && children === "看图") return null;
            if (href?.startsWith("#source-")) {
              const ref = citations.find((c) => c.key === href.slice(8));
              if (ref?.url && /^https:\/\/doi\.org\//.test(ref.url))
                return (
                  <a
                    className="cite"
                    href={ref.url}
                    title={ref.title}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {ref.key}
                  </a>
                );
              return ref ? (
                <button
                  type="button"
                  className="cite"
                  title={ref.name + " · 第 " + ref.page + " 页"}
                  onClick={() => openSource?.(ref)}
                >
                  {ref.key}
                </button>
              ) : (
                <span>{streaming ? "" : children}</span>
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {complete}
      </Markdown>
      {pending && (
        <span className="math-loading" aria-label="公式排版中">
          公式排版中
        </span>
      )}
    </div>
  );
}
