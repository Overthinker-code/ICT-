// Two ways into the same mechanical checker: an editable object graph or
// just the source quantities. No computed position or contact force comes
// from the language model. The ordinary stage compiler still constructs,
// measures and verifies each state independently.
import { need, metres, near, num } from "./rigging-shared.mjs";

const scalar = { type: "number" };
const list = { type: "array", minItems: 2, maxItems: 4, items: scalar };
export const rigSchemas = {
  hoist: {
    type: "object",
    additionalProperties: false,
    description:
      "理想定滑轮，左右两端悬挂不等质量。leftKg、rightKg 为左右总质量，gravity 是重力加速度，duration 是总时间（秒），rightDownSpeed 为计时开始时右块向下的有符号速度（m/s），从静止出发填 0。",
    required: ["leftKg", "rightKg", "gravity", "duration", "rightDownSpeed"],
    properties: {
      leftKg: scalar,
      rightKg: scalar,
      gravity: scalar,
      duration: scalar,
      rightDownSpeed: scalar,
    },
  },
  springBed: {
    type: "object",
    additionalProperties: false,
    description:
      "水平板竖直平移，只能受压的平行弹簧。由左至右给 gaps 初始间隙、rates 劲度（N/长度单位）、stroke 总行程；外层 unit 为 m、cm 或 mm。",
    required: ["gaps", "rates", "stroke"],
    properties: { gaps: list, rates: list, stroke: scalar },
  },
};

function current(previous, field, key, limit) {
  const value = previous?.input?.rigging?.spec?.[field] && previous.state?.[key];
  return Number.isFinite(value) ? Math.max(0, Math.min(limit, value)) : 0;
}

const positive = (x) => Number.isFinite(x) && x >= 1e-5 && x <= 1e5;
const reading = (key, label, unit, expr) => ({ key, label, unit, expr });
function hoist(source, previous) {
  const { leftKg: left, rightKg: right, gravity: g, duration: t, rightDownSpeed: initial } = source;
  need(
    [left, right, g, t].every(positive) && Number.isFinite(initial) && Math.abs(initial) <= 1e4,
    "给出左右两侧总质量、g、演示时长与右侧初速度，向下为正。",
  );
  need(!near(left, right), "两侧等重时加速度为零。请按初始速度选静止平衡图或匀速运动模型。");
  const rate = (g * (right - left)) / (left + right);
  const travel = Math.abs(initial * t) + Math.abs(0.5 * rate * t * t);
  const radius = num(Math.max(0.08, Math.abs(initial * t + 0.5 * rate * t * t) * 0.27, travel * 0.05));
  const hub = num(Math.max(5 * radius, travel + 2.2 * radius));
  const sign = right > left ? 1 : -1;
  const m = (a) => String(num(a));
  return {
    driver: "time",
    unit: "m",
    controls: [
      {
        key: "time",
        label: "时间",
        unit: "s",
        min: 0,
        max: t,
        value: current(previous, "hoist", "time", t),
        step: t / 200,
      },
    ],
    values: [
      { key: "acc", expr: m(g) + "*(" + right + "-" + left + ")/(" + left + "+" + right + ")" },
      { key: "dy", expr: "(" + m(initial) + ")*time+acc*time^2/2" },
      { key: "vel", expr: "(" + m(initial) + ")+acc*time" },
      { key: "tension", expr: left + "*(" + m(g) + "+acc)" },
    ],
    points: [
      { id: "wheel", x: 0, y: hub },
      { id: "massL", x: -radius, y: "dy" },
      { id: "massR", x: radius, y: "-dy" },
    ],
    objects: [
      { type: "wheel", at: "wheel", r: radius, label: "定滑轮" },
      ...["massL", "massR"].flatMap((id, i) => [
        { type: "rope", from: "wheel", to: id },
        {
          type: "block",
          at: id,
          w: 1.42 * radius,
          h: radius * 1.23,
          tone: i ? "amber" : "blue",
          label: (i ? "右 " : "左 ") + (i ? right : left) + " kg",
        },
      ]),
    ],
    readings: [
      reading("rightPosition", "右块位移（向下为正）", "m", "dy"),
      reading("rightSpeed", "右块速度（向下为正）", "m/s", "vel"),
      reading("acceleration", "加速度大小", "m/s²", "abs(acc)"),
      reading("pull", "绳张力", "N", "tension"),
    ],
    checks: [{ label: "右块独立受力平衡", op: "eq", left: right + "*(" + m(g) + "-acc)", right: "tension" }],
    stops: [
      { title: "计时起点", set: { time: 0 }, note: "对照两块的初速度和加速度方向。" },
      {
        title: t + " s",
        set: { time: t },
        note: (sign > 0 ? "右" : "左") + "侧较重。看两块相对虚线的高度变化。",
      },
    ],
  };
}

