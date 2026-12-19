import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { fail } from "./experiment-rules.mjs";

const poly = polynomialTools();
const fractions = [0, 0.25, 0.5, 0.75, 1];
const tokenPattern=/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z][A-Za-z0-9_]*|[^\s]/g;

// Match complete identifiers. In particular, the exponential part of a
// numeric literal is not a control, and the x in exp is not the curve axis.
export function tokensOf(expression) {
  return String(expression).match(tokenPattern)??[];
}

// The fraction parser accepts decimals and explicit quotients. Preserve
// scientific notation as a fraction, without first rounding the literal.
function literal(token) {
  if (token === "pi") return "(" + Math.PI + ")";
  if (token === "e") return "(" + Math.E + ")";
  if (!/^(?:\d|\.).*[eE]/.test(token)) return token;
  const [n, d] = poly.decimal(token);
  return "(" + n + "/" + d + ")";
}

export function affineCoefficients(expression,keys){
  try{
    const source=tokensOf(expression).map(t=>keys.includes(t)?"x":literal(t)).join("");
    const [cubic,quadratic,slope,constant]=poly.parse(source).map(s=>poly.number(poly.read(s)));
    if(cubic===0&&quadratic===0&&Number.isFinite(slope)&&Number.isFinite(constant))
      return {slope,constant};
  }catch{} // Other expression types still receive numerical checks.
}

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
      if (Object.hasOwn(params, token)) return "(" + literal(String(params[token])) + ")";
      return literal(token);
    })
    .join("");
  const coeff = poly.parse(text).map(poly.read);
  const candidates = [
    { x: field.min },
    { x: field.max },
    ...poly.critical(coeff).filter(({ x }) => x > field.min && x < field.max),
  ];
  const points = candidates.map(({ x }) => x);
  const values = candidates.map(({ x, rational }) =>
    poly.number(poly.evaluate(coeff, rational ? poly.read(rational) : poly.decimal(x))));
  return { low: Math.min(...values), high: Math.max(...values), points };
}

export function polynomialRange(expression,key,field,params={}){
  try{return rangeOf(tokensOf(expression),key,field,params);}
  catch{} // A non-polynomial range is not certified by this helper.
}

// For a bivariate quadratic on a rectangle it suffices to examine its
// corners, the stationary points of the four edges, and a possible interior
// critical point. A singular Hessian has no isolated interior extremum.
// Use the same rational arithmetic as the univariate solver. This matters
// for a denominator that only touches zero off the keyboard grid.
function quadraticRange(tokens, [[u, U], [v, V]]) {
  const { add, neg, decimal, number, fraction } = poly;
  const sub = (a, b) => add(a, neg(b));
  const mul = ([a, b], [c, d]) => fraction(a * c, b * d);
  const div = ([a, b], [c, d]) => fraction(a * d, b * c);
  const coefficients = (x, y, upper = false) => poly.parse(tokens.map((t) =>
    t === u ? x : t === v ? y : upper && t === "-" ? "+" : literal(t),
  ).join("")).map(poly.read);
  // Identify an upper degree bound before taking sections. Without this
  // check u*v*(u-v) would disappear on both axes and on the diagonal.
  // With all signs positive there is no cancellation of higher powers.
  if (coefficients("x", "x", true)[0][0]) return;
  const [, a, d, f] = coefficients("x", "0");
  const [, c, e] = coefficients("0", "x");
  const b = sub(sub(coefficients("x", "x")[1], a), c);
  const aa = add(a, a), cc = add(c, c);
  const us = [decimal(U.min), decimal(U.max)], vs = [decimal(V.min), decimal(V.max)];
  const within = (x, [lo, hi]) => sub(x, lo)[0] >= 0n && sub(hi, x)[0] >= 0n;
  const points = [];
  let low = Infinity, high = -Infinity, minimum, maximum;
  const consider = (x, y) => {
    if (!within(x, us) || !within(y, vs)) return;
    const value = number(add(f, add(mul(x, add(d, add(mul(a, x), mul(b, y)))), mul(y, add(e, mul(c, y))))));
    const state = { [u]: number(x), [v]: number(y) };
    if (![value, state[u], state[v]].every(Number.isFinite)) throw Error("数值精度不足。");
    if (value < low) { low = value; minimum = state; }
    if (value > high) { high = value; maximum = state; }
    points.push(state);
  };
  for (const x of us) {
    for (const y of vs) consider(x, y);
    if (cc[0]) consider(x, div(neg(add(mul(b, x), e)), cc));
  }
  if (aa[0]) for (const y of vs) consider(div(neg(add(mul(b, y), d)), aa), y);
  const det = sub(mul(aa, cc), mul(b, b));
  if (det[0]) consider(div(sub(mul(b, e), mul(cc, d)), det), div(sub(mul(b, d), mul(aa, e)), det));
  return { low, high, minimum, maximum, points };
}

function pairedRange(tokens, entries) {
  const active = entries.filter(([key]) => tokens.includes(key));
  if (active.length !== 2) return;
  try { return quadraticRange(tokens, active); }
  catch {} // Higher degrees and unsupported operations keep numerical probes.
}

export function criticalStates(expressions, entries, params) {
  const states = new Map();
  for (const expression of new Set(expressions)) {
    const tokens = tokensOf(expression);
    const active = entries.filter(([key]) => tokens.includes(key));
    let candidates;
    if (active.length === 1) {
      const [[key, field]] = active;
      candidates = polynomialRange(expression, key, field, params)?.points.map((v) => ({ [key]: v }));
    } else if (active.length === 2) candidates = pairedRange(tokens, active)?.points;
    for (const state of candidates ?? []) states.set(JSON.stringify(state), { ...params, ...state });
  }
  return [...states.values()];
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
  if (entries.length >= 2) {
    for (const [kind, tokens] of expressions.slice(0, 64)) {
      const range = pairedRange(tokens, entries);
      if (!range) continue;
      const issue = violation(kind, range);
      if (issue) {
        const state = range.high > 1 && (kind === "asin" || kind === "acos") ? range.maximum : range.minimum;
        const where = Object.entries(state).map(([k, v]) => k + "=" + v).join("、");
        fail("domain", "联调极值位置 " + where + "，" + tokens.join("") + " 的范围为 [" +
          range.low + ", " + range.high + "]，" + issue + "。请核对两个参数的可调范围。");
      }
      checked++;
    }
  }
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
