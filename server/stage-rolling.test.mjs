import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { scanStage } from "./stage-audit.mjs";
import { compileRolling, verifyRollingFrame } from "./stage-rolling.mjs";

const tau = 2 * Math.PI;
const angleUnits = [["°", Math.PI / 180], ["rad", 1], ["圈", tau]];
const axes = { bottom: [0, -1], right: [1, 0], top: [0, 1], left: [-1, 0] };
const near = (got, expected, t = 1e-8) =>
  assert.ok(Number.isFinite(got) && Math.abs(got - expected) <= t, got + " ≠ " + expected);
const pitchCoord = (a, o, dx, dy) => (a.x - o.x) * dx + (a.y - o.y) * dy;
const read = (model, shot, key) => shot.measurements[model.rolling.readings[key]];

function rack({ unit = "°", max = 147, min = 0, side = "bottom", z = 17, r = 13, reverse = false } = {}) {
  const [nx, ny] = Array.isArray(side) ? side : axes[side];
  const endpoint = (id, s) => ({ id, x: 7 + nx * (r + 5) - ny * s, y: -13 + ny * (r + 5) + nx * s });
  const span = reverse ? -r * 2.5 : r * 2.5;
  return {
    title: "节圆传动实验", unit: "cm", driver: "phi",
    controls: [{ key: "phi", min, max, value: 0, unit, label: "转角" }],
    values: [{ key: "pitchR", expr: r }, { key: "arc", expr: "phi*pitchR" }],
    points: [{ id: "C", x: 7, y: -13 }, endpoint("A", -span), endpoint("B", span),
      { id: "D", x: "7+pitchR*cos(phi)", y: "-13+pitchR*sin(phi)" }],
    objects: [{ type: "circle", at: "C", r: "pitchR", label: "齿轮" },
      { type: "gear", at: "C", r: "pitchR", angle: "phi", teeth: z },
      { type: "line", from: "C", to: "D" },
      { type: "rod", from: "A", to: "B", label: "齿条" }],
    readings: [{ key: "shift", expr: "arc", label: "齿条位移", unit: "cm" },
      { key: "arc", expr: "arc", label: "节圆弧长", unit: "cm" }],
    checks: [{ label: "位移等于弧长", left: "shift", right: "arc" }],
    stops: [{ title: "初始", set: { phi: 0 } },
      { title: "终点", set: { phi: max }, note: "这是一条没有核对的结论" }],
  };
}

function mesh({ z1 = 18, z2 = 27, angle = 0, explicit = true } = {}) {
  const s = rack();
  s.title = "一对外啮合齿轮";
  s.points = [s.points[0], { id: "G", x: 7 + 50 * Math.cos(angle), y: -13 + 50 * Math.sin(angle) }];
  s.objects = [
    { type: "gear", at: "C", teeth: z1, r: z1 * .7, label: "主动轮", angle: "phi" },
    { type: "gear", at: "G", teeth: z2, r: z2 * .7, label: "从动轮", angle: "2*phi" },
  ];
  s.values = [];
  s.readings = [{ key: "output", label: "从动轮转角", unit: "rad", expr: "2*phi" }];
  s.checks = [];
  s.controls[0].min = -400;
  s.controls[0].max = 500;
  if (explicit) s.rolling = { kind: "mesh", gear: "C", mate: "G" };
  return s;
}

