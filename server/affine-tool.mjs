import { affineModel, afNumber as show } from "../labs/affine-model.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
export const affineGuide =
  "一或两条以同一个参数变化的直线、供需交点变化，只传 title 与 affine:{lines:[{name:名称,m:斜率,b:截距},...],parameter:{label:参数名,min:下限,max:上限,value:起点},axes?:[横轴名,纵轴名],quadrant?:目标象限整数1到4,at?:要观察的参数值数组}。统一为 纵=m×横+b。m、b 各填常数或 [常数项,参数系数]，如随参数 t 变化的量 a+c*t 填 [a,c]。题目未给参数范围可选演示区间。若只考察固定直线在闭区间上取值及反函数，则仅传 lines:[单条常数系数的线]、domain:[左,右]、inverse:true，不传 parameter。";
const quadrant = ["", "一", "二", "三", "四"];
const location = (k) => (k ? "第" + quadrant[k] + "象限" : "坐标轴上");
const format = (model, u) => model.control.label + " = " + show(u) + (model.control.unit || "");
function detail(model, f) {
  const { x, y, m, b } = f.read,
    prefix = format(model, f.u) + " 时，";
  if (model.map)
    return (
      prefix +
      "对应点为 (" +
      show(x) +
      ", " +
      show(y) +
      ")。" +
      (model.inverse ? "关于 y = x 反射后得到 (" + show(y) + ", " + show(x) + ")。" : "")
    );
  if (f.mode === "parallel") return prefix + "两线斜率相等、截距不同，没有交点。";
  if (f.mode === "coincident") return prefix + "两线重合，有无穷多个公共点。";
  if (model.pair)
    return prefix + "两线交于 (" + show(x) + ", " + show(y) + ")，交点在" + location(f.quadrants[0]) + "。";
  const where = f.quadrants.length
    ? "经过第" + f.quadrants.map((k) => quadrant[k]).join("、") + "象限"
    : "与横轴重合";
  return prefix + "斜率为 " + show(m) + "，纵截距为 " + show(b) + "。直线" + where + "。";
}
function evidence(model, source) {
  const law = model.map
    ? "自变量在闭区间取值，交换坐标表示反关系。只有斜率非零时该区间存在反函数。"
    : model.pair
      ? "两直线斜率不等才有唯一交点。平行和重合分开处理。横纵坐标为零的点不属于任何象限。"
      : "考察整条直线，不受当前视口影响。横轴、纵轴均不属于任何象限。";
  return {
    source,
    law,
    initial: model.initial,
    observations: model.references.map((u) => {
      const { mode, read, quadrants } = model.frame({ u });
      return { u, mode, read, quadrants };
    }),
    boundaries: model.levels,
  };
}
function visits(model) {
  const { min, max, value } = model.control,
    mid = min + (max - min) / 2;
  const sorted = [...new Set([min, max, ...model.stops, value, ...model.levels, mid])]
    .slice(0, 7)
    .sort((a, b) => a - b);
  return sorted;
}
export function composeAffine(title, source, question = "") {
  const model = affineModel(source);
  const defaults = { u: model.control.value },
    controls = [model.control],
    landmarks = visits(model);
  const steps = landmarks.map((u, i) => ["stop" + i, format(model, u), detail(model, model.frame({ u }))]);
  const lab = {
    kind: "affineScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities: model.quantities,
    steps,
    opening: detail(model, model.initial),
  };
  const product = buildConceptArtifact(lab);
  product.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  product.displaySummary =
    (model.map ? "区间映射" : model.pair ? "直线交点" : "斜率与截距") +
    " · 已复算 " +
    product.verification.samples +
    " 组状态";
  product.verified = {
    type: lab.kind,
    stage: { source, landmarks },
    controls,
    verification: product.verification,
    evidence: evidence(model, source),
    solvedByConstraint:
      !/(?:严格证明|证明题|证明这一|严谨证明|详细推导|prove|经济|补贴|税|买方|供[给需]|需求|成本|交易|元|价格)/i.test(
        question,
      ),
    values: Object.fromEntries(
      Object.entries(model.initial.read).map(([k, v]) => [k, { ...model.quantities[k], value: v }]),
    ),
  };
  return product;
}
export function updateAffine(prior, change) {
  const patch = change.affine;
  if (
    !patch ||
    typeof patch !== "object" ||
    Array.isArray(patch) ||
    !Object.keys(patch).length ||
    Object.keys(change).some((key) => !["title", "version", "affine"].includes(key))
  )
    throw Error("请只修改 affine 中的目标范围、直线或参数。");
  const current = prior.input.source;
  const next = { ...current, ...patch };
  if (current.parameter) {
    if (
      Object.hasOwn(patch, "parameter") &&
      (!patch.parameter || Array.isArray(patch.parameter) || typeof patch.parameter !== "object")
    )
      throw Error("请给参数对象。");
    const p = (next.parameter = { ...current.parameter, ...patch.parameter });
    if (patch.parameter?.value === undefined)
      p.value = Math.min(p.max, Math.max(p.min, prior.state?.u ?? p.value));
    if (!patch.at && current.at) next.at = current.at.filter((x) => x >= p.min && x <= p.max);
  }
  return next;
}
