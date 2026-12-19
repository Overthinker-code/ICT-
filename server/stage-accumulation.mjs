import { fail, same } from "./experiment-rules.mjs";
import {
  accumulationCaption,
  accumulationTerms,
  windowProof,
  partLabel,
} from "../labs/stage-accumulation-model.mjs";
export const accumulationGuide =
  "固定宽度的移动积分、覆盖面积或移动累计量。连续分段直线只录入 accumulation:{vertices:[[x,y],…],width:区间宽度,mode:'signed'积分或'absolute'几何面积,signal?:'velocity'速度图,start?:左界初值,range?:左界范围[最小,最大]}。含绝对值的一次式可化为折线，必须包括定义域端点与全部折点。系统求极值，勿填答案。";
const real = (x) => Number.isFinite(x) && Math.abs(x) <= 1e5;
const pair = (v) => Array.isArray(v) && v.length === 2 && real(v[0]) && real(v[1]);
function need(ok, why) {
  if (!ok) fail("accumulation", why);
}
function insertRoots(points) {
  const nodes = [];
  for (const [x, y] of points) {
    const [a, b] = nodes.at(-1) ?? [x, y];
    if (y * b < 0) nodes.push([a + (x - a) * (b / (b - y)), 0]);
    nodes.push([x, y]);
  }
  return nodes;
}
// A'(u) = g(u+w)-g(u). The two heights are affine between consecutive
// endpoint events. Thus at most one isolated critical point per interval.
// Retain entire flat intervals rather than reporting just a sample point.
// The moving endpoints cross vertices at different values of u. Between
// any two crossings the derivative is a line, which also gives a separate
// check on the two clipped integrals at the ends of the interval.
function derivativePiece(p, a, b, measure) {
  const middle = a + (b - a) / 2;
  function line(offset) {
    const i = p.nodes.findIndex(([x]) => x > middle + offset);
    if (i < 1) throw Error("折点过于接近，无法区分两侧斜率。");
    const [x0, y0] = p.nodes[i - 1],
      [x1, y1] = p.nodes[i];
    const dir = p.absolute && (y0 < 0 || y1 < 0) ? -1 : 1;
    const slope = (dir * (y1 - y0)) / (x1 - x0);
    return [slope, dir * y0 + (offset - x0) * slope];
  }
  const left = line(0),
    right = line(p.width);
  const derivative = right.map((v, i) => v - left[i]);
  const expected = derivative[0] * middle + derivative[1];
  const L = measure(a).areaNow,
    R = measure(b).areaNow;
  const scale = Math.max(Math.abs(L), Math.abs(R), Math.abs(p.width * p.ytol) * 1e12);
  same("面积差与逐段导数积分", R - L, expected * (b - a), scale);
  same("窗口两端的分段高度", measure(middle).marginal, expected, Math.max(1e-5, p.ytol * 1e12));
  return { from: a, to: b, left, right, derivative };
}
function candidates(p) {
  const { low, high, nodes, width, xtol, ytol } = p;
  const events = [
    low,
    high,
    ...nodes.flatMap(([x]) => [x, x - width]).filter((x) => x > low + xtol && x < high - xtol),
  ].sort((a, b) => a - b);
  const cuts = events.filter((x, i) => i === 0 || x - events[i - 1] > xtol);
  const rows = [],
    pieces = [];
  const measure = (x) => accumulationTerms(p, { start: x });
  const vertex = (x) => rows.push({ from: x, to: x, value: measure(x).areaNow });
  vertex(low);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      b = cuts[i],
      L = measure(a).marginal,
      R = measure(b).marginal;
    pieces.push(derivativePiece(p, a, b, measure));
    if (Math.abs(L) <= ytol && Math.abs(R) <= ytol) rows.push({ from: a, to: b, value: measure(a).areaNow });
    else if (L * R < 0) vertex(a + (b - a) * (L / (L - R)));
    vertex(b);
  }
  function extrema(fn) {
    const value = fn(...rows.map((v) => v.value)),
      intervals = [];
    for (const row of rows) {
      if (Math.abs(row.value - value) > p.atol) continue;
      const prev = intervals.at(-1);
      if (prev && row.from <= prev[1] + xtol) prev[1] = Math.max(row.to, prev[1]);
      else intervals.push([row.from, row.to]);
    }
    return { value, intervals };
  }
  return { maximum: extrema(Math.max), minimum: extrema(Math.min), events: cuts, pieces };
}
export function compileAccumulation(source) {
  need(
    source &&
      Object.keys(source).every((k) => ["vertices", "mode", "start", "width", "range", "signal"].includes(k)),
    "只传完整折线、窗口宽度、模式、左界范围与初值。",
  );
  const { vertices: v, width, mode, range } = source;
  need(source.signal === undefined || source.signal === "velocity", "速度信号须为 velocity。");
  const velocity = source.signal === "velocity";
  need(
    Array.isArray(v) &&
      v.length >= 2 &&
      v.length <= 24 &&
      Array.from(v).every(pair) &&
      v.every(([x], i) => !i || x - v[i - 1][0] >= 1e-6),
    "按横坐标递增顺序输入 2 到 24 个折点，包含两端点。",
  );
  need(mode === "signed" || mode === "absolute", "请说明是定积分 signed 还是绝对面积 absolute。");
  const min = v[0][0],
    max = v.at(-1)[0],
    span = max - min;
  need(real(width) && width >= 1e-6 && span - width > 1e-6, "窗口需要正宽度且能在原区间内平移。");
  need(range === undefined || pair(range), "range 是允许的左界范围。");
  const [low, high] = range ?? [min, max - width];
  const xtol = span * 1e-12,
    scale = Math.max(...v.map(([, y]) => Math.abs(y)), 1e-5);
  need(
    low >= min - xtol && high <= max - width + xtol && high - low > Math.max(xtol, 1e-6),
    "窗口不能超出已知折线或没有可移动区间。",
  );
  const initial = source.start ?? low;
  need(real(initial) && initial >= low && initial <= high, "窗口初值越界。");
  const p = {
    source,
    nodes: insertRoots(v),
    width,
    low,
    high,
    absolute: mode === "absolute",
    xtol,
    ytol: scale * 1e-12,
    atol: scale * width * 1e-11,
  };
  Object.assign(p, candidates(p));
  p.law =
    "以 u 为左边界，固定宽度 w，A′(u)=g(u+w)−g(u)，" +
    (p.absolute ? "g(x)=|f(x)|。" : "g(x)=f(x)。") +
    "每当左端或右端越过折点，换一段线性导数；比较端点、导数零点与恒定区间。";
  const stops = [];
  function stop(start, title) {
    if (!stops.some((s) => Math.abs(start - s.set.start) < xtol))
      stops.push({ title, set: { start }, note: accumulationCaption(p, start) });
  }
  stop(low, "左端");
  stop(p.maximum.intervals[0][0], "最大值");
  stop(p.minimum.intervals[0][0], "最小值");
  stop(high, "右端");
  if (stops.length < 3) stop((low + high) / 2, "中间位置");
  return {
    accumulation: p,
    driver: "start",
    controls: [{ key: "start", label: "左边界 u", value: initial, min: low, max: high }],
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 0 },
      { id: "Probe", x: "(start-(" + low + "))*" + 8 / (high - low), y: 1 },
    ],
    objects: [
      { type: "guide", from: "A", to: "B" },
      { type: "point", at: "Probe" },
    ],
    stops,
    readings: [
      {
        key: "integral",
        label: velocity ? (p.absolute ? "路程" : "位移") : p.absolute ? "几何面积" : "定积分",
        expr: "areaNow",
      },
      {
        key: "companion",
        label: velocity ? (p.absolute ? "位移" : "路程") : p.absolute ? "定积分" : "几何面积",
        expr: p.absolute ? "oriented" : "magnitude",
      },
      { key: "rate", label: "变化率", expr: "marginal" },
      { key: "left", label: velocity ? "左端速度" : "左端高度", expr: "leftHeight" },
      { key: "right", label: velocity ? "右端速度" : "右端高度", expr: "rightHeight" },
    ],
  };
}
// An independent calculation over the original (unsplit) segments. A
// crossing contributes two triangles for geometric area, one signed
// trapezoid otherwise. Endpoint height is interpolated in barycentric form.
export function verifyAccumulation(p, shot) {
  const {
      measurements: r,
      vars: { start: u },
    } = shot,
    v = p.source.vertices;
  const end = u + p.source.width;
  let signed = 0,
    absolute = 0,
    L,
    R;
  const g = (y) => (p.source.mode === "absolute" ? Math.abs(y) : y);
  for (let i = 1; i < v.length; i++) {
    const [a, b] = v[i - 1],
      [c, d] = v[i],
      lo = Math.max(a, u),
      hi = Math.min(c, end);
    if (hi <= lo) continue;
    const y = (x) => (b * (c - x) + d * (x - a)) / (c - a);
    const l = y(lo),
      h = y(hi);
    if (L == null) L = l;
    R = h;
    const sum = l * h < 0 ? (l * l + h * h) / Math.abs(h - l) : Math.abs(l) + Math.abs(h);
    absolute += ((hi - lo) * sum) / 2;
    signed += ((hi - lo) * (l + h)) / 2;
  }
  need(L != null && R != null, "移动区间与已知函数没有交集。");
  const scale = Math.max(...v.map(([, y]) => Math.abs(y)), 1e-5);
  same("窗口左边", r.left, L, scale);
  same("窗口右边", r.right, R, scale);
  const useAbs = p.source.mode === "absolute";
  same("累计读数", r.integral, useAbs ? absolute : signed, scale * p.source.width);
  if (Object.hasOwn(r, "companion"))
    same("有向与几何累计量", r.companion, useAbs ? signed : absolute, scale * p.source.width);
  same("窗口两边之差", r.rate, g(R) - g(L), scale);
  need(
    r.integral <= p.maximum.value + p.atol && r.integral >= p.minimum.value - p.atol,
    "累积量超过了已求出的极值范围。",
  );
}

