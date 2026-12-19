import { discreteModel, explainFrame } from "../labs/discrete-model.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
export const discreteGuide =
  "可交互的离散结构。输入只给原始条件。数组只能填原数据，不传推演的状态。按阈值切换、保持或比较用 {kind:switches,samples:原始采样序列,rules:[{label,start:0或1,on:{op:ge或gt或le或lt,at:阈值},off?:同格式}]}。双端/循环队列 {kind:deque,capacity,events:[[push,值],[shift],[pop],[unshift,值]]}。并查集 {kind:forest,count,events:[[union,编号,编号],[compress,编号],[find,编号]]}。二叉堆 {kind:heap,items,order:min或max,events:[[insert,值],[remove]]}。两种对象随机取两次用 {kind:draws,names:[类A,类B],bins:[{label,counts:[A数,B数],weight?:来源权重}],replace:是否放回,target:AA/BB/mixed/same/someA/someB}。分数和比例用 {kind:parts,total:原量,cuts:[{whole:占原量分数}或{rest:占余量分数}或{amount:本次数量}]}，固定等长分段用 piece 代替 cuts，按权重配色带用 {kind:parts,weights:[{name,weight}]}。分数写字符串 p/q。数轴大小比较 {kind:marks,values:[数值或分数]}。三级 B+ 树点查 {kind:index,separators:根分隔键数组,queries:查询数组,rule:right或left}，二叉加权合并 {kind:merge,weights:正权重数组,labels:标签数组}，两组样本数与比例对照 {kind:portion,groups:[{label:组名,count:符合数,total:总数},…]}，等分盘按步推进 {kind:dial,divisions:等分数,advance:步幅,until:总步数,unit:输入步单位}。";
