import { levelDrag } from "./stage-levels.mjs";
import { intersectionDrag } from "./stage-intersections.mjs";
import { railDrag } from "./stage-chain.mjs";

// Camera coordinates are in CSS pixels. Keep the horizontal and vertical
// scales identical, including after a resize, to preserve angles and lengths.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export function camera(box, width, height, focus, zoom = 1, verticalInset) {
  const padX = Math.min(width * 0.14, 70),
    padY = verticalInset ?? Math.min(height * 0.19, 54);
  const sx = box.right - box.left,
    sy = box.top - box.bottom;
  const fit = Math.min((width - 2 * padX) / (sx || 1e-12), (height - 2 * padY) / (sy || 1e-12));
  const scale = fit * zoom;
  const center = (a, b, aim, room) => {
    const middle = (a + b) / 2;
    if (zoom <= 1 || !Number.isFinite(aim)) return middle;
    const freedom = Math.max(0, (b - a - room / scale) / 2);
    return clamp(aim, middle - freedom, middle + freedom);
  };
  const cx = center(box.left, box.right, focus?.x, width - 2 * padX),
    cy = center(box.bottom, box.top, focus?.y, height - 2 * padY);
  return {
    width,
    height,
    scale,
    screen: ({ x, y }) => ({ x: width / 2 + (x - cx) * scale, y: height / 2 + (cy - y) * scale }),
    world: ({ x, y }) => ({ x: cx + (x - width / 2) / scale, y: cy + (height / 2 - y) / scale }),
  };
}
export function rect(p, w, h) {
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}
function overlap(a, b, pad = 0) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad;
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad;
  return Math.max(0, w) * Math.max(0, h);
}
const directions = [
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];
export function arrange(captions, obstacles, view, cache = new Map()) {
  const placed = [];
  const { width, height } = view;
  for (const item of captions) {
    const { w, h, anchor: a, radius = 0, id } = item;
    if (a.x < 0 || a.y < 0 || a.x > width || a.y > height) continue;
    let best,
      cost = Infinity;
    const old = cache.get(id);
    for (let ring = 0; ring < 4; ring++)
      for (const [i, [u, v]] of directions.entries()) {
        const radiusAdjust = u && v ? 0.7 : 1;
        const d = (radius + 8 + ring * 18) * radiusAdjust;
        const center = {
          x: clamp(a.x + u * (d + w / 2), 6 + w / 2, width - 6 - w / 2),
          y: clamp(a.y + v * (d + h / 2), 6 + h / 2, height - 6 - h / 2),
        };
        const box = rect(center, w, h);
        const lead = { x: clamp(a.x, box.x, box.x + w), y: clamp(a.y, box.y, box.y + h) };
        let rank = ring * 12 + i + (old && old.direction !== i ? 19 : 0);
        // Prefer a caption in front of a vector tip. Behind a short arrow
        // it can be mistaken for another vector of the same origin.
        if (item.outward) {
          const advance = (center.x - a.x) * item.outward.x + (center.y - a.y) * item.outward.y;
          rank += Math.max(0, 8 - advance) * 1.8;
        }
        const len = Math.hypot(lead.x - a.x, lead.y - a.y);
        rank += Math.max(0, radius + 5 - len) * 28 + len * 0.1;
        // Collision costs only increase. Long trails and linkages can have
        // hundreds of small exclusions; skip losing positions early.
        if (rank >= cost) continue;
        for (const other of placed) rank += overlap(box, other.box, 3) * 45;
        for (const other of obstacles) {
          if (rank >= cost) break;
          rank += overlap(box, other, 1) * (0.6 * (other.weight ?? 1));
        }
        if (rank < cost) {
          best = { ...item, box, lead, len, direction: i };
          cost = rank;
        }
      }
    // No stacking on top of another caption: the full legend remains
    // selectable below the picture if space genuinely runs out.
    if (placed.some((c) => overlap(c.box, best.box) > 0.1)) continue;
    placed.push(best);
    cache.set(id, best);
  }
  return placed;
}