// Check the partition against the original, unsplit lines before presenting
// it. A correct integral alone would not detect an omitted negative lobe.
export function verifiedWindow(p, start) {
  const w = windowProof(p, start);
  const terms = accumulationTerms(p, { start });
  verifyAccumulation(p, {
    vars: { start },
    measurements: {
      left: terms.leftHeight,
      right: terms.rightHeight,
      rate: terms.marginal,
      integral: p.absolute ? w.magnitude : w.oriented,
      companion: p.absolute ? w.oriented : w.magnitude,
    },
  });
  const f = partLabel;
  const values = [w.start, w.end, w.positive, w.negative, w.oriented, w.magnitude];
  const [a, b, pos, neg, net, total] = values.map(f);
  return {
    u: a,
    end: b,
    columns: ["from", "to", "heightFrom", "heightTo", "signedArea"],
    strips: w.cuts.map((d) => [d.from, d.to, d.left, d.right, d.signed].map(f)),
    above: pos,
    belowMagnitude: neg,
    signed: net,
    absolute: total,
    difference: f(2 * w.negative),
  };
}

// A learner may compare two off-centre settings with the same reading.
// Include the closest pair reflected about an isolated optimum and the
// original breakpoint events. Evaluate each comparison before narrating it.
export function windowComparisons(p) {
  const [u, end] = p.maximum.intervals[0];
  const zeros = p.nodes.filter(([,y])=>y===0).map(([x])=>partLabel(x));
  const marked = new Set([u,end,p.low,p.high]);
  const event = p.events.filter(x=>Math.abs(x-u)>p.xtol)
    .sort((a,b)=>Math.abs(a-u)-Math.abs(b-u));
  if (u===end) {
    const near = event.find(x=>2*u-x>=p.low-p.xtol&&2*u-x<=p.high+p.xtol);
    if (near!==undefined) {
      marked.add(near);
      const mirror=Math.min(p.high,Math.max(p.low,2*u-near));
      if(!p.events.some(x=>Math.abs(x-mirror)<=p.xtol)) marked.add(mirror);
    }
  }
  for(const x of event) {
    if(marked.size>=10)break;
    marked.add(x);
  }
  const samples=[...marked].sort((a,b)=>a-b).map(start=>{
    const data=accumulationTerms(p,{start});
    const {endX,leftHeight,rightHeight,marginal,oriented,magnitude,areaNow}=data;
    verifyAccumulation(p,{vars:{start},measurements:{left:leftHeight,right:rightHeight,
      rate:marginal,integral:areaNow,companion:p.absolute?oriented:magnitude}});
    return [start,endX,leftHeight,rightHeight,marginal,oriented,magnitude].map(partLabel);
  });
  return {zeroNodes:zeros,columns:["u","end","leftHeight","rightHeight","rate","signed","absolute"],samples};
}
