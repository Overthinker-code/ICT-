import { programKinds } from "./scene-kinds.mjs";
import { extraKinds } from "./extra-verification.mjs";
import { explainState, explainTrial } from "../labs/coach.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { labViewSnapshot, validParameter } from "../shared/lab-parameters.mjs";
import { scalars } from "./tools.mjs";
import { lightObservation } from "../shared/instrument-scenes.mjs";
import { livePhysics, liveConcept } from "./experiment-probes.mjs";
import { readConceptScene } from "./concept-lab.mjs";
import { verifyExperiment, hasPhysicsCheck } from "./experiment-verification.mjs";
import { boxSection } from "../math-mcp/geometry.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { rollingRaceReadings } from "../labs/rolling-race.mjs";
import { isLight, lightDefaults, lightReadings } from "../physics-mcp/studio/light.mjs";

const bad = (status, message) => Object.assign(new Error(message), { status });
function opticalState(scene, values) {
  // Absent width/markers in a recorded slit view mean the learner cleared
  // them. Inheriting the prompt defaults here would revive stale controls.
  const reset = values.panel != null && values.panel !== 2 ? { marked: 0, slitWidth: 0 } : {};
  return lightDefaults({ ...scene, parameters: { ...scene.parameters, ...reset, ...values } });
}

const kinds = new Set([
  ...extraKinds,
  "lamps",
  "progression",
  "routeMotion",
  "sample_statistics",
  "constructed_plot",
  "ellipse_foci",
  "vector_complex",
  "cartPendulum",
  "curveArea",
  "ceiling",
  "fourierSquare",
  "trianglePair",
  "double_slit",
  "photoelectric",
  "solid_section",
  "calculus",
  "rollingRace",
  "slice",
  "neutralization",
  "workshop",
  ...programKinds,
  "sorting",
  "beat",
  "binary",
  "heapSort","mergeSort",
  "solarRoof",
  "telescope",
  "binaryStar",
  "linkage",
  "division",
  "transformer",
  "opticalBench",
]);
// Older domain canvases only exposed the selected row and bin count. The
// view is rendered by today's module, so derive its controls from the same
// original observations without amending archived evidence or preferences.
export function withSampleControls(record) {
  if (record.server !== "math" || !record.scene || !record.html) return record;
  const scene = JSON.parse(record.scene);
  if (scene?.type !== "sample_statistics" || !Array.isArray(scene.inputs?.values)) return record;
  const defaults = JSON.parse(record.defaults || "{}");
  if (Object.hasOwn(defaults, "value") && JSON.parse(record.parameter_keys || "[]").includes("value"))
    return record;
  try {
    const live = evaluateDomain(scene.type, { ...scene.parameters, ...defaults }, scene.inputs);
    return {
      ...record,
      defaults: JSON.stringify(live.defaults),
      parameter_keys: JSON.stringify(live.parameterKeys),
      quantities: JSON.stringify(live.quantities),
      measurement_keys: JSON.stringify(Object.keys(live.measurements)),
      measurements: JSON.stringify(live.measurements),
    };
  } catch {
    // A historical format that cannot be re-evaluated keeps its original controls.
    return record;
  }
}

