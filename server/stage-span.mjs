import { stageCompiler } from "../labs/stage-model.mjs";
import { fail, same } from "./experiment-rules.mjs";

export const spanGuide = "三边定位、两杆支撑或可变底边三角形只传 title、长度 unit、span:{lengths:[左杆长,右杆长],range?:[最小跨距,最大跨距],initial?:当前跨距,side?:1或-1}。左支点固定，右支点沿水平线拖动。允许跨距越界，自动核验缺口、两种镜像、垂足、高和面积。";

const need = (value, message) => { if (!value) fail("span", message); };
const pair = a => Array.isArray(a) && a.length === 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]);
const fmt = x => Number(x.toPrecision(6));
const fields = ["lengths", "range", "initial", "side"];
const close = (x, y) => Math.abs(x - y) <= 32 * Number.EPSILON * Math.max(Math.abs(x), Math.abs(y));
// Subtracting nearly equal decimal lengths loses precision on the scale
// of the operands, not just on the scale of their tiny difference. Keep
// zero distinct from every genuinely unequal pair, however close.
const lowerTolerance = (lower, upper) => Math.min(8 * Number.EPSILON * upper, lower * 1e-6);

function plan(raw, unit) {
  need(raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).every(k => fields.includes(k)),
    "只给定两根杆长、跨距范围、当前跨距和装配方向。");
  need(pair(raw.lengths) && raw.lengths.every(x => x >= 1e-6 && x <= 1e6),
    "lengths 为两段正长度，请统一单位或核对数量级。");
  const { lengths: [a, b], initial, side = 1 } = raw;
  const lower = Math.abs(a - b), upper = a + b;
  need(side === 1 || side === -1, "side 为 1（上方）或 -1（下方）。");
  need(initial === undefined || Number.isFinite(initial) && initial >= 0, "初始跨距须为非负数。");
  const { range = [0, Math.max(upper * 1.2, initial ?? 0)] } = raw;
  need(pair(range) && range[0] >= 0 && range[0] < range[1] && range[1] <= 1e8,
    "跨距 range 须是递增且非负的 [最小值, 最大值]。固定跨距用 initial 给定。");
  const [min, max] = range;
  need(initial === undefined || initial >= min && initial <= max, "给定的初始跨距不在指定范围内。");
  need(typeof unit === "string" && unit.length <= 12, "请给出统一长度单位。");
  const lo = Math.max(min, lower), hi = Math.min(max, upper);
  const sample = lo < hi ? lo + (hi - lo) / 2 : min + (max - min) / 2;
  const source = { lengths: [a, b], side, ...(raw.range !== undefined && { range: [min, max] }),
    ...(initial !== undefined && { initial }) };
  return { source, unit, lower, upper, range: [min, max], initial: initial ?? sample };
}

function feasible(d, lower, upper) {
  const loEps = lowerTolerance(lower, upper), hiEps = 32 * Number.EPSILON * upper;
  const short = d < lower - loEps;
  const long = d > upper + hiEps;
  if (long || short) return { gap: long ? d - upper : lower - d, open: false, short, long };
  const open = d > lower + loEps && d < upper - hiEps;
  return { gap: 0, open };
}

