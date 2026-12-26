import { heapTrace } from "../labs/heap-model.mjs";
import { mergeTrace } from "../labs/merge-model.mjs";
// Exercise the same solvers as a drag on the canvas; verify their outputs
// independently before serialising the interactive scene.
import { statisticsReadings } from "../labs/statistics.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { affineModel } from "../labs/affine-model.mjs";
import { auditDiscrete } from "./discrete-audit.mjs";
import { auditAffine } from "./affine-audit.mjs";
import { stageCompiler,stageReadings } from "../labs/stage-model.mjs";
import { auditStage } from "./stage-audit.mjs";
import { extraLive, extraControls } from "./extra-probes.mjs";
import { triangleReadings } from "../labs/triangle-pair.mjs";
import { fourierReadings } from "../labs/fourier-square.mjs";
import { binarySearch, binaryReading, beatReading, marketCeiling } from "../labs/models.mjs";
import { curveAreaReadings } from "../labs/curve-area.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
import { sequenceReading } from "../labs/progression.mjs";
import { routeReading } from "../labs/route-motion.mjs";
import { cartReadings } from "../labs/cart-pendulum.mjs";
import { rollingRaceReadings } from "../labs/rolling-race.mjs";
import { sliceModel } from "../labs/slice.mjs";
import { solarRoofModel } from "../labs/solar-roof.mjs";
import { binaryFrame } from "../labs/binary-star.mjs";
import { telescopeModel } from "../labs/telescope.mjs";
import { linkageSolver, linkageLimits } from "../labs/linkage.mjs";
import { opticalBenchReadings, benchPreset } from "../labs/optical-bench.mjs";
import { divisionCounts } from "../labs/division.mjs";
import { attentionExample } from "../labs/architecture.mjs";
import { ions } from "../labs/neutralization.mjs";
import { sortingTrace } from "../labs/sorting.mjs";
import { models } from "../physics-mcp/models.mjs";
import { traceModel } from "../labs/trace-model.mjs";
import { auditTrace } from "./trace-audit.mjs";
import { verifyExperiment, hasPhysicsCheck } from "./experiment-verification.mjs";

export function liveConcept(kind, input, p) {
  switch (kind) {
    case "statistics": return {measurements:statisticsReadings(p,input)};
    case "discreteScene": return {measurements:discreteModel(input.source).frame(p).read};
    case "affineScene": return {measurements:affineModel(input.source).frame(p).read};
    case "traceScene": return {measurements:traceModel(input.source).frame(p).read};
    case "dynamicScene": return {measurements:stageReadings(input,stageCompiler(input).frame(p).measurements)};
    case "trianglePair":
      return { measurements: triangleReadings(p) };
    case "fourierSquare":
      return { measurements: fourierReadings(p) };
    case "ceiling":
      return { measurements: marketCeiling(p.cap, input.supply, input.intercept, input.demand, input.offset) };
    case "curveArea":
      return { measurements: curveAreaReadings(p, input) };
    case "lamps":
      return { measurements: circuitReadings(p) };
    case "progression":
      return { measurements: sequenceReading(p, input) };
    case "routeMotion":
      return { measurements: routeReading(p, input) };
    case "cartPendulum":
      return { measurements: cartReadings(p) };
    case "rollingRace":
      return { measurements: rollingRaceReadings(p, input) };
    case "slice": {
      const { points, readings } = sliceModel(p);
      return { measurements: readings, section: points };
    }
    case "solarRoof": {
      const {readings,end} = solarRoofModel(p);
      return { measurements: {...readings,end} };
    }
    case "binaryStar":
      return { measurements: binaryFrame(p) };
    case "telescope":
      return { measurements: telescopeModel(p).readings };
    case "linkage":
      return { measurements: liveLinkage(input, p) };
    case "neutralization":
      return { measurements: ions(p.addedVolume, input.acid,input) };
    case "binary": return {measurements:binaryReading(binarySearch(input.items,p.target,input),p.step)};
    case "beat": return {measurements:beatReading(p)};
    case "heapSort": return {measurements:heapTrace(input).frames[p.step].read};
    case "mergeSort": return {measurements:mergeTrace(input).frames[p.step].read};
    case "sorting": {
      const trace = sortingTrace(input),
        step = Math.round(p.step);
      if (!Number.isInteger(step) || step < 0 || step >= trace.frames.length)
        throw new RangeError("排序步骤超出范围。");
      const { comparisons, shifts, swaps } = trace.frames[step];
      return {
        measurements: {
          ...trace,
          comparisons,
          ...(input.algorithm === "insertion" ? { shifts } : { swaps }),
        },
      };
    }
    case "opticalBench":
      return { measurements: opticalBenchReadings(p) };
    case "division": {
      const anchor = input.mode ? input.phases[p.step].anchor : p.step;
      return { measurements: divisionCounts(input.diploid, anchor, input.compare) };
    }
    case "transformer":
      return { measurements: { rows: attentionExample(p.mode, p.head, p.mask, p.scale) } };
    default:
      return extraLive(kind, input, p);
  }
}

