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
      "以 " + n + " 个矩形为例，" + (sampling ? "取样位置是" + sampling + "，" : "") + "黎曼和约为 $" + number(riemann) +
      "$，参考积分约为 $" + number(integral) + "$。" + sign;
    const regions = verified?.signedRegions;
    const signed = lessonTargets?.find(item => item.action.key === "signed");
    if (!regions?.length || !signed || !artifactId) return opening;
    const pieces = regions.map(({ from, to, area }) =>
      "在 $[" + number(from) + ", " + number(to) + "]$ 上，有向面积约为 $" + number(area) + "$");
    return opening + "\n\n" + canvasCue(artifactId + "-" + signed.id) +
      "**按函数的正负分段。** " + (b<a?"先从左往右计算，最后把分段和取反。":"") + pieces.join("。") + "。" +
      "上方区域的面积合计约为 $" + number(positive) + "$，下方区域的面积大小合计约为 $" +
      number(negative) + "$，几何总面积约为 $" + number(positive + negative) + "$。按题目的积分方向计算，参考积分约为 $" +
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

function readLesson(result, key, text) {
  const target = result.lessonTargets.find(item => item.action.key === key);
  return (target ? canvasCue(result.artifactId + "-" + target.id) : "") + text;
}

function polynomialTerms(expression) {
  const terms = expression.replace(/\^\+/g, "^").match(/[+-]?[^+-]+/g);
  if (!terms || terms.join("") !== expression.replace(/\^\+/g, "^")) return null;
  const powers = new Map();
  for (const term of terms) {
    const match = /^([+-]?)(?:(\d+(?:\.\d+)?)?\*?x(?:\^(\d+))?|(\d+(?:\.\d+)?))$/.exec(term);
    if (!match) return null;
    const degree = match[4] ? 0 : Number(match[3] ?? 1);
    if (degree > 12) return null;
    const coefficient = (match[1] === "-" ? -1 : 1) * Number(match[4] ?? match[2] ?? 1);
    powers.set(degree, (powers.get(degree) ?? 0) + coefficient);
  }
  return powers;
}

function polynomialPrimitive(expression, variable) {
  const powers=polynomialTerms(expression);
  if (!powers) return null;
  let primitive = "";
  for (const [degree, coefficient] of [...powers].sort((a, b) => b[0] - a[0])) {
    if (!coefficient) continue;
    const exponent = degree + 1, magnitude = Math.abs(coefficient), ratio = magnitude / exponent;
    const factor = ratio === 1 ? "" : Number.isInteger(ratio) ? number(ratio) : "\\frac{" + number(magnitude) + "}{" + exponent + "}";
    primitive += (coefficient < 0 ? "-" : primitive ? "+" : "") + factor + variable + (degree ? "^{" + exponent + "}" : "");
  }
  return primitive || "0";
}

