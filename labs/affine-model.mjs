import { linearChain } from "./affine-chain.mjs";
// A first-degree family is represented by its coefficients, not executable
// expressions. [a,b] denotes a + b*u. The same coordinate u drives all rows.
const need = (test, message) => {
  if (!test) throw RangeError(message);
};
const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
const item = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => keys.includes(key));
const caption = (x) =>
  typeof x === "string" &&
  x.trim().length > 0 &&
  x.length <= 16 &&
  !/[\x00-\x1f<>$\u202a-\u202e\u2066-\u2069]/.test(x);
const metric = (label, unit = "") => ({ label, unit });
function coefficient(x) {
  if (finite(x)) return [x, 0];
  need(
    Array.isArray(x) && x.length === 2 && x.every(finite),
    "斜率 m、截距 b 请用常数或 [常数项,参数系数]。",
  );
  return x;
}
export const afNumber = (x) => Number(x.toPrecision(6)).toString().replace("-", "−");
const cancel = (a, b) => (Math.abs(a - b) <= 32 * Number.EPSILON * (Math.abs(a) + Math.abs(b)) ? 0 : a - b);
const at = ([a, b], u) => cancel(a, -b * u);
const axisSign = (x, y) => (!x || !y ? 0 : y > 0 ? (x > 0 ? 1 : 2) : x < 0 ? 3 : 4);
const signs = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];
// On x>0 or x<0, the attainable y coordinates form a half-line.
export const lineVisits = (m, b) =>
  signs.flatMap(([sx, sy], i) => (b * sy > 0 || m * sx * sy > 0 ? [i + 1] : []));
