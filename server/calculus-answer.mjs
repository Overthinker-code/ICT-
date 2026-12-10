import { canvasCue } from "../shared/canvas-lesson.mjs";

const number = value => Number(value.toPrecision(6)).toString()
  .replace(/e([+-]?\d+)$/, (_, exponent) => "\\times 10^{" + Number(exponent) + "}");

export function calculusSampling(parameters) {
  return ["左端点", "中点", "右端点"][parameters.sample];
}

export function calculusOpening({
  scene, measurements = {}, defaults = scene.parameters, verified, lessonTargets, artifactId,
}) {
  const { mode = "relationship" } = scene.inputs;
  const { a, b, n, x0 } = defaults;
  const { riemann, integral, positive, negative, secant, derivative, added, areaRate, height } = measurements;
  const allFinite = (...values) => values.every(Number.isFinite);
  if (mode === "integral" && allFinite(a, b, n, riemann, integral, positive, negative)) {
    const sign = b < a ? "当前上下限反向，所以要用负面积大小减去正面积。" : "参考积分用正面积减去负面积大小。";
    const sampling = calculusSampling(defaults);
    const opening = "把积分区间切成小段，用「函数高度 × 小段宽度」得到每个矩形的有向面积。" +
      "初始画布用了 " + n + " 个矩形，" + (sampling ? "取样位置是" + sampling + "，" : "") + "黎曼和约为 $" + number(riemann) +
      "$，参考积分约为 $" + number(integral) + "$。" + sign;
    const regions = verified?.signedRegions;
    const signed = lessonTargets?.find(item => item.action.key === "signed");
    if (!regions?.length || !signed || !artifactId) return opening;
    const pieces = regions.map(({ from, to, area }) =>
      "在 $[" + number(from) + ", " + number(to) + "]$ 上，有向面积约为 $" + number(area) + "$");
    return opening + "\n\n" + canvasCue(artifactId + "-" + signed.id) +
      "**按函数的正负分段。** " + pieces.join("。") + "。" +
      "上方区域的面积合计约为 $" + number(positive) + "$，下方区域的面积大小合计约为 $" +
      number(negative) + "$，几何总面积约为 $" + number(positive + negative) + "$。由原函数上下限的差或逐段有向面积相加，都应得到画布的参考积分 $" +
      number(integral) + "$。";
  }
  if (mode === "derivative" && allFinite(x0, secant)) {
    const tangent = Number.isFinite(derivative)
      ? "把 Q 拖近 P，观察割线斜率和切线的数值斜率 $" + number(derivative) + "$ 有什么关系。"
      : "从左右两侧分别把 Q 拖近 P，看割线斜率能否收敛到同一个值。";
    return "画布上 P 和 Q 之间的斜率等于函数值的变化除以横坐标的变化。初始割线斜率约为 $" +
      number(secant) + "$，这是这段区间内的平均变化率。" + tangent;
  }
  if (mode === "accumulation" && allFinite(added, areaRate, height)) {
    return "移动积分上限时，累积量的变化来自两条上限之间夹住的那块窄条带。初始条带的有向面积约为 $" +
      number(added) + "$，用它除以上限的有向改变量 $\\Delta x$，得到平均累积速率 $" + number(areaRate) +
      "$。缩小 $|\\Delta x|$ 可以观察它如何靠近当地的函数高度 $" + number(height) + "$。";
  }
  if (mode === "relationship" && allFinite(secant, riemann)) {
    return "同一张画布可以测两件事。把 Q 向 P 拖近，观察割线斜率如何逼近这一点的变化率。" +
      "把积分区间切成更细的矩形，则可以观察这些小块的有向面积如何累积。初始割线斜率约为 $" +
      number(secant) + "$，当前矩形面积的代数和约为 $" + number(riemann) + "$。";
  }
  return "";
}
