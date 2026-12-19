import { stageCompiler } from "../labs/stage-model.mjs";

const scales = new Map([
  ["s", 1],
  ["秒", 1],
  ["ms", 0.001],
  ["毫秒", 0.001],
  ["min", 60],
  ["分钟", 60],
  ["h", 3600],
  ["小时", 3600],
]);

// Derive playback landmarks from parsed saturation operators, never estimates in a caption.
// A valid witness has to be both a fixed upper bound and a measured time in the clock's unit.
export function clockModel(input, question, authoredStops) {
  const [clock] = input.controls;
  const unit = scales.get(clock?.unit);
  if (input.controls.length !== 1 || !unit || clock.discrete || authoredStops?.length)
    return { model: stageCompiler(input) };
  const caps = new Set();
  const model = stageCompiler(input, (op, [a, b, c]) => {
    if (op === "min" && (a === clock.key || b === clock.key)) caps.add(a === clock.key ? b : a);
    if (op === "clamp" && a === clock.key) caps.add(c);
  });
  caps.delete(null);
  if (!caps.size) return { model };
  // Only constants and previously certified constant expressions are eligible. In
  // particular a time-dependent bound with equal values at start and end is unsafe.
  const fixed = new Set();
  for (const { key, expr } of input.values) {
    const names = String(expr).match(/[A-Za-z][A-Za-z0-9_]*/g) ?? [];
    if (names.every((x) => x !== clock.key && (!input.values.some((v) => v.key === x) || fixed.has(x))))
      fixed.add(key);
  }
  const readings = input.readings.filter(
    (r) => scales.get(r.unit) === unit && fixed.has(r.expr) && caps.has(r.expr),
  );
  if (!readings.length) return { model };
  const shot = model.frame();
  const locked = /\d(?:\.\d+)?\s*(?:秒|毫秒|分钟|小时|ms\b|min\b|s\b|h\b)/iu.test(question);
  const at = new Map();
  for (const r of readings) {
    const end = shot.measurements[r.key];
    if (!Number.isFinite(end) || end <= clock.min) continue;
    if (end > clock.max && (locked || end - clock.min > 8 * (clock.max - clock.min))) continue;
    const label = r.label;
    at.set(end, at.has(end) ? at.get(end) + "、" + label : label);
  }
  if (!at.size) return { model };
  const max = Math.max(clock.max, ...at.keys());
  // input is normalized by stageLab, and is never the caller's control object.
  // scanStage subsequently checks the extended interval and every witness.
  clock.max = max;
  const stops = [...new Set([clock.min, ...at.keys(), max])].sort((a, b) => a - b);
  if (stops.length > 5) stops.splice(4, stops.length - 5);
  return {
    model,
    stops: stops.map((value) => {
      const stamp = Number(value.toPrecision(6)) + clock.unit;
      const event = at.get(value);
      return {
        title: event ? event.slice(0, 15) + " · " + stamp : clock.label + " " + stamp,
        set: { [clock.key]: value },
        note: event
          ? event + "为 " + stamp + "，对照这一刻的位置与读数。"
          : "观察同一时刻各个物体的位置和读数。",
      };
    }),
  };
}
