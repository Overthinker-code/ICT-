import { stageCompiler } from "../labs/stage-model.mjs";
import { fail, same } from "./experiment-rules.mjs";

export const transmissionGuide =
  "无滑动带轮或丝杠只传 title、长度 unit 和 transmission。带轮 {kind:'belt',radii:[主动半径,从动半径],distance?:轴距,crossed?:是否交叉,axis?:中心连线方位角度数}，未给轴距请省略。可随时切换开口与交叉，crossed 决定开场状态。丝杠 {kind:'screw',pitch:螺距,starts:头数,hand?:'right'或'left',view?:'right'或'left'}，轴只转、螺母止转，默认右旋右端看。均可加 angle:输入总转角（逆正顺负），angleUnit:'°'或'rad'或'圈'，initial:当前转角，rpm:输入转速大小。";

const tau = 2 * Math.PI;
const periods = { "°": 360, rad: tau, 圈: 1 };
function unitOf(value) {
  const aliases = { deg: "°", degrees: "°", 度: "°", 弧度: "rad", rev: "圈", turns: "圈" };
  return typeof value === "string" && Object.hasOwn(aliases, value) ? aliases[value] : value;
}

// A unit change is a coordinate change. A newly specified angle, by contrast,
// is already expressed in the requested unit.
export function reviseTransmission(old, patch, state) {
  need(patch && (patch.kind === undefined || patch.kind === old.source.kind), "请保留原传动装置的机构类型。");
  const source = { ...old.source, ...patch };
  if (old.source.compare && patch.crossed === undefined && (state?.weave === 1 || state?.weave === 0))
    source.crossed = !!state.weave;
  if (patch.distance !== undefined) delete source.exampleDistance;
  else if (old.source.exampleDistance && patch.radii) delete source.distance;
  source.angleUnit = unitOf(source.angleUnit);
  need(
    typeof source.angleUnit === "string" && Object.hasOwn(periods, source.angleUnit),
    "转角用 °、rad 或圈。",
  );
  const period = periods[source.angleUnit],
    scale = period / old.period;
  if (patch.angle === undefined && old.source.angle !== undefined) source.angle = old.target * scale;
  if (patch.initial === undefined) {
    delete source.initial;
    const at = (state?.angle ?? old.source.initial ?? 0) * scale,
      target = source.angle ?? period;
    if (Number.isFinite(at) && at / target >= 0 && at / target <= 1 + 1e-12)
      source.initial = at / target > 1 ? target : at;
  }
  return source;
}
const need = (ok, message) => {
  if (!ok) fail("transmission", message);
};
const fmt = (n) => Number(n.toPrecision(6));
const positive = (x) => Number.isFinite(x) && x >= 1e-6 && x <= 1e6;
const direction = (x) => (x < 0 ? "顺时针" : "逆时针");
const signed = (x) => (x > 0 ? "+" : "") + fmt(x);
const point = (id, x, y) => ({ id, x, y });
const link = (type, from, to, tone, label) => ({ type, from, to, tone, label });
const read = (key, label, unit, expr = key) => ({ key, label, unit, expr });
const pulleyName = (primary, radius, unit) => (primary ? "主动轮 r₁=" : "从动轮 r₂=") + fmt(radius) + unit;
const dialName = (side) => (side > 0 ? "右端转角盘" : "左端转角盘");

