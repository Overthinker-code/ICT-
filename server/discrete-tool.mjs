import { checkIndexInput } from "./index-input.mjs";
import { discreteModel, explainFrame } from "../labs/discrete-model.mjs";
import { memoryDetail } from "../labs/memory-trace.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
import { checkMixtureBasis, changeMixtureUnit } from "./mixture-audit.mjs";
export const discreteGuide =
  "可交互的离散结构。输入只给原始条件。数组只能填原数据，不传推演的状态。均匀抽补 {kind:mixture,volume:初始液量,percent:初始百分数,unit:L或g,capacity?:上限,events:[{out:先取出量,add:补入量,percent?:补液百分数,repeat?:次数}]}。按阈值切换、保持或比较用 {kind:switches,samples:原始采样序列,rules:[{label,start:0或1,on:{op:ge或gt或le或lt,at:阈值},off?:同格式}]}。双端/循环队列 {kind:deque,capacity,events:[[push,值],[shift],[pop],[unshift,值]]}。并查集 {kind:forest,count,events:[[union,编号,编号],[compress,编号],[find,编号]]}。二叉堆 {kind:heap,items,order:min或max,events:[[insert,值],[remove]]}。两种对象随机取两次用 {kind:draws,names:[类A,类B],bins:[{label,counts:[A数,B数],weight?:来源权重}],replace:是否放回,target:AA/BB/mixed/same/someA/someB}。分数和比例用 {kind:parts,total:原量,cuts:[{whole:占原量分数}或{rest:占余量分数}或{amount:本次数量}]}，固定等长分段用 piece 代替 cuts，按权重配色带用 {kind:parts,weights:[{name,weight}]}。分数写字符串 p/q。数轴大小比较 {kind:marks,values:[数值或分数]}。三级 B+ 树 {kind:index,separators:根分隔键数组,queries:点查键数组,rule:right或left}，范围扫描把 queries 替换为 range:[下界,上界],bounds:开闭字符串（默认[]），可拖动上下界用 adjustable:true，二叉加权合并 {kind:merge,weights:正权重数组,labels:标签数组}，两组样本数与比例对照 {kind:portion,groups:[{label:组名,count:符合数,total:总数},…]}，等分盘按步推进 {kind:dial,divisions:等分数,advance:步幅,until:总步数,unit:输入步单位}。";
