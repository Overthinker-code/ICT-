import { traceModel, showNumber, labels } from "../labs/trace-model.mjs";
import { traceLandmarks } from "./trace-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
import { activeRouteSource, composeRoute, resolveRoute, reviseRoute, routeGuide } from "./trace-route.mjs";
import { isStepTrace } from "../labs/trace-steps-model.mjs";
import { composeSteps, resolveSteps, stepsGuide, updateSteps } from "./trace-steps.mjs";
import { activeTopoSource, composeTopo, resolveTopo, topoGuide, updateTopo } from "./trace-topo.mjs";
import { composeSparse, resolveSparse, sparseGuide, updateSparse } from "./trace-sparse.mjs";

export const traceGuide =
  topoGuide +
  sparseGuide +
  stepsGuide +
  routeGuide +
  "离散步骤、序列与矩阵交互只填 title 和 trace。paths:{kind:'paths',shape:[点的行数,点的列数],blocked:[[行,列]]} 右下走法，每维 1–10，左上为 [1,1]，无障碍省略 blocked。lcs:{kind:'lcs',a:原串,b:原串} 最长公共子序列，每串 1–12 个字符，也可用同类短标签数组。normalize:{kind:'normalize',cells:原始得分方阵,causal:true,temperature:1,at:查询行号} 逐行 Softmax，因果遮挡含自己。若原始分全相同，可用 size:序列长度 和 equal:true 代替 cells。series:{kind:'series',items:[连续各期读数],unit, label,view:'level'或'delta'} 等间隔序列的值与增量对照。以下按 kind 选择一种，at 可选，表示首屏聚焦第几步或第几个编号，从 1 计。grid:{kind:'grid',shape:[行数,列数],order:'row'或'column',base:1或0,at}。scan:{kind:'scan',cells:二维数组,kernel:权重矩阵,op:'dot',stride:1} 逐窗对应相乘求和，不翻核无填充，池化则不给 kernel，改用 shape:[高,宽] 和 op:'max'|'min'|'mean'|'sum'。window:{kind:'window',items:[各元素],width,op:'distinct'|'sum'|'mean'|'min'|'max'}。cache:{kind:'cache',items:请求序列,capacity,policy:'lru'或'fifo'} 初始为空。相邻交换求最少次数只给 {kind:'arrange',items:初始序列,target:目标序列}，由工具构造并校验最短路线。其它顺序操作 arrange:{kind:'arrange',items:初始序列,operations:[['swap',i,j],['move',i,j],['reverse',i,j],['pop'],['shift'],['push',值],['unshift',值]]}，位置从 1 起，左端为头。cycle:{kind:'cycle',items:顺序数组,start:首项时刻,until:终点整数时刻,changes:[[时刻,之后每步增量]]} 默认每步+1，可在切换时刻之后用 -1 反向。按题目原始输入生成，不自己编结果。";
