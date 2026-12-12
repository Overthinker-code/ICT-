export function wantsMarkdownSource(question) {
  return /(?:markdown|\.md)\s*(?:源(?:文|代)?码|源文|模板)|(?:源码|源文件|源代码|代码块).{0,12}(?:markdown|\.md)|(?:输出|生成|交付|创建|给我|导出).{0,12}(?:markdown|\.md)\s*(?:格式的?)?文件|raw markdown|markdown source/i.test(
    question || "",
  );
}

// Explicit source requests keep their outer fence. Otherwise it may be a
// transport wrapper around a complete response (including inner code blocks).
function unwrapAnswer(text, streaming, showSource) {
  let body = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const outer = /^(\x60{3,}|~{3,})[ \t]*(md|markdown|mdown)?[ \t]*\n/i.exec(
    body,
  );
  const looksLikeLesson = value => /(?:^|\n) {0,3}#{1,5} .+|(?:^|\n) {0,3}[-*] .+|\\\[|\$\$/.test(value)
    && /[\p{Script=Han}]/u.test(value);
  if (outer && !showSource && (outer[2] || looksLikeLesson(body.slice(outer[0].length)))) {
    const fence = outer[1];
    const rest = body.slice(outer[0].length);
    // A named inner code fence can share the model's outer delimiter width.
    const inner = /^(?: {0,3})(\`{3,}|~{3,})([^\n]*)$/gm;
    let nested = null,
      outerEnd = -1;
    for (const line of rest.matchAll(inner)) {
      const [, mark, info] = line;
      if (nested) {
        if (
          !info.trim() &&
          mark[0] === nested[0] &&
          mark.length >= nested.length
        )
          nested = null;
      } else if (
        info.trim() ||
        mark[0] !== fence[0] ||
        mark.length < fence.length
      ) {
        nested = mark;
      } else {
        outerEnd = line.index;
        break;
      }
    }
    if (
      outerEnd >= 0 &&
      !rest
        .slice(outerEnd)
        .trim()
        .replace(/^[\`~]+$/, "")
    )
      body = rest.slice(0, outerEnd);
    else if (
      outerEnd < 0 &&
      (streaming || outer[2] || /^\s*(?:#{1,6} |[-*] |\*\*)/m.test(rest))
    )
      body = rest;
  }
  return body;
}

// Decode prose and fenced math only after isolating literal code. A code
// example may itself include dollar signs, a LaTeX fence or a lesson marker.
function mapSections(body, transform, onCode = raw => raw) {
  const pieces = [];
  const code = /^( {0,3})(\x60{3,}|~{3,})[^\n]*\n|\x60+/gm;
  let start = 0,
    match;
  while ((match = code.exec(body))) {
    const marker = match[2] ?? match[0];
    const re = match[2]
      ? new RegExp(
          "^ {0,3}" + marker[0] + "{" + marker.length + ",}[ \\t]*$",
          "gm",
        )
      : new RegExp("(?<!\\x60)" + marker + "(?!\\x60)", "g");
    re.lastIndex = code.lastIndex;
    const close = re.exec(body);
    if (!close && !match[2]) continue;
    pieces.push(transform(body.slice(start, match.index),false));
    start = close ? re.lastIndex : body.length;
    pieces.push(onCode(body.slice(match.index, start), !!close));
    code.lastIndex = start;
  }
  return pieces.join("") + transform(body.slice(start),true);
}

const cuePattern = /\[看图\]\(#canvas-[a-z0-9-]{1,75}\)[ \t]?/g;
export function copyAnswerText(text, showSource=false) {
  const body=unwrapAnswer(text,false,showSource);
  return mapSections(body, part=>part.replace(cuePattern,""));
}

export function prepareMarkdown(text, streaming = false, showSource = false) {
  const source=unwrapAnswer(text,streaming,showSource);
  const body=streaming && !showSource?source.replace(/(?:^|\n) {0,3}\x60{1,2}$/,""):source;
  return mapSections(body, (part,tail)=>prose(part,streaming && tail,!showSource), (raw,closed)=>{
    if(showSource || !/^ {0,3}(?:\x60{3,}|~{3,})(?:latex|tex)[ \t]*\n/i.test(raw) ||
      /\\(?:documentclass|begin\{document\}|usepackage)/.test(raw))return raw;
    const inner=raw.slice(raw.indexOf("\n")+1,closed?raw.lastIndexOf("\n"):undefined).trim();
    if(!inner || inner.includes("\x60"))return raw;
    const formula=inner.replace(/^\\\[|\\\]$/g,"").replace(/^\$\$|\$\$$/g,"").trim();
    return "\n\n$$\n"+formula+(!closed && streaming?"":"\n$$\n\n");
  });
}

export function streamingTail(markdown) {
  let fence = null, close = null, start = -1;
  const tokens = /^ {0,3}(\x60{3,}|~{3,})([^\n]*)$|\x60+[^\n]*?\x60+|(?<!\\)(\\(?:\(|\)|\[|\])|\$\$|\$)|\n/gm;
  for (const item of markdown.matchAll(tokens)) {
    if (item[1]) {
      if (!fence) fence = item[1];
      else if (item[1][0] === fence[0] && item[1].length >= fence.length && !item[2].trim()) fence = null;
      close = null; start = -1;
      continue;
    }
    if (fence) continue;
    const token = item[3];
    if (!token) {
      if (item[0] === "\n" && (close === "$" || close === "\\)")) { close = null; start = -1; }
      continue;
    }
    if (token === close) { close = null; start = -1; }
    else if (!close && !["\\)", "\\]"].includes(token)) {
      close = {"\\(":"\\)", "\\[":"\\]"}[token] ?? token;
      start = item.index;
    }
  }
  return start < 0 ? [markdown, ""] : [markdown.slice(0, start), markdown.slice(start)];
}

// Unclosed display math only owns consecutive formula lines. A new paragraph,
// list or heading must remain Markdown even when the model omitted a delimiter.
const proseLine = /^[ \t]*(?:#{1,6}(?:[ \t]+\S|[ \t]*$)|[-*+][ \t]+\S|\d+[.)、][ \t]+\S|>[ \t]+\S|\*\*\S|__\S|[-*_]{3,}[ \t]*$|[（(【「“]*[\p{Script=Han}]|(?:[A-Za-z]{2,}[ \t]+){2,}[A-Za-z]{2,})/u;
function firstProseLine(fragment) {
  const lines = fragment.split("\n");
  let index = lines[0].length + 1, depth = 0, textDepth = 0, environment = 0;
  function countBraces(line) {
    for (const tag of line.matchAll(/\\(begin|end)\{[A-Za-z*]+\}/g))
      environment=Math.max(0,environment+(tag[1]==="begin"?1:-1));
    for (const mark of line.matchAll(/\\(?:text\w*|operatorname|mbox)\s*\{|\\[{}]|[{}]/g)) {
      if (mark[0] === "{") depth++;
      else if (mark[0] === "}") {
        depth = Math.max(0, depth - 1);
        if(depth<textDepth)textDepth=0;
      } else if(mark[0].length>2) {
        depth++;
        if(!textDepth)textDepth=depth;
      }
    }
  }
  countBraces(lines[0]);
  for (let row=1;row<lines.length;row++) {
    const line=lines[row];
    // A Markdown table needs a separator row. Absolute values and norms can
    // also begin and end with bars, even in fully delimited display equations.
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[row+1]??""))return index;
    // Explicit Markdown markers are boundaries even if a stray brace was left open.
    const strong = /^[ \t]*(?:#{1,6}[ \t]+\S|[-*+][ \t]+[\p{Script=Han}*]|\d+[.)、][ \t]+\S|>[ \t]+\S|\[看图\]\(#canvas-|\*\*\S|[-*_]{3,}[ \t]*$)/u.test(line);
    const explanation=/^[ \t]*[（【「“]?[\p{Script=Han}]/u.test(line);
    const operator=/^\s*[+-]\s+[a-zA-Z0-9\\(]/.test(line);
    const inline=/^\s*(?:\$[^$]|\\\()/.test(line);
    if (strong || (!environment && !textDepth && (inline || explanation || (!depth && !operator && proseLine.test(line))))) return index;
    countBraces(line);
    index += line.length + 1;
  }
  return -1;
}

const formulaToken = /\\(?:[dt]?frac|sqrt|boxed|sin|cos|tan|arcsin|arccos|theta|left|right|vec|cdot|times|sum|lim|int|mathrm|boldsymbol|overrightarrow|begin)(?![A-Za-z])/;
function bareFormula(line) {
  if(!formulaToken.test(line)||line.includes("$")||/^\s*(?:[-*+>]\s+[\p{Script=Han}]|#{1,6}|\[看图\])/u.test(line))return false;
  // Text inside a label is part of a formula, e.g. \sin(\text{二面角}).
  const outside=line.replace(/\\(?:text\w*|operatorname|mathrm|mbox)\{(?:[^{}]|\{[^{}]*\})*\}/g,"");
  return !/[\p{Script=Han}]|https?:\/\/|[a-zA-Z]:\\|[\x60#]|\*\*/u.test(outside) &&
    !/(?:^|[\s,])[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(outside);
}

function decodeMath(formula) {
  // An isolated \\ remains a TeX row break. Only undo uniform double escaping
  // when several commands have the same redundant transport escape.
  if (!formula.includes("\\\\") || /(?<!\\)\\(?!\\)/.test(formula) ||
      !/\\\\[A-Za-z]+[\s\S]*\\\\[A-Za-z]+/.test(formula))return formula;
  return formula.replace(/\\\\/g,"\\");
}

function tableMath(value) {
  if (!value.includes("|"))return value;
  const rows=value.split("\n");
  const separator=s=>/^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/.test(s??"");
  let inTable=false;
  return rows.map((row,i)=>{
    if(!row.includes("|"))inTable=false;
    if(separator(rows[i+1]))inTable=true;
    if(!inTable && !/^\s*\|.*\|\s*$/.test(row))return row;
    // GFM splits a row before parsing inline math. In particular, \| would
    // silently lose its slash and change a norm into an absolute value.
    return row.replace(/\\\((.+?)\\\)|\\\[(.+?)\\\]|(?<!\\)(\$\$?)([^$\n]+)\3/g,
      (_,paren,bracket,marker,body)=>"$"+(paren??bracket??body)
        .replace(/\\\|/g,"\\Vert ").replace(/\|/g,"\\vert ")+"$");
  }).join("\n");
}

function prose(value, streaming = false, infer=true) {
  if(!value)return "";
  // Some providers escape a complete TeX string twice. Only unescape when
  // both delimiters agree; a normal \\ in an aligned group is a row break.
  if(infer && value.includes("\\\\"))value=value.replace(/\\\\\([^\n]*?\\\\\)|\\\\\[[\s\S]*?\\\\\]/g,
    block=>block.replace(/\\\\/g,"\\"));
  value=tableMath(value)
    .replace(/(^|\$\$)---+[ \t]+(?=#{1,6}[ \t])/gm,"$1\n\n")
    .replace(/^(\[看图\]\(#canvas-[a-z0-9-]{1,75}\))[ \t]*(?:\n[ \t]*)?(#{1,6})[ \t]+/gm,"$2 $1 ")
    .replace(/([^\n])\n(?=(?:\*\*)?\[看图\]\(#canvas-[a-z0-9-]{1,75}\))/g,"$1\n\n");
  if(streaming)value=value.replace(/\[看图\](?:\(#(?:canvas-?)?[a-z0-9-]*)?$/,"");
  const markers = [...value.matchAll(/(?<![\\$])\$\$(?!\$)|(?<!\\)\\[\[\]]/g)];
  const output = [];
  let start = 0;
  for (let i = 0; i < markers.length; i++) {
    const opening = markers[i];
    const before=value.slice(start, opening.index);
    output.push(inlineProse(before,false,infer));
    start = opening.index + opening[0].length;
    if (opening[0] === "\\]" || (opening[0]==="$$" && infer &&
        bareFormula(before.slice(before.lastIndexOf("\n")+1)))) continue;
    const expected = opening[0] === "$$" ? "$$" : "\\]";
    const end = markers[i + 1];
    const fragment = value.slice(start, end?.index);
    const boundary = firstProseLine(fragment);
    const closed = boundary < 0 && end?.[0] === expected;
    const content = (boundary < 0 ? fragment : fragment.slice(0, boundary)).trim()
      .replace(/(?<![\\$])\$$/,"");
    if (!closed && boundary < 0 && !end && streaming) {
      output.push("\n\n" + opening[0] + "\n" + content);
      start = value.length;
      break;
    }
    if (content) output.push("\n\n$$\n" + (infer?decodeMath(content):content) + "\n$$\n\n");
    // A comment between consecutive equations is prose. A closing delimiter
    // left after that comment must not open a block around the next chapter.
    const nextBlock=boundary>=0 && end && markers[i+2]?.[0]==="$$" ?
      value.slice(end.index+end[0].length,markers[i+2].index):"";
    const opensNext=nextBlock.trim() && firstProseLine(nextBlock)<0;
    const orphan=!opensNext && boundary>=0 && end?.[0]===expected &&
      (expected==="\\]" || /^[ \t]*(?:\n|$)/.test(value.slice(end.index+end[0].length)));
    if(orphan)output.push(inlineProse(fragment.slice(boundary),false,infer));
    if (closed || orphan) {
      start = end.index + end[0].length;
      while (value[start] === " " || value[start] === "\t") start++;
      i++;
    } else start += boundary < 0 ? fragment.length : boundary;
  }
  output.push(inlineProse(value.slice(start),streaming,infer));
  return output.join("");
}

// Recover a missing inline wrapper only around an identifiable TeX command.
// Never add an argument, exponent, sign, closing brace or inferred variable.
function looseMath(line,live) {
  if(!line.includes("\\") || /\\\(|\\\[|https?:|[a-zA-Z]:\\|目录|命令|源码|LaTeX|反斜杠/i.test(line))return line;
  if(line.includes("$")){
    const spans=line.split(/((?<!\\)\$[^$\n]+\$)/g);
    return spans.map((part,i)=>part.includes("$")?part:looseMath(part,live && i===spans.length-1)).join("");
  }
  const command=/(?<![\\a-zA-Z0-9/:])\\(?:[dt]?frac|sqrt|boxed|sin|cos|tan|theta|vec|overrightarrow|int|lim|sum)(?![a-zA-Z])/g;
  let result="",start=0,match;
  while((match=command.exec(line))){
    let i=command.lastIndex,depth=0;
    while(i<line.length){
      const c=line[i];
      if(c==="\\"){i+=2;continue;}
      if(c==="{")depth++;
      if(!depth && c===" " && /^[A-Za-z]{2,}\b/.test(line.slice(i+1)))break;
      if(!depth && (/[\p{Script=Han}，。！？；：（）【】「」]/u.test(c) || c==="}" || c==="|" || line.startsWith("**",i)))break;
      if(c==="}")depth--;
      i++;
    }
    const formula=line.slice(match.index,i).trimEnd();
    if(!formula)continue;
    result+=line.slice(start,match.index)+"$"+formula+(live && i>=line.length?"":"$");
    start=match.index+formula.length;
    command.lastIndex=Math.max(start,command.lastIndex);
  }
  return result+line.slice(start);
}

function inlineProse(value,streaming,infer) {
  if(!value)return "";
  if(streaming){
    value=value.replace(/(?<![\\$])\$([^$\n]*[+={^_/-][ \t]*\n[^$\n]+)$/,(raw,expression)=>
      /[\p{Script=Han}]/u.test(expression) || firstProseLine(expression)>=0?raw:"$"+expression.replace(/\n/g," "));
  }
  const lines=value.replace(/(?<!\\)\\\(([\s\S]*?)\\\)/g, (raw, formula) =>
    firstProseLine(formula) < 0 && !/\n[ \t]*\n/.test(formula) ? "$" + formula.trim().replace(/\n/g, " ") + "$" : raw)
    .replace(/(?<![\\$])\$([^$\n]*[+={^_/-][ \t]*\n[^$\n]+)\$/g,(raw,expression)=>
      /[\p{Script=Han}]/u.test(expression) || firstProseLine(expression)>=0?raw:"$"+expression.replace(/\n/g," ")+"$")
    .replace(/(?<![\\$\w])\$(\d+(?:[.,]\d+)*)(?=[ \t]+(?:and|or|to|with|for|each|per|USD)\b)/gi,(_,amount)=>"\\$"+amount)
    .replace(
      /(?<!\\)\$(\d+(?:[.,]\d+)*)(\s*[-–—至到]\s*)(?=\$\d)/g,
      (_, n, between) => "\\$" + n + between,
    )
    .replace(
      /(?<![\\$\w])\$(\d+(?:[.,]\d+)*)(?=\s*(?:美元|元|[，,。；;!?]|$))/g,
      (amount, n, at, input) => {
        // Commas may belong to a genuine numeric formula, e.g. $1, 2, 3$.
        const rest = input.slice(at + amount.length).split("\n", 1)[0];
        const next = rest.indexOf("$");
        if (
          next >= 0 &&
          (next === 0 || !/\s/.test(rest[next - 1])) &&
          !/\d/.test(rest[next + 1] || "")
        )
          return amount;
        return "\\$" + n;
      },
    )
    // Consume a whole pair before fixing CJK punctuation. Otherwise the
    // closing marker in **力**。原因：**压强** can pair with the next opener.
    .replace(/(?<![\\*])\*\*(?!\*)([^\n*]+?)\*\*(?!\*)/gu,(raw,body,at,text)=>{
      const prev=text[at-1]||"",next=text[at+raw.length]||"";
      if(!/[\p{L}\p{N}]/u.test(next))return raw;
      if(/[：，。！？；]$/.test(body)&&body.length>1)return "**"+body.slice(0,-1)+"**"+body.at(-1);
      if(/^[“「『（].*[”」』）]$/u.test(body))return (/[\p{L}\p{N}]/u.test(prev)?" ":"")+raw+" ";
      return raw;
    })
    .replace(/(?<!\[)【([SR]\d+)】/g, "[【$1】](#source-$1)")
    .split("\n");
  let groupEnd=-1;
  return lines.map((line,index)=>{
    if(index<=groupEnd)return "";
    const live=streaming && index===lines.length-1;
    if(live){
      // Don't flash emphasis delimiters before the matching half arrives.
      let bold=-1;
      for(const token of line.matchAll(/\$[^$]*\$|(?<![\\*])\*\*(?!\*)/g)){
        if(token[0]==="**")bold=bold<0?token.index:-1;
      }
      if(bold>=0)line=line.slice(0,bold)+line.slice(bold+2).replace(/\*$/,"");
    }
    const group=infer && /^\s*\\begin\{(aligned|alignedat|cases|gathered|[pbvBV]?matrix|array|split|align\*?|gather\*?|equation\*?)\}/.exec(line);
    if(group){
      let end=index;
      const marker="\\end{"+group[1]+"}";
      while(end<lines.length && !lines[end].includes(marker) && !/^\s*(?:#{1,6}\s|\[看图\]|\*\*)/.test(lines[end]))end++;
      const closed=lines[end]?.includes(marker);
      groupEnd=closed?end:end-1;
      const formula=lines.slice(index,groupEnd+1).join("\n").trim();
      return "\n\n$$\n"+formula+(!closed && streaming && end===lines.length?"":"\n$$\n\n");
    }
    if(infer && line.endsWith("$") && bareFormula(line.slice(0,-1)))line=line.slice(0,-1);
    if(infer && (bareFormula(line) || (live && /^\s*\\[A-Za-z]*$/.test(line)))) {
      const formula=decodeMath(line.trim());
      return "\n\n$$\n"+formula+(live?"":"\n$$\n\n");
    }
    if(infer){
      if(!live)line=line.replace(/(?<!\\)\\\(([^$\n]+)$/, (raw,math)=>
        !math.includes("\\)") && bareFormula(math)?"$"+math.trim()+"$":raw);
      line=looseMath(line,live);
      if(line.includes("\\\\"))line=line.replace(/(?<![\\$])\$([^$\n]+)\$(?!\$)/g,(_,math)=>"$"+decodeMath(math)+"$");
    }
    // remark-math accepts multi-line inline math. An unmatched dollar on
    // one line must never capture a later heading, sentence or other formula.
    const marks=[...line.matchAll(/(?<![\\$])\$(?!\$)/g)];
    if(marks.length%2===0)return live && infer?line.replace(/(?<![\w\\])\\[a-zA-Z]{0,24}$/,part=>"$"+part):line;
    for(let i=0;i<marks.length;i+=2){
      const at=marks[i].index;
      const part=line.slice(at+1,marks[i+1]?.index);
      if(i+1<marks.length && !/[\p{Script=Han}]/u.test(part.replace(/\\text\{[^{}]*\}/g,"")))continue;
      if(live && i+1===marks.length)return line;
      const math=part.match(/^[^，。；！？\p{Script=Han}]+/u)?.[0].trimEnd();
      if(infer && math && (formulaToken.test(math)||/^[a-zA-Z][A-Za-z0-9^_+*/=().{}-]*$/.test(math)))
        return line.slice(0,at)+"$"+math+"$"+line.slice(at+1+math.length);
      return line.slice(0,at)+"\\$"+line.slice(at+1);
    }
    return line;
  }).join("\n");
}

// A model may emphasize either the title or the entire annotated heading.
// Consume leading lesson links, never ordinary links, prose, or code samples.
export function bindCanvasCues() {
  function consume(nodes, keys) {
    while (nodes.length) {
      const child = nodes[0];
      if (child.type === "link") {
        const id = /^#canvas-([a-z0-9-]{1,75})$/.exec(child.url)?.[1];
        if (!id || child.children?.length!==1 || child.children[0].value!=="看图") return;
        keys.push(id);
      } else if (child.type === "strong" || child.type === "emphasis") {
        const count=keys.length;
        consume(child.children,keys);
        if (keys.length===count || child.children.length) return;
      } else return;
      nodes.shift();
      if(nodes[0]?.type==="text"){
        nodes[0].value=nodes[0].value.trimStart();
        if(!nodes[0].value)nodes.shift();
      }
    }
  }
  return function visit(node) {
    if (!node.children) return;
    if (node.type==="paragraph" || node.type==="heading") {
      const keys=[];
      consume(node.children,keys);
      if (keys.length) {
        // A later bold measurement must not become the title.
        const titled=node.children[0]?.type==="strong";
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties,
          "data-narration-key":keys.join(" "), ...(titled && {"data-narration-title":"true"}) } };
      }
    }
    node.children.forEach(visit);
    // Tight GFM lists discard their paragraph wrapper. Carry the binding to
    // the list item too, so the visible element still has a navigation target.
    if(node.type==="listItem" && node.children[0]?.type==="paragraph"){
      const attributes=node.children[0].data?.hProperties;
      if(attributes?.["data-narration-key"])node.data={...node.data,hProperties:{...node.data?.hProperties,...attributes}};
    }
  };
}