const types = {
  mixture: ["均匀混合与浓度", "每次按抽出前浓度扣减溶质，再加补液所含溶质，除以新的液量。百分数按 0–100 表示。"],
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
    case "mixture": {
      const { frames, count, basis, boundaries, mass } = model;
      const last = frames.at(-1);
      const rows = count <= 32 ? frames : frames.filter(f =>
        f.cursor <= 2 || f.cursor >= count - 2 || f === model.initial || boundaries.includes(f.cursor));
      // Keep raw readings in the experiment. Remove floating-point noise
      // only from the numbers supplied for the written explanation.
      const tidy = n => {
        const rounded = Number(n.toPrecision(14));
        return Math.abs(rounded - n) <= Math.abs(n) * 32 * Number.EPSILON ? rounded : n;
      };
      const clean = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, tidy(v)]));
      const record = f => ({ cursor: f.cursor, read: clean(f.read) });
      return {
        basis, unit: source.unit, count, law: base.law + (mass ? "所有量均为质量。" : "只按同基准可加体积计算。"),
        start: record(frames[0]), final: record(last),
        single: count < 2 ? undefined : last.single ? clean(last.single) : { unavailable: "累计抽出量超过初始液量" },
        comparison: count < 2 ? undefined :
          "single 从初始状态一次取出前述总量，再一次加入所有补液。points 是逐次结果减一次结果的百分点。",
        initial: record(model.initial), observations: observations.map(f => ({ set: f.set, read: clean(f.read) })),
        columns: ["已完成次数", "抽出液量", "带走溶质", "补入液量", "补液百分数", "带入溶质", "混匀液量", "混匀溶质", "混匀百分数"],
        rows: rows.map(({ cursor, event, read: r }) => [cursor, event?.out ?? 0, r.removed,
          event?.add ?? 0, event?.incoming ?? 0, r.added, r.volume, r.solute, r.percent].map(tidy)),
        sampled: rows.length !== frames.length, source,
      };
    }
    case "switches": {
      const first = model.channels[0].rows.findIndex(({value}, i) =>
        i > 0 && model.channels.some(({rows}) => rows[i].value !== value));
      return {
        source,
        law: base.law,
        firstDifferentSample: first < 1 ? null : {
          sample: first, reading: source.samples[first - 1],
          states: model.channels.map(({label, rows}) => ({label, before: rows[first - 1].value, after: rows[first].value})),
        },
        channels: model.channels.map(({ label, rows }) => ({
          label,
          states: rows.map((row) => row.value),
          activated: rows.flatMap((r, i) => (i && rows[i - 1].value < r.value ? [i] : [])),
          released: rows.flatMap((r, i) => (i && rows[i - 1].value > r.value ? [i] : [])),
        })),
      };
    }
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
      if (model.resumeAt !== undefined) {
        const start = model.resumeAt;
        const entry = (f) => ({
          step: f.cursor,
          action: f.cursor === start ? "上轮末态" : f.action,
          ...(f.slots ? { slots: f.slots, order: f.order } : { items: f.items, event: f.event }),
          read: f.read,
          ...(f.rejected && f.cursor !== start && { rejected: true }),
        });
        const before = model.frames[start], final = model.frames.at(-1);
        const continuation = { completedEvents: source.resume, startStep: start };
        const scope = "从第 " + start + " 步的上轮末态续接，只执行新增操作。";
        const answer = final.items
          ? "本次追加交换 " + final.read.addedSwaps + " 次。此前已交换 " + before.read.swaps +
            " 次，全程累计交换 " + final.read.swaps + " 次。最终层序为 [" + final.items.join(", ") + "]。"
          : final.detail;
        return {
          source, continuation, law: scope + base.law, answer,
          initial: entry(model.initial), start: entry(before), final: entry(final),
          history: model.frames.slice(start).map(entry),
        };
      }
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
              : { items: f.items, event: f.event, read: f.read }),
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
      if (model.scan) return {
        ...base, inner:model.nodes, pages:model.pages, example:model.example,
        law:"按下界定位一次，从起始页沿叶链读到首个大于等于上界的键或链尾，匹配按开闭端点判断。三层模型每读一页计一次访问。",
        rule:model.right?"等于分隔键进右孩子":"等于分隔键进左孩子",
        interval:model.scan.interval, final:model.scan.final,
      };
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
export function discreteLesson(title, source, question = "", model = discreteModel(source)) {
  if (source.kind === "mixture") checkMixtureBasis(source, question);
  if (source.kind === "index") checkIndexInput(question, source);
  const { controls, defaults, quantities } = model;
  const landmarks = model.steps.map((x) => x.set);
  const detail = (frame) => model.resumeAt !== undefined
    ? memoryDetail(model, frame) : explainFrame(source.kind, model, frame);
  const steps = model.steps.map(({ label, set }, i) => {
    // Keep replay landmarks stable, but account for every page between two stops.
    const explanations=[];
    if (model.scan && i>0 && Number.isInteger(set.cursor)) {
      for (let cursor=landmarks[i-1].cursor+1; cursor<set.cursor; cursor++)
        explanations.push(detail(model.frame({cursor})));
    }
    explanations.push(detail(model.frame(set)));
    return ["stop" + i, label, explanations.join("")];
  });
  const intro = model.scan ? "扫描 " + model.scan.interval + "。只需从根下降一次，随后沿有序叶链读取，直到达到上界或链尾。"
    : source.kind === "index" ? "分隔键负责选路，是否命中要到叶页确认。" : "";
  const opening = intro + (model.example ? "下层页按根的区间补成一个示例。" : "") + detail(model.initial);
  return {
    kind: "discreteScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
}
export function composeDiscrete(title, source, question = "") {
  const model = discreteModel(source);
  const lab = discreteLesson(title, source, question, model);
  const { controls, quantities } = model;
  const { steps, input: { landmarks } } = lab;
  const product = buildConceptArtifact(lab);
  product.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  product.displaySummary = (model.scan ? "沿叶链范围扫描" : types[source.kind][0]) + " · 已复算 " + product.verification.samples + " 组状态";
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
  if (source.kind === "index") {
    if (Object.hasOwn(patch,"queries") && !Object.hasOwn(patch,"range")) {
      delete next.range;
      delete next.adjustable;
      if (!Object.hasOwn(patch,"bounds")) delete next.bounds;
    }
    if (Object.hasOwn(patch,"range") && !Object.hasOwn(patch,"queries")) delete next.queries;
    if (source.adjustable && next.range && !Object.hasOwn(patch,"range") &&
        Number.isSafeInteger(prior.state?.lower) && Number.isSafeInteger(prior.state?.upper))
      next.range=[prior.state.lower,prior.state.upper];
    if (source.range || next.range) {
      // A scan cursor is a page visit, never a query key. A changed range or
      // tree can alter the sequence of visits, so replay from its root.
      if (!Object.hasOwn(patch,"initial")) delete next.initial;
      return next;
    }
  }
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
  if (source.kind === "mixture" && next.unit !== source.unit) changeMixtureUnit(source, patch, next);
  if (source.kind === "heap" || source.kind === "deque") {
    if (Object.hasOwn(patch, "resume"))
      throw Error("承接位置由上轮事件自动计算，追加操作只需提供 append。");
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const basis = Object.keys(patch).filter(k => !["kind", "initial", "append", "events"].includes(k));
    const changed = basis.some(k => !same(next[k], source[k]));
    // Appending extends the recorded history, regardless of whether the
    // viewer left the old cursor at the start, midway or on its final frame.
    const extended = !changed && Array.isArray(next.events) &&
      next.events.length > source.events.length &&
      same(next.events.slice(0, source.events.length), source.events);
    if (extended) {
      next.resume = source.events.length;
      if (!Object.hasOwn(patch, "initial")) next.initial = discreteModel(source).frames.at(-1).cursor;
      return next;
    }
    if (changed || !same(next.events, source.events)) delete next.resume;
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
