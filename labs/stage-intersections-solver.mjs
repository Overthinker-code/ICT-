// The source is data only: each coefficient is c or [c,m] meaning c + m k.
// Lift the decimal coefficients to integers once. This preserves the sign of
// b²-4ac near tangencies, and distinguishes true degree drops from small a.
const cache = new WeakMap();
const precision = 10n ** 40n;
const abs = (x) => x < 0n ? -x : x;
function fraction(x) {
  if (!Number.isFinite(x)) throw RangeError("系数和参数必须是有限数。");
  const [digits, exp = "0"] = String(x).split("e");
  const n = BigInt(digits.replace(".", ""));
  const shift = Number(exp) - (digits.split(".")[1]?.length ?? 0);
  return shift > 0 ? [n * 10n ** BigInt(shift), 1n] : [n, 10n ** BigInt(-shift)];
}

function ratio(n, d) {
  if (!n) return 0;
  const a = Number(n), b = Number(d);
  if (Number.isFinite(a) && Number.isFinite(b)) return a / b;
  // Products used to recover the small y coordinate can have more than
  // 308 digits even when the ratio itself is of ordinary size.
  const s = abs(n).toString(), t = abs(d).toString();
  const leading = str => Number(str[0] + "." + str.slice(1, 17));
  const scale = (n < 0n) === (d < 0n) ? 1 : -1;
  return Number(scale * leading(s) / leading(t) + "e" + (s.length - t.length));
}

function intSqrt(n) {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  while (true) {
    const y = (x + n / x) / 2n;
    if (y >= x) return x;
    x = y;
  }
}

const root = (n, d) => ({ x: ratio(n, d), n, d });
function polynomial(a, b, c) {
  if (!a) return b ? { kind: "linear", roots: [root(-c, b)] }
    : { kind: c ? "parallel" : "identical", roots: [] };
  const delta = b * b - 4n * a * c;
  if (delta < 0n) return { kind: "none", roots: [], delta };
  if (!delta) return { kind: "tangent", roots: [root(-b, 2n * a)], delta };
  const r = intSqrt(delta);
  let roots;
  if (r * r === delta) roots = [root(-b - r, 2n * a), root(-b + r, 2n * a)];
  else {
    // q uses the non-cancelling branch. Recover the smaller solution by
    // Vieta's product instead of subtracting nearly equal large numbers.
    const v = b < 0n ? 1n : -1n;
    const q = -b * precision + v * intSqrt(delta * precision * precision);
    roots = [{ x: ratio(q, 2n * a * precision), sign: v }, { x: ratio(2n * c * precision, q), sign: -v }];
  }
  return { kind: "two", roots: roots.sort((u, v) => u.x - v.x), delta };
}

// At an irrational critical k, evaluate the tangent in Q(√D) rather than
// feeding the displayed rounded parameter back through the two curves.
// A horizontal line y=0, for example, must have ordinate exactly zero.
function criticalTangent(scaled, den, a, b, discriminant, sign) {
  const add = ([x, y], [u, v]) => [x + u, y + v];
  const mul = ([x, y], [u, v]) => [x * u + y * v * discriminant, x * v + y * u];
  const neg = ([x, y]) => [-x, -y];
  const sub = (x, y) => add(x, neg(y));
  const sqrt = intSqrt(discriminant * precision * precision);
  function number([u, v], d) {
    if (u * v < 0n) return ratio((u * u - v * v * discriminant) * precision, d * (u * precision - v * sqrt));
    return ratio(u * precision + v * sqrt, d * precision);
  }
  const div = (n, [x, y]) => number(mul(n, [x, -y]), x * x - y * y * discriminant);
  const k = [-b, sign], divisor = 2n * a, scale = den * divisor;
  const vals = [];
  for (let i = 0; i < scaled.length; i += 2)
    vals.push(add([scaled[i] * divisor, 0n], mul(k, [scaled[i + 1], 0n])));
  const eq = vals.slice(0, 3).map((v, i) => sub(v, vals[i + 3]));
  const n = neg(eq[1]), d = add(eq[0], eq[0]);
  const y = add(add(mul(vals[0], mul(n, n)), mul(vals[1], mul(n, d))), mul(vals[2], mul(d, d)));
  const coeff = vals.map(v => number(v, scale));
  return { k: number(k, divisor), left: coeff.slice(0, 3), right: coeff.slice(3),
    equation: eq.map(v => number(v, scale)), kind: "tangent", count: 1, delta: 0, approximate: true,
    points: [{ x: div(n, d), y: div(y, mul([scale, 0n], mul(d, d))) }] };
}

