import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { fail } from "./experiment-rules.mjs";

const poly = polynomialTools();
const fractions = [0, 0.25, 0.5, 0.75, 1];

// The step is the keyboard increment. Drag and typed input can still reach
// intermediate values, even between two adjacent keyboard positions.
export function sweepValues({ min, max, step }) {
  return [
    ...new Set(
      fractions.map((f) => {
        if (f === 0) return min;
        if (f === 1) return max;
        if (!Number.isFinite(step) || step <= 0) return min + (max - min) * f;
        const n = (max - min) / step;
        const tick = Math.min(Math.floor(n + 1e-10), Math.round(n * f));
        return Math.max(min, Math.min(max, Number((min + tick * step).toPrecision(13))));
      }),
    ),
  ];
}

function ticks(field, limit) {
  const { min, max, step } = field;
  if (!Number.isFinite(step) || step <= 0 || !(min < max)) return;
  const n = Math.ceil((max - min) / step);
  if (n + 1 > limit) return;
  const grid = Array.from({ length: n }, (_, i) => (i === 0 ? min : +(min + step * i).toPrecision(14)));
  return [...new Set([...grid.filter((x) => x <= max && x >= min), max])];
}

function atFraction(field, fraction) {
  return field.min + (field.max - field.min) * fraction;
}

export function axisSamples(field, dimensions) {
  const budget = Math.floor(512 / dimensions);
  const steps = ticks(field, budget);
  const n = Math.min(32, budget);
  const interior = Array.from({ length: n - 1 }, (_, i) => atFraction(field, (i + 1) / n));
  // Keep endpoints and named checkpoints first for the short teaching summary.
  return new Set([...sweepValues(field), ...interior, ...(steps ?? [])]);
}

// Exact Cartesian coverage of small keyboard grids. For high dimensional
// inputs use all pairs of extreme settings plus a reproducible interior sample.
export function jointSamples(entries, initial) {
  if (entries.length < 2) return { states: [], grid: false };
  const budget = 512;
  const grids = entries.map(([, f]) => ticks(f, budget));
  const states = new Map();
  const add = (s) => states.set(entries.map(([k]) => s[k]).join(","), s);
  const grid = grids.reduce((acc, xs) => acc * (xs?.length ?? Infinity), 1) <= budget;
  if (grid) {
    let product = [{}];
    for (const [i, [key]] of entries.entries())
      product = product.flatMap((s) => grids[i].map((x) => ({ ...s, [key]: x })));
    for (const state of product) add(state);
  } else if (entries.length <= 7) {
    for (let mask = 0; mask < 2 ** entries.length; mask++)
      add(Object.fromEntries(entries.map(([key, f], j) => [key, mask & (1 << j) ? f.max : f.min])));
  } else {
    for (const extreme of ["min", "max"])
      add(Object.fromEntries(entries.map(([key, f]) => [key, f[extreme]])));
  }
  for (const [i, [a, f]] of entries.entries()) {
    for (const [b, g] of entries.slice(i + 1))
      for (const v of [f.min, f.max])
        for (const w of [g.min, g.max]) add({ ...initial, [a]: v, [b]: w });
  }
  const bases = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29];
  function radicalInverse(n, base) {
    let v = 0,
      weight = 1 / base;
    while (n) {
      v += (n % base) * weight;
      n = Math.floor(n / base);
      weight /= base;
    }
    return v;
  }
  for (let i = 1; i <= 48; i++)
    add(
      Object.fromEntries(entries.map(([k, f], j) => [k, atFraction(f, radicalInverse(i, bases[j]))])),
    );
  return { states: [...states.values()], grid };
}

// On a single control interval, a polynomial of degree <=3 takes its extrema
// at an endpoint or at a root of its derivative. Checking the range of the
// *operand* catches a pole or a narrow invalid radical even if no sampled
// slider position falls exactly on the singularity. Parameterised curves are
// excluded: breaks in them (for instance the two branches of 1/x) are legal.
function rangeOf(tokens, key, field, params) {
  const text = tokens
    .map((token) => {
      if (token === key) return "x";
      if (token === "pi") return "(" + Math.PI + ")";
      if (token === "e") return "(" + Math.E + ")";
      if (Object.hasOwn(params, token)) return "(" + params[token] + ")";
      return token;
    })
    .join("");
  const coeff = poly.parse(text).map(poly.read);
  const points = [
    field.min,
    field.max,
    ...poly
      .critical(coeff)
      .map((r) => r.x)
      .filter((x) => x > field.min && x < field.max),
  ];
  const values = points.map((x) => poly.number(poly.evaluate(coeff, poly.decimal(x))));
  return { low: Math.min(...values), high: Math.max(...values) };
}

function violation(kind, { low, high }) {
  switch (kind) {
    case "/":
      return low <= 0 && high >= 0 && "分母会变为零";
    case "sqrt":
      return low < -1e-12 && "根号内会出现负数";
    case "asin":
    case "acos":
      return (low < -1 - 1e-12 || high > 1 + 1e-12) && "反三角函数的输入超出 [-1,1]";
    case "ln":
    case "log":
      return low <= 0 && "对数的真数须大于零";
    case "tan":
      return Math.ceil(low / Math.PI - 0.5) <= Math.floor(high / Math.PI - 0.5) && "正切在区间内无定义";
  }
}

// Check one-variable sections of multivariate expressions, leaving the
// other parameters fixed. Never report this as an all-dimensional proof.
export function auditOperands(expressions, entries, params) {
  let checked = 0,
    attempted = 0;
  for (const [key, field] of entries) {
    for (const [kind, tokens] of expressions) {
      if (!tokens.includes(key)) continue;
      if (++attempted > 128) return checked;
      let range;
      try {
        range = rangeOf(tokens, key, field, params);
      } catch {
        continue;
      } // non-polynomial operands still receive numerical checks
      const issue = violation(kind, range);
      if (issue)
        fail(
          "domain",
          key +
            " 在 [" +
            field.min +
            ", " +
            field.max +
            "] 内，" +
            tokens.join("") +
            " 的取值范围为 [" +
            range.low +
            ", " +
            range.high +
            "]，" +
            issue +
            "。请核对表达式与参数范围。",
        );
      checked++;
    }
  }
  return checked;
}