test("四个方位、三种角单位和两种转向的齿条由节圆切线统一确定", () => {
  for (const side of Object.keys(axes)) for (const [unit, factor] of angleUnits) for (const sign of [-1, 1]) {
    const [nx, ny] = axes[side], r = 13;
    const source = rack({ max: 1.35 * tau / factor, min: -.5 * tau / factor, unit, side, reverse: sign < 0 });
    const before = structuredClone(source);
    const result = compileRolling(source, "主动轮" + (sign < 0 ? "顺" : "逆") + "时针旋转，齿条会向右吗？");
    assert.deepEqual(source, before);
    assert.equal(result.rolling.sign, sign);
    assert.equal(result.rolling.driverUnit, unit);
    assert.equal(result.readings[0].key, "shift");
    assert.equal(result.readings[1].key, "arc");
    assert.ok(result.stops.every(s => !s.note.includes("没有核对")));
    const model = stageCompiler(result);
    const origin = model.frame().points;
    const [a, b] = result.rolling.rack;
    const length = pitchCoord(origin[b], origin[a], -ny, nx);
    assert.ok(length > r * tau * 1.85);
    for (let i = 0; i <= 40; i++) {
      const phi = model.driver.min + (model.driver.max - model.driver.min) * i / 40;
      const shot = model.frame({ phi: Math.min(model.driver.max, phi) });
      verifyRollingFrame(result, shot);
      const theta = sign * phi * factor, s = r * theta;
      const gear = shot.objects.find(o => o.type === "gear");
      near(gear.angle, theta);
      const A = shot.points[a], B = shot.points[b], C = shot.points.C;
      near(pitchCoord(A, C, nx, ny), r);
      near(pitchCoord(B, C, nx, ny), r);
      near(pitchCoord(B, A, -ny, nx), length);
      near(A.x - origin[a].x, -ny * s);
      near(A.y - origin[a].y, nx * s);
      near(B.x - origin[b].x, -ny * s);
      near(B.y - origin[b].y, nx * s);
      near(shot.measurements.shift, (nx || -ny) * s);
      near(shot.measurements.arc, Math.abs(s));
      near(read(result, shot, "angle"), sign * phi);
    }
  }
});

test("任意平移、斜置与尺度参数只改变几何量，齿相与 x、y 分量随帧复核", () => {
  for (const alpha of [-2.388, -.7, 1.12, 2.74]) {
    const n = [Math.cos(alpha), Math.sin(alpha)];
    const source = rack({ side: n, max: 710, z: 23 });
    source.controls.push({ key: "radius", min: 2, max: 16, value: 13, label: "半径", unit: "cm" });
    source.values[0].expr = "radius";
    const input = compileRolling(source);
    const model = stageCompiler(input);
    const scan = scanStage(input, model.defaults);
    assert.ok(scan.verification.samples > 128);
    for (const radius of [2, 4.17, 9, 13, 16]) for (const phi of [0, 17, 184.325, 643.125, 710]) {
      const shot = model.frame({ phi, radius });
      verifyRollingFrame(input, shot);
      const travel = radius * phi * Math.PI / 180;
      near(read(input, shot, "dx"), -n[1] * travel);
      near(read(input, shot, "dy"), n[0] * travel);
      const first = shot.points[input.rolling.rack[0]], center = shot.points.C;
      const p = pitchCoord(center, first, -n[1], n[0]) / radius;
      const phase = (p - alpha + phi * Math.PI / 180) * 23 / tau;
      near(phase, Math.round(phase));
    }
  }
});

test("按显式输入转向和相对位置装配，输出方向疑问不当作给定条件", () => {
  const raw = rack({ side: "top", max: 90 });
  raw.rolling = { kind: "rack", gear: "C", rack: ["A", "B"], side: "top", direction: "ccw" };
  for (const q of [
    "主齿轮顺时针转 90°，齿条位于齿轮的下方，向右吗？",
    "齿轮在齿条上方。主动轮顺时针转动，输出轮会逆时针吗？",
    "The rack is below the gear. Turn the pinion clockwise.",
  ]) {
    const input = compileRolling(raw, q);
    near(stageCompiler(input).frame({ phi: 90 }).measurements.shift, -13 * Math.PI / 2);
    assert.match(input.stops.at(-1).note, /向左/);
  }
  raw.rolling.direction = "cw";
  const ambiguous = compileRolling(raw, "齿条在轮上方，齿轮会顺时针旋转吗？");
  assert.equal(ambiguous.rolling.sign, 1);
  const signed = compileRolling(rack({ min: -90, max: 0 }), "齿轮顺时针转 90°");
  near(stageCompiler(signed).frame({ phi: -90 }).measurements.shift, -13 * Math.PI / 2);
  const noPrompt = compileRolling(raw);
  assert.equal(noPrompt.rolling.sign, -1);
});