function zeroes(a, b, c) {
  if (!a) return b ? [-c / b] : [];
  const disc = cancel(b * b, 4 * a * c);
  if (disc < 0) return [];
  if (!disc) return [-b / (2 * a)];
  const q = -0.5 * (b + (b >= 0 ? 1 : -1) * Math.sqrt(disc));
  return [q / a, c / q];
}
const condition = (x) => x !== undefined && Number.isInteger(x) && x >= 1 && x <= 4;
function events(lines, { min, max }, map) {
  const critical = [min, max];
  if (map) {
    const [{ m, b }] = lines;
    if (m[0]) critical.push(-b[0] / m[0]);
  } else {
    const [p, q] = lines;
    for (const { m, b } of lines) for (const [a, k] of [m, b]) if (k) critical.push(-a / k);
    if (q) {
      for (const key of ["b", "m"]) {
        const [b0, b1] = p[key],
          [c0, c1] = q[key];
        if (b1 !== c1) critical.push((c0 - b0) / (b1 - c1));
      }
      const {
          m: [a, b],
          b: [c, d],
        } = p,
        {
          m: [e, f],
          b: [g, h],
        } = q;
      // y of the intersection changes sign at m1*b2 - m2*b1 = 0.
      critical.push(...zeroes(b * h - f * d, a * h + b * g - e * d - f * c, a * g - e * c));
    }
  }
  if (min < 0 && max > 0) critical.push(0);
  return critical
    .filter((v) => v >= min && v <= max)
    .sort((a, b) => a - b)
    .filter((v, i, vs) => !i || cancel(v, vs[i - 1]) !== 0);
}
export function affineModel(source) {
  if (source && Object.hasOwn(source, "pipeline")) return linearChain(source);
  need(
    item(source, ["lines", "parameter", "axes", "quadrant", "domain", "inverse", "at", "wedge", "triangle"]),
    "请只传直线、坐标轴、参数和观察位置。",
  );
  const { lines: raw, parameter, domain, inverse, axes = ["x", "y"], quadrant, at: stops = [] } = source;
  need(Array.isArray(raw) && raw.length >= 1 && raw.length <= 2, "一次考察一条或两条直线。");
  need(Array.isArray(axes) && axes.length === 2 && axes.every(caption), "横轴、纵轴各用一个简短的名称。");
  need(quadrant === undefined || condition(quadrant), "目标象限用 1 至 4。");
  const map = domain !== undefined;
  need(
    inverse === undefined || (typeof inverse === "boolean" && (!inverse || map)),
    "反射对照需要一条有闭区间定义域的直线。",
  );
  const lines = raw.map((line, i) => {
    need(
      item(line, ["name", "m", "b"]) && (line.name === undefined || caption(line.name)),
      "每条线只需简短名称、斜率 m 和截距 b。",
    );
    return { name: line.name ?? (i ? "直线 B" : "直线 A"), m: coefficient(line.m), b: coefficient(line.b) };
  });
  const varied = lines.some((l) => l.m[1] || l.b[1]);
  let control;
  if (map) {
    need(
      !parameter &&
        !varied &&
        lines.length === 1 &&
        Array.isArray(domain) &&
        domain.length === 2 &&
        domain.every(finite),
      "定域映射只传单条固定直线和自变量的闭区间 domain，不另传 parameter。",
    );
    control = { label: axes[0], min: domain[0], max: domain[1], value: (domain[0] + domain[1]) / 2 };
  } else {
    need(
      varied &&
        item(parameter, ["label", "min", "max", "value", "unit"]) &&
        caption(parameter.label) &&
        (!parameter.unit || caption(parameter.unit)),
      "参数直线需有可变系数和 parameter（label、min、max、value）。",
    );
    control = { ...parameter };
  }
  const { min, max, value } = control;
  need(
    [min, max, value].every(finite) && max - min >= 1e-7 && min <= value && value <= max,
    "参数范围须递增并含初始值。",
  );
  need(
    Array.isArray(stops) && stops.length <= 6 && stops.every((n) => finite(n) && min <= n && n <= max),
    "观察位置 at 最多六个，都应在范围内。",
  );
  // With a fixed vertical wedge the plotted ordinate is the gross price.
  // The net price is read from the unshifted supply line at the SAME quantity.
  const wedge = source.wedge === true;
  need(source.wedge === undefined || typeof source.wedge === "boolean", "wedge 应为布尔值。");
  let baseline;
  if (wedge) {
    const [d, s] = lines;
    need(
      !map &&
        s &&
        d.m[0] <= 0 &&
        s.m[0] >= 0 &&
        s.m[0] > d.m[0] &&
        !d.m[1] &&
        !d.b[1] &&
        !s.m[1] &&
        s.b[1] === 1,
      "从量价差的横轴是数量 Q，第一条为买方逆需求，第二条为逆供给加每单位价差，截距写成 [原截距,1]。",
    );
    const available = cancel(d.b[0], s.b[0]);
    need(
      available > 0 && cancel(max, available) <= 0,
      "价差上限不能高于两截距之差，超过后不存在非负数量的内部交点。",
    );
    const x = available / (s.m[0] - d.m[0]);
    baseline = { x, y: d.m[0] * x + d.b[0], m: s.m[0], b: s.b[0] };
    need(
      Object.values(baseline).every(Number.isFinite) && cancel(s.m[0], d.m[0]) !== 0,
      "无价差的均衡点超出数值范围。",
    );
    d.name = "买方愿付价";
    s.name = "供给价加单位价差";
  }
  const triangle = source.triangle === true;
  need(source.triangle === undefined || typeof source.triangle === "boolean", "坐标轴截距三角形应为布尔值。");
  need(
    !triangle || (!map && lines.length === 1 && lines[0].m.some(Boolean)),
    "截距三角形须与两个坐标轴都有唯一交点。",
  );
  const levels = events(lines, control, map);
  if (triangle) {
    const { m, b } = lines[0];
    const m0 = at(m, value),
      b0 = at(b, value);
    // Find all parameters giving the initial area. The two signs in
    // b² = ±2Sm cover both signs of the slope without losing vertices.
    if (m0)
      for (const sign of [-1, 1]) {
        const k = (sign * b0 * b0) / Math.abs(m0);
        for (const root of zeroes(b[1] ** 2, 2 * b[0] * b[1] - k * m[1], b[0] ** 2 - k * m[0])) {
          if (
            root >= min &&
            root <= max &&
            at(m, root) &&
            !levels.concat(value).some((n) => cancel(root, n) === 0)
          )
            levels.push(root);
        }
      }
    levels.sort((a, b) => a - b);
  }
  if (wedge && min < 0 && max > 0 && !levels.includes(0)) {
    levels.push(0);
    levels.sort((a, b) => a - b);
  }
  const pair = lines.length === 2;
  const quantities = wedge
    ? {
        x: metric("成交量 Q"),
        y: metric("买方实付", control.unit),
        net: metric("卖方实收", control.unit),
        buyerChange: metric("买方价变动", control.unit),
        sellerChange: metric("卖方价变动", control.unit),
      }
    : map
      ? { x: metric(axes[0]), y: metric(axes[1]) }
      : pair
        ? { x: metric("交点 · " + axes[0]), y: metric("交点 · " + axes[1]), det: metric("斜率差") }
        : { m: metric("斜率"), b: metric("纵截距"), root: metric("横截距") };
  if (triangle) quantities.area = metric("截距三角形面积");
  function frame({ u }) {
    need(finite(u) && u >= min && u <= max, "参数不在允许范围内。");
    const series = lines.map((l) => ({ name: l.name, m: at(l.m, u), b: at(l.b, u) }));
    const [p, q] = series;
    let mode,
      read,
      quadrants = [];
    if (map) {
      read = { x: u, y: cancel(p.m * u, -p.b) };
      mode = "point";
      const k = axisSign(read.x, read.y);
      if (k) quadrants.push(k);
    } else if (pair) {
      const det = cancel(p.m, q.m),
        gap = cancel(q.b, p.b);
      if (!det) {
        mode = gap ? "parallel" : "coincident";
        read = { det };
      } else {
        const x = gap / det,
          y = cancel(p.m * q.b, q.m * p.b) / det;
        read = wedge ? { x, y } : { x, y, det };
        if (wedge) {
          const net = cancel(y, u);
          Object.assign(read, {
            net,
            buyerChange: cancel(y, baseline.y),
            sellerChange: cancel(net, baseline.y),
          });
        }
        mode = "intersection";
        const k = axisSign(x, y);
        if (k) quadrants.push(k);
      }
    } else {
      mode = "line";
      read = { m: p.m, b: p.b, ...(p.m ? { root: -p.b / p.m } : {}) };
      if (triangle && p.m) read.area = Math.abs(read.root * p.b) / 2;
      quadrants = lineVisits(p.m, p.b);
    }
    need(Object.values(read).every(Number.isFinite), "交点超出可表示的数值范围。");
    return { u, series, mode, quadrants, read };
  }
  const levelsAndPoints = [...new Set([...levels, ...stops, value])].sort((a, b) => a - b);
  const references = levelsAndPoints.flatMap((x, i) => (i ? [(x + levelsAndPoints[i - 1]) / 2, x] : [x]));
  return {
    lines,
    axes: wedge ? ["成交量 Q", "单位价格" + (control.unit ? " / " + control.unit : "")] : axes,
    wedge,
    triangle,
    baseline,
    quadrant,
    control: { key: "u", ...control, step: (max - min) / 400 },
    quantities,
    map,
    pair,
    frame,
    levels,
    initial: frame({ u: value }),
    references,
    stops,
    inverse: !!inverse,
  };
}