// One-dimensional inverse kinematics. Search the drag path, then refine
// around the closest branch. Near a self-intersection keep the prior branch.
export function invertPath(model, state, point, target, scale, scaleY = scale) {
  if(model.input?.levels)return levelDrag(model.input.levels,point.id,target,scale);
  if(model.input?.intersections)return intersectionDrag(model.input.intersections,state,point.id,target,scale);
  const c = model.controls.find((k) => k.key === point.drag);
  if (model.input?.chain?.rail && point.id === "T")
    return railDrag(model.input.chain, target, scale);
  if (model.input?.span && point.id === "B") {
    const { lower, upper } = model.input.span;
    const x = clamp(target.x, c.min, c.max);
    const edge = Math.abs(x - lower) <= Math.abs(x - upper) ? lower : upper;
    const tolerance = Math.min(4 / scale, (c.max - c.min) / 60, (upper - lower) / 8);
    return edge >= c.min && edge <= c.max && Math.abs(x - edge) <= tolerance ? edge : x;
  }
  const joint = model.input?.rotaryHandles?.find(h => h.id === point.id);
  if (joint) {
    const {points} = model.frame(state);
    const pivot=points[joint.center], handle=points[point.id];
    const x=handle.x-pivot.x, y=handle.y-pivot.y;
    const u=target.x-pivot.x, v=target.y-pivot.y;
    // Ignore a drop on the pivot. The angular direction is undefined there.
    if (Math.hypot(u,v)*scale<3) return state[c.key];
    const delta=Math.atan2(x*v-y*u,x*u+y*v);
    let value=state[c.key]+delta/joint.rate;
    const period=2*Math.PI/Math.abs(joint.rate);
    // Unwrap within the interval so crossing its seam can continue a full turn.
    if(value<c.min-1e-9&&value+period<=c.max+1e-9)value+=period;
    if(value>c.max+1e-9&&value-period>=c.min-1e-9)value-=period;
    return clamp(Number(value.toPrecision(12)),c.min,c.max);
  }
  const drive = model.input?.transmission;
  if (drive && point.id === "I") {
    // Keep the accumulated revolutions. A global nearest-point search has
    // one equally close solution per turn and can jump across a whole lead.
    const { A, I } = model.frame(state).points;
    const x = I.x - A.x, y = I.y - A.y;
    const u = target.x - A.x, v = target.y - A.y;
    if (Math.hypot(u, v) * scale < 2) return state[c.key];
    const delta = Math.atan2(x * v - y * u, x * u + y * v);
    return clamp(state[c.key] + delta * drive.period / (2 * Math.PI), c.min, c.max);
  }
  if (drive?.source.kind === "screw" && point.id === "N") {
    const end = model.frame({ ...state, [c.key]: drive.target }).points.N;
    return clamp((target.x / end.x) * drive.target, c.min, c.max);
  }
  const span = c.max - c.min;
  const n = c.discrete ? Math.min(256, Math.round(span / c.step)) : 64;
  let best = state[c.key],
    score = Infinity;
  const trial = (x) => {
    let value = clamp(x, c.min, c.max);
    if (c.discrete) value = clamp(c.min + Math.round((value - c.min) / c.step) * c.step, c.min, c.max);
    let p;
    try {
      const trialState = { ...state, [c.key]: value };
      p = (model.probe ? model.probe(trialState) : model.frame(trialState).points)[point.id];
    } catch {
      return;
    }
    const d = Math.hypot((p.x - target.x) * scale, (p.y - target.y) * scaleY);
    const quality = d + (Math.abs(value - state[c.key]) / span) * 2.5;
    if (quality < score) {
      best = value;
      score = quality;
    }
  };
  trial(best);
  for (let i = 0; i <= n; i++) trial(c.min + (span * i) / n);
  let radius = span / n;
  for (let i = 0; i < 14; i++) {
    const x = best;
    radius /= 2;
    trial(x - radius);
    trial(x + radius);
  }
  return Number(best.toPrecision(12));
}
