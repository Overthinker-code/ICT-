import { createTurn } from "./model.mjs";
import { hasSpringSymbolicUnits, springGraphLabels } from "../physics-mcp/spring-ramp-source.mjs";
import { solveSpringRamp } from "../physics-mcp/spring-ramp.mjs";

export async function readSpringGraph({ id, images, fields, signal }) {
  const next = createTurn({
    sessionId: id + "-graph", history: [], memory: [], project: null, tools: [], lesson: true,
    images, signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    query: JSON.stringify(Object.fromEntries(fields.map(key => [key, springGraphLabels[key]]))),
    instructions: "只复读原图曲线的指定字段，返回 JSON 对象，键仅限用户给出的英文键，值是题图直接读到的系数。"
      + "符号单位用 v₀ 和 t₀ 归一，数值题沿用 m/s 和 s。取曲线第一次相交处，不能读分离的终点。"
      + "只读刻度，看不清则省略该键。不要计算、猜测或重录其他题设。",
  });
  const check = await next([], { final: true, note: "只返回原图读数 JSON。" });
  const document=check.text?.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? check.text;
  let readings;
  try { readings=JSON.parse(document); } catch {}
  return { usage: check.usage, readings };
}

const setupLabels = {
  ...springGraphLabels,
  exitA: "A 曲线右端分离速度",
  exitB: "B 曲线右端分离速度",
  travelA: "A 从开始接触到第一次共速的位移",
  slopeSin: "斜面倾角的正弦",
  attached: "弹簧固定的物块（A=0，B=1）",
  symbolic: "读数单位（以 m、v₀、t₀ 为基准=1，国际单位=0）",
  mass: "A 的质量，只有数值题需要",
  peakRatio: "第二次和第一次最高点的高度比，同高为 1",
  originalText: "完整可见的原题文字和各小问，不含推导",
};
const speedTerms = Object.entries({ incoming: [1, 0], common: [0, 1], exitA: [0, 2], exitB: [-1, 2] });
const positive = value => Number.isFinite(value) && value > 0;
const near = (a, b) => Math.abs(a - b) <= Math.max(1e-6, .003 * Math.abs(b));

export function validateSpringSetup(readings = {}) {
  if (readings.matchesFamily === false) return { code: "inapplicable", fields: [] };
  const { travelA, slopeSin, attached, mass, peakRatio, peakTime, originalText } = readings;
  const symbolic = hasSpringSymbolicUnits(typeof originalText === "string" ? originalText : "") ? 1 : readings.symbolic;
  const base = { travelA, slopeSin, attached, symbolic, peakRatio, peakTime, ...(!symbolic && { mass }) };
  const required = {
    travelA: positive(travelA),
    slopeSin: positive(slopeSin) && slopeSin < 1,
    peakRatio: positive(peakRatio),
    peakTime: positive(peakTime),
    attached: [0, 1].includes(attached),
    symbolic: [0, 1].includes(symbolic),
    mass: symbolic !== 0 || positive(mass),
    originalText: typeof originalText === "string" && !!originalText.trim() && originalText.length <= 3000,
  };
  const missing = Object.keys(required).filter(key => !required[key]);
  const observed = speedTerms.filter(([key]) => positive(readings[key]));
  const missingSpeed = speedTerms.filter(([key]) => !positive(readings[key])).map(([key]) => key);
  if (missing.length || observed.length < 2) {
    return { code: "missing", fields: [...missing, ...(observed.length < 2 ? missingSpeed : [])] };
  }

  const { incoming, common, exitA, exitB } = readings;
  const confirmedCrossing = positive(common) && positive(exitA) && near(exitA, 2 * common)
    && Math.abs(travelA / (common * peakTime) - (1 - 2 / Math.PI)) <= .035 * 2 / Math.PI;
  // During an elastic contact B decelerates through the common speed.
  // Its two endpoint readings can be recovered if both ticks were seen but
  // assigned in reverse and the other curve verifies their sum.
  if (confirmedCrossing && positive(incoming) && positive(exitB) &&
      incoming < common && exitB > common && near(incoming + exitB, 2 * common)) {
    const corrected = validateSpringSetup({ ...readings, incoming: exitB, exitB: incoming });
    if (corrected.plan) return { ...corrected, code: "reconciled", fields: ["incoming", "exitB"] };
  }

  // Each pair provides two equations in the incident and common speeds.
  // Retain a solution only if the independent displacement also fits it.
  const candidates = [];
  for (const [i, [keyA, [a, b]]] of observed.entries()) {
    for (const [keyB, [c, d]] of observed.slice(i + 1)) {
      const determinant = a * d - b * c;
      if (!determinant) continue;
      const incoming = (d * readings[keyA] - b * readings[keyB]) / determinant;
      const common = (a * readings[keyB] - c * readings[keyA]) / determinant;
      if (!(incoming > common && incoming < 2 * common)) continue;
      const parameters = { incoming, common, ...base };
      try { solveSpringRamp(parameters); } catch { continue; }
      const conflicts = observed.filter(([key, [initial, shared]]) =>
        !near(readings[key], initial * incoming + shared * common)).map(([key]) => key);
      const existing = candidates.findIndex(candidate =>
        near(candidate.parameters.incoming, incoming) && near(candidate.parameters.common, common));
      if (existing < 0) candidates.push({ parameters, conflicts });
      else if (conflicts.length < candidates[existing].conflicts.length) candidates[existing] = { parameters, conflicts };
    }
  }
  candidates.sort((a, b) => a.conflicts.length - b.conflicts.length);
  const [best, alternative] = candidates;
  const verifiedExits = best && positive(exitA) && positive(exitB) &&
    !best.conflicts.some(key => key === "exitA" || key === "exitB");
  if (best && (best.conflicts.length <= 1 || verifiedExits) &&
      (!alternative || alternative.conflicts.length > best.conflicts.length)) {
    return { code: best.conflicts.length ? "reconciled" : "verified", fields: best.conflicts,
      plan: { type: "spring_ramp_return", parameters: best.parameters, source: { originalText } } };
  }
  if (best) {
    const competing = candidates.filter(candidate => candidate.conflicts.length === best.conflicts.length);
    const fields = [...new Set(competing.flatMap(candidate => candidate.conflicts))];
    return { code: "conflict", fields: fields.length ? fields : missingSpeed };
  }
  const fields = confirmedCrossing ? ["incoming", "exitB"] : ["incoming", "common", "exitA", "exitB", "peakTime", "travelA"];
  return { code: "inconsistent", fields };
}