export function canVerify(item) {
  const kind = item.server === "visual" ? item.tool : JSON.parse(item.scene || "null")?.type;
  return kinds.has(kind) || (item.server === "physics" && hasPhysicsCheck(kind));
}
export function labState(item, values) {
  const lab = item.server === "visual" ? readConceptScene(item.html) : null;
  const scene = JSON.parse(item.scene || "null");
  let kind = lab?.kind ?? scene?.type;
  const p = { ...scene?.parameters, ...JSON.parse(item.defaults), ...values };
  // A pre-drag client may send only the selected index. In that case the
  // value must come from that row, never from an earlier selection.
  if (kind === "sample_statistics" && Array.isArray(scene?.inputs?.values) &&
      values?.item !== undefined && values.item !== scene.parameters?.item && values.value === undefined)
    p.value = scene.inputs.values[p.item - 1];
  if (isLight(kind)) {
    kind = p.panel === 2 ? "photoelectric" : "double_slit";
    Object.assign(p, opticalState(scene, values));
  }
  return { kind, p, scene, input: lab?.input ?? scene?.inputs ?? {} };
}
function recompute(item, snapshot) {
  if (!canVerify(item)) return { checked: false };
  const { kind, p, input, scene } = labState(item, snapshot.values);
  let section, full, signedRegions;
  if (hasPhysicsCheck(kind)) snapshot.measurements = livePhysics(kind, scene, p, snapshot.measurements.t);
  if (item.server === "visual") {
    const derived = liveConcept(kind, input, p);
    full = derived?.measurements;
    section = derived?.section;
    // Never echo an arbitrary measured value as a verified observation.
    const keys = JSON.parse(item.measurement_keys || "[]");
    if (full)
      snapshot.measurements = Object.fromEntries(
        keys.filter((k) => Number.isFinite(full[k])).map((k) => [k, full[k]]),
      );
    else snapshot.measurements = {};
  }
  if (kind === "solid_section") {
    const result = boxSection(p);
    section = result.section;
    snapshot.measurements = result.measurements;
  }
  if (["constructed_plot", "ellipse_foci", "vector_complex", "calculus", "sample_statistics"].includes(kind)) {
    const model = evaluateDomain(kind, p, input);
    snapshot.measurements = model.measurements;
    signedRegions = model.signedRegions;
  }
  const verification = verifyExperiment({
    kind,
    parameters: p,
    input,
    measurements: full ?? snapshot.measurements,
    section,
    signedRegions,
  });
  if (!verification.ok) throw bad(422, verification.issues[0]?.message || "实验读数无法复核，请恢复题设。");
  if (kind === "rollingRace" && full.blocked) verification.noTrial = true;
  return verification;
}
export function contrasts(kind, p, input) {
  if (kind === "double_slit") {
    const base = { panel: 1, probe: 0, hits: 500, slitWidth: p.separation / 4 };
    return [
      ["路径标记", { ...base, marked: 1, blocked: 0 }],
      ["遮住一缝", { ...base, blocked: 1, marked: 0 }],
      ["两缝相干", { ...base, blocked: 0, marked: 0 }],
    ];
  }
  if (kind === "photoelectric")
    return [
      ["光强 30%", { brightness: 30, reverse: 0 }],
      ["光强 90%", { brightness: 90, reverse: 0 }],
    ];
  if (kind === "rollingRace") {
    const race = rollingRaceReadings(p, input);
    if (race.blocked) return [];
    return [
      ["同时释放", { raceProgress: 0 }],
      [
        "圆盘到达",
        {
          raceProgress: (100 * race.bodies.find((b) => b.id === "disk").arrival) / race.last,
          slopeLength: p.slopeLength,
        },
      ],
    ];
  }
  if (kind === "calculus") return [["交换积分限", { a: p.b, b: p.a }]];
  if (kind === "slice")
    return [
      ["水平低截面", { tilt: 0, position: 25 }],
      ["水平高截面", { tilt: 0, position: 75 }],
    ];
  if (kind === "solid_section")
    return [
      [
        "等比放大",
        {
          width: p.width * 2,
          depth: p.depth * 2,
          height: p.height * 2,
          offset: p.offset * 2,
        },
      ],
      ["水平低截面", { nx: 0, ny: 0, nz: 1, offset: p.height / 4 }],
      ["水平高截面", { nx: 0, ny: 0, nz: 1, offset: p.height * 0.75 }],
    ];
  if (kind === "neutralization")
    return [
      ["中和前", { addedVolume: (input.volume??25)-1 }],
      ["恰好中和", { addedVolume: (input.volume??25) }],
      ["中和后", { addedVolume: (input.volume??25)+1 }],
    ];
  return [];
}

export function experimentValues(a, values, keys = JSON.parse(a.parameter_keys ?? a.preference_keys)) {
  const defaults = JSON.parse(a.defaults),
    optional = JSON.parse(a.optional_parameters || "{}");
  if (!values || typeof values !== "object" || Array.isArray(values)) return {};
  // Iterate this scene's declared inputs first. Multi-head attention can contain
  // 8 × 12 scores, which the generic tool payload limit would silently truncate.
  const declared = keys.filter(
    (key) => Object.hasOwn(values, key) && validParameter(defaults, optional, key, values[key]),
  );
  return scalars(
    Object.fromEntries(declared.map((key) => [key, values[key]])),
    a.server === "visual" ? 100 : 28,
  );
}
export function currentObservation(item, body) {
  const observation = rawObservation(item, body);
  try {
    const audit = recompute(item, observation);
    if (audit.checked) observation.verification = audit;
  } catch (error) {
    if (error.status === 422) throw error;
    throw bad(422, "当前参数无法可靠复算，请恢复题设后再试。");
  }
  return observation;
}
function rawObservation(item, body) {
  const values = experimentValues(item, body.values);
  const allowed = item.measurement_keys
    ? JSON.parse(item.measurement_keys)
    : Object.keys(JSON.parse(item.measurements));
  const measurements = Object.fromEntries(
    Object.entries(scalars(body.measurements)).filter(([k, v]) => allowed.includes(k) && Number.isFinite(v)),
  );
  if (!Object.keys(values).length && !Object.keys(measurements).length)
    throw bad(400, "还没有可以引用的参数或读数");
  if (item.server === "physics" && item.scene && isLight(JSON.parse(item.scene).type)) {
    const base = JSON.parse(item.scene);
    const state = opticalState(base, values);
    return { values: lightObservation(state), measurements: lightReadings(state), ...labViewSnapshot(body) };
  }
  if (item.server === "visual" && Object.keys(values).length) {
    const lab = readConceptScene(item.html);
    let derived;
    try {
      derived = deriveObservation(lab, values);
    } catch {
      throw bad(400, "这组实验参数无法计算，请重置后再试。");
    }
    if (derived) {
      const snapshot = { values, measurements: derived, ...labViewSnapshot(body) };
      // Only carry an attempted prediction when the recomputed transition
      // matches this exact scene. Historical measurements stand on their own.
      if (body.trial && typeof body.trial === "object" && !Array.isArray(body.trial)) {
        const { kind, choice } = body.trial;
        const before = experimentValues(item, body.trial.before);
        snapshot.coaching = explainTrial(lab, values, derived, {
          kind,
          before,
          ...(choice !== undefined && { choice }),
        });
      }
      snapshot.coaching ??= explainState(lab, values, derived);
      if (!snapshot.coaching) delete snapshot.coaching;
      return snapshot;
    }
  }
  return { values, measurements, ...labViewSnapshot(body) };
}
