// Parse a small mathematical language into a verified slope and intercept.
// Preserve the original operand order: a numerical fit to two samples could
// silently turn a nonlinear, piecewise or undefined function into a line.
const bound = 1e8;
const finite = (value) => Number.isFinite(value) && Math.abs(value) <= bound;
const decimal = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const invalid = () => {
  throw new RangeError("请使用单变量一次式和非零常数分母。");
};
const safe = (m, b) => (finite(m) && finite(b) ? { m, b } : invalid());
const scale = ({ m, b }, v) => safe(m * v, b * v);
const add = (u, v) => safe(u.m + v.m, u.b + v.b);
function product(a, b) {
  if (a.m && b.m) invalid();
  return a.m ? scale(a, b.b) : scale(b, a.b);
}
export function linearForm(expression, variable = "x") {
  if (typeof expression !== "string" || expression.length > 120 || !/^[A-Za-z]$/.test(variable)) return null;
  if (/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(expression)) return null;
  const input = expression.normalize("NFKC").replaceAll("−", "-").replace(/[×·]/g, "*").replaceAll("÷", "/");
  const words = input.match(/(?:\d+(?:\.\d*)?|\.\d+)|[a-zA-Z]+|[^\s]/g);
  if (!words?.length || words.length > 70) return null;
  let i = 0;
  const isSymbol = (t) => t?.toLowerCase() === variable.toLowerCase();
  function factor() {
    const t = words[i++];
    if (t === "-" || t === "+") return scale(factor(), t === "-" ? -1 : 1);
    if (isSymbol(t)) return safe(1, 0);
    if (decimal.test(t)) return safe(0, Number(t));
    if (t === "(") {
      const value = sum();
      if (words[i++] !== ")") invalid();
      return value;
    }
    invalid();
  }
  function term() {
    let value = factor(),
      afterSlash = false;
    while (i < words.length) {
      const t = words[i];
      if (t === "*" || t === "/") {
        i++;
        const v = factor();
        afterSlash = t === "/";
        if (afterSlash && (v.m || !v.b)) invalid();
        value = afterSlash ? scale(value, 1 / v.b) : product(value, v);
      } else if (isSymbol(t) || t === "(") {
        // Ambiguous 1/2x may mean either (1/2)x or 1/(2x).
        if (afterSlash && words[i - 1] !== ")") invalid();
        value = product(value, factor());
      } else break;
    }
    return value;
  }
  function sum() {
    let value = term();
    while (words[i] === "+" || words[i] === "-") {
      const sign = words[i++] === "+" ? 1 : -1;
      value = add(value, scale(term(), sign));
    }
    return value;
  }
  try {
    const { m, b } = sum();
    return i === words.length ? { m: m || 0, b: b || 0 } : null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

// Match an entire expression, including unsupported notation so that a prefix
// such as "3x" never stands in for "3x²". Numbers elsewhere are left untouched.
export function namedLines(prompt, head, variable = "x") {
  const matches = [...prompt.matchAll(head)];
  const lines = new Map();
  let rest = prompt;
  for (const match of matches.reverse()) {
    const label = match[1].toLowerCase();
    const begin = match.index + match[0].length;
    const right = prompt.slice(begin).split(/[,，;；。！？?！、\n\u4e00-\u9fff]/u, 1)[0];
    const form = linearForm(right, variable);
    if (!form || lines.has(label)) return null;
    lines.set(label, form);
    rest = rest.slice(0, match.index) + " " + rest.slice(begin + right.length);
  }
  return { lines, rest };
}