function controls(kind, p, input) {
  switch (kind) {
    case "statistics": {
      // Re-select by input position. Repeated values are distinct observations.
      const {values}=input;
      const take=(index,value=values[index])=>({...p,index,value});
      return [p, take(0), take(values.length-1), take(p.index,Math.min(...values)),take(p.index, Math.max(...values))];
    }
    case "trianglePair":
      return [p, ...[-40, 0, 140].map((apexRatio) => ({ ...p, apexRatio, joining: 100 }))];
    case "fourierSquare":
      return [p, ...[0, 1, 1 / (2 * p.termCount), -0.5].map((phasePi) => ({ ...p, phasePi }))];
    case "ceiling":
      return [p, { cap: 0 }, { cap: (input.intercept-(input.offset??0)) / (input.supply + input.demand) },
        ...(input.next==null ? [] : [{cap:input.next}])];
    case "curveArea":
      return [p, ...[0, 25, 50, 100].map((sweep) => ({ sweep, probePercent: sweep }))];
    case "lamps":
      return [
        p,
        ...[0, 1].flatMap((parallel) =>
          [0, 1, 2, 3].map((i) => ({ ...p, parallel, removedA: i & 1, removedB: i >> 1 })),
        ),
      ];
    case "progression":
      return [p, { periodIndex: 1 }, { periodIndex: 2 }, { periodIndex: input.limit }];
    case "routeMotion":
      return [p, ...[0, 25, 50, 75, 100].map((travelPercent) => ({ travelPercent }))];
    case "cartPendulum":
      return [p, { ...p, cartAccel: 0 }, { ...p, cartAccel: -p.cartAccel || 4 }];
    case "rollingRace": {
      const model = rollingRaceReadings(p, input);
      const first = model.blocked ? [] : [100 * (model.first / model.last)];
      return [...new Set([p.raceProgress, 0, 50, ...first, 100])].map((raceProgress) => ({
        ...p,
        raceProgress,
      }));
    }
    case "slice":
      return [...new Set([p.position, 0, 50, 100])].map((position) => ({ ...p, position }));
    case "solarRoof":
      return [p,{...p,hour:12},{...p,hour:24,capacity:0},{...p,height:0}];
    case "binaryStar":
      return [p,...[0,90,180,270].map(phase=>({...p,phase})),{...p,inclination:0}];
    case "telescope":
      return [p,...[.6,1,1.4].map(k=>({...p,spacing:p.objective+k*p.eyepiece}))];
    case "linkage": {
      const model = linkageSolver(input, p);
      const angles = [
        p.angle,
        model.turn.angle,
        model.reverse.angle,
        ...Array.from({ length: 24 }, (_, i) => i * 15),
      ];
      return [...new Set(angles)].map((angle) => ({ ...p, angle }));
    }
    case "neutralization": {
      const v=input.volume??25;
      return [...new Set([p.addedVolume, 0, v-.01, v, v+.01, 2*v])].map((addedVolume) => ({ addedVolume }));
    }
    case "opticalBench": {
      const keys =
        input.mode === "pair"
          ? ["converge", "plane", "virtual", "parallel", "far"]
          : ["open", "half", "cover", "focus", "inside"];
      return [p, ...keys.map((key) => ({ ...p, ...benchPreset(key, p) }))];
    }
    case "division": {
      const count = input.mode === "mitosis" ? 7 : input.mode === "meiosis" ? 10 : 6;
      return [...new Set([p.step, ...Array.from({ length: count }, (_, i) => i)])].map((step) => ({ step }));
    }
    case "transformer": {
      const modes = input.variant === "classic" ? [0, 1, 2] : input.variant === "encoder" ? [0] : [1];
      const states = [p];
      for (const mode of modes)
        for (const head of [0, 1])
          for (const scale of [0, 1, 4])
            for (const mask of mode === 1 ? [0, 1] : [1])
              states.push({ ...p, mode, head, scale, mask, panel: 1 });
      return states;
    }
    case "binary": return binarySearch(input.items,p.target,input).map((_,step)=>({...p,step}));
    case "beat": return [p,{...p,f2:p.f1},{...p,f1:p.f2,f2:p.f1}];
    case "heapSort": return heapTrace(input).frames.map((_,step)=>({step}));
    case "mergeSort": return mergeTrace(input).frames.map((_,step)=>({step}));
    case "sorting":
    case "workshop":
      return [p];
    default:
      return extraControls(kind, p, input) ?? [];
  }
}

