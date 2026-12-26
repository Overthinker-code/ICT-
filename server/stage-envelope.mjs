// A finite rail in a schematic may have reused construction points (extrema,
// equilibria). Extend the drawing only. Never move a shared physical anchor.
import { isDeepStrictEqual as same } from "node:util";
import { stageCompiler, onGrid } from "../labs/stage-model.mjs";
import { affineTravel } from "./stage-query.mjs";
import { inspectCoverage } from "./scene-coverage.mjs";

const item = (frame, i) => frame.objects.find((o) => o.index === i);
const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;

function travelRange(input, { track, object, control }) {
  const model = stageCompiler(input);
  const [axis] = model.controls;
  if (axis.key !== control || !(axis.step > 0)) return;
  const count = Math.ceil((axis.max - axis.min) / axis.step);
  if (count > 640) return;
  if (
    !axis.discrete &&
    (input.objects[object]?.show != null || !affineTravel(model, input.objects[track], input.objects[object]))
  )
    return;
  const [a, b] = item(model.frame(model.defaults), track).nodes;
  const x = b.x - a.x,
    y = b.y - a.y,
    size = x * x + y * y;
  if (!(size > 1e-10)) return;
  let lo = 0,
    hi = 1;
  // All legal detents, including the endpoint when it is off grid. A curved
  // path that happens to cross the guide at the review probes is not a rail.
  for (let i = 0; i <= count; i++) {
    const frame = model.frame({ [control]: i === count ? axis.max : onGrid(axis, axis.min + i * axis.step) });
    const rail = item(frame, track),
      body = item(frame, object);
    if (!rail || !body || !close(rail.nodes[0], a) || !close(rail.nodes[1], b)) return;
    const p = body.nodes[0],
      dx = p.x - a.x,
      dy = p.y - a.y;
    if (Math.abs(dx * y - dy * x) > 1e-8 * size) return;
    const t = (dx * x + dy * y) / size;
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  if (!(hi - lo > 1 + 1e-6) || hi - lo > 16) return;
  return [lo, hi].map((t) => ({ x: a.x + t * x, y: a.y + t * y }));
}

const inspect = (input, q) =>
  inspectCoverage(
    {
      stage: input,
      controls: input.controls,
      driver: input.driver,
    },
    undefined,
    q,
  )?.evidence.track;

export function repairEnvelope(source, input, question) {
  if (
    !question ||
    input.controls?.length !== 1 ||
    !Array.isArray(source.points) ||
    source.points.length > 42 ||
    !Array.isArray(source.objects) ||
    !source.objects.some((o) => o?.type === "track")
  )
    return;
  const conflict = inspect(input, question);
  if (!conflict?.repairable) return;
  const rail = source.objects[conflict.track];
  if (
    rail?.type !== "track" ||
    rail.shape ||
    rail.readout ||
    rail.show ||
    input.objects.length !== source.objects.length ||
    /[0-9]|[有限]长|端点/.test(rail.label ?? "")
  )
    return;
  const span = travelRange(input, conflict);
  if (!span) return;
  const candidate = structuredClone(source);
  const ids = ["railStart", "railEnd"];
  if (ids.some((k) => JSON.stringify(source).includes(k))) return;
  candidate.points.push(...span.map((p, i) => ({ id: ids[i], ...p })));
  Object.assign(candidate.objects[conflict.track], { from: ids[0], to: ids[1] });
  return candidate;
}

export function envelopeRestored(before, after, question) {
  const conflict = inspect(before, question);
  if (!conflict?.repairable || inspect(after, question)) return false;
  const { track, object } = conflict;
  // Compare the recompiled graph to its source, not just to the absence
  // of another diagnostic. Removing the guide must never count as a fix.
  if (before.objects.length !== after.objects.length || after.points.length !== before.points.length + 2)
    return false;
  const original = structuredClone(after);
  // Compiling arrows or intersections can add generated points after
  // the authored anchors. Compare both the source and compiled layers.
  const added = original.points.splice(before.shapeSource?.points ?? before.points.length, 2);
  const rail = original.objects[track],
    old = before.objects[track];
  if (rail?.type !== "track" || rail.from !== added[0].id || rail.to !== added[1].id) return false;
  if (
    added.some(
      (p) =>
        Object.keys(p).some((k) => !["id", "x", "y"].includes(k)) ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y),
    )
  )
    return false;
  if (before.shapeSource) {
    const source = original.shapeSource;
    const edge = source?.objects?.[track];
    if (
      !edge ||
      source.points !== before.shapeSource.points + 2 ||
      edge.from !== added[0].id ||
      edge.to !== added[1].id
    )
      return false;
    edge.from = before.shapeSource.objects[track].from;
    edge.to = before.shapeSource.objects[track].to;
    source.points -= 2;
  }
  rail.from = old.from;
  rail.to = old.to;
  if (!same(original, before)) return false;
  const a = stageCompiler(before),
    b = stageCompiler(after),
    [axis] = a.controls;
  if (!(axis.step > 0) || (axis.max - axis.min) / axis.step > 640) return false;
  const expected = travelRange(before, conflict);
  if (!expected) return false;
  const count = Math.ceil((axis.max - axis.min) / axis.step);
  for (let i = 0; i <= count; i++) {
    const set = { [axis.key]: i === count ? axis.max : onGrid(axis, axis.min + i * axis.step) };
    const left = a.frame(set),
      right = b.frame(set);
    const guide = item(right, track),
      body = item(right, object);
    if (
      !body ||
      !guide ||
      !close(expected[0], guide.nodes[0]) ||
      !close(expected[1], guide.nodes[1]) ||
      !same(left.measurements, right.measurements)
    )
      return false;
  }
  return true;
}
