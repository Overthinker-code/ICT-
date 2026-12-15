import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { curveAreaReadings } from "../labs/curve-area.mjs";

const math = polynomialTools();
const fmt = (x) => String(+x.toPrecision(7));
const line = (c, x) => (c[0] * x + c[1]) * x + c[2];

export function curveAreaLesson(question) {
  if (/[⁰¹³⁴⁵⁶⁷⁸⁹]/.test(question)) return;
  const q = question
    .replaceAll("²", "^2")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[−–]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/[\s$]/g, "");
  if (!/面积|涂色|阴影|填色/.test(q) || !/围|夹|之间|阴影|涂色|填色/.test(q)) return;
  const curves = [];
  const rest = q.replace(/(?:y|[fg]\(x\))=([0-9x.+*/^()-]+)/g, (_, s) => {
    curves.push(s);
    return "曲线";
  });
  if (
    curves.length !== 2 ||
    curves.some((s) => /x\d|\)\d/.test(s)) ||
    /[a-z\d=|<>≤≥±∈π√÷^+\-*/\\{}\[\]]|区间|坐标轴|象限|体积|旋转|切线|平移|绝对值|参数|仅画|只画|只要图|不求|不算|不计算|分别求|周长|图中|如图|弧长|质心|绕|虚线|第三条/.test(
      rest,
    )
  )
    return;
  let polys;
  try {
    polys = curves.map((s) => math.parse(s).map(math.read));
  } catch {
    return;
  }
  if (
    polys.some(
      (p) =>
        p[0][0] !== 0n || p.some((x) => Math.abs(math.number(x)) > 1e4) || math.expression(p).length > 22,
    )
  )
    return;
  // The upper curve is less convex between the two crossings.
  polys.sort((a, b) => math.number(a[1]) - math.number(b[1]));
  const [a, b] = polys.map((p) => p.slice(1));
  const diff = a.map((v, i) => math.add(v, math.neg(b[i])));
  if (diff[0][0] === 0n) return;
  const primitive = math.primitive(diff);
  const roots = math.critical(primitive);
  if (roots.length !== 2) return;
  const [left, right] = roots.map((r) => r.x || 0);
  const upper = a.map(math.number),
    lower = b.map(math.number);
  if (!(right - left > 1e-5 && Math.max(Math.abs(left), Math.abs(right)) <= 1e4)) return;
  // A large common quadratic term can hide the entire band at classroom scale.
  const span = Math.max(...[upper, lower].map((p) => (Math.abs(p[0]) * (right - left) ** 2) / 4));
  const input = { upper, lower, left, right, labels: [math.expression(a), math.expression(b)] };
  const defaults = { sweep: 100, probePercent: 50 };
  const { area, probeX, gap } = curveAreaReadings(defaults, input);
  if (
    !(
      area > 1e-6 &&
      area < 1e9 &&
      gap > Math.max(span, Math.abs(line(upper, right) - line(upper, left))) * 0.045
    )
  )
    return;
  let result = "\\approx " + fmt(area);
  if (roots.every((r) => r.rational && r.rational.length <= 95)) {
    const [l, r] = roots.map((x) => math.evaluate(primitive, math.read(x.rational)));
    const exact = math.texFraction(math.add(r, math.neg(l)));
    if (exact.length <= 40) result = "=" + exact + (exact === fmt(area) ? "" : result);
  }
  const [l, r] = roots.map((x) => x.tex);
  const f = math.expression(a, true),
    g = math.expression(b, true),
    h = math.expression(diff, true);
  return {
    kind: "curveArea",
    title: "两条曲线围成的面积",
    input,
    defaults,
    quantities: {
      area: { label: "总面积" },
      painted: { label: "已涂面积" },
      probeX: { label: "截线位置 x" },
      gap: { label: "截线高度" },
    },
    opening:
      "在两条曲线交点之间，绿色曲线 $y=" +
      f +
      "$ 在上方，橙色曲线 $y=" +
      g +
      "$ 在下方。阴影面积为 $S" +
      result +
      "$。拖动竖线，可以逐点比较两条曲线的高度。",
    steps: [
      [
        "intersections",
        "找到两端的交点",
        "令 $" + f + "=" + g + "$，解得 $x_1=" + l + "$、$x_2=" + r + "$。这两个横坐标确定了积分的上下限。",
      ],
      [
        "height",
        "竖切一条窄带",
        "在 $x\\approx " +
          fmt(probeX) +
          "$ 处，上下两曲线的纵坐标相差约 " +
          fmt(gap) +
          "。一条宽度为 $dx$ 的窄带，面积微元为 $(" +
          h +
          ")\\,dx$。",
      ],
      [
        "area",
        "从左向右累积面积",
        "把每一条窄带的面积加起来，得到 $S=\\int_{" +
          l +
          "}^{" +
          r +
          "}(" +
          h +
          ")\\,dx=\\left[" +
          math.expression(primitive, true) +
          "\\right]_{" +
          l +
          "}^{" +
          r +
          "}" +
          result +
          "$。两端窄、中间宽，所以等速向右涂色时，面积先缓慢增加，接着变快，最后又变慢。",
      ],
    ],
  };
}