test("任意连心线方向的外啮合，装配初相分离于相对转角，正反转均不打滑", () => {
  for (const alpha of [0, Math.PI / 2, -.88, 2.471, Math.PI]) for (const [z1, z2] of [[12, 32], [21, 14], [33, 33]]) {
    const source = mesh({ z1, z2, angle: alpha, explicit: alpha !== 0 });
    const result = compileRolling(source, "两齿轮外啮合，主动轮逆时针转动。");
    const model = stageCompiler(result);
    const phase0 = model.frame().objects.filter(o => o.type === "gear")[1].angle;
    for (const phi of [-400, -81, -2.14, 0, 55, 179.8, 360, 500]) {
      const shot = model.frame({ phi });
      verifyRollingFrame(result, shot);
      const [a, b] = shot.objects.filter(o => o.type === "gear");
      const t = phi * Math.PI / 180;
      const C = shot.points.C, G = shot.points.G;
      near(Math.hypot(C.x - G.x, C.y - G.y), a.r + b.r);
      near(a.angle, t);
      near(b.angle - phase0, -t * z1 / z2);
      near(shot.measurements.output, -t * z1 / z2);
      near(read(result, shot, "arc"), Math.abs(t * a.r));
      const contactPhase = ((alpha - a.angle) * z1 + (alpha + Math.PI - b.angle) * z2) / tau;
      near(contactPhase - Math.floor(contactPhase), .5);
    }
  }
  const inferred = mesh();
  for (const g of inferred.objects) delete g.teeth;
  const [a, b] = stageCompiler(compileRolling(inferred)).frame().objects.filter(o => o.type === "gear");
  near(a.teeth / b.teeth, a.r / b.r);
});

test("读数、锚点和物件分别回代，伪造角度、滑移、齿相或协议均无法通过", () => {
  const input = compileRolling(rack());
  const shot = stageCompiler(input).frame({ phi: 87.32 });
  for (const mutate of [
    s => s.measurements.arc *= -1,
    s => s.measurements.shift *= -1,
    s => s.points.A.y += 1,
    s => s.points.B.x -= 2,
    s => s.points[input.rolling.material].x += 1,
    s => s.points[input.rolling.contact].x -= .5,
    s => s.points[input.rolling.arrowEnd].y += 1,
    s => s.objects.find(o => o.type === "gear").angle = 87.32,
    s => s.objects.find(o => o.type === "rack").teeth += 1,
    s => s.objects = s.objects.filter(o => o.type !== "rack"),
  ]) {
    const bad = structuredClone(shot);
    mutate(bad);
    assert.throws(() => verifyRollingFrame(input, bad), e => e.rule === "rolling");
  }
  const pair = compileRolling(mesh());
  const bad = stageCompiler(pair).frame({ phi: 61 });
  bad.objects.find(o => o.type === "gear" && o.refs[0] === "G").angle += tau / 27;
  assert.throws(() => verifyRollingFrame(pair, bad), /齿轮朝向/);
  assert.throws(() => compileRolling(input), /内部数据/);
  const forged = rack();
  forged.rolling = { kind: "rack", gear: "C", rack: ["A", "B"], verified: true };
  assert.throws(() => compileRolling(forged), /已验证标记/);
});

test("拒绝不支持的运动支路，不修改无关物件或普通场景", () => {
  for (const [change, issue] of [
    [s => s.points[0].x = "phi", /轮心不能/],
    [s => s.objects[1].r = "1+phi", /节圆半径/],
    [s => s.controls[0].unit = "秒", /转角/],
    [s => s.points[1].x = s.points[2].x, /不能重合/],
    [s => s.objects.push({ type: "gear", at: "Z", r: 3 }), /唯一/],
    [s => s.objects.push({ type: "block", at: "D", w: 1, h: 2 }), /运动物件/],
    [s => s.controls[0].max = 890, /有效长度不足/],
  ]) {
    const raw = rack();
    change(raw);
    assert.throws(() => compileRolling(raw, "齿条长度按给定数据"), issue);
  }
  assert.throws(() => compileRolling(rack(), "固定齿条，齿轮沿齿条滚动"), /固定轴/);
  const wrong = mesh();
  wrong.objects[0].teeth += 1;
  assert.throws(() => compileRolling(wrong), /齿数比/);
  assert.throws(() => compileRolling(mesh(), "内啮合齿轮"), /固定轴/);
  const base = rack();
  base.points.push({ id: "F", x: 3, y: 11 });
  base.objects.push({ type: "block", at: "F", w: 5, h: 1, label: "固定支承" });
  base.readings.push({ key: "length", label: "支承长度", unit: "cm", expr: 5 });
  const out = compileRolling(base);
  assert.deepEqual(out.objects.find(o => o.at === "F"), base.objects.at(-1));
  assert.deepEqual(out.readings.at(-1), base.readings.at(-1));
  const generic = { title: "杆件机构", points: [], objects: [{ type: "rod", from: "A", to: "B" }] };
  assert.equal(compileRolling(generic), generic);
});

