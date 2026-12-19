import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const compile = scalarCompiler({});
const formulas = /\$\$([\s\S]+?)\$\$|\$([^\n$]+)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;

function scalar(source) {
  const normalized = source.trim().replace(/[.,;]$/, "")
    .replace(/\\(?:left|right)(?=[()])/g, "")
    .replace(/\\(?:frac|dfrac|tfrac)(?:\{([^{}]+)\}|(\d))(?:\{([^{}]+)\}|(\d))/g,
      (_, num, digit, den, other) => "((" + (num ?? digit) + ")/(" + (den ?? other) + "))")
    .replace(/\\(?:times|cdot)/g, "*")
    .replace(/\\[,!; ]/g, "")
    .replaceAll("{", "(").replaceAll("}", ")");
  if (!/^[\d\s.+*/^()−-]+$/.test(normalized)) return NaN;
  try { return compile(normalized.replaceAll("−", "-"))(); }
  catch { return NaN; }
}

export function falseEquality(markdown) {
  for (const [, display, inline, paren, bracket] of markdown.matchAll(formulas)) {
    const parts = (display ?? inline ?? paren ?? bracket).split(/(=|\\approx|\\simeq)/);
    let previous = scalar(parts[0]);
    for (let i = 1; i < parts.length; i += 2) {
      const next = scalar(parts[i + 1]);
      // Allow the rounding used by the canvas's displayed readings.
      const tolerance = (parts[i] === "=" ? 1e-4 : 1e-3) * Math.max(1, Math.abs(previous), Math.abs(next));
      if (Math.abs(previous - next) > tolerance) return true;
      previous = next;
    }
  }
  return false;
}

// Numeric readouts for signed regions already appear in the verified opening.
export function checkCalculusArithmetic(markdown) {
  return markdown.split("\n\n").filter(block => !falseEquality(block)).join("\n\n");
}
