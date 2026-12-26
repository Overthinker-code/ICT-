// Relative coordinates are observables. Compute them from the visible objects,
// not from the names of scalar readings or the model's suggested directions.
import { stageCompiler } from "../labs/stage-model.mjs";
const links = new Set(["line", "rod", "spring", "arrow", "rope", "dimension", "ray"]);
const pointShapes = new Set(["point", "pin", "ball", "source"]);
const round = (v) => Number(v.toPrecision(7));

export function relationFrames(verified, answers) {
  if (!verified?.stage?.points || !answers?.length) return [];
  const { stage, controls, driver } = verified;
  const model = stageCompiler({ ...stage, controls, driver });
  const positions = new Map();
  for (const answer of answers) {
    if (answer.driver !== driver || !Number.isFinite(answer.at) || positions.has(answer.at)) continue;
    const set = { ...model.defaults, [driver]: answer.at };
    const { objects, points } = model.probeState(set);
    const labels = new Map();
    for (const o of objects)
      if (o.label && pointShapes.has(o.type) && o.refs.length === 1)
        labels.set(o.refs[0], o.label.slice(0, 24));
    const pairs = [];
    const joints = [];
    const neighbors = new Map();
    for (const o of objects) {
      if (!links.has(o.type) || o.refs.length !== 2) continue;
      for (const [origin, target] of [o.refs, [...o.refs].reverse()]) {
        if (!neighbors.has(origin)) neighbors.set(origin, new Set());
        neighbors.get(origin).add(target);
      }
    }
    // The line of motion at an end stop does not reliably describe the
    // angle between two links. Use the measured rays from their shared joint.
    for (const [origin, group] of neighbors) {
      if (group.size !== 2) continue;
      const [a, b] = [...group];
      const center = points[origin],
        A = points[a],
        B = points[b];
      const x = A.x - center.x,
        y = A.y - center.y,
        u = B.x - center.x,
        v = B.y - center.y;
      if (!Math.hypot(x, y) || !Math.hypot(u, v)) continue;
      joints.push({
        rays: [a, origin, b],
        degrees: round((Math.atan2(Math.abs(x * v - y * u), x * u + y * v) * 180) / Math.PI),
      });
      if (joints.length >= 4) break;
    }
    const name = (k) => (labels.has(k) ? [k, labels.get(k)] : [k]);
    for (const o of objects) {
      if (!links.has(o.type) || o.refs.length !== 2) continue;
      const [a, b] = o.refs;
      if (!labels.has(a) && !labels.has(b) && o.type !== "arrow") continue;
      const A = points[a],
        B = points[b];
      const x = B.x - A.x,
        y = B.y - A.y,
        d = Math.hypot(x, y);
      if (!(d > 0)) continue;
      const dx = Math.abs(x) < d * 1e-11 ? 0 : round(x);
      const dy = Math.abs(y) < d * 1e-11 ? 0 : round(y);
      pairs.push({
        from: name(a),
        to: name(b),
        dx,
        dy,
        length: round(d),
        direction: (dx < 0 ? "左" : dx > 0 ? "右" : "") + (dy < 0 ? "下" : dy > 0 ? "上" : ""),
      });
      if (pairs.length >= 4) break;
    }
    if (pairs.length || joints.length)
      positions.set(answer.at, { set, drawingUnit: stage.unit, pairs, joints });
    if (positions.size >= 4) break;
  }
  return [...positions.values()];
}