test("明确的主动轮转角优先于旧的反向操作和控件边界，保留完整探索范围", () => {
  const questions = [
    ["在原位令主动轮顺时针转 72.5°，齿条是向右吗？", 72.5, -1],
    ["压力角 20°，输入轴顺时针旋转 π/2 弧度。", 90, -1],
    ["主动齿轮逆时针转过四分之一圈", 90, 1],
    ["主动轮转动 1/3 圈，从动轮转角是 60° 吗？", 120, 1],
    ["The pinion rotates 60 degrees clockwise.", 60, -1],
    ["主动轮转角 −104 度", -104, 1],
  ];
  for (const [q, expected, sign] of questions) {
    const raw = rack({ min: -180, max: 180 });
    raw.stops = [{ set: { phi: -90 } }, { set: { phi: 180 } }];
    const input = compileRolling(raw, q);
    assert.equal(input.rolling.sign, sign);
    near(input.rolling.start, 0);
    near(input.rolling.target, expected);
    near(input.rolling.targetRadians, sign * expected * Math.PI / 180);
    assert.deepEqual(input.stops.map(s => s.set.phi), [0, expected]);
    assert.equal(input.controls[0].min, -180);
    assert.equal(input.controls[0].max, 180);
    assert.ok(input.stops[1].note.includes(sign * expected < 0 ? "向左" : "向右"));
    input.stops.pop();
    assert.throws(() => scanStage(input), /题给转角/);
  }
  const other = compileRolling(rack({ unit: "rad", max: Math.PI }), "将主动轮顺时针旋转 120°");
  near(other.rolling.target, tau / 3);
  assert.equal(other.stops[1].title, "顺时针 120°");
  const defaultSigned = compileRolling(rack({ min: -180, max: 180 }), "一次转动 30°，压力角 20°");
  assert.equal(defaultSigned.rolling.target, 30);
  for (const unrelated of ["压力角 40°", "主动轮转速 60°/s", "主动轮会转到 30° 吗？", "从动轮转过 10°"]) {
    assert.equal(compileRolling(rack(), unrelated).rolling.target, undefined);
  }
  assert.throws(() => compileRolling(rack({ max: 40 }), "主动轮顺时针转动 80°"), /范围内/);
  const stepped = rack({ max: 180 });
  Object.assign(stepped.controls[0], { step: 15, discrete: true });
  assert.throws(() => compileRolling(stepped, "主动轮转过 41°"), /离散刻度/);
});

test("题给正方向和实际转向是两项独立条件，不凭输出疑问猜测符号", () => {
  for (const [q, sign, target, physical] of [
    ["规定逆时针为正，主动轮顺时针转过 66°", 1, -66, -66],
    ["顺时针方向为正，主动轮逆时针转 75°", -1, -75, 75],
    ["取顺时针为正，θ=45°", -1, 45, -45],
    ["以顺时针为负，令转角=−30°", 1, -30, -30],
  ]) {
    const input = compileRolling(rack({min:-180,max:180}), q);
    assert.equal(input.rolling.sign, sign);
    assert.equal(input.rolling.target, target);
    near(stageCompiler(input).frame({ phi: target }).measurements.shift, physical * 13 * Math.PI / 180);
  }
  assert.equal(compileRolling(rack(), "主动轮是顺时针还是逆时针旋转？").rolling.sign, 1);
  const raw = rack();
  raw.objects[1].show = "phi";
  assert.throws(() => compileRolling(raw), /全程可见/);
});
