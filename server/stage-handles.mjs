import { stageCompiler } from "../labs/stage-model.mjs";

const tau = Math.PI * 2;
const periods = new Map([
  ["°", 360],
  ["度", 360],
  ["deg", 360],
  ["rad", tau],
  ["弧度", tau],
  ["圈", 1],
  ["转", 1],
]);
const norm = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A fixed-length member with a fixed pivot supplies the inverse map from
// the student's pointer to the input angle. A rocker, sliding pivot, or
// periodic input with a different gear ratio must not inherit this map.
function attachRotation(input, model) {
  const c = model.driver;
  const period = periods.get(c.unit);
  if (!input.linkage?.edges?.length || !period || c.discrete || c.max - c.min > period * 24) return;
  const seed = model.frame();
  const frames = [0, 0.057, 0.13, 0.249, 0.333, 0.417, 0.52, 0.623, 0.75, 0.863, 0.94, 1].map((t) => {
    const value = c.min + t * (c.max - c.min);
    return { value, points: model.frame({ [c.key]: value }).points };
  });
  const handles = [];
  const candidates = new Map(input.points.map((p) => [p.id, p]));
  for (const edge of input.linkage.edges) {
    for (const [center, id] of [
      [edge.from, edge.to],
      [edge.to, edge.from],
    ]) {
      const handle = candidates.get(id);
      if (!handle || handle.dragY || handles.some((h) => h.id === id)) continue;
      const origin = seed.points[center],
        start = seed.points[id],
        r = norm(origin, start);
      if (!(r > 1e-8)) continue;
      const x = start.x - origin.x,
        y = start.y - origin.y;
      for (const direction of [1, -1]) {
        const rate = (direction * tau) / period;
        const matches = frames.every(({ value, points }) => {
          const theta = rate * (value - model.defaults[c.key]),
            cs = Math.cos(theta),
            sn = Math.sin(theta);
          const at = { x: origin.x + x * cs - y * sn, y: origin.y + x * sn + y * cs };
          return norm(origin, points[center]) <= r * 1e-8 && norm(at, points[id]) <= r * 1e-8;
        });
        if (!matches) continue;
        handle.drag = c.key;
        handles.push({ id, center, rate });
        break;
      }
    }
  }
  if (handles.length) input.rotaryHandles = handles;
}
const literal = (p) => [p?.x, p?.y].every(Number.isFinite);
const matches = (a, b) => norm(a, b) < 1e-9;

// A discrete route can encode the same motion twice: successive arrows
// and a separate piecewise formula for the moving marker. Use the arrows
// as independent witnesses only for an unambiguous, fully observed chain.
function bindSteps(input, model) {
  const c = model.driver,
    n = (c.max - c.min) / c.step;
  if (!c.discrete || !Number.isInteger(n) || n < 2 || n > 8) return model;
  const arrows = input.objects.filter((o) => o.type === "arrow"),
    balls = input.objects.filter((o) => o.type === "ball");
  if (arrows.length !== n || balls.length !== 1 || !arrows.every((o) => o.show != null)) return model;
  const points = new Map(input.points.map((p) => [p.id, p]));
  const moving = points.get(balls[0].at);
  if (!moving || moving.center || moving.between || moving.drag || moving.meet) return model;
  const frames = Array.from({ length: n + 1 }, (_, i) => model.frame({ [c.key]: c.min + i * c.step }));
  const path = [],
    seen = new Set();
  for (const [i, frame] of frames.entries()) {
    const edges = frame.objects.filter((o) => o.type === "arrow");
    if (edges.length !== i || !frame.objects.some((o) => o.type === "ball")) return model;
    const added = edges.filter((o) => !seen.has(o.index));
    if (!i) continue;
    if (added.length !== 1) return model;
    const [a, b] = added[0].refs;
    if (a === b || !literal(points.get(a)) || !literal(points.get(b))) return model;
    if (i === 1) path.push(a);
    if (path.at(-1) !== a) return model;
    path.push(b);
    seen.add(added[0].index);
  }
  const coords = path.map((id) => points.get(id));
  const aligned = (s, i) => matches(s.points[moving.id], coords[i]);
  if (!aligned(frames[0], 0) || !aligned(frames[n], n) || frames.every(aligned)) return model;

  // Rewrite just the disagreeing coordinate, retaining its symbol so that
  // every readout depending on the same value follows the repaired point.
  const repairs = [];
  for (const axis of ["x", "y"]) {
    if (frames.every((s, i) => Math.abs(s.points[moving.id][axis] - coords[i][axis]) < 1e-9)) continue;
    const decl = input.values.find((v) => v.key === moving[axis]);
    if (!decl || !/\bselect\s*\(/.test(decl.expr))
      throw Error("逐步出现的箭头与当前点坐标不一致，请按每一步到达的节点更新坐标与读数。");
    let expr = String(coords[n][axis]);
    for (let j = n - 1; j >= 0; j--)
      expr =
        "select(" + c.key + "<" + (c.min + (j + 0.5) * c.step) + "," + coords[j][axis] + "," + expr + ")";
    repairs.push([decl, expr]);
  }
  for (const [decl, expr] of repairs) decl.expr = expr;
  const solved = stageCompiler(input);
  for (let i = 0; i <= n; i++) {
    const result = solved.frame({ [c.key]: c.min + i * c.step });
    if (!aligned(result, i) || result.objects.filter((o) => o.type === "arrow").length !== i)
      throw Error("动态点没有沿标注方向逐步抵达各节点。");
  }
  return solved;
}
export function bindHandles(input, model) {
  if (model.controls.length !== 1) return model;
  if (model.driver.discrete) return bindSteps(input, model);
  attachRotation(input, model);
  return model;
}
