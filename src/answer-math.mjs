import rehypeKatex from "rehype-katex";

// Reserve room during fraction layout. Keep macros private to each render.
const errorColor = "#66534a";
function options() {
  return {
    trust: false,
    maxExpand: 500,
    maxSize: 30,
    strict: "ignore",
    errorColor,
    macros: {
      "\\frac": "\\genfrac{}{}{0.115em}{}{#1}{#2}",
      "\\dfrac": "\\genfrac{}{}{0.115em}{0}{#1}{#2}",
      "\\tfrac": "\\genfrac{}{}{0.115em}{1}{#1}{#2}",
    },
  };
}

// Unknown commands may have an error-coloured MathML fragment instead of
// the katex-error class. Keep those visible through the original-source UI.
function unsupported(el) {
  return (el?.tagName === "mstyle" && (el.properties.mathcolor ?? el.properties.mathColor) === errorColor
    && el.children[0]?.children?.[0]?.value?.startsWith("\\")) || el?.children?.some(unsupported);
}

function retrySubscript(tex, display) {
  // Only a complete, isolated Han label is recoverable. Never interpret
  // arbitrary command names or repair a brace, escaped underscore or row break.
  if (/\\(?:[egx]?def|let|futurelet|newcommand|renewcommand|providecommand|verb)(?![A-Za-z])/.test(tex)) return;
  const fixed = tex.replace(
    /(?<!\\)_\s*(?:\{\s*\\(\p{Script=Han}{1,12})\s*\}|\\(\p{Script=Han})(?![\p{L}\p{N}]))/gu,
    (_, label, single) => "_{\\text{" + (label ?? single) + "}}",
  );
  if (fixed === tex) return;
  const tree = { type: "root", children: [{
    type: "element",
    tagName: "code",
    properties: { className: [display ? "math-display" : "math-inline"] },
    children: [{ type: "text", value: fixed }],
  }] };
  // Run through exactly the same safe renderer once. A second error leaves
  // the complete original available, never a partially repaired expression.
  let failed = false;
  rehypeKatex(options())(tree, { message() { failed = true; } });
  if (!failed && tree.children.length === 1 && !unsupported(tree)) return tree.children[0];
}

// KaTeX exposes two representations for accessibility. Keep one TeX source
// for copying, including Unicode superscripts and unexpanded macros.
function decorateMath() {
  function visit(node) {
    const classes = node.properties?.className;
    const display = classes?.includes("katex-display");
    const failed = classes?.includes("katex-error");
    if (!display && !failed && !classes?.includes("katex")) {
      node.children?.forEach(visit);
      return;
    }
    const math = display ? node.children[0] : node;
    const semantics = math.children[0]?.children?.[0]?.children?.[0];
    const tex = failed ? node.children[0]?.value
      : semantics?.children?.find(el => el.tagName === "annotation")?.children?.[0]?.value;
    if (!tex) return;
    if (failed || unsupported(semantics)) {
      const replacement = !failed && retrySubscript(tex, display);
      if (replacement) return visit(Object.assign(node, replacement));
      node.tagName = "formula-invalid";
      node.properties = { "data-tex": tex };
      node.children = [];
    } else if (display) {
      node.tagName = "formula-block";
      node.properties = { "data-tex": tex };
    } else {
      node.properties["data-tex"] = tex;
      if (tex.length > 28 || /\\(?:[dt]?frac|begin|sqrt|boxed)/.test(tex)) node.properties["data-flexible"] = "true";
    }
  }
  return visit;
}

export function answerMathPlugins() {
  return [[rehypeKatex, options()], decorateMath];
}
