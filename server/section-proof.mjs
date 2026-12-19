// Called after the projection check, never on unverified model geometry.
// For a moving plane the number of crossing edges is constant between two
// successive corner projections. Vertices *at* an event need deduplication.
function sweep(dims, normal) {
  const box = Array.from({ length: 8 }, (_, mask) =>
    dims.map((length, i) => mask & (1 << i) ? length : 0),
  );
  const corners = box.map(point => dot(point, normal));
  const edges = [];
  for (const [i, d] of corners.entries())
    for (const bit of [1, 2, 4]) if (!(i & bit)) edges.push([d, corners[i | bit]]);
  const events = [...new Set(corners)].sort((a, b) => a - b);
  const epsilon = Math.max(...events.map(Math.abs)) * Number.EPSILON * 16;
  if (!Number.isFinite(epsilon) || events.some((v, i) => i && v - events[i - 1] <= epsilon)) return;
  const cuts = (d) => edges.reduce((n, [a, b]) => n + Number((a < d && b > d) || (a > d && b < d)), 0);
  const motion = {
    offsets: events,
    at: events.map((v) => cuts(v) + corners.filter((x) => x === v).length),
    between: events.slice(1).map((x, j) => cuts(events[j] + (x - events[j]) / 2)),
  };
  const critical = events.map((d, i) => cornerSection(dims, box, corners, d, motion.at[i]));
  if (!critical.every(Boolean)) return { sweep: motion };
  return {
    sweep: motion,
    critical,
    incidence: "critical 给出每个临界平面 d 的截面。vertices 沿边界排列，corners 是其中原体顶点的序号（从 1 起），sides 依次连接相邻点，多边形末边回到首点。" +
      "原体两顶点仅一个坐标不同才共棱相邻，两个不同则连成面对角线。截面相邻不代表原体相邻。三个非共线交点是三角形，只有点或线段才是退化截面。",
  };
}

const edge = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const compact = (x) => Number(x.toPrecision(12));

function incidence(dims, vertices) {
  const fixed = vertices.map(point => point.map((x, i) => x === 0 || x === dims[i]));
  const corners = fixed.flatMap((axes, i) => axes.every(Boolean) ? [i + 1] : []);
  const sides = [];
  const count = vertices.length;
  const segments = count >= 3 ? count : Math.max(0, count - 1);
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % count;
    const common = fixed[i].filter((boundary, k) => boundary && vertices[i][k] === vertices[j][k]).length;
    const original = corners.includes(i + 1) && corners.includes(j + 1);
    if (common !== 1 && !(common === 2 && original)) return;
    sides.push(common === 2 ? "原体棱" : original ? "面对角线" : "面内线段");
  }
  return { corners, sides };
}

// A face cut in exactly two vertices contributes one boundary segment.
// Ignore a coincident face (four vertices); its four neighbours supply the
// correct perimeter without connecting opposite corners across that face.
function cornerSection(dims, box, values, d, expected) {
  const points = box.filter((_, i) => values[i] === d);
  for (const [i, a] of values.entries()) {
    for (let k = 0; k < 3; k++) {
      const bit = 1 << k;
      if (i & bit) continue;
      const b = values[i | bit];
      if (!(a < d && d < b || b < d && d < a)) continue;
      const point = box[i].slice();
      point[k] = dims[k] * ((d - a) / (b - a));
      if (!(point[k] > 0 && point[k] < dims[k])) return;
      points.push(point);
    }
  }
  if (points.length !== expected) return;
  let vertices = points;
  if (points.length > 2) {
    const adjacency = points.map(() => new Set());
    for (const [k, limit] of dims.entries()) {
      for (const value of [0, limit]) {
        const pair = points.flatMap((point, i) => point[k] === value ? [i] : []);
        if (pair.length !== 2) continue;
        adjacency[pair[0]].add(pair[1]);
        adjacency[pair[1]].add(pair[0]);
      }
    }
    if (adjacency.some(neighbours => neighbours.size !== 2)) return;
    const path = [0];
    while (path.length < points.length) {
      const next = [...adjacency[path.at(-1)]].find(i => !path.includes(i));
      if (next === undefined) return;
      path.push(next);
    }
    if (!adjacency[path.at(-1)].has(0)) return;
    vertices = path.map(i => points[i]);
  }
  const facts = incidence(dims, vertices);
  if (facts) return { d, vertices, ...facts };
}

export function sectionProof(dims, normal, polygon) {
  const proof = sweep(dims, normal) ?? {};
  if (polygon.length < 3) return proof;
  const steps = polygon.map((p, i) => edge(polygon[(i + 1) % polygon.length], p));
  const sideSquared = steps.map((a) => dot(a, a));
  if (sideSquared.some((a) => !Number.isFinite(a) || a <= 0)) return proof;
  const turnCos = steps.map((a, i) => {
    const j = (i + 1) % steps.length;
    return dot(a, steps[j]) / Math.sqrt(sideSquared[i]) / Math.sqrt(sideSquared[j]);
  });
  if (turnCos.some((x) => !Number.isFinite(x) || Math.abs(x) > 1 + 1e-10)) return proof;
  const shortest = Math.min(...sideSquared);
  const equipartition = Math.max(...sideSquared) - shortest <= 1e-10 * shortest;
  const equiangular = turnCos.every((x) => Math.abs(x - Math.cos((2 * Math.PI) / steps.length)) <= 1e-10);
  const cuts = polygon.map((p) => p.flatMap((x, i) => (x > 0 && x < dims[i] ? [i] : [])));
  const midpoints = cuts.every(
    (axes, j) => axes.length === 1 && Math.abs(polygon[j][axes[0]] / dims[axes[0]] - 0.5) < 1e-12,
  );
  return {
    ...proof,
    ...incidence(dims, polygon),
    // Do not round an interior point onto a box corner in the evidence.
    vertices: polygon.map((point) => point.map((x, i) => {
      const rounded = compact(x);
      return x === dims[i] || rounded >= dims[i] ? x : rounded;
    })),
    sideSquared: sideSquared.map(compact),
    turnCos: turnCos.map((x) => (Math.abs(x) < 1e-14 ? 0 : compact(x))),
    regular: equipartition && equiangular,
    allEdgeMidpoints: midpoints,
  };
}