function plan(raw, unit) {
  need(
    raw && typeof raw === "object" && !Array.isArray(raw) && ["screw", "belt"].includes(raw.kind),
    "请选择带轮 belt 或丝杠 screw。",
  );
  const { kind, initial = 0 } = raw;
  const angleUnit = raw.angleUnit === undefined ? "°" : unitOf(raw.angleUnit);
  const fields = [
    "kind",
    "angle",
    "angleUnit",
    "initial",
    "rpm",
    ...(kind === "belt"
      ? ["radii", "distance", "exampleDistance", "axis", "crossed", "compare"]
      : ["pitch", "starts", "hand", "view"]),
  ];
  need(
    Object.keys(raw).every((k) => fields.includes(k)),
    "请只给出传动装配的尺寸、方向和输入转角。",
  );
  need(typeof unit === "string" && unit.length <= 12, "长度请统一单位。");
  need(typeof angleUnit === "string" && Object.hasOwn(periods, angleUnit), "转角用 °、rad 或圈。");
  const period = periods[angleUnit],
    { angle: target = period } = raw;
  need(
    Number.isFinite(target) && Math.abs(target) / period >= 1e-6 && Math.abs(target) <= 64 * period,
    "须给出可分辨的非零总转角，单次最多演示 64 圈。逆时针取正，顺时针取负。",
  );
  need(
    Number.isFinite(initial) && initial / target >= 0 && initial / target <= 1,
    "当前转角 initial 必须在零与输入总转角之间。",
  );
  const source = {
    kind,
    angleUnit,
    ...(raw.angle !== undefined && { angle: target }),
    ...(raw.initial !== undefined && { initial }),
  };
  if (raw.rpm !== undefined) {
    need(positive(raw.rpm), "rpm 为输入转速大小（r/min），须为正数。请用 angle 的符号表示转向。");
    source.rpm = raw.rpm;
  }
  if (kind === "belt") {
    const { radii, crossed = false, axis = 0 } = raw;
    need(
      Array.isArray(radii) && radii.length === 2 && positive(radii[0]) && positive(radii[1]),
      "请给出两个正半径，必要时统一换算尺寸。",
    );
    need(
      raw.exampleDistance === undefined || typeof raw.exampleDistance === "boolean",
      "示例标志 exampleDistance 须为布尔值。",
    );
    const exampleDistance = raw.distance === undefined || raw.exampleDistance === true;
    const { distance = 2 * (radii[0] + radii[1]) } = raw;
    need(
      Number.isFinite(distance) && distance > 0 && distance <= 4e6,
      "轴距须为可绘制的正长度。若轴距未知，请省略 distance 使用示例装配。",
    );
    need(
      typeof crossed === "boolean" &&
        (raw.compare === undefined || typeof raw.compare === "boolean") &&
        Number.isFinite(axis) &&
        Math.abs(axis) <= 36000,
      "crossed 须为布尔值，axis 为从主动轮指向从动轮的方位角度数。",
    );
    need(
      distance > radii[0] + radii[1],
      "轴距必须大于两半径之和，否则轮缘接触或相交，不能按两独立带轮装配。",
    );
    need(Math.min(...radii) * 200 >= distance, "半径与轴距的比例太小，当前画幅无法分辨轮缘。");
    Object.assign(source, {
      radii: [...radii],
      distance,
      crossed,
      ...(raw.compare && { compare: true }),
      axis,
      ...(exampleDistance && { exampleDistance }),
    });
  } else {
    const { pitch, starts = 1, hand = "right", view = "right" } = raw;
    need(
      positive(pitch) && Number.isInteger(starts) && starts >= 1 && starts <= 32,
      "螺距须为正数，头数须为 1 至 32 的整数。导程等于螺距乘头数。",
    );
    need(
      ["left", "right"].includes(hand) && ["left", "right"].includes(view),
      "请分别用 left 或 right 指定螺纹旋向 hand 与观察端 view。",
    );
    need(Math.abs(target / period) * starts <= 192, "螺纹过密，单次演示行程不能超过 192 个螺距。");
    Object.assign(source, { pitch, starts, hand, view });
  }
  return { source, unit, start: 0, target, period };
}

