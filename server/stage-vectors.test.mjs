import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { inspectInvariants } from "./scene-invariants.mjs";
import { checkAxisClaims, forceLinks } from "./stage-vectors.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
const fixture = {
  title: "改变横向距离时的两个约束方向",
  controls: [{ key: "q", label: "横向位移", min: 0.5, max: 4, value: 1, step: 0.25 }],
  points: [
    { id: "P", x: "q", y: 0 },
    { id: "A", x: 0, y: 1 },
    { id: "B", x: 0, y: -3 },
  ],
  objects: [
    { type: "rope", from: "P", to: "A" },
    { type: "rope", from: "B", to: "P" },
    { type: "arrow", from: "P", dx: "q/3", dy: -1, label: "张力一" },
    { type: "arrow", from: "P", dx: "q/4", dy: 0.25, label: "张力二" },
  ],
  readings: [{ key: "span", label: "长度", distance: ["P", "B"] }],
};
function verify(lab) {
  return inspectInvariants({ stage: lab.input, controls: lab.input.controls, driver: lab.input.driver });
}
test("镜像分支只按所有受力方向的唯一解选择，保持几何读数、原稿与控件", () => {
  const original = structuredClone(fixture),
    lab = stageLab(fixture);
  assert.equal(lab.verification.directionRestored, true);
  assert.deepEqual(original, fixture);
  const m = stageCompiler(lab.input);
  for (let q = 0.5; q <= 4; q += 0.25) {
    const frame = m.frame({ q });
    assert.equal(frame.points.P.x, -q);
    assert.ok(Math.abs(frame.measurements.span - Math.hypot(3, q)) < 1e-10);
  }
  assert.equal(verify(lab).failed, 0);
});
test("不更改受保护坐标、依赖符号的读数、矢量相互矛盾的可疑图和历史用户图", () => {
  const v = structuredClone(fixture);
  v.readings.push({ key: "abscissa", label: "坐标", expr: "P_x" });
  const bad = structuredClone(fixture);
  bad.objects[3].dy = -0.75;
  for (const lab of [stageLab(v), stageLab(bad), stageLab(fixture, undefined, "请在指定坐标系中作图")]) {
    assert.ok(!lab.verification.directionRestored);
    assert.ok(verify(lab).failed > 0);
  }
  const unrelated = structuredClone(fixture);
  unrelated.objects[3].label = "速度分量";
  assert.ok(!stageLab(unrelated).verification.directionRestored);
});

const directionFixture = () => ({
  title: "标尺与旋转叶片",
  driver: "a",
  controls: [{ key: "a", label: "叶片角度", unit: "°", min: 0, max: 180, step: 1, value: 45 }],
  points: [
    { id: "A", x: 1, y: "sin(a*pi/180)" },
    { id: "B", x: 1, y: "-sin(a*pi/180)" },
    { id: "C", x: 3, y: 0 },
    { id: "D", x: 3, y: 2 },
  ],
  objects: [
    { type: "line", from: "A", to: "B", label: "叶片", readout: "a" },
    { type: "line", from: "C", to: "D", label: "标尺（水平）" },
  ],
  readings: [{ key: "v", label: "正弦值", expr: "sin(a*pi/180)" }],
});

test("原始方向与转角同时错误时，给出可合并修复的两组物件编号和端点", () => {
  const input = directionFixture();
  assert.throws(() => stageLab(input), /objects\[0\].*平行.*objects\[1\].*水平/);
  assert.throws(
    () => checkAxisClaims(stageCompiler(input)),
    /objects\[0\].*A→B.*平行.*objects\[1\].*C→D.*水平/,
  );
  const report = inspectInvariants({ stage: input, controls: input.controls, driver: "a" });
  assert.equal(report.failed, 2);
  assert.ok(report.evidence.fixedAxisAngle && report.evidence.lineDirection);
  input.objects[1].label = "竖直线";
  input.points[0].x = "1+cos(a*pi/180)";
  input.points[1].x = "1-cos(a*pi/180)";
  assert.doesNotThrow(() => checkAxisClaims(stageCompiler(input)));
  assert.equal(verify(stageLab(input)).failed, 0);
  input.objects[1].label = "horizontal";
  assert.throws(() => checkAxisClaims(stageCompiler(input)), /水平/);
  input.objects[1].label = "铅直";
  input.points[3].x = 5;
  assert.throws(() => checkAxisClaims(stageCompiler(input)), /竖直/);
});

test("投影、相对夹角、长度控制和初始描述不要求真实旋转", () => {
  for (const [name, control, unit] of [
    ["轴线投影", "轴线投影角度", "°"],
    ["叶片", "叶片与表面夹角", "°"],
    ["方向轴", "方向轴长度", "m"],
    ["初始水平", "方向", "°"],
    ["水平分量", "仰角", "°"],
    ["与竖直夹角", "夹角", "rad"],
    ["侧杆", "另一杆转角", "°"],
    ["轴线", "相位", "rad"],
    ["角度条", "角度条角度", "°"],
  ]) {
    const raw = directionFixture();
    Object.assign(raw.controls[0], { label: control, unit });
    raw.objects[0].label = name;
    raw.objects[1].label = "标尺";
    assert.doesNotThrow(() => checkAxisClaims(stageCompiler(raw)), name);
  }
});
test("次控制量改变时也查实际端点，半周采样与隐藏状态不作方向反例", () => {
  const raw = directionFixture();
  raw.objects[1].label = "标尺";
  raw.driver = "k";
  raw.controls.unshift({ key: "k", label: "水平位置", min: 0, max: 3, value: 1, step: 1 });
  raw.points[0].x = raw.points[1].x = "k";
  assert.throws(() => checkAxisClaims(stageCompiler(raw)), /平行/);
  raw.objects[0].show = "a>=45";
  Object.assign(raw.controls[1], { min: 45, max: 405, step: 180, value: 45, discrete: true });
  assert.doesNotThrow(() => checkAxisClaims(stageCompiler(raw)));
});

test("受力图可通过完整物理量符号绑定方向，保护显式绑定和相近符号", () => {
  const trial = structuredClone(fixture);
  for (const [i, key] of ["forceA", "forceB"].entries()) {
    trial.objects[i + 2].label = key;
    trial.readings.push({ key, label: "张力" + (i + 1), expr: 3, unit: "N" });
  }
  const lab = stageLab(trial);
  assert.equal(forceLinks(lab.input).length, 1);
  assert.equal(lab.verification.directionRestored, true);
  const other = structuredClone(lab.input);
  other.objects[2].readout = "span";
  assert.equal(forceLinks(other).length, 0);
  const near = structuredClone(lab.input);
  near.objects[3].label = "forceB_x";
  assert.equal(forceLinks(near).length, 0);
});
