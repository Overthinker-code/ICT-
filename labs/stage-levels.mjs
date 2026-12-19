// Slice an explicitly piecewise-linear graph. An omitted value at a jump
// remains absent. Horizontal intervals have infinitely many preimages.
const near = (a, b) => Math.abs(a - b) <= 8 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
export function nodesOf({ paths, isolated }) {
  const map = new Map();
  function put(x, y, closed) {
    const key = x + "," + y;
    if (!map.has(key) || closed) map.set(key, { x, y, closed });
  }
  for (const { vertices, include } of paths) {
    vertices.forEach(([x, y], i) =>
      put(x, y, i === 0 ? include[0] : i === vertices.length - 1 ? include[1] : true),
    );
  }
  for (const [x, y] of isolated) put(x, y, true);
  return [...map.values()];
}

export function sliceGraph({ nodes, edges }, y, x) {
  // Distinct open segments have disjoint domains. Do not deduplicate
  // rounded roots when their separation is below one x-coordinate ULP.
  const roots = [],
    intervals = [];
  let probe = null;
  for (const v of nodes) {
    if (!v.closed) continue;
    if (v.y === y) roots.push(v.x);
    if (v.x === x) probe = v.y;
  }
  for (const [x0, y0, x1, y1] of edges) {
    if (x > x0 && x < x1) probe = y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
    // Endpoints, shared corners and singletons are counted above, exactly once.
    if (y0 === y && y === y1) intervals.push([x0, x1]);
    else if (y > Math.min(y0, y1) && y < Math.max(y0, y1))
      roots.push(x0 + (x1 - x0) * ((y - y0) / (y1 - y0)));
  }
  const hits = roots.sort((a, b) => a - b);
  return { hits, intervals, probe, count: intervals.length ? -1 : hits.length };
}
export const levelKeys = ["nRoots", "isDefined", "probeValue"];
export function levelTerms(p, { height, abscissa }) {
  const s = sliceGraph(p, height, abscissa);
  return { nRoots: s.count, isDefined: Number(s.probe !== null), probeValue: s.probe ?? 0 };
}
export function levelReadings(m) {
  const { fvalue, ...rest } = m;
  return rest.defined ? m : rest;
}
export function graphPosition(p, x, y) {
  return { x: (x - p.x0) * p.xs, y: (y - p.y0) * p.ys };
}
export function levelDrag(p, id, at, scale) {
  const transverse = id === "ReadX";
  const value = transverse ? at.x / p.xs + p.x0 : at.y / p.ys + p.y0;
  const ticks = transverse ? p.columns : p.heights;
  const nearest = ticks.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a));
  const radius = 6 / scale / (transverse ? p.xs : p.ys);
  return near(nearest, value) || Math.abs(nearest - value) <= radius ? nearest : value;
}
export const levelText = (n) => String(Number(n.toPrecision(6))).replace("-", "−");
export function levelStatus(p, { vars }) {
  const s = sliceGraph(p, vars.height, vars.abscissa);
  const values =
    s.count < 0
      ? "有整段重合，解有无穷多个"
      : s.count === 0
        ? "没有交点"
        : "交点横坐标 " + s.hits.map(levelText).join("、");
  return (
    "k = " +
    levelText(vars.height) +
    " 时，" +
    values +
    "。x = " +
    levelText(vars.abscissa) +
    " 时，" +
    (s.probe === null ? "此处没有函数值" : "函数值为 " + levelText(s.probe)) +
    "。"
  );
}