// P → Q follows the straight run for positive input. Q → S wraps the
// driven pulley. S → T and T → P close the loop. On a crossed belt the
// second contact radius is antiparallel to the first on both tangents.
function belt({ source, unit }) {
  const {
    radii: [r, R],
    distance: d,
    axis,
    crossed,
    angleUnit,
  } = source;
  const a = (axis * Math.PI) / 180;
  // The two belt routings share the pulley centres and the input angle,
  // but use different common tangents. Switch without resetting the wheel.
  const open = Math.acos((r - R) / d),
    crossAngle = Math.acos((r + R) / d);
  const choose = (normal, twisted) =>
    source.compare ? "select(weave-0.5," + twisted + "," + normal + ")" : crossed ? twisted : normal;
  const polar = (id, center, radius, angle) => ({ id, center, radius, angle });
  const values = Object.entries({
    r,
    R,
    sign: choose(1, -1),
    psi: choose(open, crossAngle),
    offset: choose(0, Math.PI),
    span: choose(d * Math.sin(open), d * Math.sin(crossAngle)),
    alpha: "2*pi-2*psi",
    beta: choose(2 * open, tau - 2 * crossAngle),
    ratio: "sign*r/R",
    output: "angle*ratio",
    follower: "theta*ratio",
    travel: "r*theta",
    length: "2*span+r*alpha+R*beta",
    path: "mod(span/4+travel,length)",
    u: "path-span",
    v: "u-R*beta",
    w: "v-span",
    arcB: a + "-psi+offset+sign*u/R",
    arcA: a + "+psi+w/r",
  }).map(([key, expr]) => ({ key, expr }));
  // A single material mark is advected by signed arclength across all four
  // pieces. Use named point coordinates so both ends meet exactly.
  const coord = (c, trig) => {
    const along = (x, y, t) => x + c + "+(" + y + c + "-" + x + c + ")*" + t + "/span";
    return (
      "select(w,r*" +
      trig +
      "(arcA),select(v," +
      along("S", "T", "v") +
      ",select(u,B" +
      c +
      "+R*" +
      trig +
      "(arcB)," +
      along("P", "Q", "path") +
      ")))"
    );
  };
  const points = [
    point("A", 0, 0),
    point("B", d * Math.cos(a), d * Math.sin(a)),
    polar("P", "A", r, a + "-psi"),
    polar("T", "A", r, a + "+psi"),
    polar("Q", "B", R, a + "-psi+offset"),
    polar("S", "B", R, a + "+psi+offset"),
    { ...polar("I", "A", 0.86 * r, "theta"), drag: "angle" },
    polar("J", "B", 0.86 * R, "follower"),
    point("M", coord("_x", "cos"), coord("_y", "sin")),
  ];
  const objects = [
    { type: "wheel", at: "A", r, angle: "theta", tone: "jade", label: pulleyName(true, r, unit) },
    { type: "wheel", at: "B", r: R, angle: "follower", tone: "blue", label: pulleyName(false, R, unit) },
    link("band", "P", "Q", "ink"),
    link("band", "S", "T", "ink"),
    { type: "point", at: "M", tone: "rose" },
  ];
  const readings = [
    read("output", "从动轮转角", angleUnit),
    read("travel", "带的有向行程", unit),
    read("ratio", "转速比 ω从 / ω主", ""),
    ...(source.exampleDistance
      ? [
          read("exampleDistance", "示例轴距", unit, d),
          read("exampleLength", "示例带长", unit, "length"),
          read("exampleWrapA", "示例主动轮包角", "°", "alpha*180/pi"),
          read("exampleWrapB", "示例从动轮包角", "°", "beta*180/pi"),
        ]
      : [
          read("length", "节线总长", unit),
          read("wrapA", "主动轮包角", "°", "alpha*180/pi"),
          read("wrapB", "从动轮包角", "°", "beta*180/pi"),
        ]),
  ];
  const checks = [
    { label: "两轮与带无滑动", left: "r*theta", right: "sign*R*follower" },
    { label: "两条公切线等长", left: "hypot(Q_x-P_x,Q_y-P_y)", right: "hypot(T_x-S_x,T_y-S_y)" },
    { label: "闭合带长", left: "length", right: "2*hypot(Q_x-P_x,Q_y-P_y)+alpha*r+beta*R" },
  ];
  return { values, points, objects, readings, checks };
}

