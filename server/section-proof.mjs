// Called after the projection check, never on unverified model geometry.
// For a moving plane the number of crossing edges is constant between two
// successive corner projections. Vertices *at* an event need deduplication.
function sweep(dims, normal) {
  const corners = Array.from({ length: 8 }, (_, i) =>
    dims.reduce((s, u, k) => s + (i & (1 << k) ? normal[k] * u : 0), 0),
  );
  const edges = [];
  for (const [i, d] of corners.entries())
    for (const bit of [1, 2, 4]) if (!(i & bit)) edges.push([d, corners[i | bit]]);
  const events = [...new Set(corners)].sort((a, b) => a - b);
  const epsilon = Math.max(...events.map(Math.abs)) * Number.EPSILON * 16;
  if (!Number.isFinite(epsilon) || events.some((v, i) => i && v - events[i - 1] <= epsilon)) return;
  const cuts = (d) => edges.reduce((n, [a, b]) => n + Number((a < d && b > d) || (a > d && b < d)), 0);
  return {
    offsets: events,
    at: events.map((v) => cuts(v) + corners.filter((x) => x === v).length),
    between: events.slice(1).map((x, j) => cuts(events[j] + (x - events[j]) / 2)),
  };
}

const edge = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0);
const compact = (x) => Number(x.toPrecision(12));
export function sectionProof(dims, normal, polygon) {
  const motion = sweep(dims, normal);
  const proof = motion ? { sweep: motion } : {};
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
    vertices: polygon.map((p) => p.map(compact)),
    sideSquared: sideSquared.map(compact),
    turnCos: turnCos.map((x) => (Math.abs(x) < 1e-14 ? 0 : compact(x))),
    regular: equipartition && equiangular,
    allEdgeMidpoints: midpoints,
  };
}