const types = {
  switches: [
    "状态保持与开关次数",
    "只在采样时判断。没有触发动作就沿用上一状态，只在 0 变为 1 时累计一次接通。",
  ],
  draws: ["抽取概率树", "同一路径相乘，互斥路径相加。比较来源时乘以各组选择概率再归一化。"],
  deque: ["固定槽位与首尾指针", "头为读位，尾为写位。区分物理下标和从头读的顺序，失败操作保留。"],
  forest: ["逐次合并与路径压缩", "箭头从子节点指向直接父节点。未经过的节点不参与路径压缩。"],
  heap: ["完全二叉树与层序数组", "原位补到根或新末位，逐次交换到堆序恢复。"],
  marks: ["同一数轴上的点", "按数值从小到大排列，重合的数处在同一个位置。"],
  parts: ["分量和整体", "刻度以原量为准，乘剩余比例时分母是上一步余下的量。"],
  index: ["分隔键与查询路径", "分隔键控制下降方向，记录是否存在要在叶页验证。"],
  merge: ["合并树与路径代价", "依次取最小两项合并。同权取先入者，左边记 0、右边记 1。"],
  portion: ["样本数与占比", "数量差用相同单位，占比差按百分数相减，单位是百分点。"],
  dial: ["分度与累计转角", "只记录各整步完成后的方位。输出正向为顺时针，方位角限制在 [0°,360°)。"],
};
function evidence(model, source) {
  const observations = model.steps.map(({ set }) => ({ set, ...model.frame(set) }));
  const base = { source, law: types[source.kind][1], initial: model.initial, observations };
  switch (source.kind) {
    case "switches":
      return {
        source,
        law: base.law,
        channels: model.channels.map(({ label, rows }) => ({
          label,
          states: rows.map((row) => row.value),
          activated: rows.flatMap((r, i) => (i && rows[i - 1].value < r.value ? [i] : [])),
          released: rows.flatMap((r, i) => (i && rows[i - 1].value > r.value ? [i] : [])),
        })),
      };
    case "draws":
      return {
        source,
        law: base.law,
        events: model.packets.map(({ label }, i) => ({
          label,
          rules: [false, true].map((put) => ({
            replace: put,
            events: Array.from({ length: 8 }, (_, k) => {
              const f = model.frame({ choice: model.select(i, put, k) });
              return [f.code, f.rate, ...(model.packets.length > 1 ? [f.total, f.posterior] : [])];
            }),
          })),
        })),
        columns: ["event", "inBin", ...(model.packets.length > 1 ? ["total", "posterior"] : [])],
      };
    case "deque":
    case "forest":
    case "heap":
      return {
        source,
        law: base.law,
        history: model.frames.map((f) => ({
          step: f.cursor,
          action: f.action,
          ...(f.slots
            ? { slots: f.slots, order: f.order, read: f.read }
            : f.direct
              ? { parents: f.direct, changed: f.changed.map((i) => i + f.base) }
              : { items: f.items }),
        })),
      };
    case "parts":
      return {
        ...base,
        original: model.original,
        grid: model.ticks ? model.grid : null,
        groups: model.segments.length,
        divisions: model.repeat
          ? undefined
          : model.segments.map((a) => [a.name, a.rule, a.amount, a.share, a.after, a.remaining]),
        columns: ["名称", "依据", "本次量", "本次占原量", "剩余量", "剩余占原量"],
        last: model.segments.at(-1),
      };
    case "marks":
      return { ...base, ordered: model.ordered.map((a) => ({ items: a.labels, gapFromPrevious: a.gap })) };
    case "merge":
      return {
        ...base,
        codes: model.codes,
        merges: model.nodes.slice(model.leaves.length).map((n) => [...n.children.map((c) => c.w), n.w]),
      };
    case "index":
      return {
        ...base,
        inner: model.nodes,
        pages: model.pages,
        example: model.example,
        guaranteedPresent: model.separators,
        queries: model.queries.map((query) => {
          const f = model.frame({ query });
          return {
            query,
            branchFromLeft: f.read.route,
            sampleHit: f.found,
            givenHit: model.separators.includes(query) ? true : model.example ? null : f.found,
          };
        }),
        rule: model.right ? "等于分隔键进右孩子" : "等于分隔键进左孩子",
      };
    case "portion":
      return base;
    case "dial":
      return { ...base, step: model.angle * model.advance, period: model.period };
  }
}
export function composeDiscrete(title, source, question = "") {
  const model = discreteModel(source);
  const { controls, defaults, quantities } = model;
  const landmarks = model.steps.map((x) => x.set);
  const detail = (frame) => explainFrame(source.kind, model, frame);
  const steps = model.steps.map(({ label, set }, i) => ["stop" + i, label, detail(model.frame(set))]);
  const opening = (model.example ? "下层页按根的区间补成一个示例。" : "") + detail(model.initial);
  const lab = {
    kind: "discreteScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
  const product = buildConceptArtifact(lab);
  product.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  product.displaySummary = types[source.kind][0] + " · 已复算 " + product.verification.samples + " 组状态";
  product.verified = {
    type: lab.kind,
    stage: { source, landmarks },
    controls,
    verification: product.verification,
    evidence: evidence(model, source),
    solvedByConstraint:
      !["portion", "parts", "marks"].includes(source.kind) &&
      !/(?:证明|为什么最优|复杂度|prove)/i.test(question),
    values: Object.fromEntries(
      Object.entries(model.initial.read).map(([k, v]) => [k, { ...quantities[k], value: v }]),
    ),
  };
  return product;
}
export function updateDiscrete(prior, change) {
  const patch = change.discrete,
    source = prior.input.source;
  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    !Object.keys(patch).length ||
    Object.keys(change).some((k) => !["title", "version", "discrete"].includes(k)) ||
    (Object.hasOwn(patch, "kind") && patch.kind !== source.kind)
  )
    throw Error("请沿用同一种结构，只给需要改变的原始条件。");
  const next = { ...source, ...patch };
  if (Object.hasOwn(patch, "append")) {
    const list = source.kind === "switches" ? "samples" : "events";
    if (
      !Array.isArray(source[list]) ||
      !Array.isArray(patch.append) ||
      !patch.append.length ||
      Object.hasOwn(patch, list)
    )
      throw Error("追加事件请仅给非空 append，替换整组数据请仅给 " + list + "。");
    next[list] = source[list].concat(patch.append);
    delete next.append;
  }
  if (!Object.hasOwn(patch, "initial")) {
    delete next.initial;
    if (
      !(source.kind === "draws" && ("replace" in patch || "target" in patch || "bins" in patch)) &&
      !Object.hasOwn(patch, "queries") &&
      !Object.hasOwn(patch, "groups")
    ) {
      const { min, max, key } = discreteModel(next).controls[0];
      const value = prior.state?.[key] ?? source.initial;
      if (Number.isSafeInteger(value)) next.initial = Math.min(max, Math.max(min, value));
    }
  }
  return next;
}