// x increases to the right. A right-handed helix advances in +x with
// positive phase about +x. With the nut prevented from turning, its
// intersection with the rotating thread advances in the opposite sense.
function screw({ source, unit, target, period }) {
  const { pitch, starts, hand, view } = source;
  const winding = hand === "right" ? 1 : -1,
    side = view === "right" ? 1 : -1;
  const lead = starts * pitch,
    end = (-side * winding * lead * target) / period;
  // Only the axial dimensions are prescribed. Reserve room on each end for
  // the nut, bearings and one lead on the dimension line.
  const h = Math.max(4 * pitch, lead / 3, Math.abs(end) / 7);
  const width = Math.max(5 * h + Math.abs(end), lead + 2 * h);
  const mid = end / 2,
    radius = 1.34 * h,
    dial = mid + side * (width / 2 + 2 * h);
  const values = Object.entries({
    pitch,
    starts,
    winding,
    side,
    lead: "starts*pitch",
    axial: "side*theta",
    shift: "-winding*lead*axial/(2*pi)",
  }).map(([key, expr]) => ({ key, expr }));
  const points = [
    point("A", dial, 0),
    { id: "I", center: "A", radius: 0.86 * radius, angle: "theta+pi/2", drag: "angle" },
    point("Shaft", mid, 0),
    { ...point("N", "shift", 0), drag: "angle" },
    point("Z", 0, -1.44 * h),
    point("D", "shift", -1.44 * h),
    point("U", mid - lead / 2, 1.44 * h),
    point("V", mid - lead / 2 + pitch, 1.44 * h),
    point("W", mid + lead / 2, 1.44 * h),
  ];
  const objects = [
    { type: "wheel", at: "A", r: radius, tone: "jade", angle: "theta+pi/2", label: dialName(side) },
    { type: "block", at: "Shaft", w: width, h, tone: "blue" },
    { type: "block", at: "N", w: 1.18 * h, h: 1.65 * h, tone: "amber", label: "止转螺母" },
    link("dimension", "U", "W", "blue"),
    link("arrow", "Z", "D", "jade"),
  ];
  const readings = [
    read("shift", "螺母位移（向右为正）", unit),
    read("turns", "输入圈数", "圈", "theta/(2*pi)"),
    read("lead", "导程", unit),
    read("pitch", "螺距", unit),
    read("starts", "螺纹头数", "头"),
  ];
  const checks = [
    { label: "一圈推进一个导程", left: "shift", right: "-winding*side*turns*lead" },
    { label: "导程等于头数乘螺距", left: "W_x-U_x", right: "starts*(V_x-U_x)" },
    { label: "螺母沿轴平移", left: "D_x-Z_x", right: "N_x" },
  ];
  return { values, points, objects, readings, checks };
}

function checkpoints(protocol, model) {
  const { source, target, unit, period } = protocol;
  const { angleUnit, crossed, view, hand } = source;
  const example = source.angle === undefined ? "未指定转角，示例取逆时针一圈。" : "";
  const chosen = Math.abs(target) > 1.01 * period ? Math.sign(target) * period : target / 2;
  return [0, chosen, target].map((angle) => {
    const { measurements: m } = model.frame({ ...model.defaults, angle });
    const title = !angle ? "初始装配" : direction(angle) + " " + fmt(Math.abs(angle)) + angleUnit;
    let note;
    if (source.kind === "belt") {
      note = !angle
        ? example +
          (crossed ? "交叉带使两轮反向转动。" : "开口带使两轮同向转动。") +
          "红点随带运动，主动轮逆时针转动时行程为正。"
        : "主动轮带动皮带行进 " +
          fmt(Math.abs(m.travel)) +
          unit +
          "，从动轮" +
          direction(m.output) +
          "转过 " +
          fmt(Math.abs(m.output)) +
          angleUnit +
          "。两轮边缘走过的弧长相等。";
      if (source.exampleDistance) note += "轴距未知，带长和包角仅为示例。";
    } else {
      const end = view === "right" ? "右" : "左",
        helix = hand === "right" ? "右旋" : "左旋";
      note = !angle
        ? example +
          "从" +
          end +
          "端看" +
          helix +
          "丝杠，逆时针为正。丝杠只转，螺母只移。导程为 " +
          m.starts +
          " 倍螺距，轴径与螺母外形为示意。"
        : "从" +
          end +
          "端看，" +
          helix +
          "丝杠" +
          direction(angle) +
          "转了 " +
          fmt(Math.abs(m.turns)) +
          " 圈，螺母向" +
          (m.shift < 0 ? "左" : "右") +
          "移动 " +
          fmt(Math.abs(m.shift)) +
          unit +
          "。向右为正，位移为 " +
          signed(m.shift) +
          unit +
          "。";
    }
    if (source.rpm)
      note +=
        "输入 " +
        fmt(source.rpm) +
        " r/min" +
        (angle ? "，实际用时 " + fmt((Math.abs(angle / period) * 60) / source.rpm) + " s" : "") +
        "。播放仅示意。";
    return { title, set: { ...model.defaults, angle }, note };
  });
}

