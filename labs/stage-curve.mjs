import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const seedCount = 32,
  nodeLimit = 1537;
const finite = (v) => Number.isFinite(v) && Math.abs(v) <= 1e9;
const identifiers = (source) =>
  String(source).match(/(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|[A-Za-z][A-Za-z0-9_]*/g) ?? [];

// Interpolate in parameter order. Distance to the chord alone misses jumps
// along the chord, e.g. a step on a vertical line. The off-centre probe avoids
// accepting a sine that happens to vanish at every dyadic sample.
function tessellate(point, { min, max }, fill, graph) {
  const grid = Array.from({ length: seedCount + 1 }, (_, i) =>
    i === seedCount ? max : min + ((max - min) * i) / seedCount,
  );
  const seeds = grid.map(point);
  const direction = Math.sign(seeds.at(-1).x - seeds[0].x);
  const ordered = (a, b) => (b.x - a.x) * direction > 0;
  const folded = () => {
    throw Error("使用 baseY 填色时，曲线横坐标必须严格单调；折返轮廓请分段或取消填色。");
  };
  if (fill && !direction) folded();
  const span = (key) => {
    const vs = seeds.map((p) => p[key]);
    return Math.max(...vs) - Math.min(...vs);
  };
  const tolerance = Math.max(span("x"), span("y"), 1e-9) / 2048;
  // A graph can be much wider than it is tall. Bound vertical error in
  // ordinate space too, so a moving corner survives axis magnification.
  const ordinateTolerance = graph ? Math.max(tolerance / 1e5, span("y") / 2048) : tolerance;
  const nodes = [seeds[0]];
  function segment(lo, hi, a, b, depth) {
    const middle = lo + (hi - lo) / 2;
    const mid = point(middle);
    const inaccurate = (p, f) =>
      Math.abs(p.x - (a.x + f * (b.x - a.x))) > tolerance ||
      Math.abs(p.y - (a.y + f * (b.y - a.y))) > ordinateTolerance;
    if (nodes.length >= nodeLimit) throw Error("曲线变化过快，请缩小参数范围或分段绘制。");
    const f = 0.3819660112501051;
    const refine = inaccurate(mid, 0.5);
    const probe = fill || !refine ? point(lo + f * (hi - lo)) : null;
    if (fill && !(ordered(a, probe) && ordered(probe, mid) && ordered(mid, b))) folded();
    if (!refine && !inaccurate(probe, f)) {
      nodes.push(b);
      return;
    }
    if (depth >= 22 || middle === lo || middle === hi)
      throw Error("曲线可能间断，请拆分为连续且有定义的区间。");
    segment(lo, middle, a, mid, depth + 1);
    segment(middle, hi, mid, b, depth + 1);
  }
  for (let i = 0; i < seedCount; i++) segment(grid[i], grid[i + 1], seeds[i], seeds[i + 1], 0);
  return Object.freeze(nodes);
}

function coordinates(item, { names, math, limit, globals }) {
  const { param } = item;
  const operands = [];
  const local = scalarCompiler(
    { ...names, [param]: true },
    limit,
    (op, tokens) => (tokens.includes(param) ? operands : globals).push([op, tokens]),
    math,
  );
  const x = local(item.x),
    y = local(item.y);
  const symbols = new Set([item.x, item.y].flatMap(identifiers));
  if (!symbols.has(param)) throw Error((item.type === "contour" ? "轮廓" : "曲线") + "坐标 x 或 y 需要引用局部变量 " + param + "。");
  const keys = [...symbols].filter((key) => Object.hasOwn(names, key));
  return { x, y, keys, operands };
}

export function compileCurve(item, context) {
  const { param } = item;
  const { compile, names } = context;
  const lower = compile(item.min),
    upper = compile(item.max);
  const { x, y, keys, operands } = coordinates(item, context);
  function range(vars) {
    const min = lower(vars),
      max = upper(vars);
    if (!finite(min) || !finite(max) || min > max || (min === max && (fixed || item.baseY != null)))
      throw Error("曲线需要有限的参数范围，满足 -10⁹ ≤ min < max ≤ 10⁹。");
    return { min, max };
  }
  // A single immutable entry saves rebuilding a static curve while dragging
  // an independent point, without retaining any history of slider positions.
  let previous, path;
  function sample(vars) {
    const bounds = range(vars);
    const signature = [bounds.min, bounds.max, ...keys.map((key) => vars[key])];
    if (previous && signature.every((v, i) => Object.is(v, previous[i]))) return path;
    const state = Object.create(vars);
    const evaluate = (value) => {
        state[param] = value;
        const p = { x: x(state), y: y(state) };
        if (!finite(p.x) || !finite(p.y))
          throw Error("曲线坐标未定义或越界，请检查 " + param + "=" + value + " 附近的定义域。");
        return Object.freeze(p);
    };
    // A moving arc can legitimately collapse to its start at the first
    // instant. Still evaluate the point to expose domain errors.
    path = bounds.min === bounds.max
      ? Object.freeze([evaluate(bounds.min)])
      : tessellate(evaluate, bounds, item.baseY != null, item.x === param);
    previous = signature;
    return path;
  }
  const fixed = ![item.min, item.max].flatMap(identifiers).some((key) => Object.hasOwn(names, key));
  // The server can additionally check polynomial turning points between
  // sampling nodes. A plain independent variable needs no extra work.
  const abscissa =
    item.baseY != null && item.x !== param
      ? {
          expression: item.x,
          keys: identifiers(item.x).filter((key) => Object.hasOwn(names, key)),
          at: (vars, value) => x(Object.assign(Object.create(vars), { [param]: value })),
        }
      : null;
  const ordinate = (vars, value) => y(Object.assign(Object.create(vars), { [param]: value }));
  return { param, operands, range, sample, fixed, abscissa, ordinate };
}

// A contour samples ONLY its integer indices. A fractional index is neither
// a point on the outline nor part of its expression domain. Use the actual
// chords for topology and measurements, including the closing edge.
function contourArea(nodes) {
  const n = nodes.length, first = nodes[0];
  const cross = (a,b,p) => (b.x-a.x)*(p.y-a.y) - (b.y-a.y)*(p.x-a.x);
  const span = nodes.reduce((m,p) => Math.max(m, Math.abs(p.x-first.x), Math.abs(p.y-first.y)), 0);
  const eps = span * 64 * Number.EPSILON, tol = span * eps;
  const side = d => d > tol ? 1 : d < -tol ? -1 : 0;
  let twice = 0;
  for (let i = 0; i < n; i++) {
    const a = nodes[i], b = nodes[(i+1)%n], next = nodes[(i+2)%n];
    if (Math.hypot(b.x-a.x,b.y-a.y) <= eps)
      throw Error("轮廓第 " + i + " 号顶点与下一点重合，无需重复首点。");
    if (!side(cross(a,b,next)) && (b.x-a.x)*(next.x-b.x) + (b.y-a.y)*(next.y-b.y) < 0)
      throw Error("轮廓相邻边反向重叠，请检查第 " + ((i+1)%n) + " 号顶点。");
    twice += cross(first,a,b);
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n-1) continue;
      const c = nodes[j], d = nodes[(j+1)%n];
      if (Math.max(a.x,b.x)+eps < Math.min(c.x,d.x) || Math.max(c.x,d.x)+eps < Math.min(a.x,b.x) ||
          Math.max(a.y,b.y)+eps < Math.min(c.y,d.y) || Math.max(c.y,d.y)+eps < Math.min(a.y,b.y)) continue;
      if (side(cross(a,b,c))*side(cross(a,b,d)) <= 0 && side(cross(c,d,a))*side(cross(c,d,b)) <= 0)
        throw Error("轮廓自交或相触，请检查从 " + i + " 和 " + j + " 号顶点出发的边。");
    }
  }
  if (!(Math.abs(twice) > n * tol)) throw Error("轮廓面积退化，请检查尺寸与顶点顺序。");
  return Math.abs(twice)/2;
}

