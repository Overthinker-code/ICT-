export function wantsMarkdownSource(question) {
  return /(?:markdown|\.md)\s*(?:源(?:文|代)?码|源文|模板)|(?:源码|源文件|源代码|代码块).{0,12}(?:markdown|\.md)|(?:输出|生成|交付|创建|给我|导出).{0,12}(?:markdown|\.md)\s*(?:格式的?)?文件|raw markdown|markdown source/i.test(
    question || "",
  );
}

// Normalize model transport formatting without changing the stored answer or code examples.
export function prepareMarkdown(text, streaming = false, showSource = false) {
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
      (streaming || /^\s*(?:#{1,6} |[-*] |\*\*)/m.test(rest))
    )
      body = rest;
  }
  if (!showSource) {
    body = body.replace(/^(?: {0,3})\x60{3,}(?:latex|tex)[ \t]*\n([\s\S]+?)\n {0,3}\x60{3,}[ \t]*$/gim,
      (fence, formula) => /\\(?:documentclass|begin\{document\}|usepackage)|`/.test(formula)
        ? fence : "\n\n$$\n" + formula.trim().replace(/^\\\[|\\\]$/g, "").trim() + "\n$$\n\n");
  }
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
    pieces.push(prose(body.slice(start, match.index)));
    start = close ? re.lastIndex : body.length;
    pieces.push(body.slice(match.index, start));
    code.lastIndex = start;
  }
  return pieces.join("") + prose(body.slice(start), streaming);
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
  let index = lines[0].length + 1, depth = 0;
  function countBraces(line) {
    for (const mark of line.matchAll(/\\[{}]|[{}]/g)) {
      if (mark[0] === "{") depth++;
      else if (mark[0] === "}") depth = Math.max(0, depth - 1);
    }
  }
  countBraces(lines[0]);
  for (let row=1;row<lines.length;row++) {
    const line=lines[row];
    // A Markdown table needs a separator row. Absolute values and norms can
    // also begin and end with bars, even in fully delimited display equations.
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[row+1]??""))return index;
    // Explicit Markdown markers are boundaries even if a stray brace was left open.
    const strong = /^[ \t]*(?:#{1,6}[ \t]+\S|[-*+][ \t]+\S|\d+[.)、][ \t]+\S|>[ \t]+\S)/.test(line);
    if (strong || (!depth && proseLine.test(line))) return index;
    countBraces(line);
    index += line.length + 1;
  }
  return -1;
}

function prose(value, streaming = false) {
  const markers = [...value.matchAll(/(?<![\\$])\$\$(?!\$)|(?<!\\)\\[\[\]]/g)];
  const output = [];
  let start = 0;
  for (let i = 0; i < markers.length; i++) {
    const opening = markers[i];
    output.push(inlineProse(value.slice(start, opening.index)));
    start = opening.index + opening[0].length;
    if (opening[0] === "\\]") continue;
    const expected = opening[0] === "$$" ? "$$" : "\\]";
    const end = markers[i + 1];
    const fragment = value.slice(start, end?.index);
    const boundary = firstProseLine(fragment);
    const closed = boundary < 0 && end?.[0] === expected;
    const content = (boundary < 0 ? fragment : fragment.slice(0, boundary)).trim();
    if (!closed && boundary < 0 && !end && streaming) {
      output.push("\n\n" + opening[0] + "\n" + content);
      start = value.length;
      break;
    }
    if (content) output.push("\n\n$$\n" + content + "\n$$\n\n");
    if (closed) {
      start = end.index + end[0].length;
      while (value[start] === " " || value[start] === "\t") start++;
      i++;
    } else start += boundary < 0 ? fragment.length : boundary;
  }
  output.push(inlineProse(value.slice(start)));
  return output.join("");
}

function inlineProse(value) {
  return value.replace(/\\\(([\s\S]*?)\\\)/g, (raw, formula) =>
    firstProseLine(formula) < 0 && !/\n[ \t]*\n/.test(formula) ? "$" + formula.trim().replace(/\n/g, " ") + "$" : raw)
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
    .replace(/\*\*([^\n*]+?)([：，。！？；])\*\*(?=[\p{L}\p{N}])/gu, "**$1**$2")
    .replace(/([\p{L}\p{N}])\*\*([“「『（][^\n*]{1,50}[”」』）](?:与[“「『（][^\n*]{1,50}[”」』）])?)\*\*(?=[\p{L}\p{N}])/gu, "$1 **$2** ")
    .replace(/^([ \t]*\|.+\|[ \t]*)$/gm, row =>
      row.replace(/(?<!\\)\$([^$\n]+)\$/g, (_, formula) =>
        "$" + formula.replace(/(?<!\\)\|/g, "\\vert ") + "$"))
    .replace(/【([SR]\d+)】/g, "[【$1】](#source-$1)");
}