export function compileTransmission(raw, unit = "") {
  const transmission = plan(raw, unit);
  const { source, target, period } = transmission;
  const isBelt = source.kind === "belt";
  const controls = [
    {
      key: "angle",
      label: (isBelt ? "主动轮" : "丝杠") + "转角（逆时针为正）",
      unit: source.angleUnit,
      min: Math.min(0, target),
      max: Math.max(0, target),
      value: source.initial ?? 0,
      step: Math.abs(target) / Math.max(240, Math.ceil((Math.abs(target) / period) * 180)),
    },
  ];
  if (isBelt && source.compare)
    controls.push({
      key: "weave",
      label: "绕带方式",
      min: 0,
      max: 1,
      step: 1,
      discrete: true,
      value: +source.crossed,
    });
  const input = {
    unit,
    transmission,
    driver: "angle",
    controls,
    ...(isBelt ? belt(transmission) : screw(transmission)),
  };
  input.values.unshift({ key: "theta", expr: "angle/" + period + "*2*pi" });
  if (source.rpm) {
    const speedUnit = (unit || "长度单位") + "/s";
    input.values.push({ key: "rpm", expr: source.rpm }, { key: "elapsed", expr: "abs(theta)*30/(pi*rpm)" });
    if (isBelt) {
      input.readings.push(
        read("outRPM", "从动转速大小", "r/min", "abs(ratio)*rpm"),
        read("beltSpeed", "带速", speedUnit, "pi*r*rpm/30"),
      );
      input.checks.push({ label: "匀速带行程", left: "beltSpeed*elapsed", right: "abs(travel)" });
    } else {
      input.readings.push(
        read("feed", "进给速度（右为正）", speedUnit, (target < 0 ? "" : "-") + "winding*side*rpm*lead/60"),
        read("rpm", "输入转速", "r/min"),
        read("elapsed", "实际用时", "s"),
      );
      input.checks.push({ label: "匀速进给", left: "feed*elapsed", right: "shift" });
    }
  }
  const model = stageCompiler(input);
  input.stops = checkpoints(transmission, model);
  if (source.compare) {
    const set = { angle: target, weave: +!source.crossed };
    const { output } = model.frame(set).measurements;
    const title = source.crossed ? "换成开口带" : "换成交叉带";
    input.stops.push({
      title,
      set,
      note:
        "主动轮转过相同角度，换用" +
        (source.crossed ? "开口带，两轮同向" : "交叉带，两轮反向") +
        "。从动轮" +
        direction(output) +
        "转过 " +
        fmt(Math.abs(output)) +
        source.angleUnit +
        "。半径比没有改变，重新绕带所需的带长会改变。" +
        (source.exampleDistance ? "轴距及带长为示例。" : ""),
    });
  }
  for (const stop of input.stops) verifyTransmissionFrame(transmission, model.frame(stop.set));
  return input;
}

const delta = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const norm = (p) => Math.hypot(p.x, p.y);
const dot = (p, q) => p.x * q.x + p.y * q.y;
const cross = (p, q) => p.x * q.y - p.y * q.x;
const along = (p, q, t) => ({ x: (1 - t) * p.x + t * q.x, y: (1 - t) * p.y + t * q.y });
const turn = (p, c, a) => {
  const { x, y } = delta(p, c);
  return { x: c.x + x * Math.cos(a) - y * Math.sin(a), y: c.y + x * Math.sin(a) + y * Math.cos(a) };
};
const sweep = (p, q, sign) => {
  const a = Math.atan2(sign * cross(p, q), dot(p, q));
  return a < 0 ? tau + a : a;
};

