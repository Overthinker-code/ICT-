import { fail } from "./experiment-rules.mjs";
import { compact, intersectionSolver, kindTitle, relation, polynomialValue, probeValues, vertexX } from "../labs/stage-intersections-solver.mjs";
import { intersectionDescription, intersectionReadings } from "../labs/stage-intersections.mjs";

export const intersectionsGuide =
  "一次、二次或常数函数的交点、根数变化、水平线相切，仅传 title、intersections:{left:[a,b,c],right:[d,e,f],parameter?:{name,min,max,value},probe?:观察横坐标}。左右是 y=ax²+bx+c 等。系数可用数或 [常数,一次系数] 表示随参数线性变化，水平线 y=k 写 [0,0,[0,1]]。只给题设，不传交点或判别式。";

const check = (ok, message) => { if (!ok) fail("intersections", message); };
const numeric = (v) => Number.isFinite(v) && Math.abs(v) <= 1e12 && (!v || Math.abs(v) >= 1e-24);
const legal = (obj, keys) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(k => keys.includes(k));
const within = (x, lo, hi) => x >= lo && x <= hi;

function normalize(raw) {
  check(legal(raw, ["left", "right", "parameter", "probe"]),
    "仅接收 left、right、可选 parameter 和观察横坐标 probe，交点由程序求出。");
  const coefficients = (list) => {
    check(Array.isArray(list) && list.length === 3, "按二次项、一次项、常数项给出三个系数，缺项用 0。");
    return list.map(c => {
      if (numeric(c)) return c;
      check(Array.isArray(c) && c.length === 2 && numeric(c[0]) && numeric(c[1]),
        "系数用有限数值或 [常数项, 参数系数]，数值量级为 10⁻²⁴ 至 10¹²。");
      return c[1] ? [...c] : c[0];
    });
  };
  const left = coefficients(raw.left), right = coefficients(raw.right);
  const source = { left, right };
  const varies = [...left, ...right].some(Array.isArray);
  if (varies) {
    const p = raw.parameter;
    check(legal(p, ["name", "min", "max", "value"]), "含变系数时请提供 parameter 参数范围和初值。");
    const { name = "k", min, max, value = (min + max) / 2 } = p;
    check(typeof name === "string" && /^[a-wzA-WZαβγθλμ]$/.test(name), "参数名请用单个字母，避开 x 和 y。");
    check([min, max, value].every(numeric) && max > min && within(value, min, max) &&
      max - min > 64 * Number.EPSILON * Math.max(Math.abs(min), Math.abs(max)),
      "参数范围需可分辨，初值须在最小值与最大值之间。");
    source.parameter = { name, min, max, value };
  } else check(raw.parameter == null, "固定函数不必提供参数，请将变系数写为 [常数项, 参数系数]。");
  if (raw.probe != null) {
    check(numeric(raw.probe), "观察横坐标须为有限数。");
    source.probe = raw.probe;
  }
  return source;
}

function intervals(p, events, solve) {
  if (!p) return [];
  const boundaries = [...new Set([p.min, ...events.map(e => e.k), p.max])];
  return boundaries.slice(1).map((to, i) => {
    const from = boundaries[i], sample = (from + to) / 2;
    check(from < sample && sample < to, "临界参数过近，无法选取中间状态，请改用相对临界值的偏移量。");
    const { kind, count } = solve(sample);
    return { from, to, sample, kind, count, closedLeft: !events.some(e => e.k === from),
      closedRight: !events.some(e => e.k === to) };
  });
}