const laws = {
  paths: "点坐标从 1 起，先行后列。起点计 1，封点计 0，其余取上方与左方之和，越界计 0。只向右或向下，每条路线的步数都为行数加列数减 2。ways 只表示当前格，totalWays 为终点路径总数。编辑障碍后整表即时重算。",
  lcs: "行为 a 的前缀，列为 b 的前缀。空前缀长度为 0。末项相同取左上加 1，不同取上与左的较大值。并列合并后按内容去重，重复字符的不同匹配位置不另计。长度为 0 时唯一答案为空序列。length 和 distinct 是当前前缀读数，全串结论看 final。",
  normalize:
    "每一行对应一个查询位置。先确定允许看到的列，再仅对这些列做 Softmax，其他列的概率严格为 0。因果遮挡时第 i 行只允许前 i 列（含自己），查看行从 1 开始。",
  series:
    "等间隔观测值。第 i 段用第 i+1 期的数减第 i 期。第 1 期之前无对照，不能把第一项当成从零开始的增量。",
  grid: "先减起始编号。逐行用列数作除数，逐列用行数作除数；商与余数是从零起的偏移，界面行列从 1 起。",
  scan: "从左上到右下，不越界、不填充。dot 不翻转核，切换逐格、全部仅影响已显示的输出数目。row、column 是窗口左上角在输入中的一基位置。",
  window: "只保留完整窗口，按指定步长滑动。点选下方的某个结果，可以回看它用到哪些元素。",
  cache:
    "从空集合开始。after 数组顺序为旧→新。最左端为下一个淘汰候选，最右端为最近访问（LRU）或最近插入（FIFO）。",
  arrange: "位置从 1 起。对照操作前与操作后。可切到原始编号辨别值相同的元素。",
  cycle: "首项是起点状态。切换时刻本身保持已经到达的状态，新的步幅影响它之后的状态。",
};
const list = (arr) => arr.map(showNumber).join("、") || "空";
function examples(s, f) {
  return f.solutions.slice(0, 4).map((seq) => typeof s.a === "string" ? seq.join("") : seq);
}
function terminal(s, f) {
  if (s.kind === "paths")
    return {
      read: f.read,
      table: f.table.slice(1).map((row) => row.slice(1)),
      blocked: f.blocked,
      open: f.open,
      removed: f.open - f.count,
      shortestSteps: f.count ? f.rows + f.cols - 2 : null,
      route: f.route,
    };
  return {
    read: f.read,
    table: f.table,
    distinct: f.count,
    examples: examples(s, f),
    firstMatches: f.matches,
    includesEmptyPrefixes: true,
  };
}
function detail(s, cursor, f) {
  const r = f.read;
  switch (s.kind) {
    case "paths": {
      const where = "第 " + r.row + " 行第 " + r.column + " 列";
      let message;
      if (f.closed) message = where + "已封，计 0。";
      else if (cursor === 1) message = "从左上角出发，起点计 1。每一步只向右或向下。";
      else
        message = where + "，上方 " + f.table[r.row - 1][r.column] + " 条，左方 " +
          f.table[r.row][r.column - 1] + " 条，合计 " + r.ways + " 条。";
      if (cursor === f.rows * f.cols)
        message += f.count
          ? "到右下角共有 " + f.count + " 条路径，每条走 " + (f.rows + f.cols - 2) + " 步。"
          : "右下角不可达。";
      return message;
    }
    case "lcs": {
      const { row, column } = r;
      const prefix = "前 " + row + " 项与前 " + column + " 项的末项";
      const reason = f.equal
        ? "相同，左上角的 " + f.table[row - 1][column - 1] + " 加 1 得 " + r.length + "。"
        : "不同，上方 " + f.table[row - 1][column] + " 与左方 " + f.table[row][column - 1] + " 取较大值 " + r.length + "。";
      if (cursor !== f.rows * f.cols) return prefix + reason;
      if (!r.length) return prefix + reason + "没有非空公共子序列，最长长度为 0。";
      const named = examples(s, f).map((x) => Array.isArray(x) ? JSON.stringify(x) : x).join("、");
      return prefix + reason + "最长公共子序列长度为 " + r.length + "，" +
        (f.count === 1 ? "唯一解为 " : "按内容去重共有 " + f.count + " 种，" + (f.count > 4 ? "例如 " : "分别为 ")) +
        named + "。";
    }
    case "normalize":
      return (
        "查询第 " +
        r.query +
        " 行，" +
        r.visible +
        " 个位置参与归一化。该行权重依次为 " +
        list(f.weights) +
        "。"
      );
    case "series":
      return (
        "从第 " +
        cursor +
        " 期到第 " +
        (cursor + 1) +
        " 期，" +
        f.label +
        "从 " +
        showNumber(r.from) +
        f.unit +
        " 变为 " +
        showNumber(r.to) +
        f.unit +
        "，相差 " +
        showNumber(Math.abs(r.change)) +
        f.unit +
        "。"
      );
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
      if (s.target)
        return (
          (cursor === 1 ? "初始顺序为 " : "已交换 " + r.swaps + " 次，顺序为 ") +
          list(f.after.map((x) => x.value)) +
          "。与目标相比还有 " +
          r.remaining +
          " 对次序相反。"
        );
      return "第 " + cursor + " 步后，序列为 " + list(f.after.map((x) => x.value)) + "。";
  }
}
function summaryOf(f, s) {
  if (s.kind === "paths" || s.kind === "lcs")
    return {
      read: f.read,
      predecessors: f.predecessors.map(([r, c]) => [r, c, f.table[r][c]]),
      ...(s.kind === "paths" ? { closed: f.closed } : { equal: f.equal }),
    };
  if (s.kind === "normalize")
    return { read: f.read, weights: f.weights.map((n) => Number(n.toPrecision(8))) };
  if (s.kind === "arrange")
    return { read: f.read, after: f.after.map((x) => x.value), removed: f.removed?.value };
  if (s.kind === "cache")
    return { read: f.read, after: f.after, oldest: f.after[0], newest: f.after.at(-1), evicted: f.evicted };
  if (s.kind === "cycle") return { read: f.read, visible: s.items[f.read.position - 1] };
  return { read: f.read };
}
export function composeTrace(title, source, question = "", previous) {
  const topo = resolveTopo(source, question);
  if (topo) return composeTopo(title, topo, question);
  const route = resolveRoute(source, question, previous);
  if (route) return composeRoute(title, route, question);
  const sparse = resolveSparse(source, question);
  if (sparse) return composeSparse(title, sparse, question);
  const process = resolveSteps(source, question);
  if (process) return composeSteps(title, process, question);
  const model = traceModel(source);
  const lab = traceLesson(title, model);
  const { defaults, steps, input: { landmarks } } = lab;
  const { total, controls, quantities, lenses } = model;
  const isTable = source.kind === "paths" || source.kind === "lcs";
  const at = (cursor) => model.frame({ ...defaults, cursor });
  const initial = at(defaults.cursor);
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
  const all = total <= (isTable ? 9 : 32) ? Array.from({ length: total }, (_, i) => i + 1) : landmarks;
  const evidence = {
    law:
      source.kind === "arrange" && source.target
        ? "按目标顺序标号，同值按出现先后配对。起点的逆序对数是下界。交换相邻两项只影响这一对，每次至多消去一个逆序。演示每次消去一个，最后为零，故步数恰好最少。观察位置 1 是初始状态。"
        : laws[source.kind],
    initial: summaryOf(initial, source),
    ...(isTable && { final: terminal(source, at(total)) }),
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
    controls: isTable ? controls.flatMap((c) => {
      if (c.key.startsWith("wall")) return [];
      if (c.key !== "sample") return [c];
      return initial.count > 1 ? [{ ...c, max: initial.count }] : [];
    }) : controls,
    solvedByConstraint:
      (source.kind !== "arrange" || !!source.target) &&
      !/详细推导|严谨证明|证明题|逐式|prove|derive in detail/i.test(question),
    values: Object.fromEntries(
      Object.entries(quantities).map(([k, v]) => [k, { ...v, value: initial.read[k] }]),
    ),
  };
  return result;
}

