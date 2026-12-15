import { domainUtilities } from "../math-mcp/domains/shared.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { same, fail } from "./experiment-rules.mjs";

const { closedLoops } = domainUtilities();
const units = { mm: 0.001, 毫米: 0.001, cm: 0.01, 厘米: 0.01, 米: 1, m: 1 };
function length(q, which) {
  const hits = [
    ...q.matchAll(
      new RegExp(which + "(?:为|是|=|约为)?(\\d+(?:\\.\\d+)?)(毫米|厘米|mm|cm|米|m)(?![a-z²³/])", "gi"),
    ),
  ];
  if (hits.length !== 1) return;
  const [, v, u] = hits[0];
  return +v * units[u.toLowerCase()];
}

// Only the steady, open, vertical cylinder with a fully wet bottom is
// described by this branch. The dry-centre and post-spill laws differ.
export function rotatingVessel(query) {
  const q = String(query).replace(/\s/g, "");
  if (
    !/圆柱/.test(q) ||
    !/转动|旋转|角速度/.test(q) ||
    !/溢出|溢流|溢水/.test(q) ||
    !/竖直|竖轴|立轴/.test(q) ||
    /密闭|倾斜|加速运动|偏心|黏|粘|露底|溢出后|两个|不同液|斜轴|溢出量|排水|转速为|角速度(?:为|是|=)\d/.test(
      q,
    )
  )
    return;
  const R = length(q, "半径"),
    H = length(q, "(?:杯高|筒高|容器高|桶高|柱高|罐高|[，,、]高)"),
    D = length(q, "(?:水深|液深|水高|液面高度|初始水位)");
  const g = Number(q.match(/(?:g|重力加速度)(?:取|为|=|＝)?(\d+(?:\.\d+)?)/i)?.[1]);
  if (
    ![R, H, D, g].every((v) => Number.isFinite(v) && v > 0 && v < 1000) ||
    D >= H ||
    2 * D < H ||
    R < 0.0001 ||
    D < 0.0001 ||
    /直径/.test(q)
  )
    return;
  return { R, H, D, g };
}

export function vesselPlot({ R, H, D, g }) {
  const end = (2 * Math.sqrt(g * (H - D))) / R;
  const rise = "(omega^2*" + R + "^2/(4*" + g + "))";
  const surface = D + "-" + rise + "+omega^2*t^2/(2*" + g + ")";
  return {
    type: "constructed_plot",
    parameters: { omega: 0 },
    inputs: {
      title: "旋转液面 · 从静止到刚好溢出",
      window: [-R * 1.32, R * 1.32, -H * 0.08, H * 1.15],
      controls: { omega: { label: "角速度 ω（rad/s）", min: 0, max: end, step: end / 200 } },
      curves: [
        { label: "自由液面", min: -R, max: R, y: surface },
        { label: "初始水位", min: -R, max: R, y: D },
      ],
      points: [
        { label: "左杯口", x: -R, y: H },
        { label: "左底", x: -R, y: 0 },
        { label: "右底", x: R, y: 0 },
        { label: "右杯口", x: R, y: H },
        { label: "中心", x: 0, y: D + "-" + rise },
        { label: "杯壁水位", x: R, y: D + "+" + rise },
      ],
      segments: [
        { from: "左杯口", to: "左底" },
        { from: "左底", to: "右底" },
        { from: "右底", to: "右杯口" },
      ],
      readings: [
        { key: "edge", label: "杯壁水深（m）", expression: D + "+" + rise },
        { key: "center", label: "中心水深（m）", expression: D + "-" + rise },
        { key: "clearance", label: "距杯口（m）", expression: "(" + H + "-" + D + ")-" + rise },
        { key: "critical", label: "溢出临界角速度（rad/s）", expression: end },
      ],
    },
  };
}

// Validate the rendered profile itself by integrating equal-area annuli.
// A visually plausible parabola translated vertically violates water volume.
export function verticalBalance(spec) {
  if (spec.title !== "旋转液面 · 从静止到刚好溢出") return;
  const { points, controls, curves } = spec;
  if (!controls?.omega || !points?.some((pt) => pt.label === "右杯口") || curves?.length !== 2)
    fail("fluid", "缺少杯口、初始水位或角速度参数。");
  const { x: R, y: H } = points.find((pt) => pt.label === "右杯口"),
    D = curves[1].y;
  const z = scalarCompiler(controls)(curves[0].y, true);
  const rim = controls.omega.max;
  same("溢出临界点", z({ omega: rim }, R), H, H);
  return (p, m) => {
    const center = z(p, 0),
      edge = z(p, R);
    if (center < -1e-10 || edge > H + 1e-10) fail("fluid", "超出了全底浸湿且未溢出的有效范围。");
    let sum = 0;
    for (let i = 0; i < 32; i++) {
      const r = R * Math.sqrt((i + 0.5) / 32);
      same("液面对称性", z(p, r), z(p, -r), H);
      sum += z(p, r) / 32;
    }
    same("液体体积守恒", sum, D, H);
    if (m) {
      same("水面中心", center, m.center, H);
      same("杯壁水面", edge, m.edge, H);
      same("杯口余量", H - edge, m.clearance, H);
      same("临界转速", rim, m.critical);
    }
  };
}