function coefficients(source) {
  const terms = [...source.left, ...source.right].flatMap(v => Array.isArray(v) ? v : [v, 0]).map(fraction);
  const den = terms.reduce((d, [, t]) => d > t ? d : t, 1n);
  const scaled = terms.map(([n, d]) => n * (den / d));
  const [a, p, b, q, c, r] = scaled.slice(0, 6).map((v, i) => v - scaled[i + 6]);
  const at = (num, divisor) => {
    const vals = [];
    for (let i = 0; i < scaled.length; i += 2) vals.push(scaled[i] * divisor + scaled[i + 1] * num);
    return { vals, scale: den * divisor };
  };
  // Degree changes and discriminant zeros are the only places where the
  // number or multiplicity of intersections can change.
  const critical = [];
  if (a || p) {
    if (p) critical.push(root(-a, p));
    const d2 = q * q - 4n * p * r;
    const d1 = 2n * b * q - 4n * (a * r + c * p);
    const d0 = b * b - 4n * a * c;
    const zeros = polynomial(d2, d1, d0);
    for (const t of zeros.roots) {
      if (t.d && a * t.d + p * t.n === 0n) continue;
      if (!t.d) {
        t.exact = criticalTangent(scaled, den, d2, d1, zeros.delta, t.sign);
        t.x = t.exact.k;
      }
      critical.push(t);
    }
  } else if (q) critical.push(root(-b, q));
  else if (!b && r) critical.push(root(-c, r));
  const params = source.parameter;
  const events = params ? critical.filter(t => t.x >= params.min && t.x <= params.max)
    .sort((l, h) => l.x - h.x) : [];
  for (let i = 1; i < events.length; i++)
    if (events[i].x === events[i - 1].x)
      throw RangeError("临界参数过近，现有精度无法分别表示，请改用相对临界值的偏移量。");
  return { at, events };
}

function coordinates(roots, vals, scale) {
  const [a, b, c, d, e, f] = vals;
  const A = a - d, B = b - e, C = c - f;
  if (!roots.length) return [];
  if (roots[0].d) return roots.map(({ x, n, d }) => ({
    x, y: ratio(a * n * n + b * n * d + c * d * d, scale * d * d),
  }));
  // Eliminate x² between the curves: y=(g x+h)/w. One ordinate may have
  // lost digits through subtraction. Use the exact product y1 y2 for it.
  const g = a * e - d * b, h = a * f - d * c, w = A * scale;
  const u = ratio(g, w), v = ratio(h, w);
  const points = roots.map(({ x }) => ({ x, y: u * x + v }));
  const i = Math.abs(points[0].y) > Math.abs(points[1].y) ? 0 : 1;
  if (points[i].y) {
    const [num, den] = fraction(points[i].y);
    points[1 - i].y = ratio(den * (g * g * C - g * h * B + h * h * A), A * w * w * num);
  }
  return points;
}

function makeSolver(source) {
  const { at, events } = coefficients(source);
  function solve(k = source.parameter?.value ?? 0) {
    const event = events.find(t => t.x === k);
    // A selected irrational critical parameter denotes its algebraic value,
    // not the rounded slider decimal. Neighbouring slider values stay exact.
    if (event?.exact) return event.exact;
    const [num, divisor] = fraction(k);
    const [n, d] = event ? [event.n, event.d] : [num, divisor];
    const { vals, scale } = at(n, d);
    const difference = vals.slice(0, 3).map((v, i) => v - vals[i + 3]);
    const { roots, kind, delta } = polynomial(...difference);
    const points = coordinates(roots, vals, scale);
    if (!points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
      throw RangeError("交点超出数值范围，请缩放坐标或参数。");
    const coefficients = vals.map(v => ratio(v, scale));
    const equation = difference.map(v => ratio(v, scale));
    return {
      left: coefficients.slice(0, 3), right: coefficients.slice(3),
      equation, kind, count: kind === "identical" ? -1 : roots.length,
      ...(source.parameter ? { k } : {}),
      ...(event && n * divisor !== num * d ? { approximate: true } : {}),
      ...(delta === undefined ? {} : { delta: ratio(delta, scale * scale) }),
      points,
    };
  }
  return { solve, events: events.map(t => solve(t.x)) };
}

export function intersectionSolver(source) {
  const fingerprint = JSON.stringify(source);
  const old = cache.get(source);
  if (old?.fingerprint === fingerprint) return old.solver;
  const solver = makeSolver(source);
  cache.set(source, { fingerprint, solver });
  return solver;
}

export const polynomialValue = ([a, b, c], x) => (a * x + b) * x + c;
export const vertexX = ([a, b]) => a ? -b / (2 * a) : null;
export function probeValues(result, x) {
  const root = result.points.find(t => t.x === x);
  return root ? [root.y, root.y] : [polynomialValue(result.left, x), polynomialValue(result.right, x)];
}
export function compact(x, digits = 6) {
  const value = Number(x.toPrecision(digits));
  return (value && (Math.abs(value) >= 1e7 || Math.abs(value) < 1e-4)
    ? value.toExponential().replace("e+", "e") : String(value)).replaceAll("-", "−");
}
export const isRounded = (x, digits = 6) => Number(x.toPrecision(digits)) !== x;
export const relation = (x, digits = 6, approximate = false) =>
  (approximate || isRounded(x, digits) ? "≈" : "=") + compact(x, digits);
export const kindTitle = {
  identical: "两图重合", parallel: "不相交", linear: "一个交点", tangent: "相切", none: "无实交点", two: "两个交点",
};

export function formula([a, b, c]) {
  const terms = [];
  for (const [value, symbol] of [[a, "x²"], [b, "x"], [c, ""]]) {
    if (!value) continue;
    const n = Math.abs(value);
    const sign = value < 0 ? "−" : terms.length ? "+" : "";
    const coefficient = n === 1 && symbol ? "" : compact(n);
    terms.push(sign + coefficient + symbol);
  }
  return terms.join("") || "0";
}
