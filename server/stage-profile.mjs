import { fail, same } from "./experiment-rules.mjs";

export const profileGuide =
  "已知分段线性规律（匀变、保持、回落）直接给 title、unit 和 profile:{kind:'force'|'velocity'|'lift',knots:[[横坐标,纵坐标],...],at?:重点横坐标数组,initial?:初值}。force 为位移(m)与沿途力(N)，自动求累计功；velocity 为时刻(s)与速度(m/s)，自动求有向位移；lift 为一圈转角(°)与径向推杆升程，横坐标0至360，纵坐标首尾一致。相邻折点连续，2到10点，支持拖动和过程联动，不再填其余字段。";
const info = {
  force: ["位移", "m", "沿程力", "N", "累计功", "J"],
  velocity: ["时间", "s", "速度", "m/s", "净位移", "m"],
  lift: ["转角", "°", "推杆升程"],
};
const fmt = (v) => Number(v.toPrecision(6));
const requireThat = (ok, why) => {
  if (!ok) fail("profile", why);
};
const valid = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;

// Independent check: clip ONE trapezoid, add earlier signed trapezoids.
// The actual model below accumulates clipped ramps from their left slopes.
function reference(knots, u) {
  let area = 0;
  for (let i = 1; i < knots.length; i++) {
    const [a, y] = knots[i - 1],
      [b, z] = knots[i];
    const x = Math.min(u, b);
    const value = (y * (b - x) + z * (x - a)) / (b - a);
    area += ((x - a) * (y + value)) / 2;
    if (u <= b) return { value, area };
  }
  fail("profile", "刻度超出给定分段。");
}