// Bind a one-sided rectangular enclosure only when all internal partitions
// run normal to the free edge and the number of strips is unambiguous.
export function enclosurePlot(query) {
  const q = String(query).replace(/\s/g, "");
  if (
    !/矩形|长方形/.test(q) ||
    !/(墙|河岸).{0,5}(不用|无需|不需要|不围)/.test(q) ||
    !/最大|最优/.test(q) ||
    /开门|缺口|单价|限长|平行|至少|至多|不等|最多|余下/.test(q)
  )
    return;
  const lengths = [...q.matchAll(/(\d+(?:\.\d+)?)米(?![²³])/g)];
  if (lengths.length !== 1 || !/\d米(?:长的?|的)?(?:篱笆|围栏)/.test(q)) return;
  const L = +lengths[0][1];
  const match = q.match(
    /([一二两三四五1-5])(?:道|条)(?:与|和)?(?:墙|河岸)(?:相)?垂直的?(?:隔栏|篱笆|围栏).{0,8}等分成([二两三四五六2-6])(?:块|份|个)/,
  );
  const num = (c) => Number(c) || "零一二三四五六".indexOf(c.replace("两", "二"));
  if (!match || num(match[1]) + 1 !== num(match[2]) || !(L >= 1 && L < 1000)) return;
  const n = num(match[2]),
    k = n + 1,
    span = "(" + L + "-" + k + "*depth)";
  const points = [
    { label: "A", x: 0, y: 0 },
    { label: "B", x: span, y: 0 },
    { label: "C", x: span, y: "depth" },
    { label: "D", x: 0, y: "depth" },
  ];
  const segments = ["A", "B", "C", "D"].map((from, i, a) => ({ from, to: a[(i + 1) % 4] }));
  for (let i = 1; i < n; i++) {
    const x = span + "*" + i + "/" + n;
    points.push({ label: "P" + i, x, y: 0 }, { label: "Q" + i, x, y: "depth" });
    segments.push({ from: "P" + i, to: "Q" + i });
  }
  return {
    type: "constructed_plot",
    parameters: { depth: L / (k * 3) },
    inputs: {
      title: "靠墙矩形 · 等分围栏",
      window: [-0.06 * L, L * 1.05, -0.06 * L, L / k + 0.06 * L],
      points,
      segments,
      curves: [{ label: "免围的一侧", y: 0, min: -0.05 * L, max: L }],
      controls: { depth: { label: "垂直墙面的宽度（m）", min: 0, max: L / k, step: L / k / 240 } },
      readings: [
        { key: "span", label: "沿墙长度（m）", expression: span },
        { key: "area", label: "菜园面积（m²）", expression: span + "*depth" },
        { key: "perimeter", label: "实际用料（m）", expression: span + "+" + k + "*depth" },
      ],
    },
  };
}