export function verifiedCalculusLesson(result, plan) {
  if (!result.html || !result.verified || !result.lessonTargets?.length) return;
  const { scene, measurements: m, defaults: p } = result;
  const { mode, expression } = scene.inputs;
  const v = plan.variable;
  const opening = calculusOpening(result);
  if (!opening) return;
  const finite = (...values) => values.every(Number.isFinite);
  if (mode === "derivative") {
    const powers=polynomialTerms(expression);
    if(!powers || !finite(m.derivative,m.secant,m.interval))return;
    let derivative="", slope=0;
    for(const [n,c] of [...powers].sort((a,b)=>b[0]-a[0])){
      if(!n || !c)continue;
      const k=n*c;
      slope+=k*p.x0**(n-1);
      derivative+=(k<0?"-":derivative?"+":"")+(Math.abs(k)===1&&n>1?"":number(Math.abs(k)))+
        (n===1?"":n===2?"x":"x^{"+(n-1)+"}");
    }
    if(!finite(slope) || Math.abs(slope-m.derivative)>1e-5*Math.max(1,Math.abs(slope)))return;
    const at=number(p.x0);
    return [
      readLesson(result,"secant","**先看两点之间。** 固定 $P$ 的横坐标 $x_0="+at+"$，把 $Q$ 放在右侧 $h="+number(m.interval)+"$ 处。图中割线斜率 $\\frac{f(x_0+h)-f(x_0)}{h}$ 约为 $"+number(m.secant)+"$，它描述这段区间的平均变化率。"),
      readLesson(result,"tangent","**让两点靠近。** 对每项用幂法则 $(x^n)'=n x^{n-1}$，常数项的导数为零。于是 $f'(x)="+(derivative||"0")+"$，代入得 $f'("+at+")\\approx "+number(slope)+"$。分别从两侧将 Q 拖近 P，观察割线斜率趋向这个值。两点重合时差商本身没有定义。")
    ].join("\n\n");
  }
  if (mode === "integral") {
    const regions = result.verified.signedRegions;
    if (!regions?.length || !finite(m.positive, m.negative, m.integral, m.riemann, m.error)) return;
    const primitive = polynomialPrimitive(expression, v);
    const pText = primitive === null
      ? "画布用适应曲线变化的数值积分作参考。分段数值只给到读数精度。"
      : "逐项找原函数 $F(" + v + ")=" + primitive + "$。各段用右端点的 $F$ 值减左端点的 $F$ 值，整个有向积分是 $F(" + number(p.b) + ")-F(" + number(p.a) + ")\\approx " + number(m.integral) + "$。";
    const signed = readLesson(result, "signed",
      "**按过零点分段。** " + (p.a>p.b?"以下各段先按从左到右算，按题设反向积分时再将总和取反。":"") + (regions.length === 1 ? "这个区间内没有需要分开的变号点。" : "") + regions.map(({from, to, area}) =>
        "$[" + number(from) + "," + number(to) + "]$ 的积分 $\\approx " + number(area) + "$").join("，") +
      "。\n\n" + pText + " 正面积约为 $" + number(m.positive) + "$，负面积的大小约为 $" + number(m.negative) +
      "$。几何总面积把它们相加，约为 $" + number(m.positive+m.negative) + "$；有向积分按区间方向求差，约为 $" + number(m.integral) + "$。" +
      " 两者相差约 $" + number(Math.max(0,m.positive+m.negative-m.integral)) + "$。"+
      (p.a<=p.b?"轴下部分在积分中取负，在总面积里取正，所以差值是负面积大小的两倍。":"上下限反向后，轴上部分在积分中取负，所以差值是正面积的两倍。") +
      (plan.flow ? " 这里有向积分是净流入，负值表示流出的量更多。总流量把两个方向都计入。若流量单位是体积每秒，积分结果的单位就是体积。" : ""));
    const rectangles = readLesson(result, "rectangles",
      "**用矩形逼近。** 等分区间后，每块的有向面积是 $" + (plan.flow ? "q" : "f") + "(" + v + "_i)\\,\\Delta " + v + "$。以 " + p.n +
      " 个矩形为例，" + calculusSampling(p) + "取样，黎曼和约为 $" + number(m.riemann) + "$，和参考值相差约 $" +
      number(m.error) + "$。保持区间，先切换取样位置，再增加矩形数量。曲线连续时，各种固定取样规则都会趋向同一个有向积分。");
    const drag = readLesson(result, "signed", "**拖动上限检验。** 看新划入的区域在横轴上方还是下方。它会分别使净值增加或减小，而总面积总会计入新区域的大小。交换上下限时，有向积分变号，两侧区域的几何面积大小保持不变。");
    return [rectangles, signed, drag].join("\n\n");
  }
  if (mode === "accumulation" || mode === "relationship") {
    if (!finite(m.accumulated, m.added, m.areaRate, m.height)) return;
    const strip = readLesson(result, "strip",
      "**缩小新增条带。** 移动上限 $x$ 时，$A(x+\\Delta x)-A(x)$ 是从 $x$ 到 $x+\\Delta x$ 的有向面积。把它除以 $\\Delta x$，就是该小区间内的平均函数高度。当前约为 $" + number(m.areaRate) + "$，$x$ 处函数高度约为 $" + number(m.height) +
      "$。缩小间隔，如果原函数在该点连续，平均高度就趋向 $f(x)$，所以 $A'(x)=f(x)$。");
    const area = readLesson(result, mode === "accumulation" ? "accumulation" : "strip",
      "**对应到累积曲线。** 上图的面积给出下图的 $A(x)=\\int_a^x f(t)\\,dt$。当 $f(x)>0$ 时 $A$ 在当地上升，$f(x)<0$ 时则下降。" +
      (mode === "accumulation" ? " 初始累积量约为 $" + number(m.accumulated) + "$，新增条带约为 $" + number(m.added) + "$。" : ""));
    if (mode === "accumulation") {
      const primitive = polynomialPrimitive(expression, "x");
      const exact = primitive === null ? "" : "例如对这条曲线逐项积分得到 $F(x)=" + primitive + "$。所以 $A(x)=F(x)-F(a)$，求导后常数 $F(a)$ 消失，回到 $f(x)$。";
      return [area, strip, exact].filter(Boolean).join("\n\n");
    }
    if (!finite(m.secant, m.riemann, m.integral)) return;
    const rate = readLesson(result, "secant",
      "**导数看一点附近的变化。** 把 Q 向 P 拖近，割线的斜率 $\\frac{f(x+\\Delta x)-f(x)}{\\Delta x}$ 逐渐逼近切线斜率。示例 $f(x)=x^2$ 的差商是 $2x+\\Delta x$，所以导数是 $2x$。");
    const sum = readLesson(result, "rectangles",
      "**积分把小块面积加起来。** 每块用函数高度乘小段宽度。增加分割数，观察黎曼和怎样靠近参考积分。移过零点时，轴下贡献应计为负数；想求几何面积时，要把每一段的大小相加。");
    return [rate, sum, area, strip].join("\n\n");
  }
}