const selectedLabels = fields => Object.fromEntries(fields.map(key => [key, setupLabels[key]]));
const readingGuide = "按右端的 A、B 标签向左追踪曲线。B 入射速度取 t=0，第一次交点分别读横坐标时间和纵坐标共速速度，分离速度取两条曲线的右端。勿把最高刻度当作 B 的初值。只录原图直接信息，勿计算或猜测。";
const initialFields = Object.keys(setupLabels).filter(key => key !== "mass");

function normalizeSetupReadings(parsed) {
  let input = parsed;
  for (const key of ["readings", "observations", "data"]) {
    if (parsed[key] && typeof parsed[key] === "object" && !Array.isArray(parsed[key])) {
      input = { ...parsed, ...parsed[key] };
      break;
    }
  }
  const normalized = { ...input };
  for (const [key, label] of Object.entries(setupLabels)) {
    let value = input[key] ?? input[label];
    if (typeof value === "string" && key !== "originalText") {
      const term = value.normalize("NFKC").replaceAll("_", "").replace(/[{}$\s]/g, "");
      const match = /^(\d+(?:\.\d+)?|\.\d+)?(v0t0|v0|t0|m\/s|m|s|kg)?$/.exec(term);
      if (match && (match[1] || match[2])) value = match[1] ? Number(match[1]) : 1;
    }
    if (value !== undefined) normalized[key] = value;
  }
  return normalized;
}


export async function readSpringSetup({ id, images, signal, onTiming, onReview }) {
  const usage = [];
  async function read(fields, attempt) {
    const started = performance.now();
    let outcome = "failed";
    try {
      const next = createTurn({
        sessionId: id + "-spring-source-" + attempt, history: [], memory: [], project: null, tools: [],
        lesson: true, lessonGuide: "你负责从物理题图提取少量结构化原始数据。只返回 JSON 对象。",
        images, signal: AbortSignal.any([signal, AbortSignal.timeout(attempt === 1 ? 8000 : 9500)]),
        query: "复读题图，按下列字段返回平铺 JSON。" + JSON.stringify(selectedLabels(fields)),
        instructions: readingGuide + "符号题给 v₀、t₀ 或 v₀t₀ 对应的数值系数，只有原题文字用字符串。使用英文键原名，不需要嵌套分组。看不清的键省略。"
          + (attempt === 1 ? "若题图与弹性弹簧接触、光滑水平面和粗糙斜面往返的装置明确不符，只返回 {\"matchesFamily\":false}。数值题额外读 A 的质量 mass。" : "此次只复核列出的字段，保留其他题设。若字段是 B 的两个速度，只沿标为 B 的同一条曲线，分别读最左端和最右端，勿混用中央交点。"),
      });
      const result = await next([], { final: true, note: "仅返回可清晰辨认的原图字段 JSON。" });
      if (result.usage) usage.push(result.usage);
      const raw = result.text?.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? result.text;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error("Invalid graph readings");
      outcome = "read";
      return normalizeSetupReadings(parsed);
    } catch (error) {
      signal.throwIfAborted();
      outcome = error.name === "TimeoutError" ? "timeout" : error instanceof SyntaxError ? "invalid_json" : "failed";
      return {};
    } finally {
      onTiming({ stage: attempt === 1 ? "graph_vision" : "graph_retry", attempt, fields, outcome,
        duration: Math.round(performance.now() - started) });
    }
  }

  let readings = await read(initialFields, 1);
  function verify(attempt) {
    const started = performance.now();
    const result = validateSpringSetup(readings);
    const graph = Object.fromEntries([...speedTerms.map(([key]) => key), "peakTime", "travelA"]
      .filter(key => positive(readings[key])).map(key => [key, readings[key]]));
    onTiming({ stage: "graph_validation", attempt, fields: result.fields, outcome: result.code, graph,
      duration: Math.round(performance.now() - started) });
    return result;
  }
  let result = verify(1);
  if (!result.plan && result.fields.length) {
    onReview();
    const fields = result.fields.includes("symbolic") ? [...result.fields, "mass"] : result.fields;
    const second = await read(fields, 2);
    const corrections = Object.fromEntries(fields.filter(key => Object.hasOwn(second, key)).map(key => [key, second[key]]));
    readings = { ...readings, ...corrections };
    result = verify(2);
  }
  return { ...result, usage, labels: result.fields.map(key => setupLabels[key]) };
}