function springBed(source, unit, previous) {
  const { rates, gaps, stroke } = source;
  need(
    metres.has(unit) &&
      positive(stroke) &&
      Array.isArray(gaps) &&
      Array.isArray(rates) &&
      rates.length === gaps.length &&
      rates.length >= 2 &&
      rates.length <= 4 &&
      rates.every(positive) &&
      gaps.every((x) => Number.isFinite(x) && x >= 0 && x < stroke),
    "请给每根弹簧一一对应的非负间隙和正劲度、统一长度单位及最大下压量。只画行程内可接触的弹簧。",
  );
  const n = rates.length;
  const y = num(stroke * 2.1),
    half = num(stroke * 0.92 * n);
  const action = "" + y + "-d";
  const springs = rates.map((k, i) => ({
    x: num((i - (n - 1) / 2) * stroke * 1.3),
    k,
    index: i,
    s: "shrink" + i,
    f: "force" + i,
    top: "top" + i,
    base: "base" + i,
  }));
  const names = n === 2 ? ["左", "右"] : n === 3 ? ["左", "中", "右"] : ["一", "二", "三", "四"];
  return {
    unit,
    driver: "d",
    controls: [
      {
        key: "d",
        label: "下压量",
        unit,
        min: 0,
        max: stroke,
        step: stroke / 200,
        value: current(previous, "springBed", "d", stroke),
      },
    ],
    values: [
      ...springs.flatMap(({ k, index: i, s, f }) => [
        { key: s, expr: "max(0,d-" + gaps[i] + ")" },
        { key: f, expr: k + "*" + s },
      ]),
      { key: "force", expr: springs.map((o) => o.f).join("+") },
    ],
    points: [
      { id: "L", x: -half, y: action },
      { id: "R", x: half, y: action },
      { id: "up", x: -half, y: action + "+1" },
      ...springs.flatMap(({ x, index: i, top, base, s }) => [
        { id: base, x, y: 0 },
        { id: top, x, y: num(y - gaps[i]) + "-" + s },
      ]),
    ],
    objects: [
      { type: "rod", from: "L", to: "R", label: "压板" },
      ...springs.map(({ index: i, base, top, k }) => ({
        type: "spring",
        from: base,
        to: top,
        tone: ["blue", "jade", "amber", "rose"][i],
        label: names[i] + "簧 k=" + k + " N/" + unit,
      })),
      { type: "arrow", from: "L", to: "up", tone: "amber", label: "总弹力" },
    ],
    readings: [
      ...springs.map(({ index: i, f }) => reading("meter" + i, names[i] + "簧弹力", "N", f)),
      reading("sum", "总弹力", "N", "force"),
    ],
  };
}

export function compileRig(raw, previous) {
  const protocol = Object.keys(rigSchemas).find((q) => raw[q] != null);
  if (!protocol) return;
  const s = raw[protocol],
    allowed = rigSchemas[protocol].properties;
  need(
    Object.keys(raw).every((k) => ["title", "unit", protocol].includes(k)) &&
      typeof s === "object" &&
      !Array.isArray(s) &&
      Object.keys(s).every((k) => Object.hasOwn(allowed, k)),
    "装置只需给原始题设。不能同时输入其他场景、预设结论或运动公式。",
  );
  if (protocol === "hoist")
    need(raw.unit == null || raw.unit === "m", "定滑轮使用国际单位制，统一用米、千克、秒。");
  const graph = protocol === "hoist" ? hoist(s, previous) : springBed(s, raw.unit, previous);
  return { graph, spec: { [protocol]: structuredClone(s) } };
}