function inspectBelt({ source, period, unit }, shot, at, body) {
  const {
    radii: [r, R],
    crossed,
    axis,
    distance: d,
  } = source;
  const sign = crossed ? -1 : 1;
  const {
    vars: { angle },
    measurements: m,
    points: { A, B, P, Q, S, T },
  } = shot;
  const theta = tau * (angle / period);
  const a = body("wheel", "A"),
    b = body("wheel", "B");
  need(
    a.label === pulleyName(true, r, unit) && b.label === pulleyName(false, R, unit),
    "带轮标注与主从关系、半径或单位不符。",
  );
  body("band", "P,Q");
  body("band", "S,T");
  body("point", "M");
  at("A", { x: 0, y: 0 });
  at("B", { x: d * Math.cos((axis * Math.PI) / 180), y: d * Math.sin((axis * Math.PI) / 180) });
  same("主动轮半径", a.r, r);
  same("从动轮半径", b.r, R);
  same("输入转角", a.angle, theta);
  same("输出节线行程", b.angle * R, sign * theta * r);
  at("I", turn({ x: 0.86 * r, y: 0 }, A, a.angle));
  at("J", turn({ x: B.x + 0.86 * R, y: B.y }, B, b.angle));

  // Recover the wrap and straight lengths from measured contacts alone.
  // A radius perpendicular to the span fixes tangency. A velocity match at
  // each end of both spans also fixes the sign and the no-slip ratio.
  for (const [p, q, branch] of [
    [P, Q, -1],
    [T, S, 1],
  ]) {
    const u = delta(p, A),
      v = delta(q, B),
      t = delta(q, p);
    same("主动轮接触半径", norm(u), r);
    same("从动轮接触半径", norm(v), R);
    same("主动轮相切", dot(u, t), 0, r * d);
    same("从动轮相切", dot(v, t), 0, R * d);
    same("两轮接触方向", dot(u, v), sign * r * R);
    need(branch * cross(delta(B, A), u) > 0, "公切线装配分支翻转。");
    for (const key of ["x", "y"]) same("接触切向量", u[key] * a.angle, v[key] * b.angle, r * Math.abs(theta));
  }
  const span = norm(delta(Q, P));
  same("两直段长", span, norm(delta(S, T)));
  const Aarc = sweep(delta(T, A), delta(P, A), 1),
    Barc = sweep(delta(Q, B), delta(S, B), sign);
  const length = 2 * span + r * Aarc + R * Barc;
  if (source.exampleDistance) {
    need(!["length", "wrapA", "wrapB"].some((key) => key in m), "示例轴距不能给出实际带长或包角。");
    same("示例轴距", m.exampleDistance, norm(delta(B, A)));
  }
  same("主动轮包角", source.exampleDistance ? m.exampleWrapA : m.wrapA, (360 * Aarc) / tau);
  same("从动轮包角", source.exampleDistance ? m.exampleWrapB : m.wrapB, (360 * Barc) / tau);
  same("节线总长", source.exampleDistance ? m.exampleLength : m.length, length);
  same("有向行程", m.travel, theta * r);
  same("从动轮转角", m.output, (b.angle * period) / tau);
  same("转速比", m.ratio, (sign * r) / R);
  if (source.rpm) {
    same("从动转速", m.outRPM * R, source.rpm * r);
    same("带速", m.beltSpeed, (tau * R * m.outRPM) / 60);
    same("带的匀速行程", m.beltSpeed * shot.vars.elapsed, Math.abs(m.travel));
  }

  // Walk the measured loop in world coordinates, allowing negative travel
  // and multiple laps. At a tangent the two neighbouring solutions agree.
  let s = (((span / 4 + theta * r) % length) + length) % length;
  if (s < span) at("M", along(P, Q, s / span));
  else if ((s -= span) < R * Barc) at("M", turn(Q, B, (sign * s) / R));
  else if ((s -= R * Barc) < span) at("M", along(S, T, s / span));
  else at("M", turn(T, A, (s - span) / r));
}

