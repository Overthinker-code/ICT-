import { fail, same } from "./experiment-rules.mjs";

export const sliderGuide =
  "直角双滑轨（一端沿墙、另一端沿地）及等长中铰剪叉机构仅传 title、unit 和 slider:{length:单根杆长, crossed?:是否剪叉, from?:记号的测距起点floor或wall, distance?:离该端的实际距离, widths?:按题目顺序列出要试的各水平宽度, initial?:初始宽度}。保留超过杆长的尝试。没有记号也不是剪叉时省略 from 和 distance。";
const need = (ok, msg) => {
  if (!ok) fail("slider", msg);
};
const fmt = (x) => Number(x.toPrecision(7)).toString();
const scale = { mm: 0.001, 毫米: 0.001, cm: 0.01, 厘米: 0.01, dm: 0.1, 分米: 0.1, m: 1, 米: 1 };
const plain = (s, names) =>
  s && typeof s === "object" && !Array.isArray(s) && Object.keys(s).every((k) => names.includes(k));
const finite = (n) => Number.isFinite(n) && n >= 0 && n <= 1e5;

// Guard against swapping the named endpoint during semantic extraction.
// Do not bind an arbitrary number or a separate condition to a moving point.
export function checkAnchor(question, s, unit) {
  if (!question || s.crossed || !scale[unit]) return;
  const q = question.normalize("NFKC").replace(/\s+/g, "");
  const mentions = [
    ...q.matchAll(
      /(?:距离?|离|从)(触地(?:点|端)|接地(?:点|端)|底端|下端|靠地端|靠墙端|上端|顶端|触墙点|靠墙的端点)(?:[A-Z])?(?:沿[杆棒](?:量|走)?)?(\d{1,6}(?:\.\d{1,7})?)(厘米|毫米|分米|米|cm|dm|mm|m)(?![a-zA-Z/²])/g,
    ),
  ];
  if (mentions.length !== 1 || !/记号|标记|打点|标出|标点|一点|涂色|做个点|固定点/.test(q)) return;
  const [, end, x, u] = mentions[0];
  const from = /墙|顶|上/.test(end) ? "wall" : "floor";
  const d = (Number(x) * scale[u]) / scale[unit];
  need(
    s.from === from && Number.isFinite(s.distance) && Math.abs(d - s.distance) <= 1e-8 * Math.max(1, d),
    "题中记号距" +
      end +
      " " +
      x +
      u +
      "，量距起点应使用 " +
      from +
      "，distance 填" +
      fmt(d) +
      unit +
      "，无需先算距另一端的长度。",
  );
}
function setup(s, unit) {
  need(
    plain(s, ["length", "crossed", "from", "distance", "widths", "initial"]) &&
      finite(s.length) &&
      s.length >= 1e-4 &&
      (s.crossed == null || typeof s.crossed === "boolean"),
    "请给正的杆长 length，交叉机构用 crossed:true。",
  );
  const { length: L, crossed = false, widths = [] } = s;
  need(
    Array.isArray(widths) && widths.length <= 6 && widths.every((x) => finite(x) && x <= 3 * L),
    "widths 为按顺序尝试的水平宽度，最多六个，范围为 0 至三倍杆长。",
  );
  const initial = s.initial ?? widths[0] ?? 0.6 * L;
  need(finite(initial) && initial <= 3 * L, "初始水平宽度超出范围。");
  const hasMark = s.from !== undefined || s.distance !== undefined;
  if (hasMark)
    need(
      ["wall", "floor"].includes(s.from) && finite(s.distance) && s.distance <= L,
      "记号的 from 取 floor 或 wall，distance 是距该端的实际长度。",
    );
  const d = hasMark ? (s.from === "wall" ? L - s.distance : s.distance) : crossed ? L / 2 : null;
  if (crossed) need(d === L / 2, "交叉杆的共同铰点位于中点。其他标记请用独立点表示。");
  const source = {
    length: L,
    crossed,
    widths,
    initial,
    ...(hasMark && { from: s.from, distance: s.distance }),
  };
  const max = Math.max(initial, L, ...widths);
  return { source, unit, offset: d, max, axes: d == null ? null : [L - d, d] };
}