function probes(kind, p, input) {
  return controls(kind, p, input).map((parameters) => ({
    parameters,
    ...liveConcept(kind, input, parameters),
  }));
}

export function verifyConcept({ kind, defaults, input, quantities }) {
  if(kind==="discreteScene")return auditDiscrete(input,defaults,quantities);
  if(kind==="affineScene")return auditAffine(input,defaults);
  if(kind==="traceScene")return auditTrace(input,defaults);
  if(kind==="dynamicScene")return auditStage(input,defaults);
  let samples;
  try {
    samples = probes(kind, defaults, input);
  } catch {
    const report = verifyExperiment({ kind, input, parameters: defaults });
    return {
      ...report,
      checked: false,
      ok: false,
      rules: [],
      scope: "场景无法生成",
      issues: report.issues.length
        ? report.issues
        : [{ code: "probe", message: "复算关键状态失败，请核对题设。" }],
    };
  }
  if (!samples.length) return;
  let initial;
  for (const [i, sample] of samples.entries()) {
    const report = verifyExperiment({ kind, input, ...sample });
    if (!report.ok) return { ...report, probe: i + 1, parameters: sample.parameters };
    initial ??= report;
  }
  return { ...initial, samples: samples.length };
}

// Client measurements are not a source of truth. Validate the controls and
// re-evaluate the selected frame against the server's version of the model.
export function livePhysics(kind, scene, p, t) {
  if (!hasPhysicsCheck(kind)) return null;
  if (scene?.type && scene.type !== kind) throw new RangeError("场景类型不一致。");
  const model = models[kind],
    parameters = {};
  const raw = { ...scene?.parameters, ...p };
  for (const [key, field] of Object.entries(model.fields)) {
    const value = Object.hasOwn(raw, key) ? raw[key] : field.defaultValue;
    if (value === undefined && field.optional) continue;
    if (
      !Number.isFinite(value) ||
      value < field.min ||
      value > field.max ||
      (field.values && !field.values.includes(value)) ||
      (field.integer && !Number.isInteger(value))
    )
      throw new RangeError("请核对" + field.label + "的取值范围。");
    parameters[key] = value;
  }
  const trajectory = model.solve(parameters);
  const start = kind === "coupled_spring_collision" ? -0.5 : 0;
  const time = t === undefined ? (trajectory.initial ?? start) : t;
  if (!Number.isFinite(time) || time < start || time > trajectory.end + 1e-10)
    throw new RangeError("该时刻超出实验范围。");
  const at = Math.min(time, trajectory.end);
  const readings = trajectory.at(at);
  return {
    t: at,
    ...Object.fromEntries(
      Object.keys(model.metrics)
        .filter((k) => Number.isFinite(readings[k]))
        .map((k) => [k, readings[k]]),
    ),
  };
}

export function liveLinkage(input, p) {
  const ranges = { ...linkageLimits(input), angle: [0, 360], rpm: [3, 30] };
  if (
    !["slider", "rocker"].includes(input.mechanism) ||
    Object.entries(ranges).some(
      ([key, [min, max]]) => !Number.isFinite(p[key]) || p[key] < min || p[key] > max,
    )
  )
    throw new RangeError("杆长、角度或转速不在实验范围内。");
  return linkageSolver(input, p).at(p.angle).readings;
}