// Choose one fixed, undistorted coordinate frame for the useful part of the
// parameter sweep. A very distant second root must not collapse the local
// view. Outside points stay in the algebraic result and are marked as such.
function frameFor(source, initial, events, regions, solve) {
  const p = source.parameter;
  const samples = p ? [initial, ...events, solve(p.min), solve(p.max), ...regions.map(s => solve(s.sample))] : [initial];
  const xs = [], ys = [];
  const local = ({ x, y }) => Math.abs(x) <= 1e5 && Math.abs(y) <= 1e5;
  const anchors = initial.points.filter(local);
  if (!anchors.length) anchors.push(...samples.flatMap(s => s.points.filter(local)));
  const add = (x, y) => {
    if (local({ x, y })) { xs.push(x); ys.push(y); }
  };
  for (const sample of samples) {
    for (const point of sample.points) add(point.x, point.y);
    for (const curve of [sample.left, sample.right]) {
      const v = vertexX(curve);
      if (v !== null) add(v, polynomialValue(curve, v));
      if (!curve[0] || !xs.length) add(0, curve[2]);
    }
    const u = vertexX(sample.equation);
    if (u !== null) {
      add(u, polynomialValue(sample.left, u));
      add(u, polynomialValue(sample.right, u));
    }
  }
  const range = (list, key, minimum) => {
    if (!list.length) return [0, minimum];
    // Prefer the initial intersection cluster even when the graph was
    // translated far from zero. The intercept of a horizontal line at x=0
    // should not force an unrelated origin into that view.
    const focus = anchors.length ? anchors.map(a => a[key]) : list;
    const center = focus.reduce((a, b) => Math.abs(a) < Math.abs(b) ? a : b);
    const near = focus.map(v => Math.abs(v - center)).filter(d => d <= 80);
    const radius = Math.max(18, ...near.map(d => d * 1.3));
    const useful = list.filter(v => Math.abs(v - center) <= radius);
    if (Math.abs(center) <= 6) useful.push(0);
    const low = Math.min(...useful), high = Math.max(...useful);
    return [(low + high) / 2, Math.max(minimum, 1.24 * (high - low) + 1.8)];
  };
  const [cx, width] = range(xs, "x", 7), [cy, height] = range(ys, "y", 5.5);
  const sx = Math.max(width, height * 1.92), sy = Math.max(height, width * .44);
  const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2;
  const probeY = y0 + sy * .07;
  return { x0, x1, y0, y1, probeY, railY: p ? y0 - sy * .16 : y0 };
}

function initialProbe(plot, result) {
  const { x0, x1, y0, y1 } = plot;
  const mid = Math.round((x0 + x1) / 2);
  const candidates = [vertexX(result.equation), 0, mid];
  for (let n = 1; n <= 6; n++) candidates.push(mid - n, mid + n);
  let best = (x0 + x1) / 2, score = -Infinity;
  for (const x of candidates) {
    if (x == null || x <= x0 || x >= x1) continue;
    const [u, v] = probeValues(result, x);
    const seen = Number(within(u, y0, y1)) + Number(within(v, y0, y1));
    const value = seen * 10 + (Math.abs(u - v) > .08 * (y1 - y0) ? 3 : 0) +
      Number(Number.isInteger(x)) + Number(x !== 0);
    if (value > score) { best = x; score = value; }
  }
  return best;
}

function draggableLevel(source, plot) {
  const p = source.parameter;
  if (!p) return null;
  const { x0, x1, y0, y1 } = plot;
  for (const side of ["right", "left"]) {
    const [a, b, c] = source[side];
    if (a || b || !Array.isArray(c)) continue;
    const [base, slope] = c;
    if (Math.abs(slope * (p.max - p.min)) < (y1 - y0) * .12) continue;
    if ([p.min, p.max].every(k => within(base + slope * k, y0, y1)))
      return { side, x: .14 * x0 + .86 * x1, base, slope };
  }
  return null;
}