// The midpoint of two equal crossing bars bisects both diagonals.
// These are full lengths, never the pivot-to-tip half lengths.
export function crossedBars(query) {
  const q = String(query).replace(/\s/g, "");
  if (
    !/剪式|剪叉|交叉|[xX]型/.test(q) ||
    !/中点.{0,4}铰接/.test(q) ||
    !/水平/.test(q) ||
    /多层|两层|倾斜|不等长|偏心|厘米|毫米|液压|厚度|摩擦|级联/.test(q)
  )
    return;
  const L = Number(q.match(/(?:等长|各长|每根长|杆长)(?:为)?(\d+(?:\.\d+)?)(?:米|m)(?:的|[，,]|$)/)?.[1]);
  const range = q.match(
    /(?:底端|底部|底脚)(?:的)?(?:间距|距离)(?:可)?(?:从|在|为)?(\d+(?:\.\d+)?)(?:米|m)?(?:到|至|~|～|-)(\d+(?:\.\d+)?)(?:米|m)/,
  );
  if (!(L >= 0.001 && L <= 1000) || /对称滑动|双端滑动|右端固定|中心固定/.test(q)) return;
  // With a fixed left end and no prescribed limits use the full ideal travel.
  if (!range && (!/一端固定/.test(q) || !/(?:滑动|拖开)/.test(q) || q.match(/\d+(?:\.\d+)?/g)?.length !== 1))
    return;
  const lo = range ? +range[1] : 0,
    hi = range ? +range[2] : L;
  if (!(lo >= 0 && lo < hi && hi <= L)) return;
  const d = Number(q.match(/(?:间距|距离)(?:是|为|=)?(\d+(?:\.\d+)?)(?:米|m)时/)?.[1] ?? (lo + hi) / 2);
  if (d < lo || d > hi) return;
  const h = "sqrt(" + L + "^2-d^2)";
  return {
    type: "constructed_plot",
    parameters: { d },
    inputs: {
      title: "交叉连杆 · 等长中铰机构",
      window: [-0.15 * L, 1.15 * L, -0.1 * L, 1.14 * L],
      controls: { d: { label: "两底端间距（m）", min: lo, max: hi } },
      points: [
        { label: "A", x: 0, y: 0 },
        { label: "B", x: "d", y: 0 },
        { label: "C", x: 0, y: h },
        { label: "D", x: "d", y: h },
        { label: "铰点", x: "d/2", y: h + "/2" },
      ],
      segments: [
        { from: "A", to: "D" },
        { from: "B", to: "C" },
        { from: "A", to: "B" },
        { from: "C", to: "D" },
      ],
      readings: [
        { key: "height", label: "台面高度（m）", expression: h },
        { key: "pivot", label: "铰点高度（m）", expression: h + "/2" },
        { key: "length", label: "整杆长度（m）", expression: L },
      ],
    },
  };
}

// Identify closed components by topology, independently of segment order.
export function areaConstraint({ points = [], segments = [], readings = [], title = "" }) {
  if (!/矩形|长方形|正方形|平行四边形|三角形/.test(title)) return;
  const areas = readings.filter(
    (r) =>
      /面积/.test(r.label) &&
      !/有向|最大|最小|差|比|总|变化率|误差|面积\/底|平方厘米|cm²|cm\^2/.test(r.label),
  );
  if (areas.length !== 1) return;
  if (/(?:△|三角形|面积)[A-Z]{3}/.test(areas[0].label.replace(/\s/g, ""))) return;
  const paths = closedLoops(segments);
  if (paths.length !== 1) return;
  const loop = paths[0];
  if (loop.length !== (/三角形/.test(title) ? 3 : 4)) return;
  return (coords, metric) => {
    const vertices = loop.map((k) => coords.get(k));
    const cross = vertices.reduce((s, [x, y], i) => {
      const [a, b] = vertices[(i + 1) % vertices.length];
      return s + x * b - y * a;
    }, 0);
    same("轮廓与面积", Math.abs(cross) / 2, metric[areas[0].key]);
  };
}