function checkpoints({ source, lower, upper, range: [min, max], initial, unit }) {
  const [a, b] = source.lengths;
  const peak = Math.hypot(a, b);
  const tallest = Math.sqrt(lower * upper);
  const lo = Math.max(min, lower), hi = Math.min(max, upper);
  const sample = peak > lo && peak < hi ? peak : (lo + hi) / 2;
  const pick = [];
  const inside = feasible(initial, lower, upper).open;
  const ends = initial < lower ? [max, min] : [min, max];
  for (const x of [initial, lower, upper, ...(!inside && lo < hi ? [sample] : []), ...ends, peak, tallest]) {
    const sameSpan = y => close(x, y) || Math.abs(x - y) <= lowerTolerance(lower, upper);
    if (x >= min && x <= max && !pick.some(sameSpan) && pick.length < 5) pick.push(x);
  }
  return pick.sort((a, b) => a - b).map(d => {
    const { gap, short, long, open } = feasible(d, lower, upper);
    const folded = d < (lower + upper) / 2;
    const state = short ? "过短" : long ? "过长" : !d ? "支点重合" :
      !open ? folded ? "下界" : "上界" : close(d, peak) ? "面积最大" :
      close(d, tallest) ? "最高" : "接合";
    const note = gap ? "跨距" + (short ? "小于两杆长度之差" : "大于两杆长度之和") +
        "，杆端最小缺口为 " + fmt(gap) + unit + "。保持杆长，无法闭合。" :
      !d ? "两杆等长且支点重合，圆周上任一点都能接合。缺口为零，底边方向不唯一。" :
      !open ? "两杆" + (folded ? "折叠" : "拉直") + "共线，两个镜像接点重合。高和面积都为零。" :
      close(d, peak) ? "两杆垂直，面积为两杆长之积的一半。固定两杆长度时，这是最大面积。" :
      close(d, tallest) ? "较短的一杆垂直于底边，垂足落在对应的支点上，高达到较短杆的长度。" :
      "实线和虚线表示关于底边对称的两种接合。H 为底边所在直线上的垂足，面积等于底边乘高的一半。";
    return { title: state + " · " + fmt(d) + unit, set: { span: d }, note };
  });
}