function describe(source) {
  const { solve, events } = intersectionSolver(source);
  const p = source.parameter, initialSummary = solve();
  const regions = intervals(p, events, solve);
  const plot = frameFor(source, initialSummary, events, regions, solve);
  const { x0, x1 } = plot;
  const probe = source.probe ?? initialProbe(plot, initialSummary);
  const level = draggableLevel(source, plot);
  check(within(probe, x0, x1), "观察横坐标超出图中范围，省略 probe 可自动取值。");
  const transition = events.map(e => p.name + relation(e.k, 8, e.approximate) + " 时" + kindTitle[e.kind]);
  const regimes = regions.map(s => (s.closedLeft ? "[" : "(") + compact(s.from, 8) + "," +
    compact(s.to, 8) + (s.closedRight ? "] " : ") ") + kindTitle[s.kind]);
  const law = "两式相减得 Ax²+Bx+C=0。仅 A≠0 时按 Δ=B²−4AC 判别。A=0 时检查 B、C，恒等式有无穷多个解。" +
    (p ? "参数 " + p.name + " 的区间为 " + regimes.join("，") + "。" : "") +
    (transition.length ? transition.join("，") + "。" : "") +
    "临界值用原式确定，图上小数为近似值。曲线同尺度，图外实根仍计入总数。";
  const opening = (p ? p.name + relation(p.value, 6, initialSummary.approximate) + "，" : "") +
    intersectionDescription(initialSummary, plot) +
    (transition.length ? transition.join("，") + "。" : p ? "拖动参数观察两条曲线。" : "拖动横坐标比较两个函数值。");
  return { source, plot, probe, level, events, regions, initialSummary, law, opening };
}

function stopsFor(protocol) {
  const { source, plot, events, initialSummary: initial, regions } = protocol;
  const { parameter: p } = source, { x0, x1 } = plot;
  const stops = [];
  if (p) {
    const { solve } = intersectionSolver(source);
    const add = result => {
      if (stops.length >= 5 || stops.some(t => t.set.k === result.k)) return;
      const title = p.name + relation(result.k, 6, result.approximate) + " · " + kindTitle[result.kind];
      stops.push({ title, set: { k: result.k }, note: intersectionDescription(result, plot) });
    };
    events.forEach(add);
    add(initial);
    // Every open region is represented when possible; do not consume a
    // second preset on the same side of a single tangency.
    const unvisited = regions.filter(r => !stops.some(({ set: { k } }) =>
      (k > r.from || (r.closedLeft && k === r.from)) && (k < r.to || (r.closedRight && k === r.to))));
    const seen = new Set([initial.kind, ...events.map(e => e.kind)]);
    unvisited.sort((a, b) => Number(seen.has(a.kind)) - Number(seen.has(b.kind)));
    for (const r of unvisited) add(solve(r.closedLeft ? r.from : r.closedRight ? r.to : r.sample));
    if (!events.length) { add(solve(p.min)); add(solve(p.max)); }
    stops.sort((a, b) => a.set.k - b.set.k);
  } else {
    const add = (title, x) => {
      if (x == null || !within(x, x0, x1) || stops.length >= 5 || stops.some(s => s.set.probe === x)) return;
      stops.push({ title, set: { probe: x }, note: "当 x=" + compact(x) + " 时比较两个函数值。" });
    };
    initial.points.forEach(({ x }, i) => add(initial.kind === "tangent" ? "切点" : "交点 " + (i ? "B" : "A"), x));
    add("差式对称轴", vertexX(initial.equation));
    add("左侧取值", x0 * .84 + x1 * .16);
    add("右侧取值", x0 * .16 + x1 * .84);
    add("观察起点", protocol.probe);
    stops.sort((a, b) => a.set.probe - b.set.probe);
  }
  return stops;
}

