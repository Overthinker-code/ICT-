import { compact, intersectionSolver, probeValues, relation, vertexX } from "./stage-intersections-solver.mjs";
export { paintIntersections } from "./stage-intersections-painter.mjs";

// Fixed registers keep the scene grammar bounded. Out-of-range or absent
// coordinates are filtered before a measurement leaves the drawing frame.
const withheld = -1e12;
const register = n => Number.isFinite(n) && Math.abs(n) < 1e12 ? n : withheld;
export const intersectionKeys = Object.freeze([
  "count", "delta", "x1", "y1", "x2", "y2", "visible1", "visible2",
  "rootX1", "rootY1", "rootX2", "rootY2", "leftY", "rightY", "leftIn", "rightIn", "knobX", "levelY",
]);
export function intersectionReadings(protocol, readings) {
  return Object.fromEntries(Object.entries(readings).filter(([, n]) => n !== withheld));
}

export function intersectionTerms({ source, plot, level }, { k, probe }) {
  const { x0, x1, y0, y1 } = plot;
  const p = source.parameter;
  const result = intersectionSolver(source).solve(k);
  const terms = { count: result.count, delta: register(result.delta), levelY: level ? result[level.side][2] : y0,
    knobX: p ? x0 + (x1 - x0) * (k - p.min) / (p.max - p.min) : x0 };
  const inY = y => y >= y0 && y <= y1;
  for (const i of [1, 2]) {
    const point = result.points[i - 1];
    const visible = point && point.x >= x0 && point.x <= x1 && inY(point.y);
    terms["x" + i] = register(point?.x);
    terms["y" + i] = register(point?.y);
    terms["visible" + i] = visible ? 1 : 0;
    terms["rootX" + i] = visible ? point.x : x0;
    terms["rootY" + i] = visible ? point.y : y0;
  }
  const values = probeValues(result, probe);
  for (const [i, side] of ["left", "right"].entries()) {
    const y = values[i];
    terms[side + "Y"] = inY(y) ? y : y0;
    terms[side + "In"] = inY(y) ? 1 : 0;
  }
  return terms;
}

export function intersectionDrag(protocol, state, id, target, scale) {
  const { source, plot, events } = protocol, p = source.parameter;
  const { x0, x1 } = plot;
  const along = Math.max(x0, Math.min(x1, target.x));
  const parameter = id === "K" && p;
  if (id === "H" && protocol.level) {
    const { base, slope } = protocol.level;
    let value = Math.max(p.min, Math.min(p.max, (target.y - base) / slope));
    let closest = Math.min(9, Math.abs(slope * (p.max - p.min) * scale) / 8);
    for (const k of [p.min, p.max, ...events.map(e => e.k)]) {
      const d = Math.abs(target.y - base - k * slope) * scale;
      if (d < closest) { value = k; closest = d; }
    }
    return value;
  }
  const result = intersectionSolver(source).solve(state.k);
  const snap = parameter ? [p.min, p.max, ...events.map(e => e.k)] :
    [...result.points.map(q => q.x), vertexX(result.equation), 0].filter(x => x != null && x >= x0 && x <= x1);
  let best = parameter ? p.min + (along - x0) * (p.max - p.min) / (x1 - x0) : along;
  let distance = Math.min(9, (x1 - x0) * scale * .045);
  for (const candidate of snap) {
    const x = parameter ? x0 + (x1 - x0) * (candidate - p.min) / (p.max - p.min) : candidate;
    const d = Math.abs(along - x) * scale;
    if (d < distance) { best = candidate; distance = d; }
  }
  return best;
}

export function intersectionDescription(result, plot) {
  const { kind, delta, points } = result;
  const causes = {
    two: "Δ > 0，有两个交点", tangent: "Δ = 0，两图相切，横坐标为二重根",
    none: "Δ < 0，没有实交点", linear: "相减后为一次方程，只有一个交点",
    parallel: "相减后为非零常数，没有交点", identical: "两式恒等，图像重合，有无穷多个交点",
  };
  let digits = 6;
  while (points.length === 2 && digits < 16 && compact(points[0].x, digits) === compact(points[1].x, digits))
    digits += 2;
  const coordinates = points.map(({ x, y }) => "(" + compact(x, digits) + ", " + compact(y) + ")").join("、");
  const close = digits > 6 ? "两根很近，图中可能无法分开。" : "";
  const outside = points.some(({ x, y }) => x < plot.x0 || x > plot.x1 || y < plot.y0 || y > plot.y1);
  const clipped = Math.abs(delta) >= 1e12 ? "Δ≈" + compact(delta) + "。" : "";
  return causes[kind] + (coordinates ? " " + coordinates : "") + "。" + clipped + close +
    (outside ? "图外的交点仍计入总数。" : "");
}

export function intersectionsStatus({ source, plot }, { vars }) {
  const { k, probe } = vars;
  const result = intersectionSolver(source).solve(k);
  const value = source.parameter ? source.parameter.name + relation(k, 6, result.approximate) + "，" : "";
  const [f, g] = probeValues(result, probe);
  return value + intersectionDescription(result, plot) +
    "在 x" + relation(probe, 5) + " 处，f" + relation(f, 5) + "，g" + relation(g, 5) + "。";
}
