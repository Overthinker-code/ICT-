import { traceModel, showNumber, labels } from "../labs/trace-model.mjs";
import { traceLandmarks } from "./trace-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";

export const traceGuide =
  "离散步骤、序列与矩阵交互只填 title 和 trace。以下按 kind 选择一种，at 可选，表示首屏聚焦第几步或第几个编号，从 1 计。grid:{kind:'grid',shape:[行数,列数],order:'row'或'column',base:1或0,at}。scan:{kind:'scan',cells:二维数组,kernel:权重矩阵,op:'dot',stride:1} 逐窗对应相乘求和，不翻核无填充，池化则不给 kernel，改用 shape:[高,宽] 和 op:'max'|'min'|'mean'|'sum'。window:{kind:'window',items:[各元素],width,op:'distinct'|'sum'|'mean'|'min'|'max'}。cache:{kind:'cache',items:请求序列,capacity,policy:'lru'或'fifo'} 初始为空。arrange:{kind:'arrange',items:初始序列,operations:[['swap',i,j],['move',i,j],['reverse',i,j],['pop'],['shift'],['push',值],['unshift',值]]}，位置从 1 起，左端为头。cycle:{kind:'cycle',items:顺序数组,start:首项时刻,until:终点整数时刻,changes:[[时刻,之后每步增量]]} 默认每步+1，可在切换时刻之后用 -1 反向。按题目原始输入生成，不自己编结果。";
const laws = {
  grid: "先减起始编号。逐行用列数作除数，逐列用行数作除数；商与余数是从零起的偏移，界面行列从 1 起。",
  scan: "从左上到右下，不越界、不填充。dot 不翻转核，切换逐格、全部仅影响已显示的输出数目。row、column 是窗口左上角在输入中的一基位置。",
  window: "只保留完整窗口，按指定步长滑动。点选下方的某个结果，可以回看它用到哪些元素。",
  cache:
    "从空集合开始，顺序从左到右。LRU 按最近一次访问更新次序，FIFO 按首次放入的先后排列；两者满时都先移除最左项。",
  arrange: "位置从 1 起。对照操作前与操作后。可切到原始编号辨别值相同的元素。",
  cycle: "首项是起点状态。切换时刻本身保持已经到达的状态，新的步幅影响它之后的状态。",
};
const list = (arr) => arr.map(showNumber).join("、") || "空";
function detail(s, cursor, f) {
  const r = f.read;
  switch (s.kind) {
    case "grid":
      return "编号 " + r.number + " 在第 " + r.row + " 行第 " + r.column + " 列。";
    case "scan":
      return (
        "从第 " +
        r.row +
        " 行、第 " +
        r.column +
        " 列开始，" +
        labels[f.op] +
        "为 " +
        showNumber(r.output) +
        "。"
      );
    case "window":
      return (
        "第 " + r.left + " 到第 " + r.right + " 项，" + labels[f.op] + "为 " + showNumber(r.output) + "。"
      );
    case "cycle":
      return "时刻 " + r.tick + " 对应「" + s.items[r.position - 1] + "」。";
    case "cache":
      return (
        "访问 " +
        s.items[cursor - 1] +
        (r.hit ? " 命中。" : " 未命中。") +
        (f.evicted !== undefined ? "移出 " + f.evicted + "。" : "") +
        "此时从左到右为 " +
        list(f.after) +
        "。"
      );
    case "arrange":
      return "第 " + cursor + " 步后，序列为 " + list(f.after.map((x) => x.value)) + "。";
  }
}
function summaryOf(f, s) {
  if (s.kind === "arrange")
    return { read: f.read, after: f.after.map((x) => x.value), removed: f.removed?.value };
  if (s.kind === "cache") return { read: f.read, after: f.after, evicted: f.evicted };
  if (s.kind === "cycle") return { read: f.read, visible: s.items[f.read.position - 1] };
  return { read: f.read };
}
export function composeTrace(title, source, question = "") {
  const model = traceModel(source);
  const { total, controls, quantities, lenses } = model;
  const landmarks = traceLandmarks(model);
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  const at = (cursor) => model.frame({ ...defaults, cursor });
  const steps = landmarks.map((cursor, i) => {
    const f = at(cursor);
    const label =
      source.kind === "cycle"
        ? "时刻 " + f.read.tick
        : source.kind === "grid"
          ? "编号 " + f.read.number
          : "第 " + cursor + (source.kind === "scan" ? " 格" : " 步");
    return ["stop" + i, label, detail(source, cursor, f)];
  });
  const initial = at(defaults.cursor);
  const opening = detail(source, defaults.cursor, initial);
  const lab = {
    kind: "traceScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
  const result = buildConceptArtifact(lab);
  result.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  result.displaySummary = total + " 个位置 · 已复算 " + result.verification.samples + " 组状态";
  // Numeric output is cheap; avoid repeating the entire input matrix at
  // every location. Include symbolic sequences when that is the result.
  const all = total <= 32 ? Array.from({ length: total }, (_, i) => i + 1) : landmarks;
  const evidence = {
    law: laws[source.kind],
    initial: summaryOf(initial, source),
    observations: all.map((cursor) => ({ cursor, ...summaryOf(at(cursor), source) })),
    ...(initial.results && {
      outputs: initial.results,
      shape: initial.rows ? [initial.targetH, initial.targetW] : [initial.results.length],
    }),
    ...(lenses && { view: lenses.items[lenses.value], switch: lenses.items }),
  };
  result.verified = {
    type: lab.kind,
    evidence,
    stage: { source, landmarks },
    verification: result.verification,
    controls,
    solvedByConstraint:
      !["arrange"].includes(source.kind) &&
      !/详细推导|严谨证明|证明题|逐式|prove|derive in detail/i.test(question),
    values: Object.fromEntries(
      Object.entries(quantities).map(([k, v]) => [k, { ...v, value: initial.read[k] }]),
    ),
  };
  return result;
}

export function updateTrace(prior, change) {
  if (
    !change.trace ||
    typeof change.trace !== "object" ||
    Array.isArray(change.trace) ||
    !Object.keys(change.trace).length ||
    Object.keys(change).some((k) => !["version", "title", "trace"].includes(k)) ||
    (change.trace.kind && change.trace.kind !== prior.input.source.kind)
  )
    throw Error("修改同一个离散过程请保留 kind，并仅给 trace 的改动项。");
  const source = { ...prior.input.source, ...change.trace };
  const current = prior.state ?? prior.defaults;
  if (source.kind === "grid" && change.trace.order == null) source.order = current.view ? "column" : "row";
  if (source.kind === "cache" && change.trace.policy == null) source.policy = current.view ? "fifo" : "lru";
  if (change.trace.at === undefined) {
    delete source.at;
    source.at = Math.min(current.cursor, traceModel(source).total);
  }
  return source;
}