function graph(intersections, unit) {
  const { source: { parameter: p }, plot, probe } = intersections;
  const { x0, x1, y0, y1, railY, probeY } = plot;
  const controls = [{ key: "probe", label: "观察 x", min: x0, max: x1, value: probe, unit }];
  const points = [
    { id: "P", x: "probe", y: probeY, drag: "probe" },
    { id: "BL", x: x0, y: railY }, { id: "TR", x: x1, y: y1 },
    { id: "L", x: "probe", y: "leftY" }, { id: "R", x: "probe", y: "rightY" },
    { id: "A", x: "rootX1", y: "rootY1" }, { id: "B", x: "rootX2", y: "rootY2" },
  ];
  const objects = [
    { type: "point", at: "P", tone: "ink", label: "观察点 P" },
    { type: "guide", from: "BL", to: "TR" },
    { type: "point", at: "L", tone: "jade", show: "leftIn" },
    { type: "point", at: "R", tone: "blue", show: "rightIn" },
    { type: "point", at: "A", tone: "amber", show: "visible1" },
    { type: "point", at: "B", tone: "amber", show: "visible2" },
  ];
  if (p) {
    controls.unshift({ key: "k", label: "参数 " + p.name, unit: "", min: p.min, max: p.max, value: p.value });
    points.unshift({ id: "K", x: "knobX", y: railY, drag: "k" });
    objects.push({ type: "point", at: "K", tone: "jade", label: "参数 " + p.name });
    if (intersections.level) {
      points.push({ id: "H", x: intersections.level.x, y: "levelY", drag: "k" });
      objects.push({ type: "point", at: "H", tone: "blue", label: "水平线" });
    }
  }
  const readings = [["count", "交点个数"], ["delta", "判别式 Δ"], ["x1", "交点 A · x"], ["y1", "交点 A · y"],
    ["x2", "交点 B · x"], ["y2", "交点 B · y"]].map(([key, label], i) =>
    ({ key, label, expr: key, unit: i > 1 ? unit : "" }));
  return { unit, controls, driver: controls[0].key, points, objects, readings, stops: stopsFor(intersections), intersections };
}

export function compileIntersections(raw, unit = "") {
  return graph(describe(normalize(raw)), unit);
}

export function reviseIntersections(old, patch, state) {
  check(legal(patch, ["left", "right", "parameter", "probe"]) && Object.keys(patch).length,
    "请提供改动的函数、参数或观察位置。");
  const next = { ...old.source, ...patch };
  if (old.source.parameter && patch.parameter !== null) {
    const { parameter: p } = old.source;
    check(!Object.hasOwn(patch, "parameter") || legal(patch.parameter, ["min", "max", "name", "value"]),
      "请给出有效的参数对象。");
    next.parameter = { ...p, ...(Number.isFinite(state?.k) && { value: state.k }), ...patch.parameter };
  }
  if (!Object.hasOwn(patch, "parameter") && Array.isArray(next.left) && Array.isArray(next.right) &&
    ![...next.left, ...next.right].some(v => Array.isArray(v) && v[1])) delete next.parameter;
  if (!Object.hasOwn(patch, "probe")) {
    delete next.probe;
    const { plot } = describe(normalize(next));
    const x = state?.probe ?? old.probe;
    if (within(x, plot.x0, plot.x1)) next.probe = x;
  }
  return next;
}

// Reconstruct all displayed features from author input when a scene is
// loaded or edited. A mutated metadata object must not reuse a prior audit.
const audited = new WeakMap();
function verifyProtocol(protocol, input) {
  const fingerprint = JSON.stringify(protocol);
  if (audited.get(protocol) !== fingerprint) {
    const expected = describe(normalize(protocol.source));
    for (const key of Object.keys(expected)) check(JSON.stringify(protocol[key]) === JSON.stringify(expected[key]),
      "交点、临界参数或区间与原函数不符。");
    audited.set(protocol, fingerprint);
  }
  if (!input) return;
  const p = protocol.source.parameter;
  check(input.driver === (p ? "k" : "probe") && input.controls.length === (p ? 2 : 1),
    "函数的参数控件缺失。");
  const { x0, x1 } = protocol.plot;
  const probe = input.controls.find(c => c.key === "probe");
  check(probe && probe.min === x0 && probe.max === x1, "观察横坐标范围不一致。");
  if (p) check(input.controls.some(c => c.key === "k" && c.min === p.min && c.max === p.max),
    "参数范围与题设不一致。");
  check(input.readings.length === 6 && input.readings.every(r => r.unit ===
    (["x1", "y1", "x2", "y2"].includes(r.key) ? input.unit : "")), "坐标与单位不一致。");
}