export function compileProfile(raw, unit) {
  const { kind, knots, at = [], initial = at?.[0] ?? knots?.[0]?.[0] } = raw;
  requireThat(
    Object.hasOwn(info, kind) &&
      Object.keys(raw).every((k) => ["kind", "knots", "initial", "at"].includes(k)),
    "请核对分段类型和字段。",
  );
  requireThat(
    Array.isArray(knots) &&
      knots.length >= 2 &&
      knots.length <= 10 &&
      knots.every(
        (p, i) =>
          Array.isArray(p) && p.length === 2 && p.every(valid) && (!i || p[0] - knots[i - 1][0] > 1e-7),
      ),
    "分段取 2 至 10 个折点，横坐标严格递增，不包含跳跃。",
  );
  const [min, start] = knots[0],
    [max, end] = knots.at(-1),
    span = max - min;
  requireThat(
    Array.isArray(at) && at.length <= 5 && [initial, ...at].every((t) => valid(t) && t >= min && t <= max),
    "关键点和初值要在给定各段内，关键点不超过 5 个。",
  );
  const lift = kind === "lift",
    force = kind === "force";
  if (!lift)
    requireThat(!unit || unit === "m" || unit === "米", "请先将力、位移、时间和速度换算成 N、m、s、m/s。");
  if (lift)
    requireThat(
      min === 0 && max === 360 && start === end && knots.every((p) => p[1] >= 0),
      "凸轮推杆用非负升程，给出从 0° 到 360° 的完整一圈，首尾升程相同。",
    );
  const peak = Math.max(...knots.map((p) => Math.abs(p[1])));
  requireThat(peak > 1e-8, "各段的变化量均为零，不能演示运动。");
  const [axis, xUnit, quantity, yUnit = unit, total, totalUnit] = info[kind];
  const controls = [
    { key: "progress", label: axis, unit: xUnit, min, max, value: initial, step: span / (lift ? 360 : 250) },
  ];
  const values = [];
  const slopes = [],
    areas = [];
  const extremes = [0];
  for (let i = 1; i < knots.length; i++) {
    const [a, y] = knots[i - 1],
      [b, z] = knots[i],
      m = (z - y) / (b - a);
    const d = "run" + i;
    values.push({ key: d, expr: "clamp(progress-(" + a + "),0," + (b - a) + ")" });
    slopes.push(d + "*(" + m + ")");
    if (!lift) {
      const key = "area" + i;
      values.push({ key, expr: d + "*(" + y + "+" + d + "*(" + m / 2 + "))" });
      areas.push(key);
      extremes.push(reference(knots, b).area);
      if (y * z < 0) extremes.push(reference(knots, a - y / m).area);
    }
  }
  // Do not expose long expressions to the bounded public grammar.
  for (let i = 0; i < slopes.length; i++) {
    values.push({ key: "height" + i, expr: (i ? "height" + (i - 1) : start) + "+" + slopes[i] });
  }
  values.push({ key: "level", expr: "height" + (slopes.length - 1) });
  if (!lift) values.push({ key: "accum", expr: areas.join("+") });
  const readings = [{ key: "level", label: quantity, unit: yUnit, expr: "level" }];
  if (!lift) readings.push({ key: "accum", label: total, unit: totalUnit, expr: "accum" });
  const points = [],
    objects = [];
  const profile = { source: { kind, knots, at, initial }, peak, xUnit, yUnit, axis, quantity };
  if (lift) {
    // A translating point follower. Its pitch curve is parametrised in
    // the rotating frame. The base radius is schematic and never a reading.
    const R = peak * 1.8,
      L = peak * 1.62;
    Object.assign(profile, { base: R, length: L });
    values.push({ key: "phase", expr: "progress*pi/180" });
    points.push(
      { id: "O", x: 0, y: 0 },
      { id: "D", center: "O", radius: R * 0.8, angle: "phase", drag: "progress" },
      { id: "C", x: 0, y: R + "+level" },
      { id: "P", x: 0, y: "C_y+" + L },
      { id: "M", x: R * 0.8, y: R },
      { id: "N", x: R * 0.8, y: "C_y" },
    );
    objects.push(
      { type: "guide", from: "M", to: "N" },
      { type: "rod", from: "C", to: "P", label: "推杆", tone: "blue" },
      { type: "pin", at: "O", tone: "ink" },
      { type: "line", from: "O", to: "D", tone: "jade" },
      { type: "point", at: "C", label: "接触点", tone: "amber" },
      { type: "dimension", from: "M", to: "N", tone: "amber", show: "level>0" },
    );
  } else {
    const left = force ? min : Math.min(...extremes),
      right = force ? max : Math.max(...extremes);
    const length = right - left;
    requireThat(length > 1e-7, "请检查运动范围。");
    const scale = (length * 0.27) / peak,
      h = length * 0.12;
    Object.assign(profile, { scale });
    points.push(
      { id: "A", x: left - length * 0.14, y: 0 },
      { id: "B", x: right + length * 0.14, y: 0 },
      { id: "P", x: force ? "progress" : "accum", y: h / 2, ...(force ? { drag: "progress" } : {}) },
      { id: "U", x: "P_x", y: h * 1.68 },
      { id: "V", x: "P_x+level*" + scale, y: h * 1.68 },
    );
    objects.push(
      { type: "track", from: "A", to: "B", tone: "ink" },
      { type: "block", at: "P", w: h * 1.55, h, tone: "jade" },
      { type: "arrow", from: "U", to: "V", tone: "amber", label: quantity, show: "abs(level)>0" },
    );
  }
  const landmarks = [...new Set([...at, initial, min, max, ...knots.map((p) => p[0])])]
    .slice(0, 5)
    .sort((a, b) => a - b);
  const stops = landmarks.map((u) => {
    const { value, area } = reference(knots, u);
    const note =
      quantity +
      " " +
      fmt(value) +
      yUnit +
      "。" +
      (lift
        ? "转动轮盘，接触点上下移动。基圆半径仅作示意。"
        : total + " " + fmt(area) + totalUnit + "，横轴下方的部分按负值累加。");
    return { title: fmt(u) + " " + xUnit, note, set: { progress: u } };
  });
  return {
    profile,
    unit: lift ? unit : "m",
    driver: "progress",
    controls,
    values,
    points,
    objects,
    readings,
    stops,
  };
}

export function verifyProfileFrame(profile, frame) {
  if (!profile) return;
  const {
    source: { kind, knots },
    peak,
    scale,
    base,
    length,
  } = profile;
  const {
    points,
    measurements,
    vars: { progress },
  } = frame;
  const { value, area } = reference(knots, progress);
  same("分段插值", measurements.level, value, peak);
  if (kind === "lift") {
    same("径向升程", points.C.y - base, value, peak);
    same("推杆长度", points.P.y - points.C.y, length);
    same("转动方向", points.D.x, base * 0.8 * Math.cos((Math.PI * progress) / 180), base);
    same("转动方向", points.D.y, base * 0.8 * Math.sin((Math.PI * progress) / 180), base);
  } else {
    same("累计有向面积", measurements.accum, area, peak * (knots.at(-1)[0] - knots[0][0]));
    same("水平位置", points.P.x, kind === "force" ? progress : area, peak * (knots.at(-1)[0] - knots[0][0]));
    same("物理向量", points.V.x - points.U.x, value * scale, peak * scale);
  }
}