export function compileSlider(raw, unit = "") {
  const slider = setup(raw, unit);
  const {
    source: { length: L, widths, initial, crossed },
    max,
    offset: d,
  } = slider;
  const mark = d !== null;
  const values = [
    { key: "len", expr: L },
    { key: "reach", expr: "min(w,len)" },
    { key: "rise", expr: "sqrt(max(0,(len-reach)*(len+reach)))" },
    { key: "ok", expr: "select(w<=len,1,0)" },
  ];
  const controls = [
    {
      key: "w",
      label: crossed ? "水平宽度" : "底端离墙距离",
      unit,
      min: 0,
      max,
      value: initial,
      step: Number((L / 300).toPrecision(9)),
    },
  ];
  const points = [
    { id: "O", x: 0, y: 0 },
    { id: "A", x: 0, y: "rise" },
    { id: "B", x: "reach", y: 0 },
    { id: "D", x: "w", y: 0, drag: "w" },
    { id: "X", x: max * 1.045, y: 0 },
    { id: "Y", x: 0, y: L * 1.045 },
  ];
  const objects = [
    { type: "track", from: "O", to: "X", tone: "ink" },
    { type: crossed ? "guide" : "track", from: "O", to: "Y", tone: crossed ? "mist" : "ink" },
    { type: "rod", from: "A", to: "B", tone: "jade" },
    { type: "point", at: "A", tone: "blue", label: "A" },
    { type: "point", at: "D", tone: "jade", label: "B", show: "ok" },
    { type: "point", at: "D", tone: "rose", label: "目标位置", show: "1-ok" },
    { type: "dimension", from: "B", to: "D", tone: "rose", show: "1-ok" },
  ];
  const readings = [
    { key: "width", label: crossed ? "水平宽度" : "底端离墙", unit, expr: "w" },
    { key: "height", label: crossed ? "平台高度" : "顶端离地", unit, expr: "rise" },
  ];
  const checks = [{ label: "直角双滑轨定长", left: "hypot(B_x,A_y)", right: "len" }];
  if (crossed) {
    points.push({ id: "C", x: "reach", y: "rise" });
    objects.push(
      { type: "rod", from: "O", to: "C", tone: "blue" },
      { type: "line", from: "A", to: "C", tone: "ink" },
      { type: "point", at: "C", tone: "blue", label: "C" },
      { type: "pin", at: "O", tone: "ink" },
    );
  }
  if (mark) {
    points.push({ id: "P", between: ["B", "A"], ratio: d / L });
    if (d > 0 && d < L) {
      points.push({ id: "H", x: "P_x", y: 0 }, { id: "V", x: 0, y: "P_y" });
      objects.push(
        { type: "guide", from: "P", to: "H", tone: "amber", show: "ok" },
        { type: "guide", from: "P", to: "V", tone: "amber", show: "ok" },
      );
    }
    objects.push(
      { type: "trail", at: "P", tone: "rose" },
      { type: "point", at: "P", tone: "rose", label: crossed ? "中铰 P" : "P", show: "ok" },
    );
    readings.push(
      { key: "px", label: "P 横坐标", unit, expr: "P_x" },
      { key: "py", label: "P 纵坐标", unit, expr: "P_y" },
      { key: "radius", label: "P 到原点", unit, expr: "hypot(P_x,P_y)" },
    );
    checks.push({ label: "距底端长度", left: "hypot(P_x-B_x,P_y)", right: d });
  }
  if (max > L) readings.push({ key: "gap", label: "超出杆长", unit, expr: "w-reach" });
  const choices = [initial, ...widths, 0, L, L * 0.6, max];
  const stops = choices
    .filter((v, i) => choices.findIndex((k) => Math.abs(v - k) < 1e-11 * L) === i)
    .slice(0, 5)
    .map((w) => {
      const h = Math.sqrt(Math.max(0, (L - w) * (L + w)));
      const note =
        w > L
          ? "宽度大于杆长，不能接合。图示杆已平放，红色间隙为 " + fmt(w - L) + unit + "。"
          : "底边 " +
            fmt(w) +
            unit +
            "，高度 " +
            fmt(h) +
            unit +
            "。" +
            (mark ? "此时 P = (" + fmt(w * (1 - d / L)) + ", " + fmt((h * d) / L) + ")。" : "");
      return {
        title: (w > L ? "越界 · " : w === L ? "放平 · " : w === 0 ? "竖直 · " : "宽度 ") + fmt(w) + unit,
        set: { w },
        note,
      };
    });
  return { slider, driver: "w", unit, controls, values, points, objects, readings, checks, stops };
}

// Reconstruct via the angle, and measure from physical end points. This
// check is independent of the programmed interpolation and the model text.
export function verifySliderFrame(slider, { points, vars, measurements: m, objects }) {
  if (!slider) return;
  const {
    source: { length: L, crossed },
    offset: d,
    max,
  } = setup(slider.source, slider.unit);
  need(
    d === slider.offset && max === slider.max && vars.w >= 0 && vars.w <= max,
    "滑轨几何参数与原始条件不符。",
  );
  const { A, B, C, O, P, D } = points,
    w = vars.w;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const theta = Math.acos(Math.min(1, w / L));
  const close = (key, x, y) => same(key, x, y, L);
  close("原点", Math.hypot(O.x, O.y), 0);
  close("竖直轨", A.x, 0);
  close("水平轨", B.y, 0);
  close("驱动位置", D.x, w);
  close("底端实测", B.x, L * Math.cos(theta));
  close("顶端实测", A.y, L * Math.sin(theta));
  close("杆长", distance(A, B), L);
  close("宽度", m.width, w);
  close("高度", m.height, A.y);
  if (max > L) close("越界量", m.gap, distance(D, B));
  need(objects.filter((o) => o.type === "rod").length === (crossed ? 2 : 1), "请保留全部实杆。");
  if (crossed) {
    close("另一根杆长", distance(O, C), L);
    close("平台水平", A.y, C.y);
    close("右边竖直", B.x, C.x);
    close("共同中点", distance(P, O), L / 2);
    close("对角杆中点", distance(P, C), L / 2);
  }
  if (d !== null) {
    close("标记到底端", distance(P, B), d);
    close("标记到顶端", distance(P, A), L - d);
    close("横轴投影", m.px, (L - d) * Math.cos(theta));
    close("纵轴投影", m.py, d * Math.sin(theta));
    close("标记距原点", m.radius, distance(P, O));
    same("滑轨全程的标记半径", m.radius ** 2, d ** 2 + (1 - 2 * d / L) * Math.min(w, L) ** 2, L * L);
    need(
      objects.some((o) => o.type === "trail" && o.refs.includes("P")),
      "记号需要相应的轨迹。",
    );
  }
}
