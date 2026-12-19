import { discreteModel, explainFrame } from "../labs/discrete-model.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
export const discreteGuide =
  "可交互的离散结构。四选一，输入只给原始条件。三级 B+ 树点查 {kind:index,separators:根分隔键数组,queries:查询数组,rule:right或left}，二叉加权合并 {kind:merge,weights:正权重数组,labels:标签数组}，两组样本数与比例对照 {kind:portion,groups:[{label:组名,count:符合数,total:总数},…]}，等分盘按步推进 {kind:dial,divisions:等分数,advance:步幅,until:总步数,unit:输入步单位}。";
const types = {
  index: ["分隔键与查询路径", "分隔键控制下降方向，记录是否存在要在叶页验证。"],
  merge: ["合并树与路径代价", "依次取最小两项合并。同权取先入者，左边记 0、右边记 1。"],
  portion: ["样本数与占比", "数量差用相同单位，占比差按百分数相减，单位是百分点。"],
  dial: ["分度与累计转角", "只记录各整步完成后的方位。输出正向为顺时针，方位角限制在 [0°,360°)。"],
};
function evidence(model, source) {
  const observations = model.steps.map(({ set }) => ({ set, ...model.frame(set) }));
  const base = { source, law: types[source.kind][1], initial: model.initial, observations };
  switch (source.kind) {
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
    solvedByConstraint: source.kind !== "portion" && !/(?:证明|为什么最优|复杂度|prove)/i.test(question),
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
  if (!Object.hasOwn(patch, "initial")) {
    delete next.initial;
    if (!Object.hasOwn(patch, "queries") && !Object.hasOwn(patch, "groups")) {
      const { min, max, key } = discreteModel(next).controls[0];
      const value = prior.state?.[key] ?? source.initial;
      if (Number.isSafeInteger(value)) next.initial = Math.min(max, Math.max(min, value));
    }
  }
  return next;
}
