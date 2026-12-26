// World-space evidence for a reviewer. Geometry always comes from a single
// rendered frame; captions and precomputed answers never define its shapes.
import { onGrid, stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { overlapArea } from "../labs/stage-overlap.mjs";

const EPS = 64 * Number.EPSILON,
  BUDGET = 2300;
const delta = (a, b) => [a.x - b.x, a.y - b.y];
const norm = (v) => Math.hypot(...v);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const round = (x) => +x.toPrecision(8);
// At a large world offset eight significant figures can erase a whole edge.
const coord = (x) => (Math.abs(x - round(x)) > 1e-8 ? x : round(x));
const xy = (p) => [coord(p.x), coord(p.y)];
const deg = (angle) => +((angle * 180) / Math.PI).toPrecision(10);
const auxiliary = (o) => o.type === "guide" || o.type === "dimension";
const segment = (o) => o.nodes.length === 2 && o.type !== "arrow" && o.type !== "curve";
const disk = (o) => o.type === "circle" || o.type === "wheel" || (o.type === "ball" && o.r > 0);
function box(points) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(coord);
}

// Remove repeated closure points and redundant vertices on a straight side,
// but never remove a reversal. A folded or crossing boundary isn't a region.
function corners(nodes) {
  const p = nodes.slice();
  for (let i = 0; p.length > 1 && i < p.length; ) {
    const a = delta(p[i], p.at(i - 1)),
      b = delta(p[(i + 1) % p.length], p[i]);
    const u = norm(a),
      v = norm(b);
    // Subtracting two large coordinates introduces an absolute error into
    // each short edge. Cap the tolerance so a real bend stays visible.
    const jitter = 8 * Number.EPSILON * Math.max(Math.abs(p[i].x), Math.abs(p[i].y));
    const tolerance = Math.min(1e-9 * u * v, EPS * u * v + jitter * (u + v));
    if (!u || (dot(a, b) > 0 && Math.abs(cross(a, b)) <= tolerance)) {
      p.splice(i, 1);
      i = 0;
    } else i++;
  }
  return p;
}
function hits(a, b, c, d) {
  const side = (p, q, r) => Math.sign(cross(delta(q, p), delta(r, p)));
  const apart = (k) =>
    Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]);
  return (
    !apart("x") && !apart("y") && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
  );
}
function polygon(i, p) {
  const edges = p.map((v, j) => delta(v, p.at(j - 1)));
  let twice = 0,
    crossed = false;
  for (let j = 1; j < p.length; j++) {
    twice += cross(delta(p[j - 1], p[0]), delta(p[j], p[0]));
    for (let k = j + 2; k <= p.length; k++) {
      if (j === 1 && k === p.length) continue;
      if (hits(p[j - 1], p[j], p[k - 1], p[k % p.length])) crossed = true;
    }
  }
  const rectangle =
    !crossed &&
    p.length === 4 &&
    twice !== 0 &&
    edges.every((a, j) => {
      const b = edges.at(j - 1);
      return Math.abs(dot(a, b)) <= 1e-9 * norm(a) * norm(b);
    });
  const square =
    rectangle && Math.abs(norm(edges[0]) - norm(edges[1])) <= 1e-9 * Math.max(...edges.map(norm));
  return {
    i,
    corners: p.length,
    area: crossed ? null : round(Math.abs(twice) / 2),
    box: box(p),
    rectangle,
    square,
    ...(crossed && { crossed }),
  };
}

// Same centred local axes as drawSolid. In world space positive angles
// rotate counterclockwise. The tank's upper edge is open.
function solid(o) {
  const stable = (v) => (Math.abs(v) < 8 * Number.EPSILON ? 0 : v);
  const a = o.angle ?? 0,
    c = stable(Math.cos(a)),
    s = stable(Math.sin(a)),
    [p] = o.nodes;
  return [
    [-1, 1],
    [-1, -1],
    [1, -1],
    [1, 1],
  ].map(([u, v]) => ({
    x: p.x + (u * o.w * c - v * o.h * s) / 2,
    y: p.y + (u * o.w * s + v * o.h * c) / 2,
  }));
}

