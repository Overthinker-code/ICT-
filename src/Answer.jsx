import React, { useState, useMemo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Check, Copy, WrapText } from "lucide-react";
import "katex/dist/katex.min.css";
import "./answer-math.css";
import { bindCanvasCues, copyAnswerText, prepareMarkdown, streamingTail } from "./markdown.js";

// Reserve room during fraction layout. The stylesheet keeps the visible rule thin.
const fractionMacros = {
  "\\frac": "\\genfrac{}{}{0.115em}{}{#1}{#2}",
  "\\dfrac": "\\genfrac{}{}{0.115em}{0}{#1}{#2}",
  "\\tfrac": "\\genfrac{}{}{0.115em}{1}{#1}{#2}",
};

// KaTeX exposes two representations for accessibility. Keep a single TeX
// source for copy, including Unicode superscripts and unexpanded macros.
const errorColor="#66534a";
function decorateMath() {
  function visit(node) {
    const classes=node.properties?.className;
    const display=classes?.includes("katex-display");
    const failed=classes?.includes("katex-error");
    if(display || failed || classes?.includes("katex")){
      const math=display?node.children[0]:node;
      const semantics=math.children[0]?.children?.[0]?.children?.[0];
      const tex=failed?node.children[0]?.value:semantics?.children?.find(el=>el.tagName==="annotation")?.children?.[0]?.value;
      if(!tex)return;
      // Unknown commands can have an error-coloured MathML fragment rather
      // than the katex-error class. Never guess what an unknown symbol meant.
      function unsupported(el){
        return el.tagName==="mstyle" && (el.properties.mathcolor??el.properties.mathColor)===errorColor
          && el.children[0]?.children?.[0]?.value?.startsWith("\\")
          || el.children?.some(unsupported);
      }
      if(failed || unsupported(semantics)){
        node.tagName="formula-invalid";
        node.properties={"data-tex":tex};
        node.children=[];
      }else if(display){
        node.tagName="formula-block";
        node.properties={"data-tex":tex};
      }else{
        node.properties["data-tex"]=tex;
        if(tex.length>28 || /\\(?:[dt]?frac|begin|sqrt|boxed)/.test(tex))node.properties["data-flexible"]="true";
      }
      return;
    }
    node.children?.forEach(visit);
  }
  return visit;
}
function FormulaBlock({children,"data-tex":source}) {
  const [feedback,setFeedback]=useState("");
  React.useEffect(()=>{
    if(!feedback)return;
    const id=setTimeout(()=>setFeedback(""),1600);
    return ()=>clearTimeout(id);
  },[feedback]);
  const copy=async()=>{
    try{
      await navigator.clipboard.writeText(source);
      setFeedback("已复制公式");
    }catch{setFeedback("请选中公式复制");}
  };
  return <span className="formula-row" data-tex={source}>
    <span className="katex-display">{children}</span>
    <button type="button" className="formula-copy" title={feedback||"复制 LaTeX 公式"}
      aria-label={feedback||"复制公式"} onClick={copy}>
      {feedback==="已复制公式"?<Check size={14}/>:<Copy size={14}/>}
      {feedback && <span role="status">{feedback}</span>}
    </button>
  </span>;
}
function InvalidFormula({"data-tex":source}) {
  const [expanded,setExpanded]=useState(false);
  return <span className="formula-problem" data-tex={source}>
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?"收起原式":"公式未能排版，查看原式"}
    </button>
    {expanded && <code className="formula-original">{source}</code>}
  </span>;
}

function copySelection(event) {
  const selection=window.getSelection();
  if(selection?.rangeCount!==1 || selection.isCollapsed || !event.clipboardData)return;
  const range=selection.getRangeAt(0).cloneRange();
  if(!event.currentTarget.contains(range.commonAncestorContainer))return;
  // Treat a selected part of a rendered formula as one expression. Native
  // selection of code or an explicitly expanded original stays untouched.
  const owner=node=>(node.nodeType===1?node:node.parentElement)?.closest("[data-tex]");
  const start=owner(range.startContainer),end=owner(range.endContainer);
  if(start===end && start?.matches(".formula-problem"))return;
  if(start)range.setStartBefore(start);
  if(end)range.setEndAfter(end);
  const fragment=range.cloneContents();
  if(!fragment.querySelector("[data-tex]"))return;
  for(const formula of fragment.querySelectorAll("[data-tex]")){
    const source=formula.dataset.tex;
    formula.replaceWith(formula.matches(".formula-row")?"\n$$\n"+source+"\n$$\n":"$"+source+"$");
  }
  fragment.querySelectorAll(".code-head,.math-loading").forEach(node=>node.remove());
  fragment.querySelectorAll("br,p,li,pre,h1,h2,h3,h4,h5,h6,tr").forEach(node=>{
    if(!node.nextSibling?.nodeValue?.startsWith("\n"))node.after("\n");
  });
  fragment.querySelectorAll("td:not(:last-child),th:not(:last-child)").forEach(node=>node.after("\t"));
  event.clipboardData.setData("text/plain",fragment.textContent.replace(/^\n+|\n+$/g,""));
  event.preventDefault();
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
    const markdown = prepareMarkdown(showSource ? copyAnswerText(text,true) : text, streaming, showSource);
    return streaming ? streamingTail(markdown) : [markdown, ""];
  }, [text, streaming, showSource]);
  return (
    <div className="answer" onCopy={copySelection}>
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm, remarkMath, bindCanvasCues]}
        rehypePlugins={[
          [
            rehypeKatex,
            {
              trust: false,
              maxExpand: 500,
              maxSize: 30,
              strict: "ignore",
              throwOnError: false,
              errorColor,
              macros: {...fractionMacros},
            },
          ],
          decorateMath,
        ]}
        components={{
          "formula-block":FormulaBlock,
          "formula-invalid":InvalidFormula,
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
