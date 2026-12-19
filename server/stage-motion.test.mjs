import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { scanStage } from "./stage-audit.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { compileMotion, verifyMotionFrame } from "./stage-motion.mjs";

const near = (x, y) => assert.ok(Math.abs(x - y) <= 1e-8 * Math.max(1, Math.abs(y)), x + " ≠ " + y);
const arrows = shot => shot.objects.filter(o => o.type === "arrow").map(o => o.refs.join(""));
function experiment(raw, unit) {
  const before = structuredClone(raw);
  const input = compileMotion(raw, unit);
  assert.deepEqual(raw, before);
  const model = stageCompiler(JSON.parse(JSON.stringify(input)));
  const frame = (t = model.defaults.t) => {
    const shot = model.frame({ t });
    verifyMotionFrame(model.input.motion, shot);
    return shot;
  };
  return { input, frame };
}

test("轨迹由位置驱动，水平抛移、重力、切法向和首尾位移保持各自的单位与方向", () => {
  const raw = { x: "3*t", y: "2+10*t-5*t^2", mass: 2.5, range: [0, 2], times: [1, .4, 1.8] };
  const { input, frame } = experiment(raw);
  assert.deepEqual(input.stops.map(s => s.set.t), [0, .4, 1, 1.8, 2]);
  assert.equal(frame().vars.t, 1);
  assert.equal(input.readings.find(r => r.key === "force").unit, "N");
  assert.ok(scanStage(input).verification.samples > 200);
  for (let i = 0; i <= 128; i++) {
    const t = i / 64, shot = frame(t), { points: { P, S, A, V, N }, measurements: m, vars: s } = shot;
    const vy = 10 - 10 * t, speed = Math.hypot(3, vy);
    near(m.speed, speed);
    near(m.acceleration, 10);
    near(P.x, 3 * t); near(P.y, 2 + 10 * t - 5 * t * t);
    near(m.displacement, Math.hypot(P.x - S.x, P.y - S.y));
    near(s.aT, -10 * vy / speed); near(s.aN, 30 / speed);
    near(m.force, 25); near(s.fx, 0); near(s.fy, -25);
    near((V.x - P.x) / input.motion.vScale, 3);
    near((V.y - P.y) / input.motion.vScale, vy);
    near(A.x, P.x);
    near((A.y - P.y) / input.motion.aScale, -10);
    near((A.y - P.y) / input.motion.forceScale, -25);
    near((N.x - P.x) * 3 + (N.y - P.y) * vy, 0);
    near((A.y - N.y) * 3 - (A.x - N.x) * vy, 0);
  }
  assert.deepEqual(arrows(frame(.4)), ["SP", "PV", "PA", "PN", "NA"]);
  near(frame(2).measurements.displacement, 6);
});

test("正反圆周、平移与旋转的速度切线和向心分量一致，整圈位移回零", () => {
  for (const sign of [-1, 1]) {
    const { frame } = experiment({ x: "10+3*cos(2*t)", y: "-5+" + sign + "*3*sin(2*t)", range: [0, Math.PI] });
    for (let i = 0; i <= 96; i++) {
      const { points: { P, V, A, N }, measurements: m, vars: s } = frame(i * Math.PI / 96);
      near(m.speed, 6); near(m.acceleration, 12);
      near(s.aN, 12); near(s.aT, 0);
      near(s.ax, -4 * (P.x - 10)); near(s.ay, -4 * (P.y + 5));
      near((P.x - 10) * (V.x - P.x) + (P.y + 5) * (V.y - P.y), 0);
      near(A.x, N.x); near(A.y, N.y);
    }
    near(frame(Math.PI).measurements.displacement, 0);
    assert.ok(!arrows(frame(Math.PI)).includes("SP"));
  }
});

test("换用厘米和毫秒，位置和动力学随量纲换算，合力以牛顿计", () => {
  const a = experiment({ x: "2*t", y: "-3*t^2", range: [0, 2], mass: 4 });
  const b = experiment({ x: ".2*t", y: "-3e-4*t^2", range: [0, 2000], timeUnit: "ms", mass: 4 }, "cm");
  for (const t of [0, .67, 1, 1.6, 2]) {
    const p = a.frame(t), q = b.frame(1000 * t);
    near(p.measurements.force, 24); near(q.measurements.force, 24);
    near(q.measurements.speed, p.measurements.speed / 10);
    near(q.measurements.acceleration, p.measurements.acceleration / 1e4);
    for (const id of ["P", "S", "V", "A", "N"]) for (const k of ["x", "y"])
      near(q.points[id][k], p.points[id][k] * 100);
  }
  assert.equal(b.input.motion.accelUnit, "cm/ms²");
});

test("零速尖点、驻点和直线匀速不虚构速度箭头、法线方向或合力", () => {
  for (const [x, y, t] of [["t^2", "t^3", 0], ["t-sin(t)", "1-cos(t)", 2 * Math.PI]]) {
    const { input, frame } = experiment({ x, y, range: [-1, 2 * Math.PI], times: [t] });
    const shot = frame(t);
    assert.equal(shot.vars.direction, 0);
    assert.match(input.stops.find(s => s.set.t === t).note, /不定义/);
    assert.ok(arrows(shot).includes("PA"));
    for (const key of ["PV", "PN", "NA"]) assert.ok(!arrows(shot).includes(key));
    assert.ok(!input.readings.some(r => r.key === "aT" || r.key === "aN"));
  }
  const { frame } = experiment({ x: "-t", y: "2*t-1", range: [-2, 1], mass: 3 });
  const straight = frame(.1);
  assert.deepEqual(arrows(straight), ["SP", "PV"]);
  near(straight.measurements.force, 0);
  near(straight.vars.aN, 0); near(straight.vars.aT, 0);
});

