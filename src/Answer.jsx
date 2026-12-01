import React, { useState, useMemo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import hljs from "highlight.js/lib/common";
import { Copy, WrapText } from "lucide-react";
import "katex/dist/katex.min.css";

// Protect code first, then normalize the math delimiters used by different models.
export function prepareMarkdown(text) {
  const tokens = text.split(
    /(^[ \t]{0,3}(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}(?:\x60{3,}|~{3,})[ \t]*$|(?![\s\S]))|\x60+[^\n]*?\x60+)/gm,
  );
  return tokens
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/\\\(([\s\S]*?)\\\)/g, (_, math) => "$" + math + "$")
            .replace(
              /\\\[([\s\S]*?)\\\]/g,
              (_, math) => "\n\n$$\n" + math + "\n$$\n\n",
            )
            .replace(
              /(?<!\\)\$(\d+(?:[.,]\d+)*)(\s*[-–—至到]\s*)(?=\$\d)/g,
              (_, n, sep) => "\\$" + n + sep,
            )
            .replace(
              /(?<!\\)\$(\d+(?:[.,]\d+)*)(?=\s*(?:美元|元|[，,。；;!?]|$))/g,
              (_, n) => "\\$" + n,
            )
            .replace(/【([SR]\d+)】/g, "[【$1】](#source-$1)"),
    )
    .join("");
}
function streamingTail(markdown) {
  // Keep an unfinished expression readable until its matching delimiter arrives.
  // Ignore delimiters in fenced and inline code, preserving their raw text.
  const spans = markdown.matchAll(
    /^ {0,3}(?:`{3,}|~{3,}).*$|`+[^\n]*?`+|(?<!\\)\$\$|(?<!\\)\$/gm,
  );
  let fence = "",
    delimiter = "",
    start = -1;
  for (const span of spans) {
    const token = span[0],
      lineFence = token.trimStart().match(/^(`{3,}|~{3,})/);
    if (lineFence) {
      const f = lineFence[1];
      if (!fence) fence = f;
      else if (f[0] === fence[0] && f.length >= fence.length) fence = "";
      continue;
    }
    if (fence || token[0] !== "$") continue;
    if (!delimiter) {
      start = span.index;
      delimiter = token;
    } else if (delimiter === token) {
      start = -1;
      delimiter = "";
    }
  }
  return start < 0
    ? [markdown, ""]
    : [markdown.slice(0, start), markdown.slice(start)];
}
function CodeBlock({ raw, language, streaming }) {
  const [wrap, setWrap] = useState(false),
    [copy, setCopy] = useState("");
  const colored = useMemo(
    () =>
      !streaming && language && hljs.getLanguage(language) && raw.length < 50000
        ? hljs.highlight(raw, { language, ignoreIllegals: true }).value
        : null,
    [streaming, language, raw],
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
}) {
  const markdown = prepareMarkdown(text);
  const [complete, pending] = streaming
    ? streamingTail(markdown)
    : [markdown, ""];
  return (
    <div className="answer">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [
            rehypeKatex,
            {
              trust: false,
              maxExpand: 500,
              strict: "ignore",
              throwOnError: false,
            },
          ],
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
      {pending && <span className="pending-formula">{pending}</span>}
    </div>
  );
}
