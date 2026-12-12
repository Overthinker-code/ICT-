import katex from "katex";

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function formula(expression, block = false) {
  try {
    if (expression.length > 1600) return escape(expression);
    const math = katex.renderToString(expression, {
      displayMode: block, output: "mathml", trust: false, strict: "error",
      maxExpand: 150, maxSize: 12,
    }).replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g, "");
    return '<span class="' + (block ? "block-equation" : "inline-equation") + '">' + math + "</span>";
  } catch {
    return escape(expression);
  }
}

// OCR sometimes supplies a complete fraction without math delimiters. Only
// promote a recognizable macro expression; preserve surrounding source prose.
function sourceText(value) {
  const parts=[];
  let offset=0;
  const command=/(?:[A-Za-z][A-Za-z0-9_{}^]*[ \t]*=[ \t]*)?\\(?:d?frac|tfrac|sqrt|angle|parallel|perp|theta|alpha|beta|pi)\b(?:[A-Za-z0-9_{}()[\]^=.+|*/\\ \t,'!-]|[−·°×÷√≤≥±′])*/g;
  for(const m of value.matchAll(command)) {
    parts.push(escape(value.slice(offset,m.index)),formula(m[0].trimEnd()),escape(m[0].slice(m[0].trimEnd().length)));
    offset=m.index+m[0].length;
  }
  return parts.join("")+escape(value.slice(offset));
}

export function mathText(value) {
  const text = String(value ?? "");
  const pieces = [];
  let cursor = 0;
  for (const match of text.matchAll(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$([^\n$]+?)\$(?!\$)/g)) {
    pieces.push(sourceText(text.slice(cursor, match.index)),
      formula(match[1] ?? match[2] ?? match[3] ?? match[4], !!(match[1] ?? match[2])));
    cursor = match.index + match[0].length;
  }
  pieces.push(sourceText(text.slice(cursor)));
  return pieces.join("");
}

export function sourceHTML(source) {
  if (!source) return "";
  return [source.reference, source.page ? "第 " + source.page + " 页" : "",
    source.question, source.figure, source.originalText].filter(Boolean).map(mathText).join(" · ");
}

export function solidStepMarkup(type) {
  if (type === "right_pyramid_sphere") {
    return {1:mathText(String.raw`由 \(OB=OC=OD=OP\)，两两比较距离平方，消去球心坐标的二次项，得到球心的有向高度 \[O_z=\frac{PA^2-AD(AD-BC)}{2\,PA}.\]`)};
  }
  if (type === "pyramid_dihedral") {
    return {2:mathText(String.raw`记 \(s=\sin\angle A\text{–}CP\text{–}D\)。在垂直于共棱的截面内比较投影，得到 \[AD^2=\frac{AC^2\,PA^2\,s^2}{PA^2s^2+(AC^2+PA^2)(1-s^2)}.\]`)};
  }
  return {};
}