// Project the requested span onto the closed reach interval only to solve
// the two circles. The right support stays at its actual position. Moving
// its free end by the same excess preserves both rigid lengths and exposes
// the shortest possible gap, even on the inner (nested circle) side.
function build(span) {
  const { source: { lengths: [a, b], side }, unit, range: [min, max], initial, lower, upper } = span;
  const label = "底边跨距 AB" + (span.source.range ? "" : "（演示范围）");
  const controls = [{ key: "span", label, min, max, value: initial, step: (max - min) / 300, unit }];
  const loEps = lowerTolerance(lower, upper), hiEps = 32 * Number.EPSILON * upper;
  const flip = Math.max(min, lower + loEps) < Math.min(max, upper - hiEps);
  if (flip) controls.push({ key: "side", label: "镜像装配", min: -1, max: 1, step: 2, value: side, discrete: true });
  const tallest = Math.sqrt(lower * upper);
  const values = Object.entries({
    a, b, lower, upper, ...(flip ? {} : { side }),
    loEps, hiEps,
    reach: "select(span<=lower+loEps,lower,select(span>=upper-hiEps,upper,span))",
    gap: "select(span<lower-loEps,lower-span,select(span>upper+hiEps,span-upper,0))",
    reachable: "select(gap==0,1,0)", open: "select(reach>lower,1,0)*select(reach<upper,1,0)",
    ring: "reachable*select(span==0,1,0)", valid: "reachable-ring",
    tall: "open*select(abs(span-" + tallest + ")<=" + (32 * Number.EPSILON * tallest) + ",1,0)",
  }).map(([key, expr]) => ({ key, expr }));
  const points = [{ id: "A", x: 0, y: 0 }, { id: "B", x: "span", y: 0, drag: "span" }];
  if (lower > 16 * Number.EPSILON * upper) {
    points.push({ id: "Limit", x: "reach", y: 0 });
    // Put the smaller radius first for better conditioning near tangency.
    points.push(a <= b ? { id: "Meet", meet: ["A", "Limit"], radii: [a, b], side: "side" } :
      { id: "Meet", meet: ["Limit", "A"], radii: [b, a], side: "-side" });
    points.push({ id: "J", x: "select(tall==1," + (a < b ? "0" : "span") + ",Meet_x)", y: "open*Meet_y" });
  } else {
    // For equal rods the centres can coincide. Solve the perpendicular
    // bisector directly, retaining the limiting vertical pair as examples.
    values.push({ key: "offset", expr: lower ? "(a-b)/reach" : 0 });
    points.push({ id: "J", x: "select(tall==1," + (a < b ? "0" : "span") + ",(reach+upper*offset)/2)",
      y: "side*sqrt(max(0,(upper-reach)*(upper+reach)*(1-offset)*(1+offset)))/2" });
  }
  points.push({ id: "P", x: "J_x+select(span<lower,-gap,gap)", y: "J_y" },
    { id: "K", x: "J_x", y: "-J_y" }, { id: "H", x: "J_x", y: 0 });
  const link = (type, from, to, tone, show, label) => ({ type, from, to, tone, show, label });
  const dot = (at, label, tone, show) => ({ type: "point", at, label, tone, show });
  const objects = [
    { type: "area", points: ["A", "B", "J"], tone: "jade", show: "open" },
    { type: "circle", at: "A", r: a, tone: "mist", show: "ring" },
    link("line", "A", "B", "ink"),
    link("guide", "A", "K", "blue", "open"), link("guide", "B", "K", "jade", "open"),
    link("guide", "J", "H", "amber", "open"),
    link("guide", "A", "H", "mist", "open*select(H_x<0,1,0)"),
    link("guide", "B", "H", "mist", "open*select(H_x>span,1,0)"),
    link("rod", "A", "J", "blue", undefined, fmt(a) + unit),
    link("rod", "B", "P", "jade", undefined, fmt(b) + unit),
    dot("A", "A", "ink", a < b ? "span*(1-tall)" : "span"),
    dot("B", "B", "ink", a > b ? "span*(1-tall)" : "span"), dot("B", "A 与 B 重合", "ink", "span==0"),
    dot(a < b ? "A" : "B", a < b ? "A 与 H 重合" : "B 与 H 重合", "amber", "tall"),
    dot("J", "C", "blue", "reachable"), dot("K", "C′", "mist", "open"), dot("H", "H", "amber", "open-tall"),
    dot("J", "A 杆端", "blue", "gap"), dot("P", "B 杆端", "jade", "gap"),
    link("dimension", "J", "P", "rose", "gap"),
  ];
  const read = (key, label, expr = key, units = unit) => ({ key, label, expr, unit: units });
  const readings = [
    read("base", "跨距 AB", "span"), read("height", "高 CH", "valid*abs(J_y)"),
    read("area", "面积", "span*height/2", unit ? unit + "²" : ""),
    read("foot", "垂足横坐标", "valid*H_x"), read("gap", "最小缺口"),
    read("reachable", "接合状态", "reachable", ""), read("lower", "最小可达跨距"), read("upper", "最大可达跨距"),
  ];
  const checks = [
    { label: "左杆定长", left: "hypot(J_x,J_y)", right: "a" },
    { label: "右杆定长", left: "hypot(P_x-B_x,P_y-B_y)", right: "b" },
    { label: "杆端最短缺口", left: "hypot(P_x-J_x,P_y-J_y)", right: "gap" },
    { label: "镜像高相等", left: "J_y", right: "-K_y" },
  ];
  return { span, unit, driver: "span", controls, values, points, objects, readings, checks, stops: checkpoints(span) };
}