function sample(model) {
  const c = model.driver,
    states = [model.defaults];
  const pick = (k, f) => onGrid(k, k.min + (k.max - k.min) * f);
  for (const f of [0.375, 0.625, 0.5, 0, 1]) states.push({ ...model.defaults, [c.key]: pick(c, f) });
  if (model.controls.length > 1)
    states.push(Object.fromEntries(model.controls.map((k) => [k.key, pick(k, 0.375)])));
  let best;
  for (const set of states) {
    try {
      const frame = model.frame(set);
      let score = Number(set[c.key] > c.min && set[c.key] < c.max);
      for (const o of frame.objects) {
        if (o.type === "area") score += polygon(o.index, corners(o.nodes)).area > 0 ? 8 : 0;
        else if (o.type === "block" || o.type === "tank" || disk(o)) score += 4;
        else if (segment(o) && !auxiliary(o) && norm(delta(...o.nodes))) score += 2;
        else if (o.type === "curve") score += 2;
      }
      if (!best || best.score < score) best = { score, set, frame };
    } catch {
      /* a failed probe is never evidence */
    }
  }
  return best;
}

function distance(p, a, b) {
  const u = delta(b, a),
    v = delta(p, a);
  if (!norm(u)) return norm(v);
  const t = dot(u, v) / dot(u, u);
  if (t <= 0) return norm(v);
  if (t >= 1) return norm(delta(p, b));
  return Math.abs(cross(u, v)) / norm(u);
}

// Endpoint to the nearest finite edge, not to an infinite supporting line.
// A gap is a distance, not a verdict: free ends may be intentional.
function nearest(p, line, boundaries) {
  let best;
  for (const shape of boundaries) {
    if (shape.index === line.index) continue;
    const v = shape.nodes;
    let gap = Infinity,
      inside = false;
    if (shape.type === "circle") {
      const offset = norm(delta(p, v[0])) - shape.r;
      gap = Math.abs(offset);
      inside = offset < 0;
    } else {
      const closed = shape.type === "area" || shape.type === "tank";
      for (let j = 0; j < v.length; j++) {
        const a = v[j],
          b = v[(j + 1) % v.length];
        if (j + 1 < v.length || shape.type === "area") gap = Math.min(gap, distance(p, a, b));
        if (closed && a.y > p.y !== b.y > p.y && p.x - a.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y))
          inside = !inside;
      }
    }
    if (!Number.isFinite(gap) || (best && gap >= best.gap)) continue;
    if (gap <= 8 * Number.EPSILON * Math.max(Math.abs(p.x), Math.abs(p.y), norm(delta(...line.nodes))))
      gap = 0;
    best = { nearest: shape.index, gap, ...(gap && inside && { inside: true }) };
    if (!gap) break;
  }
  if (best) best.gap = round(best.gap);
  return best;
}

function describe(input, { set, frame }) {
  const evidence = {
    set,
    ...(typeof input.unit === "string" && input.unit && input.unit.length <= 12 && { unit: input.unit }),
    readings: Object.fromEntries(
      Object.entries(stageReadings(input, frame.measurements)).map(([k, v]) => [k, round(v)]),
    ),
  };
  const polygons = [],
    solids = [],
    circles = [],
    curves = [],
    lines = [],
    boundaries = [],
    overlaps = [],
    ends = [];
  for (const o of frame.objects) {
    const i = o.index,
      p = o.nodes;
    if (o.type === "area") {
      const nodes = corners(p);
      polygons.push(polygon(i, nodes));
      boundaries.push({ index: i, type: "area", nodes });
    } else if (o.type === "block" || o.type === "tank") {
      const nodes = solid(o);
      solids.push({
        i,
        type: o.type,
        box: box(nodes),
        ...(o.angle && { deg: deg(o.angle) }),
        ...(o.type === "tank" && { fill: round(o.fill ?? 0) }),
      });
      boundaries.push({ index: i, type: o.type === "tank" ? "tank" : "area", nodes });
    } else if (disk(o)) {
      circles.push({ i, center: xy(p[0]), r: round(o.r) });
      boundaries.push({ index: i, type: "circle", nodes: p, r: o.r });
    } else if (o.type === "curve") {
      curves.push({ i, from: xy(p[0]), to: xy(p.at(-1)), box: box(p) });
      boundaries.push(o);
    } else if (segment(o)) {
      lines.push(o);
      if (!auxiliary(o)) boundaries.push(o);
    }
  }
  lines.sort((a, b) => Number(auxiliary(a)) - Number(auxiliary(b)));
  const segments = lines.map((o) => {
    const [a, b] = o.nodes,
      v = delta(b, a),
      length = norm(v);
    return {
      i: o.index,
      from: xy(a),
      to: xy(b),
      deg: length ? deg(Math.atan2(v[1], v[0])) : null,
      length: round(length),
    };
  });
  if (!polygons.length && !solids.length && !circles.length && !segments.length && !curves.length) return;
  // Only convex areas and disks have certified overlap in the native solver.
  const regions = boundaries.filter((b) => b.type === "area" || b.type === "circle");
  const limit = Math.min(10, regions.length);
  if (regions.length > limit) evidence.omitted = true;
  for (let i = 0; i < limit; i++)
    for (let j = i + 1; j < limit; j++) {
      const a = regions[i],
        b = regions[j];
      try {
        const area = overlapArea(a, b);
        if (area > 0) overlaps.push({ a: a.index, b: b.index, area: round(area) });
      } catch {
        evidence.omitted = true;
      }
    }
  const structural = lines.filter((o) => !auxiliary(o));
  if (structural.length > 16) evidence.omitted = true;
  for (const line of structural.slice(0, 16)) {
    for (const [k, p] of line.nodes.entries()) {
      // Sharing an actual anchor between two edges is already explicit in
      // the graph. Preserve room for gaps and nontrivial point-on-edge joins.
      if (structural.some((other) => line !== other && other.refs.includes(line.refs[k]))) continue;
      const contact = nearest(p, line, boundaries);
      if (contact) ends.push({ i: line.index, end: k ? "to" : "from", ...contact });
    }
  }
  ends.sort((a, b) => Number(!a.gap) - Number(!b.gap));
  // Preserve complete geometry before optional contacts; never cut a JSON
  // row in half. Sparse scenes incur no empty groups or label duplication.
  for (const [key, rows] of Object.entries({ polygons, solids, circles, curves, segments, overlaps, ends })) {
    if (!rows.length) continue;
    evidence[key] = [];
    for (const row of rows) {
      evidence[key].push(row);
      if (JSON.stringify(evidence).length > BUDGET - 16) {
        evidence[key].pop();
        if (!evidence[key].length) delete evidence[key];
        evidence.omitted = true;
        return evidence;
      }
    }
  }
  return evidence;
}