function inspectScrew({ source, period, target }, shot, at, body) {
  const { pitch, starts, hand, view } = source;
  const {
    vars: s,
    points: { A, N, U, V, W },
    measurements: m,
  } = shot;
  const turns = s.angle / period;
  const winding = hand === "left" ? -1 : 1,
    side = view === "left" ? -1 : 1;
  const lead = pitch * starts;
  const signedLead = -winding * side * lead;
  const end = (signedLead * target) / period;
  const dial = body("wheel", "A"),
    shaft = body("block", "Shaft"),
    nut = body("block", "N");
  need(dial.label === dialName(side) && nut.label === "止转螺母", "观察端或螺母约束标注错误。");
  body("dimension", "U,W");
  body("arrow", "Z,D");
  same("导程", m.lead, lead);
  same("螺距", m.pitch, pitch);
  same("螺纹头数", m.starts, starts);
  same("端视转数", m.turns, turns);
  same("端视转角", dial.angle, tau * (0.25 + turns));
  same("轴向相位", s.axial, side * tau * turns);
  same("螺纹旋向", s.winding, winding);
  same("观察端", s.side, side);
  same("螺母位移", m.shift, signedLead * turns);
  if (source.rpm) {
    same("输入转速", m.rpm, source.rpm);
    same("实际用时", m.elapsed, s.elapsed);
    same("螺母进给速度", m.feed, (signedLead * Math.sign(target) * source.rpm) / 60);
    same("螺母匀速行程", m.feed * m.elapsed, N.x);
  }
  same("螺母止转", nut.angle ?? 0, 0);
  same("轴线水平", shaft.angle ?? 0, 0);
  const h = Math.max(4 * pitch, lead / 3, Math.abs(end) / 7);
  same("轴径", shaft.h, h);
  same("轴长", shaft.w, Math.max(5 * h + Math.abs(end), lead + 2 * h));
  same("转角盘半径", dial.r, 1.34 * h);
  same("螺母宽度", nut.w, 1.18 * h);
  same("螺母高度", nut.h, 1.65 * h);
  at("A", { x: end / 2 + side * (shaft.w / 2 + 2 * h), y: 0 });
  at("I", turn({ x: A.x, y: 0.86 * dial.r }, A, turns * tau));
  at("Shaft", { x: end / 2, y: 0 });
  at("N", { x: m.shift, y: 0 });
  same("接触螺纹相位", (winding * N.x) / lead + s.axial / tau, 0, Math.abs(turns));
  need(2 * Math.abs(N.x - end / 2) + nut.w <= shaft.w, "螺母已越出螺纹。");
  at("Z", { x: 0, y: -1.44 * h });
  at("D", { x: N.x, y: -1.44 * h });
  at("U", { x: end / 2 - lead / 2, y: 1.44 * h });
  at("V", { x: U.x + pitch, y: U.y });
  at("W", { x: U.x + lead, y: U.y });
  same("图中头数", norm(delta(W, U)) / norm(delta(V, U)), starts);
}

export function verifyTransmissionFrame(protocol, shot) {
  if (protocol == null) return;
  const expected = plan(protocol.source, protocol.unit);
  need(
    Object.keys(protocol).length === Object.keys(expected).length &&
      Object.keys(protocol.source).length === Object.keys(expected.source).length &&
      ["target", "start", "period"].every((key) => expected[key] === protocol[key]),
    "传动协议与输入的转角、观察端或安装方式不一致。",
  );
  const { points, vars, objects } = shot;
  const { source, target, period } = expected;
  const scale =
    source.kind === "belt"
      ? source.distance
      : source.pitch * Math.max(1, source.starts, Math.abs(target / period) * source.starts);
  need(vars.angle / target >= 0 && vars.angle / target <= 1, "转角超出指定行程。");
  same("输入弧度", vars.theta, (tau * vars.angle) / period);
  if (source.rpm) {
    same("匀速输入", vars.rpm, source.rpm);
    same("实际用时", vars.elapsed, (Math.abs(vars.angle / period) * 60) / source.rpm);
  }
  const at = (id, p) => {
    same(id + " 的横坐标", points[id]?.x, p.x, scale);
    same(id + " 的纵坐标", points[id]?.y, p.y, scale);
  };
  need(objects.length === 5, "传动装配存在缺件或重复件。");
  const body = (type, ids) => {
    const o = objects.find((o) => o.type === type && o.refs.join(",") === ids);
    need(o && o.refs.length === o.nodes.length, "缺少实际绘制的传动件 " + ids + "。");
    o.refs.forEach((id, i) => at(id, o.nodes[i]));
    return o;
  };
  if (source.kind === "belt") {
    if (source.compare) {
      need(vars.weave === 0 || vars.weave === 1, "绕带方式必须是开口或交叉。");
      expected.source.crossed = !!vars.weave;
    }
    inspectBelt(expected, shot, at, body);
  } else inspectScrew(expected, shot, at, body);
}
