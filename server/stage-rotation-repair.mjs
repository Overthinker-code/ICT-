import { stageCompiler } from "../labs/stage-model.mjs";
import { rotationChecks } from "./scene-invariant-rotation.mjs";
import { inSI } from "./scene-invariant-relations.mjs";

const same = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 1e-7;

// Only a decorative leaf may be rebuilt. A joint, a draggable endpoint or
// an input to another expression belongs to the model, not the illustration.
function privateTip(stage, tip, j, hub) {
  const p = stage.points.find((p) => p.id === tip);
  if (!p || (p.center ? p.center !== hub : p.x == null || p.y == null) || p.drag || p.dragY) return false;
  const rest = JSON.stringify({
    ...stage,
    points: stage.points.filter((x) => x !== p),
    objects: stage.objects.filter((_, k) => k !== j),
  });
  const refs = rest.match(/[a-zA-Z_]\w*/g) ?? [];
  return !refs.some((id) => id === tip || id.startsWith(tip + "_"));
}

function probe(stage, ticks) {
  const model = stageCompiler(stage);
  return ticks.map((at) => {
    const set = { [model.driver.key]: at };
    const { points, objects, vars } = model.probeState(set);
    return { set, points, vars, objects: new Map(objects.map((o) => [o.index, o])) };
  });
}

function replacement(stage, rows, { i, j, tip, radius, angles, named, rotor }) {
  const wheel = stage.objects[i],
    mark = stage.objects[j];
  if (
    mark.tangentTo ||
    mark.shape ||
    /参考|基准|静止|不动|固定方向|刻度|reference/i.test(mark.label) ||
    (mark.at && !stage.points.some((p) => p.id === tip && p.center === wheel.at)) ||
    wheel.angle == null ||
    wheel.show != null ||
    mark.show != null ||
    stage.objects.filter((o) => o.at === wheel.at && ["gear", "wheel"].includes(o.type)).length !== 1 ||
    !privateTip(stage, tip, j, wheel.at)
  )
    return;
  // A telescoping arm can be almost circular. Never replace its modeled
  // radius by the starting radius on a visually approximate match.
  if (
    rows.some((row, k) => {
      const p = row.points[tip],
        c = rotor[k].nodes[0];
      return Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - radius) > 1e-9 * radius;
    })
  )
    return;
  const delta = rotor.map((o) => o.angle - rotor[0].angle);
  if (!delta.some((a) => Math.abs(Math.sin(a)) > 0.02)) return;
  const mirror = angles.every((a, k) => same(a - angles[0] + delta[k]));
  const frozen = (named || mark.readout) && angles.every((a) => same(a - angles[0]));
  if (!mirror && !frozen) return;
  // Require agreement of two signed sources over the full sweep, including
  // wrap-around. A non-unique readout or a conflicting binding blocks repair.
  const readings = stage.readings.filter((r) => {
    const unit = inSI(r.unit, "rad");
    if (
      !unit ||
      r.expr == null ||
      /相对|夹角|绝对值|大小|顺时针为正|投影|方位/.test(r.label) ||
      (mark.readout
        ? r.key !== mark.readout
        : !/指针|标记|辐条|转角|角位移|pointer|marker|rotation/i.test(r.label))
    )
      return false;
    return rows.every((row, k) => same((row.vars[r.key] - rows[0].vars[r.key]) * unit - delta[k]));
  });
  if (readings.length !== 1) return;
  const phase = angles[0] - rotor[0].angle;
  return { id: tip, center: wheel.at, radius, angle: "(" + wheel.angle + ")+(" + phase + ")" };
}

// Transactional. The compiler and the invariant checker still run on the
// result. Unsupported motion stays untouched for normal model repair.
export function repairRotorMarkers(stage, question) {
  if (
    /保持.{0,5}(朝向|方向)|不转动|参考指针|固定方向|不旋转/.test(question) ||
    stage.controls.length !== 1 ||
    stage.shapeSource ||
    stage.linkage ||
    stage.assembly ||
    stage.optics ||
    stage.rigging ||
    stage.rolling ||
    !stage.objects.some((o) => ["wheel", "gear"].includes(o.type)) ||
    !stage.readings.some((r) => inSI(r.unit, "rad") > 0)
  )
    return [];
  const verified = { stage, controls: stage.controls, driver: stage.driver };
  const markers = [];
  const check = rotationChecks(verified, question, (m) => markers.push(m));
  if (!check) return [];
  try {
    // Never infer a rigid law across switches, impacts or piecewise motion.
    if (
      /\b(?:select|step|floor|ceil|round|sign|min|max|clamp)\s*\(/.test(
        JSON.stringify([stage.points, stage.values, stage.readings, ...stage.objects.map((o) => o.angle)]),
      )
    )
      return [];
    const c = stage.controls[0],
      step = c.step ?? (c.max - c.min) / 128,
      count = Math.ceil((c.max - c.min) / step);
    if (!(count >= 2 && count <= 1024)) return [];
    const ticks = new Set([c.min, c.max, c.value]);
    for (let k = 1; k < count; k++) ticks.add(c.min + k * step);
    for (const stop of stage.stops ?? []) ticks.add(stop.set[c.key]);
    if (!c.discrete) for (const f of [0.183, 0.571, 0.833]) ticks.add(c.min + (c.max - c.min) * f);
    const samples = [...ticks].sort((a, b) => a - b);
    const before = probe(stage, samples);
    let failed = false;
    check(before, (kind, set, why) => {
      if (kind === "rotorMark" && why) failed = true;
    });
    if (!failed) return [];
    const edits = new Map();
    for (const m of markers) {
      const p = replacement(stage, before, m);
      if (p) edits.set(p.id, p);
    }
    if (!edits.size) return [];
    const trial = { ...stage, points: stage.points.map((p) => edits.get(p.id) ?? p) };
    const after = probe(trial, samples);
    if (
      after.some(
        (row, k) =>
          stage.readings.some((r) => row.vars[r.key] !== before[k].vars[r.key]) ||
          stage.points.some(
            ({ id }) =>
              !edits.has(id) &&
              (row.points[id].x !== before[k].points[id].x || row.points[id].y !== before[k].points[id].y),
          ),
      )
    )
      return [];
    const confirmed = new Set();
    let mismatch = false;
    rotationChecks({ ...verified, stage: trial }, question, (m) => confirmed.add(m.tip))(
      after,
      (kind, set, why) => {
        if (why) mismatch = true;
      },
    );
    if (mismatch || [...edits.keys()].some((id) => !confirmed.has(id))) return [];
    stage.points = trial.points;
    return [...edits.keys()];
  } catch {
    return [];
  }
}
