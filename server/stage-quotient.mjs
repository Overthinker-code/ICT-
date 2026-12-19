import { fail, same } from "./experiment-rules.mjs";
import { polynomial, qtext as fmt, quotientStatus } from "../labs/stage-quotient-model.mjs";
export const quotientGuide =
  "二次或一次多项式除以一次多项式，约分、定义域、缺失点、渐近线与截距用 quotient:{numerator:[a,b,c],denominator:[d,e],probe?:探针初始x}。分子是原式 ax²+bx+c，分母是原式 dx+e，缺项填零，保留原式所有因子。";
function check(pass, message) {
  if (!pass) fail("quotient", message);
}
const valid = (v) =>
  Number.isFinite(v) && Math.abs(v) <= 1000 && Number.isInteger(Number((v * 1000).toPrecision(14)));
const coefficients = (row, n) => Array.isArray(row) && row.length === n && Array.from(row).every(valid);
// Scale decimal inputs before testing divisibility. Almost-zero residuals
// are not holes, and a zero of the cancelled factor can never be a root.
function rational(n, d) {
  if (d < 0n) return rational(-n, -d);
  const decimal = Number(n) / Number(d);
  if (String(Number(decimal.toPrecision(7))) === String(decimal)) return fmt(decimal);
  let u = n < 0n ? -n : n,
    v = d;
  while (v) [u, v] = [v, u % v];
  return (String(n / u) + "/" + d / u).replace("-", "−");
}
function describe(raw) {
  check(
    raw &&
      typeof raw === "object" &&
      Object.keys(raw).every((k) => ["numerator", "denominator", "probe"].includes(k)) &&
      coefficients(raw.numerator, 3) &&
      coefficients(raw.denominator, 2) &&
      raw.denominator[0] !== 0,
    "请按降幂顺序填写三个分子系数和两个分母系数，缺项填零。分母须为一次式，系数最多三位小数且绝对值不超过 1000。",
  );
  const [a, b, c, d, e] = [...raw.numerator, ...raw.denominator].map((x) => BigInt(Math.round(1000 * x)));
  const scaled = a * e * e - b * d * e + c * d * d,
    cancelled = scaled === 0n;
  const k = b * d - a * e;
  const ratio = (u, v) => Number(u) / Number(v) || 0;
  const m = ratio(a, d),
    intercept = ratio(k, d * d),
    excluded = ratio(-e, d);
  const roots = [];
  if (cancelled) {
    if (a && b * d !== 2n * a * e) roots.push(ratio(-k, a * d));
  } else if (a) {
    const disc = b * b - 4n * a * c;
    if (disc === 0n) roots.push(ratio(-b, 2n * a));
    if (disc > 0n) {
      const q = -0.5 * (Number(b) + (b < 0n ? -1 : 1) * Math.sqrt(Number(disc)));
      roots.push(q / Number(a), Number(c) / q || 0);
      roots.sort((x, y) => x - y);
    }
  } else if (b) roots.push(ratio(-c, b));
  check(!roots.some((x) => x === excluded), "分母零点与截距过于接近，请先调整量纲。");
  const limit = cancelled ? ratio(b * d - 2n * a * e, d * d) : null;
  const display = {
    excluded: rational(-e, d),
    limit: cancelled ? rational(b * d - 2n * a * e, d * d) : null,
    intercept: e ? rational(c, e) : null,
    line: polynomial([m, intercept], [rational(a, d), rational(k, d * d)]),
  };
  return {
    source: raw,
    display,
    m,
    b: intercept,
    excluded,
    residue: ratio(scaled, d * d * d),
    cancelled,
    limit,
    roots,
    allZero: !a && !b && !c,
    yIntercept: e ? ratio(c, e) : null,
  };
}
function windowOf(values, minWidth) {
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.25, (minWidth - hi + lo) * 0.5);
  return [lo - pad, hi + pad];
}
export function compileQuotient(raw) {
  const p = describe(raw),
    { excluded: h, cancelled, m, b, limit, roots, residue } = p;
  const focus = raw.probe ?? h;
  check(Number.isFinite(focus) && Math.abs(focus) < 1e4, "请使用适合观察的初始横坐标。");
  const [x0, x1] = windowOf([0, h, ...roots, focus], 6);
  const offset = Math.min(1, (x1 - x0) / 10);
  const [y0, y1] = windowOf(
    [
      0,
      p.yIntercept ?? 0,
      m * x0 + b,
      m * x1 + b,
      m * (h - offset) + b - residue / offset,
      m * (h + offset) + b + residue / offset,
    ],
    4,
  );
  check(
    Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y1), Math.abs(y0)) <= 1e4 &&
      Math.max(Math.abs(x0 - h), Math.abs(x1 - h)) * Math.abs(raw.denominator[0]) <= 1e6,
    "读数跨度过大，请先缩放变量。",
  );
  Object.assign(p, { x0, x1, y0, y1 });
  const stops = [];
  function stop(x, title) {
    if (!stops.some((s) => s.set.probe === x))
      stops.push({ set: { probe: x }, title, note: quotientStatus(p, x) });
  }
  stop(h, cancelled ? "缺失点" : "分母为零");
  if (p.yIntercept != null) stop(0, "纵轴截点");
  roots.forEach((x, i) => stop(x, roots.length > 1 ? (i ? "右零点" : "左零点") : "横轴截点"));
  if (!cancelled || stops.length === 1) {
    stop(h - offset, "从左观察");
    stop(h + offset, "从右观察");
  }
  p.law = cancelled
    ? "在原定义域内，函数化为 y = " +
      p.display.line +
      "。空心点 (" +
      p.display.excluded +
      ", " +
      p.display.limit +
      ") 不属于图像。"
    : "x = " + p.display.excluded + " 是竖直渐近线。远处图像趋近直线 y = " + p.display.line + "。";
  return {
    quotient: p,
    driver: "probe",
    controls: [{ key: "probe", label: "探针 x", min: x0, max: x1, value: focus }],
    points: [
      { id: "Trace", x: "(probe-(" + x0 + "))*" + 8 / (x1 - x0), y: 0 },
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 5 },
    ],
    objects: [
      { type: "point", at: "Trace" },
      { type: "guide", from: "A", to: "B" },
    ],
    readings: [
      { key: "x", label: "横坐标", expr: "probe" },
      { key: "den", label: "原分母", expr: "divisor" },
      { key: "defined", label: "定义域内", expr: "inDomain" },
      { key: "bounded", label: "量程内", expr: "representable" },
      { key: "fx", label: "函数值", expr: "divided" },
    ],
    stops: stops.slice(0, 5),
  };
}
export function verifyQuotient(p, shot) {
  const r = shot.measurements,
    x = shot.vars.probe;
  const {
    numerator: [a, b, c],
    denominator: [d, e],
  } = p.source;
  const y = x * d + e,
    n = (a * x + b) * x + c,
    scale = Math.max(1, Math.abs(a * x * x), Math.abs(b * x), Math.abs(c));
  same("分母根", p.excluded * d + e, 0, Math.max(1, Math.abs(e)));
  same("横坐标", r.x, x);
  same("未消去的分母", r.den, y, Math.max(1, Math.abs(e)));
  same("定义域", r.defined, Number(x !== p.excluded));
  if (!r.defined) {
    same("无定义时量程", r.bounded, 0);
    if (p.cancelled) same("可去间断点处极限", p.limit * d, 2 * a * x + b, scale);
  } else if (r.bounded) {
    same("乘回原分母", r.fx * y, n, Math.max(scale, Math.abs(e * r.fx)));
  } else check(Math.abs(n) >= Math.abs(y) * 999999.99, "有限值被误报为超量程。");
  for (const t of p.roots) {
    check(t !== p.excluded, "误把定义域缺失点当成交点。");
    same(
      "零点代入原式",
      (a * t + b) * t + c,
      0,
      Math.max(1, Math.abs(a * t * t), Math.abs(b * t), Math.abs(c)),
    );
  }
  if (e) same("纵轴截距", p.yIntercept * e, c);
}
