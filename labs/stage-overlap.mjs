// Areas in world coordinates. No canvas sampling, tessellation or screen-space tolerance.
const eps = 32 * Number.EPSILON;
const sub = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const cross = (p, q) => p.x * q.y - p.y * q.x;
const dot = (p, q) => p.x * q.x + p.y * q.y;
const norm = (p) => Math.hypot(p.x, p.y);
function polygonArea(nodes) {
  let twice = 0;
  for (let i = 2; i < nodes.length; i++) twice += cross(sub(nodes[i - 1], nodes[0]), sub(nodes[i], nodes[0]));
  return Math.abs(twice) / 2;
}

function validate({ type, nodes, r } = {}) {
  if (
    !Array.isArray(nodes) ||
    !Array.from(nodes).every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
  )
    throw new RangeError("交叠区域的顶点必须有有限坐标。");
  if (type === "circle") {
    if (
      nodes.length !== 1 ||
      !Number.isFinite(r) ||
      !(r > 0) ||
      !(r * r > 0) ||
      !Number.isFinite(Math.PI * r * r)
    )
      throw new RangeError("圆盘需要一个圆心和数值有效的正半径。");
    return { center: nodes[0], radius: r, area: Math.PI * r * r };
  }
  if (type !== "area" || nodes.length < 3)
    throw new RangeError("交叠面积只支持圆盘和至少三个顶点的凸多边形。");
  const scale = nodes.reduce((s, p) => Math.max(s, norm(sub(p, nodes[0]))), 0);
  const square = scale * scale;
  if (!Number.isFinite(square) || !(square > 0)) throw new RangeError("多边形的坐标范围溢出或退化。");
  // Every other vertex must lie strictly on the same side of every edge.
  // Checking consecutive turns alone would allow a self-crossing pentagram.
  const direction = Math.sign(cross(sub(nodes[1], nodes[0]), sub(nodes[2], nodes[0])));
  for (let i = 0; i < nodes.length; i++) {
    const j = (i + 1) % nodes.length,
      edge = sub(nodes[j], nodes[i]);
    for (let k = 0; k < nodes.length; k++) {
      if (k === i || k === j) continue;
      const side = direction * cross(edge, sub(nodes[k], nodes[i]));
      if (!(side > eps * square))
        throw new RangeError("请沿凸多边形边界依次取点，不能凹陷、自交、重复或退化共线。");
    }
  }
  const area = polygonArea(nodes);
  if (!(area > 0) || !Number.isFinite(area)) throw new RangeError("多边形面积数值退化。");
  return { points: direction > 0 ? nodes : nodes.slice().reverse(), area };
}

// Circular segment with central angle 2a. The direct difference loses all
// significant digits for very thin caps near external tangency.
function segment(r, a) {
  const t = a * a;
  const factor = a < 0.01 ? a * t * (2 / 3 - t * (2 / 15 - (t * 4) / 315)) : a - Math.sin(a) * Math.cos(a);
  return r * r * factor;
}

function disks(a, b) {
  const d = norm(sub(a.center, b.center));
  const R = Math.max(a.radius, b.radius),
    r = Math.min(a.radius, b.radius);
  if (d >= R + r) return 0;
  if (d <= R - r) return Math.min(a.area, b.area);
  // Half-chord height from the four triangle factors. Divide by d before
  // multiplying, to handle almost coincident equal circles.
  const h = 0.5 * Math.sqrt((R - d + r) * (R + r + d)) * Math.sqrt(((d + (R - r)) / d) * ((d - (R - r)) / d));
  const x = 0.5 * (d + ((R - r) / d) * (R + r));
  const y = 0.5 * (d - ((R - r) / d) * (R + r));
  return segment(R, Math.atan2(h, x)) + segment(r, Math.atan2(h, y));
}

function polygons(subject, clip) {
  // Sutherland–Hodgman clipping against the left half-plane of each edge.
  let ring = subject.map((p) => sub(p, clip[0]));
  const boundary = clip.map((p) => sub(p, clip[0]));
  for (let i = 0; i < boundary.length && ring.length; i++) {
    const o = boundary[i],
      edge = sub(boundary[(i + 1) % boundary.length], o);
    const dist = (p) => cross(edge, sub(p, o));
    const next = [];
    let p = ring.at(-1),
      dp = dist(p);
    for (const q of ring) {
      const dq = dist(q);
      if (dp < 0 !== dq < 0) {
        const t = dp / (dp - dq);
        next.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
      }
      if (dq >= 0) next.push(q);
      p = q;
      dp = dq;
    }
    ring = next;
  }
  return polygonArea(ring);
}

function diskPolygon({ center, radius: r, area }, vertices) {
  const nodes = vertices.map((p) => sub(p, center));
  const chords = [];
  let containsDisk = true;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i],
      b = nodes[(i + 1) % nodes.length];
    const edge = sub(vertices[(i + 1) % nodes.length], vertices[i]),
      length = norm(edge);
    const u = { x: edge.x / length, y: edge.y / length };
    const d = cross(a, u); // positive if center is to the left
    if (d <= -r) return 0;
    if (d >= r) continue;
    containsDisk = false;
    const span = Math.sqrt((r - d) * (r + d)),
      lo = dot(a, u),
      hi = dot(b, u);
    if (lo >= span || hi <= -span) continue;
    const onLine = (t) => ({ x: d * u.y + t * u.x, y: -d * u.x + t * u.y });
    chords.push(lo >= -span ? a : onLine(-span), hi <= span ? b : onLine(span));
  }
  if (!chords.length) return containsDisk ? area : 0;
  // The straight pieces occur in CCW order. Fill only the gaps between them
  // with circular segments, including major arcs when the center is inside.
  let result = polygonArea(chords);
  for (let i = 1; i < chords.length; i += 2) {
    const end = chords[i],
      start = chords[(i + 1) % chords.length];
    if (norm(sub(start, end)) <= eps * r) continue;
    const angle = Math.atan2(cross(end, start), dot(end, start));
    result += segment(r, (angle < 0 ? angle + 2 * Math.PI : angle) / 2);
  }
  return result;
}

// Divide by the area of the SAME frame's named geometry, never a supplied
// constant. This also handles moving radii and moving polygon vertices.
export function overlapArea(a, b, relativeTo) {
  const left = validate(a ?? {}),
    right = validate(b ?? {});
  const area =
    left.points && right.points
      ? polygons(left.points, right.points)
      : left.points
        ? diskPolygon(right, left.points)
        : right.points
          ? diskPolygon(left, right.points)
          : disks(left, right);
  if (!Number.isFinite(area)) throw new RangeError("交叠面积超出有效数值范围。");
  const intersection = Math.min(left.area, right.area, Math.max(0, area));
  if (relativeTo == null) return intersection;
  if (relativeTo !== a && relativeTo !== b) throw new RangeError("占比的基准须为相交区域之一。");
  return intersection / (relativeTo === a ? left.area : right.area);
}