export function geometryWitnesses(verified) {
  if (
    !Array.isArray(verified?.stage?.points) ||
    (verified.verification && (!verified.verification.checked || !verified.verification.ok))
  )
    return;
  try {
    const model = stageCompiler({
      ...verified.stage,
      controls: verified.controls,
      driver: verified.driver,
      checks: [],
    });
    const shot = sample(model);
    if (shot) return describe(model.input, shot);
  } catch {
    /* no evidence for malformed/unsupported graphs */
  }
}

// Compare simultaneous solid outlines, never accumulating objects across
// animation frames. A single coincident or collapsed frame is inconclusive.
// Free strokes may also form a closed shape, so this can request a second
// construction but cannot by itself prove the scene false.
export function inspectOutlines(verified, requirements, question) {
  const rules = requirements?.filter((r) => question.includes(r.quote));
  if (!rules?.length || !verified?.stage?.points) return;
  try {
    const model = stageCompiler({
      ...verified.stage,
      controls: verified.controls,
      driver: verified.driver,
      checks: [],
    });
    const c = model.driver;
    const observed = rules.map(() => 0);
    for (const t of new Set([
      c.value,
      ...[0, 0.25, 0.5, 0.75, 1].map((f) => onGrid(c, c.min + f * (c.max - c.min))),
    ])) {
      const shot = model.frame({ ...model.defaults, [c.key]: t });
      const regions = new Map();
      const circles = new Set();
      for (const o of shot.objects) {
        if (disk(o)) circles.add(JSON.stringify([o.nodes[0].x, o.nodes[0].y, o.r]));
        if (!["area", "block"].includes(o.type)) continue;
        const pts = corners(o.type === "block" ? solid(o) : o.nodes);
        if (pts.length < 3) continue;
        const p = polygon(o.index, pts);
        if (!p.area || p.crossed) continue;
        const id = JSON.stringify(pts.map((a) => [a.x, a.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
        regions.set(id, p);
      }
      for (const [i, { shape }] of rules.entries()) {
        const count =
          shape === "circle"
            ? circles.size
            : [...regions.values()].filter((p) =>
                shape === "triangle" ? p.corners === 3 : p[shape] === true,
              ).length;
        observed[i] = Math.max(observed[i], count);
      }
    }
    const missing = rules.findIndex((r, i) => observed[i] < r.count);
    if (missing === -1) return;
    const { shape, count, quote } = rules[missing];
    return { quote, shape, minimum: count, observed: observed[missing] };
  } catch {
    return;
  }
}

// The builder may assert a length using an unrelated scalar. Test the two
// drawn endpoints directly, holding all secondary adjustments constant.
export function changingRod(verified, rigid = () => true) {
  if (!verified?.stage?.objects?.some((o) => o.type === "rod")) return;
  try {
    const model = stageCompiler({
      ...verified.stage,
      controls: verified.controls,
      driver: verified.driver,
      checks: [],
    });
    const c = model.driver;
    const refs = new Map();
    for (const t of new Set([
      c.value,
      ...[0, 1, 0.25, 0.75, 0.5].map((f) => onGrid(c, c.min + f * (c.max - c.min))),
    ])) {
      const shot = model.frame({ ...model.defaults, [c.key]: t });
      for (const {
        index,
        type,
        nodes: [p, q],
      } of shot.objects) {
        if (type !== "rod" || !rigid(verified.stage.objects[index])) continue;
        const length = norm(delta(p, q));
        const jitter =
          16 * Number.EPSILON * Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(q.x), Math.abs(q.y));
        const before = refs.get(index);
        if (!before) refs.set(index, { length, t, jitter });
        else if (
          Math.abs(before.length - length) >
          1e-6 * Math.max(before.length, length) + before.jitter + jitter
        )
          return { index, a: before.t, b: t, first: round(before.length), next: round(length) };
      }
    }
  } catch {
    return;
  }
}

// Evidence about the visible response, independent of the declared formula.
// The reference width normalises for different physical units. It is not a
// browser measurement. Ignore vector and guide overlays when assessing bodies.
export function sweepEvidence(v) {
  if (!v?.stage?.objects?.some((o) => o.type === "area" || o.type === "block")) return;
  try {
    const model = stageCompiler({ ...v.stage, controls: v.controls, driver: v.driver, checks: [] });
    const d = model.driver;
    const settings = new Set([
      d.value,
      ...[0, 1, 0.25, 0.5, 0.75].map((f) => onGrid(d, d.min + f * (d.max - d.min))),
    ]);
    const polys = model.input.objects.filter((o) => o.type === "area");
    const pct = model.input.readings.filter((r) => r.unit === "%" && !r.fractionOf).slice(0, 4);
    const motion = new Map(),
      pairs = [];
    let width = 0;
    for (const t of settings) {
      const frame = model.frame({ ...model.defaults, [d.key]: t });
      const regions = [];
      for (const o of frame.objects) {
        if (!["area", "block"].includes(o.type)) continue;
        const pts = o.type === "block" ? solid(o) : o.nodes;
        const [l, b, r, u] = box(pts);
        width = Math.max(width, r - l, u - b);
        const ref = motion.get(o.index);
        if (!ref) motion.set(o.index, { pts, travel: 0, n: 1 });
        else {
          ref.n++;
          for (const [i, p] of pts.entries()) ref.travel = Math.max(ref.travel, norm(delta(p, ref.pts[i])));
        }
        if (polys.length === 2 && pct.length && o.type === "area")
          regions.push({ pts, ...polygon(o.index, corners(pts)) });
      }
      if (regions.length !== 2) continue;
      regions.sort((a, b) => a.area - b.area);
      const [part, total] = regions;
      if (!(part.area > 0 && total.area > 0 && total.rectangle)) continue;
      // A convex outer rectangle contains the whole polygon iff it contains
      // every vertex. Check actual edges, including rotated outer frames.
      const ring = corners(total.pts);
      const inside = part.pts.every((p) => {
        const sides = ring.map((a, i) => cross(delta(ring[(i + 1) % 4], a), delta(p, a)));
        return sides.every((z) => z >= -1e-8 * total.area) || sides.every((z) => z <= 1e-8 * total.area);
      });
      if (!inside) continue;
      const actual = (100 * part.area) / total.area;
      const shown = Object.fromEntries(
        pct
          .filter((r) => Number.isFinite(frame.measurements[r.key]))
          .map((r) => [r.key, round(frame.measurements[r.key])]),
      );
      if (Object.keys(shown).length && Object.values(shown).every((value) => Math.abs(value - actual) > 0.05))
        pairs.push({ at: t, inner: part.i, outer: total.i, percent: round(actual), shown });
    }
    const tiny = [];
    for (const [i, { n, travel }] of motion) {
      if (n === settings.size && width > 0 && travel > 1e-10 * width && travel < width / 1200)
        tiny.push({ i, travel: round(travel), relativeToSpan: round(travel / width) });
    }
    if (!tiny.length && pairs.length < 2) return;
    return {
      ...(tiny.length && { tiny: tiny.slice(0, 3) }),
      ...(pairs.length >= 2 && { ratios: pairs.slice(0, 2) }),
    };
  } catch {
    return;
  }
}
