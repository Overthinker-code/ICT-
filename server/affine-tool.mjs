import { bindAffine, interceptTriangle } from "./affine-input.mjs";
import { affineModel, afNumber as show } from "../labs/affine-model.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
export const affineGuide =
  "一或两条以同一个参数变化的直线、供需交点变化，只传 title 与 affine:{lines:[{name:名称,m:斜率,b:截距},...],parameter:{label:参数名,min:下限,max:上限,value:起点},axes?:[横轴名,纵轴名],quadrant?:目标象限整数1到4,at?:要观察的参数值数组}。统一为 纵=m×横+b。m、b 各填常数或 [常数项,参数系数]，如随参数 t 变化的量 a+c*t 填 [a,c]。题目未给参数范围可选演示区间。从量税或每单位补贴另设 wedge:true，横轴为数量、纵轴为单价，第一条逆需求，第二条逆供给的截距填 [原截距,1]，参数为每单位税额（补贴为负），上限不超过逆需求截距减原供给截距。若只考察固定直线在闭区间上取值及反函数，则仅传 lines:[单条常数系数的线]、domain:[左,右]、inverse:true，不传 parameter。两坐标轴和直线围成三角形时加 triangle:true。连续函数作用则只传 pipeline:[{name:短英文名,m:数值斜率,b:数值截距},...]，从里到外按实际计算顺序写2至6项，重复作用就重复原函数，不传复合结果。";
const quadrant = ["", "一", "二", "三", "四"];
const location = (k) => (k ? "第" + quadrant[k] + "象限" : "坐标轴上");
const format = (model, u) => model.control.label + " = " + show(u) + (model.control.unit || "");
function detail(model, f) {
  const { x, y, m, b } = f.read,
    prefix = format(model, f.u) + " 时，";
  if (model.composition) {
    const list = f.path.map(show);
    return (
      "输入依次经过 " +
      model.composition.pipeline.map((fn) => fn.name).join("、") +
      "，得到 " +
      list.join(" → ") +
      "。" +
      (f.read.gap === 0 ? "最终值等于输入。" : "最终值与输入相差 " + show(Math.abs(f.read.gap)) + "。")
    );
  }
  if (model.triangle) {
    return (
      prefix +
      (f.read.area === undefined
        ? "直线水平，没有唯一的横截距。"
        : !f.read.b
          ? "直线通过原点，两个截点重合，面积为 0。"
          : "两个截点为 (" +
            show(f.read.root) +
            ", 0) 与 (0, " +
            show(b) +
            ")。取截距的绝对值作底和高，面积为 " +
            show(f.read.area) +
            "。")
    );
  }
  if (model.wedge) {
    const unit = model.control.unit || "";
    const { net, buyerChange, sellerChange } = f.read;
    if (!x) return prefix + "成交量降到 0。这两个价格是停止交易的临界值，实际没有应税交易。";
    const burden =
      f.u > 0
        ? "每单位税额中，买方承担 " +
          show(buyerChange) +
          unit +
          "，卖方承担 " +
          show(-sellerChange) +
          unit +
          "。"
        : f.u < 0
          ? "每单位补贴中，买方节省 " +
            show(-buyerChange) +
            unit +
            "，卖方多收 " +
            show(sellerChange) +
            unit +
            "。"
          : "";
    return (
      prefix +
      "成交量为 " +
      show(x) +
      "，买方实付 " +
      show(y) +
      unit +
      "，卖方实收 " +
      show(net) +
      unit +
      "。原均衡价为 " +
      show(model.baseline.y) +
      unit +
      "。" +
      burden
    );
  }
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
  if (model.composition)
    return {
      source,
      law: "pipeline 按从里向外的实际顺序作用于每个实数，window 只表示可拖动窗口。每一步结果见 path，gap 是最终输出减输入。判断回到原值应解复合结果与 y=x 的交点。",
      equation: model.composition.equation,
      fixed: model.composition.fixed,
      conclusion: model.composition.conclusion,
      initial: model.initial,
      observations: model.references.map((u) => {
        const { path, read } = model.frame({ u });
        return { u, path, read };
      }),
    };
  const law = model.triangle
    ? "截距三角形的面积等于横、纵截距绝对值乘积的一半。截距可为负数；初始面积也可能对应另一个参数。水平线不围成三角形。"
    : model.wedge
      ? "纵坐标 y 是买方实付价。第二条已加上单位价差 u，卖方实收 net 等于 y−u。双方变动均相对于无价差的均衡价计算。成交量归零处为停市边界。"
      : model.map
        ? "自变量在闭区间取值，交换坐标表示反关系。只有斜率非零时该区间存在反函数。"
        : model.pair
          ? "两直线斜率不等才有唯一交点。平行和重合分开处理。横纵坐标为零的点不属于任何象限。"
          : "考察整条直线，不受当前视口影响。横轴、纵轴均不属于任何象限。";
  return {
    source,
    law,
    initial: model.initial,
    ...(model.wedge ? { noWedge: model.baseline } : {}),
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
  const sorted = [...new Set([value, ...model.levels, ...model.stops, min, max, mid])]
    .slice(0, 7)
    .sort((a, b) => a - b);
  return sorted;
}
export function composeAffine(title, source, question = "") {
  source = bindAffine(source, question);
  if (source?.lines?.length === 1 && source.parameter && interceptTriangle(question))
    source = { ...source, triangle: true };
  // Preserve the distinction even if a planner described the shifted
  // equations but omitted the display flag. Never infer it from slopes alone.
  if (
    source &&
    source.wedge === undefined &&
    Array.isArray(source.lines) &&
    source.lines.length === 2 &&
    source.lines[1]?.b?.[1] === 1 &&
    /从量税|单位税|税额|每件税|每单位补贴|per.unit (?:tax|subsidy)/iu.test(question) &&
    /税|补贴|tax|subsidy/iu.test(source.parameter?.label ?? "")
  ) {
    source = { ...source, wedge: true };
  }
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
    (model.composition
      ? "逐层代入与不动点"
      : model.triangle
        ? "截距与面积"
        : model.wedge
          ? "供需与价差"
          : model.map
            ? "区间映射"
            : model.pair
              ? "直线交点"
              : "斜率与截距") +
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
  if (current.pipeline && patch.initial == null && prior.state?.u != null) {
    const { min, max } = affineModel({ ...next, initial: undefined }).control;
    next.initial = Math.min(max, Math.max(min, prior.state.u));
  }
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