function near(actual, expected, scale = 0) {
  check(Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= 2e-9 * Math.max(Math.abs(actual), Math.abs(expected), scale),
    "交点代回或根与系数关系不成立。");
}

export function verifyIntersectionsFrame(protocol, shot, input) {
  if (!protocol) return;
  verifyProtocol(protocol, input);
  const { source, plot: { x0, x1, y0, y1, railY, probeY } } = protocol;
  const { vars, measurements: m, points, objects } = shot;
  const p = source.parameter, result = intersectionSolver(source).solve(vars.k);
  const shown = key => objects.some(o => o.type === "point" && o.refs[0] === key);
  const { count, kind, equation: [a, b, c], delta, points: roots } = result;
  const visible = intersectionReadings(protocol, m);
  const reading = (key, value) => {
    if (value == null || Math.abs(value) >= 1e12) check(!Object.hasOwn(visible, key), "不能记录不存在或越界的交点。");
    else near(visible[key], value);
  };
  const finite = (v, min, max) => Number.isFinite(v) && within(v, min, max);
  check(m.count === count && shown("P") && points.P.x === vars.probe && points.P.y === probeY &&
    finite(vars.probe, x0, x1), "交点数量或观察位置与函数不符。");
  if (p) {
    check(finite(vars.k, p.min, p.max) && shown("K") && points.K.y === railY, "参数指示点有误。");
    near(points.K.x, x0 + (vars.k - p.min) * (x1 - x0) / (p.max - p.min), x1 - x0);
  }
  if (protocol.level) {
    const { x, side } = protocol.level;
    check(shown("H") && points.H.x === x && points.H.y === result[side][2], "水平线的拖动点未跟随函数值。");
  }
  reading("delta", delta);
  if (a) {
    near(delta, b * b - 4 * a * c, b * b + Math.abs(4 * a * c));
    check(count === (delta > 0 ? 2 : delta < 0 ? 0 : 1), "实根数应与判别式符号一致。");
  } else check(delta === undefined && count === (b ? 1 : c ? 0 : -1), "一次或常数方程不能使用二次判别式。");

  // Independent geometry: each marker must lie on BOTH curves. For a
  // crossing pair check Vieta's sum and product; at tangency check slope.
  if (count === 2) {
    const [u, v] = roots.map(t => t.x);
    check(u <= v, "交点应按横坐标从小到大排列。");
    near(a * (u + v), -b, Math.abs(a) * (Math.abs(u) + Math.abs(v)));
    near(a * u * v, c);
  }
  if (kind === "tangent") near(2 * a * roots[0].x, -b);
  for (const [i, key] of ["A", "B"].entries()) {
    const t = roots[i];
    reading("x" + (i + 1), t?.x);
    reading("y" + (i + 1), t?.y);
    const inside = !!t && finite(t.x, x0, x1) && finite(t.y, y0, y1);
    check(shown(key) === inside, "图内交点和标记数目不一致。");
    if (!t) continue;
    if (inside) {
      near(points[key].x, t.x);
      near(points[key].y, t.y);
    }
    for (const [u, v, w] of [result.left, result.right]) {
      const z = t.x;
      near(u * z * z + v * z + w, t.y, Math.abs(u * z * z) + Math.abs(v * z) + Math.abs(w));
    }
  }
  for (const [i, y] of probeValues(result, vars.probe).entries()) {
    const key = i === 0 ? "L" : "R";
    const included = finite(y, y0, y1);
    check(shown(key) === included, "观察点须跟随可见曲线。");
    if (included) {
      near(points[key].x, vars.probe);
      near(points[key].y, y);
    }
  }
}