test("链式、乘积和商法则、常数幂及负号优先级在区间端点和内部交叉核对", () => {
  for (const [x, y] of [
    ["(1+t*t)^.5", "sqrt(1+t*t)"], ["exp(-.2*t)*sin(3*t)", "e^(-t/10)*cos(3*t)"],
    ["t^2-3*t+1", "(t+2)/(1+t^2)"], ["ln(t+2)", "(2+t)^(-2)"], ["-t^2", "-(t^2)"],
  ]) {
    const { frame } = experiment({ x, y, range: [-1, 2] });
    for (let i = 0; i <= 80; i++) {
      const t = -1 + 3 * i / 80;
      const { measurements: m } = frame(t);
      if (x === "ln(t+2)") {
        near(m.vx, 1 / (2 + t)); near(m.ax, -1 / (2 + t) ** 2);
        near(m.vy, -2 / (2 + t) ** 3); near(m.ay, 6 / (2 + t) ** 4);
      }
      if (x === "-t^2") { near(m.vx, -2 * t); near(m.ax, -2); near(m.ay, -2); }
      if (x.includes(".5")) { near(m.vx, m.vy); near(m.ax, m.ay); }
    }
  }
});

test("不能以缩小采样间距掩盖极点、根式奇点、频率混叠或不完整的用户条件", () => {
  const raw = { x: "t", y: "t^2", range: [0, 1] };
  for (const bad of [
    { x: "1/(t-.31241)" }, { y: "(t-.32517)^-1" }, { y: "sqrt((t-.399173)^2)" },
    { x: "ln(t-.001)" }, { x: "t^.5" }, { x: "sin(320*pi*t)" },
    { x: "t^t" }, { x: "tan(t)" }, { x: "abs(t)" }, { x: "floor(t)" }, { x: "t=3" },
    { x: "constructor(t)" }, { x: "unknown*t" }, { x: "t+".repeat(35) + "1" },
    { x: 2, y: 4 }, { initial: 2 }, { times: [-.01] }, { times: [1, 2, 3, 4, 5, 6] },
    { range: [1, 1] }, { range: [NaN, 1] }, { mass: 0 }, { timeUnit: "kg" },
    { vScale: 5 }, { verified: true }, { speed: 3 }, { vx: 1 }, { checks: [] },
  ]) assert.throws(() => compileMotion({ ...raw, ...bad }), undefined, JSON.stringify(bad));
  assert.throws(() => compileMotion({ ...raw, mass: 2 }, "任意单位"), /换算/);
});

test("绘制位置、箭头端点、测量、协议和分量分别独立复核", () => {
  const { input, frame } = experiment({ x: "3*t", y: "t^2", range: [0, 3], mass: 5 });
  for (const damage of [
    p => p.measurements.speed++, p => p.measurements.force++, p => p.vars.fx--,
    p => p.vars.aT *= -1, p => p.vars.aN *= -1, p => p.vars.direction = 0,
    p => p.points.V.x++, p => p.points.S.y++, p => p.points.N.y++, p => p.points.P.x++,
    p => p.objects.splice(0, 1),
    p => p.objects.find(o => o.refs.join("") === "PV").refs.reverse(),
    p => p.objects.find(o => o.refs.join("") === "PN").nodes[1] = { x: 0, y: 0 },
  ]) {
    const shot = structuredClone(frame(1));
    damage(shot);
    assert.throws(() => verifyMotionFrame(input.motion, shot));
  }
  const shot = frame(1);
  for (const change of [{ aScale: 2 }, { vScale: 0 }, { verified: true }])
    assert.throws(() => verifyMotionFrame({ ...input.motion, ...change }, shot), /协议/);
  input.motion.forceScale += 1;
  assert.throws(() => verifyMotionFrame(input.motion, shot), /协议/);
});

test("统一场景接线保留已知时刻，静止初值的证据不给切法向分量", () => {
  const motion = { x: "t^2", y: "t^3", range: [-1, 1], times: [0, -.5, .5] };
  const request = { title: "轨迹与尖点", unit: "m", motion };
  const artifact = composeStage(request);
  assert.ok(!artifact.error, artifact.summary);
  assert.equal(artifact.verified.evidence.initial.decomposition, null);
  const active = artifact.verified.evidence.observations.find(a => a.set.t === .5);
  assert.ok(active.decomposition[0] > 0 && active.decomposition[1] > 0);
  const { input } = stageLab(request);
  const model = stageCompiler(input);
  const reordered = Object.fromEntries(Object.entries(input.motion).reverse());
  verifyMotionFrame(reordered, model.frame());
  input.points.find(p => p.id === "P").x = "2*t^2";
  assert.throws(() => scanStage(input), /位移|displacement|绘图位置/);
});