// Meridional rays entering the flat end of a concentric step-index fibre.
// Radius and visible length below are diagram units, not measured dimensions.
export function fibreLesson(question) {
  const q = question.replace(/\s/g, "");
  if (
    !/光纤|光導纖維/.test(q) ||
    !/空气/.test(q) ||
    !/最大入射角|接收角|数值孔径|漏光|漏出去/.test(q) ||
    /渐变|斜切|弯曲|偏轴|非子午|半径|直径|长度|浸|波长|色散|入射角(?:为|是|=)\d/.test(q)
  )
    return;
  const pair = q.match(
    /(?:纤芯|光纤芯|芯层|芯)(?:折射率)?(?:为|是|=)?(1(?:\.\d+)?)[,，、;；和]包层(?:折射率)?(?:为|是|=)?(1(?:\.\d+)?)(?![\d.])/,
  );
  if (!pair) return;
  const n = +pair[1],
    m = +pair[2],
    na = Math.sqrt((n - m) * (n + m));
  if (!(n > m && m >= 1 && na > 0.03 && na < 0.999)) return;
  const limit = (Math.asin(na) * 180) / Math.PI;
  const r = "asin(sin(theta*pi/180)/" + n + ")";
  const extent = Math.max(
    24,
    Math.min(48, Math.ceil(5.5 / Math.tan(Math.asin(Math.sin((0.8 * limit * Math.PI) / 180) / n)))),
  );
  const inputs = {
    title: "阶跃光纤 · 导光与漏光",
    window: [-6, extent, -3, 3],
    controls: {
      theta: { label: "空气中与轴线的夹角（°）", min: 0, max: Math.min(89, limit * 2.2), step: 0.1 },
    },
    curves: [
      { label: "纤芯上沿", y: 1, min: 0, max: extent },
      { label: "纤芯下沿", y: -1, min: 0, max: extent },
    ],
    points: [
      { label: "入射点", x: 0, y: 0 },
      { label: "入射光", x: "-5*cos(theta*pi/180)", y: "-5*sin(theta*pi/180)" },
    ],
    segments: [{ from: "入射光", to: "入射点" }],
    readings: [
      { key: "internal", label: "芯内光线与轴夹角（°）", expression: r + "*180/pi" },
      { key: "incidence", label: "侧壁入射角（°）", expression: "90-" + r + "*180/pi" },
      { key: "critical", label: "芯与包层临界角（°）", expression: "asin(" + m + "/" + n + ")*180/pi" },
      { key: "acceptance", label: "接收半角（°）", expression: "asin(sqrt(" + n + "^2-" + m + "^2))*180/pi" },
      { key: "coreIndex", label: "纤芯折射率", expression: n },
      { key: "cladIndex", label: "包层折射率", expression: m },
    ],
  };
  const round = (x) => Number(x.toPrecision(5));
  return {
    args: { type: "constructed_plot", output: "canvas", parameters: { theta: round(0.8 * limit) }, inputs },
    linkedPlot: true,
    body:
      "在空气里，沿光纤轴线量起的最大接收半角约为 **" +
      round(limit) +
      "°**。先看光从端面进入纤芯，再比较它在侧壁遇到的第二个界面。图中长度仅示意，假定平直的阶跃型光纤和子午光线。\n\n" +
      "设端面入射角为 θ，芯内光线与轴线的夹角为 r。端面折射满足 $\\sin\\theta=" +
      n +
      "\\sin r$。侧壁法线垂直于轴线，因此侧壁入射角是 $90^\\circ-r$，全反射临界角满足 $\\sin i_c=" +
      m +
      "/" +
      n +
      "$。\n\n" +
      "在临界处联立两式，得到 $\\sin\\theta_{max}=\\sqrt{" +
      n +
      "^2-" +
      m +
      "^2}\\approx " +
      round(na) +
      "$。这也是该光纤的数值孔径。把滑块向右拖过 " +
      round(limit) +
      "°，侧壁入射角随之降低，折射光进入包层。图中只追踪透射支，省略部分反射和强度变化。",
  };
}

// A rectangular sheet with four identical square cutouts. Keep all
// lengths in the original common unit and expose the degenerate limits.
export function openBoxNet(question) {
  const q = String(question).replace(/\s/g, "");
  if (
    !/无盖|敞口/.test(q) ||
    !/四(?:个)?角/.test(q) ||
    !/(剪|切).{0,12}正方形/.test(q) ||
    !/纸板|纸片|铁皮|硬纸|薄板/.test(q) ||
    !/体积|容积/.test(q) ||
    /不等|不相同|不同|厚度|重叠|粘贴|接缝|至少|至多|限制|整数|固定高度|恰好|^求原/.test(q)
  )
    return;
  const hits = [
    ...q.matchAll(
      /长(?:为|是)?(\d+(?:\.\d+)?)(厘米|毫米|米|cm|mm|m)?[、，,和]?宽(?:为|是)?(\d+(?:\.\d+)?)(厘米|毫米|米|cm|mm|m)(?![²³a-z])/gi,
    ),
  ];
  if (hits.length !== 1) return;
  const [, l, u, w, v] = hits[0],
    L = +l,
    W = +w;
  if ((u && u !== v) || Math.min(L, W) < 0.1 || Math.max(L, W) > 180 || Math.max(L, W) > 8 * Math.min(L, W))
    return;
  const height = Math.min(L, W) / 2;
  const x = "cut",
    r = L + "-cut",
    t = W + "-cut";
  const points = [
    [x, 0],
    [r, 0],
    [r, x],
    [L, x],
    [L, t],
    [r, t],
    [r, W],
    [x, W],
    [x, t],
    [0, t],
    [0, x],
    [x, x],
  ].map(([x, y], i) => ({ label: "ABCDEFGHIJKL"[i], x, y }));
  return {
    type: "constructed_plot",
    parameters: { cut: height / 3 },
    inputs: {
      title: "无盖盒 · 剪角与折线",
      window: [-L * 0.09, L * 1.09, -W * 0.12, W * 1.12],
      controls: { cut: { label: "剪角边长（" + v + "）", min: 0, max: height, step: "any" } },
      points,
      segments: points.map(({ label: from }, i) => ({ from, to: points[(i + 1) % points.length].label })),
      readings: [
        { key: "baseL", label: "底长（" + v + "）", expression: L + "-2*cut" },
        { key: "baseW", label: "底宽（" + v + "）", expression: W + "-2*cut" },
        { key: "volume", label: "体积（" + v + "³）", expression: "cut*(" + L + "-2*cut)*(" + W + "-2*cut)" },
      ],
    },
  };
}