export function compileContour(item, context) {
  const count = context.compile(item.count);
  const { x, y, keys } = coordinates(item, context);
  let previous, path;
  return vars => {
    const n = count(vars);
    if (!Number.isInteger(n) || n < 3 || n > 128)
      throw Error("轮廓 count 必须为 3–128 的整数，控制顶点数请用离散刻度。");
    const signature = [n, ...keys.map(key => vars[key])];
    if (previous && signature.every((v,i) => Object.is(v,previous[i]))) return path;
    const state = Object.create(vars);
    const nodes = Array.from({ length: n }, (_,i) => {
      state[item.param] = i;
      const p = { x: x(state), y: y(state) };
      if (!finite(p.x) || !finite(p.y))
        throw Error("轮廓坐标未定义或越界，请检查 " + item.param + "=" + i + "。");
      return Object.freeze(p);
    });
    path = Object.freeze({ nodes: Object.freeze(nodes), area: contourArea(nodes) });
    previous = signature;
    return path;
  };
}

// Split the displayed polyline, not a second approximation of the function.
// Adjacent lobes share the same intercept. A flat stretch on the baseline
// contributes no fill, and decreasing x works in the original sample order.
export function curveBands(nodes, baseY) {
  const bands = [];
  let current;
  function add(a, b, side) {
    if (!current || current.side !== side || a.y === baseY) {
      current = { side, nodes: [a] };
      bands.push(current);
    }
    current.nodes.push(b);
  }
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1],
      b = nodes[i];
    const from = Math.sign(a.y - baseY),
      to = Math.sign(b.y - baseY);
    if (from * to < 0) {
      const f = (baseY - a.y) / (b.y - a.y);
      const cross = { x: a.x + (b.x - a.x) * f, y: baseY };
      add(a, cross, from);
      add(cross, b, to);
    } else if (from || to) add(a, b, from || to);
  }
  return bands;
}