// Decode the board currently shown to the learner, including manual edits.
// A subsequent prompt should not silently restore the archived obstacle set.
export function activeTraceSource(prior) {
  const source = prior.input.source;
  if (source.kind === "topo") return activeTopoSource(prior);
  if (source.kind === "dijkstra") return activeRouteSource(prior);
  if (source.kind !== "paths") return source;
  const { blocked } = traceModel(source).frame(prior.state ?? prior.defaults ?? {});
  return blocked.length || Object.hasOwn(source, "blocked") ? { ...source, blocked } : source;
}

export function updateTrace(prior, change, question = "") {
  if (prior.input.source.kind === "topo" &&
      Object.keys(change).every(k => ["version", "title", "trace"].includes(k)))
    return updateTopo(prior, change.trace, question);
  if (prior.input.source.kind === "sparse" &&
      Object.keys(change).every(k => ["version", "title", "trace"].includes(k)))
    return updateSparse(prior, change.trace, question);
  if (isStepTrace(prior.input.source.kind) &&
      Object.keys(change).every(k => ["version", "title", "trace"].includes(k)))
    return updateSteps(prior, change.trace, question);
  if (prior.input.source.kind === "dijkstra" && Object.keys(change).every(k => ["version", "title", "trace"].includes(k)))
    return reviseRoute(prior, change.trace, question);
  if (
    !change.trace ||
    typeof change.trace !== "object" ||
    Array.isArray(change.trace) ||
    !Object.keys(change.trace).length ||
    Object.keys(change).some((k) => !["version", "title", "trace"].includes(k)) ||
    (change.trace.kind && change.trace.kind !== prior.input.source.kind)
  )
    throw Error("修改同一个离散过程请保留 kind，并仅给 trace 的改动项。");
  const source = { ...activeTraceSource(prior), ...change.trace };
  const current = prior.state ?? prior.defaults;
  if (source.kind === "arrange") {
    if (Object.hasOwn(change.trace, "target") && !Object.hasOwn(change.trace, "operations"))
      delete source.operations;
    if (Object.hasOwn(change.trace, "operations") && !Object.hasOwn(change.trace, "target"))
      delete source.target;
  }
  if (source.kind === "normalize") {
    if (change.trace.causal == null) source.causal = !!current.view;
    if (change.trace.cells !== undefined) {
      delete source.equal;
      if (!Object.hasOwn(change.trace, "size")) delete source.size;
    } else if (change.trace.equal === true) delete source.cells;
  }
  if (source.kind === "series" && change.trace.view == null) source.view = current.view ? "delta" : "level";
  if (source.kind === "grid" && change.trace.order == null) source.order = current.view ? "column" : "row";
  if (source.kind === "cache" && change.trace.policy == null) source.policy = current.view ? "fifo" : "lru";
  if (change.trace.at === undefined) {
    delete source.at;
    const total = traceModel(source).total;
    const newBoard = (source.kind === "paths" && Object.hasOwn(change.trace, "blocked")) ||
      (source.kind === "lcs" && (Object.hasOwn(change.trace, "a") || Object.hasOwn(change.trace, "b")));
    if (!newBoard) source.at = Math.min(current.cursor ?? prior.defaults?.cursor ?? 1, total);
  }
  return source;
}

// Explicitly parsed tasks and model-authored inputs share the same timeline.
export function traceLesson(title, model) {
  const { source } = model;
  const { total, controls, quantities, lenses } = model;
  const landmarks = traceLandmarks(model);
  const isTable = source.kind === "paths" || source.kind === "lcs";
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  const at = (cursor) => model.frame({ ...defaults, cursor });
  const steps = landmarks.map((cursor, i) => {
    const f = at(cursor);
    if (isTable) {
      const name = cursor === total ? "完整结果" : "第 " + f.row + " 行第 " + f.column + " 列";
      return ["stop" + i, name, detail(source, cursor, f)];
    }
    const label =
      source.kind === "arrange" && source.target
        ? cursor === 1
          ? "起点"
          : "交换 " + (cursor - 1) + " 次"
        : source.kind === "cycle"
          ? "时刻 " + f.read.tick
          : source.kind === "grid"
            ? "编号 " + f.read.number
            : "第 " + cursor + (source.kind === "scan" ? " 格" : " 步");
    return ["stop" + i, label, detail(source, cursor, f)];
  });
  const initial = at(defaults.cursor);
  const opening = detail(source, defaults.cursor, initial);
  return {
    kind: "traceScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
}