export function compileSpan(raw, unit = "") {
  const span = plan(raw, unit), input = build(span);
  const model = stageCompiler(input);
  for (const stop of input.stops) verifySpanFrame(span, model.frame({ ...model.defaults, ...stop.set }));
  return input;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function verifySpanFrame(protocol, { points, vars, measurements: m, objects }) {
  if (protocol == null) return;
  const expected = plan(protocol.source, protocol.unit);
  const { source: { lengths: [a, b] }, lower, upper, range: [min, max] } = expected;
  need(Object.keys(protocol).length === Object.keys(expected).length &&
    ["lower", "upper", "initial"].every(k => expected[k] === protocol[k]) && pair(protocol.range) &&
    protocol.range[0] === min && protocol.range[1] === max, "跨距范围或杆长与装配记录不符。");
  const { span: d, side } = vars;
  need(Number.isFinite(d) && d >= min && d <= max && (side === 1 || side === -1), "跨距或镜像分支越界。");
  const { gap, open, short } = feasible(d, lower, upper);
  const ring = !gap && !d;
  const tall = open && close(d, Math.sqrt(lower * upper));
  const { A, B, J, P, H, K } = points;
  const at = (id, x, y) => {
    same(id + " 横坐标", points[id]?.x, x, upper);
    same(id + " 纵坐标", points[id]?.y, y, upper);
  };
  at("A", 0, 0); at("B", d, 0); at("H", J.x, 0); at("K", J.x, -J.y);
  same("左杆实长", dist(A, J), a);
  same("右杆实长", dist(B, P), b, Math.max(b, d));
  same("杆端距离", dist(J, P), gap, upper);
  same("最小缺口", m.gap, gap);
  same("跨距", m.base, dist(A, B));
  same("可达下界", m.lower, lower); same("可达上界", m.upper, upper);
  same("接合状态", m.reachable, gap ? 0 : 1);
  same("两种装配", vars.open, open ? 1 : 0); same("无穷多解", vars.ring, ring ? 1 : 0);
  same("高的极值", vars.tall, tall ? 1 : 0);
  if (gap || ring) {
    for (const key of ["height", "area", "foot"]) same("未定义量占位", m[key], 0);
    if (ring) {
      at("J", 0, side * a); at("P", J.x, J.y);
    } else {
      const sign = short ? Math.sign(a - b) : 1;
      at("J", sign * a, 0); at("P", d + (short ? sign : -1) * b, 0);
    }
  } else {
    at("P", J.x, J.y);
    same("镜像左杆", dist(A, K), a);
    same("镜像右杆", dist(B, K), b);
    if (open) need(side * J.y > 0, "接点位置与所选镜像不符。");
    else same("共线边界", J.y, 0);
    same("垂足投影", 2 * d * H.x, (a - b) * (a + b) + d * d, upper * upper);
    same("垂足坐标", m.foot, H.x); same("垂线高度", m.height, dist(J, H));
    same("底乘高的一半", m.area, d * dist(J, H) / 2);
    if (tall) {
      same("最高点", m.height, Math.min(a, b));
      same("支点处的垂足", m.foot, a < b ? 0 : d);
    }
    // Independent of the ordinate or projected coordinate returned by meet.
    same("海伦公式", 16 * m.area ** 2, (upper - d) * (upper + d) * (d - lower) * (d + lower), (a * b) ** 2);
  }
  const shown = new Map();
  for (const o of objects) {
    const key = o.type + ":" + o.refs.join(",");
    need(o.refs.length === o.nodes.length && !shown.has(key), "杆件或接点的绘制记录有误。");
    o.refs.forEach((id, i) => at(id, o.nodes[i].x, o.nodes[i].y));
    shown.set(key, o);
  }
  const drawn = (key, visible = true) => {
    const o = shown.get(key);
    need(!!o === !!visible, "接合状态与图中的 " + key + " 不一致。");
    shown.delete(key);
    return o;
  };
  drawn("line:A,B"); drawn("rod:A,J"); drawn("rod:B,P");
  drawn("point:A", d); drawn("point:B"); drawn("point:J");
  drawn("point:P", gap); drawn("dimension:J,P", gap);
  drawn("area:A,B,J", open); drawn("guide:J,H", open); drawn("point:H", open && !tall);
  drawn("guide:A,H", open && H.x < 0); drawn("guide:B,H", open && H.x > d);
  drawn("guide:A,K", open); drawn("guide:B,K", open); drawn("point:K", open);
  const circle = drawn("circle:A", ring);
  if (circle) same("重合圆半径", circle.r, a);
  need(!shown.size, "跨距场景存在未核验的物件。");
}
