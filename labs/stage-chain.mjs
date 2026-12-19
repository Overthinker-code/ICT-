// Parameterize the directed segment by physical distance from its first
// endpoint. Axis-aligned controls expose the actual x or y coordinate.
export function railMotion({ rail, origin, lengths: [a, b] }) {
  const [A, B] = rail,
    [x, y] = origin,
    dx = B[0] - A[0],
    dy = B[1] - A[1];
  const length = Math.hypot(dx, dy);
  if (!(length > 0 && Number.isFinite(length))) throw Error("导轨须有两个不同的有限端点。");
  const u = dx / length,
    v = dy / length;
  const axis = !dy ? 0 : !dx ? 1 : null;
  const key = axis === 0 ? "gx" : axis === 1 ? "gy" : "travel";
  const start = axis == null ? 0 : A[axis],
    target = axis == null ? length : B[axis];
  const min = Math.min(start, target),
    max = Math.max(start, target);
  const tolerance = 32 * Number.EPSILON * Math.max(a + b, length, ...[...A, ...B, x, y].map(Math.abs));
  if (length <= 2 * tolerance) throw Error("导轨端点在当前坐标尺度下过近，请换用局部坐标。");
  const clamp = (t) => (t <= tolerance ? 0 : t >= length - tolerance ? length : t);
  const at = (t) => (t <= tolerance ? A : t >= length - tolerance ? B : [A[0] + u * t, A[1] + v * t]);
  const project = ([p, q]) => (p - A[0]) * u + (q - A[1]) * v;
  const control = (t) => (axis == null ? clamp(t) : at(t)[axis]);
  // Intersect the supporting line with each circle about the fixed pivot.
  // Subtracting the open inner disk may leave two disjoint closed runs.
  const foot = project(origin);
  const distance = Math.abs((x - A[0]) * v - (y - A[1]) * u);
  const inner = Math.abs(a - b),
    outer = a + b;
  const throughPivot =
    inner === 0 && distance <= tolerance && foot >= -tolerance && foot <= length + tolerance;
  const critical = [];
  for (const radius of [inner, outer]) {
    if (radius < distance - tolerance) continue;
    const half =
      Math.abs(radius - distance) <= tolerance ? 0 : Math.sqrt((radius - distance) * (radius + distance));
    for (const t of [foot - half, foot + half]) {
      if (t < -tolerance || t > length + tolerance) continue;
      if (critical.every((d) => Math.abs(d - t) > tolerance)) critical.push(clamp(t));
    }
  }
  critical.sort((a, b) => a - b);
  const stations = [0, ...critical.filter((t) => t > tolerance && t < length - tolerance), length];
  const radial = (t) => Math.hypot(t - foot, distance);
  const reachable = (t) => radial(t) >= inner - tolerance && radial(t) <= outer + tolerance;
  const double = (t) => radial(t) > inner + tolerance && radial(t) < outer - tolerance;
  const ranges = [],
    open = [];
  for (const [i, left] of stations.entries()) {
    const right = stations[i + 1],
      mid = (left + right) / 2;
    const inside = right != null && reachable(mid);
    if (inside && double(mid)) open.push([left, right]);
    if (!reachable(left) && !inside) continue;
    const end = inside ? right : left;
    if (ranges.length && ranges.at(-1)[1] === left) ranges.at(-1)[1] = end;
    else ranges.push([left, end]);
  }
  return {
    axis,
    key,
    start,
    target,
    min,
    max,
    length,
    tolerance,
    u,
    v,
    foot,
    at,
    project,
    control,
    clamp,
    inner,
    outer,
    throughPivot,
    radial,
    reachable,
    double,
    critical,
    stations,
    ranges,
    open,
  };
}

export function railDrag(chain, point, scale) {
  const rail = railMotion(chain);
  const t = rail.clamp(rail.project([point.x, point.y]));
  if (t === 0 || t === rail.length) return rail.control(t);
  // Limit the snap region to a fraction of each adjacent interval. A
  // narrow admissible interval must not disappear between two detents.
  const { stations } = rail;
  let nearest = 0;
  for (let i = 1; i < stations.length; i++)
    if (Math.abs(stations[i] - t) < Math.abs(stations[nearest] - t)) nearest = i;
  const s = stations[nearest];
  const before = nearest ? s - stations[nearest - 1] : Infinity;
  const after = nearest + 1 < stations.length ? stations[nearest + 1] - s : Infinity;
  const threshold = Math.min(3 / scale, rail.length / 90, before / 8, after / 8);
  return rail.control(Math.abs(s - t) <= threshold ? s : t);
}

// An elbow lies on the first link's circle. The second link can reach
// the guide exactly when its length is between the minimum and maximum
// distances to the segment. Those inequalities can change only on the
// two endpoint circles or the two parallels offset by the second length.
export function railLocus(chain, motion = railMotion(chain)) {
  const {
    origin: [x, y],
    lengths: [a, b],
    rail: [A, B],
  } = chain;
  const { u, v, length, tolerance: eps, foot, throughPivot } = motion;
  const arcs = [],
    isolated = [];
  if (!motion.ranges.length) return { arcs, isolated };
  const tau = 2 * Math.PI;
  const cuts = [0, tau],
    angleTolerance = 64 * Number.EPSILON;
  function intersect(axis, cosine) {
    if (Math.abs(cosine) > 1 + eps / a) return;
    const half = Math.acos(Math.abs(1 - Math.abs(cosine)) <= eps / a ? Math.sign(cosine) : cosine);
    for (const theta of [axis - half, axis + half]) {
      const t = ((theta % tau) + tau) % tau;
      if (cuts.every((d) => Math.abs(d - t) > angleTolerance)) cuts.push(t);
    }
  }
  for (const [p, q] of [A, B]) {
    const r = Math.hypot(p - x, q - y);
    if (r > eps) intersect(Math.atan2(q - y, p - x), (r + ((a - b) / r) * (a + b)) / (2 * a));
  }
  const h = (y - A[1]) * u - (x - A[0]) * v;
  for (const side of [-1, 1]) intersect(Math.atan2(u, -v), (side * b - h) / a);
  cuts.sort((a, b) => a - b);
  const active = (theta) => {
    const c = a * Math.cos(theta),
      s = a * Math.sin(theta),
      d = c * u + s * v;
    if (throughPivot) {
      // The coincident solution is a whole circle, never the trajectory
      // traced by dragging through it. Keep only the nonzero root's limits.
      const t = foot + 2 * d;
      return t >= -eps && t <= length + eps;
    }
    const t = foot + d,
      offset = h + s * u - c * v;
    const near = Math.hypot(offset, Math.max(0, -t, t - length));
    const far = Math.hypot(offset, Math.max(Math.abs(t), Math.abs(t - length)));
    return near <= b + eps && far >= b - eps;
  };
  for (let i = 1; i < cuts.length; i++) {
    const start = cuts[i - 1],
      end = cuts[i];
    if (!active((start + end) / 2)) continue;
    if (arcs.at(-1)?.[1] === start) arcs.at(-1)[1] = end;
    else arcs.push([start, end]);
  }
  for (const theta of cuts.slice(0, -1)) {
    if (active(theta) && !arcs.some(([s, t]) => (theta >= s && theta <= t) || (theta === 0 && t === tau)))
      isolated.push(theta);
  }
  return { arcs, isolated };
}
