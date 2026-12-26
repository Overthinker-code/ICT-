import test from "node:test";
import assert from "node:assert/strict";
import { inspectInvariants } from "./scene-invariants.mjs";

function rotor() {
  return {
    driver: "t",
    controls: [{ key: "t", unit: "s", label: "时间", min: 0, max: 5, step: 0.01, value: 1 }],
    stage: {
      values: [{ key: "phi", expr: "2*pi*t" }],
      points: [
        { id: "C", x: "3*t", y: "cos(t)" },
        { id: "P", x: "C_x-1.2*sin(phi)", y: "C_y+1.2*cos(phi)" },
      ],
      objects: [
        { type: "gear", at: "C", r: 2, teeth: 26, angle: "phi+pi/4" },
        { type: "line", from: "C", to: "P" },
      ],
      readings: [{ key: "read", label: "指针转角", unit: "°", expr: "mod(phi*180/pi,360)" }],
    },
  };
}
const spin = "齿轮带动指针转动，逆时针为正，观察方向。";

test("同一转角下轮心平移和初相位不影响验证，镜像指针与视觉角反向即失败", () => {
  const data = rotor();
  const valid = inspectInvariants(data, spin);
  assert.equal(valid.failed, 0);
  assert.ok(valid.evidence.rotorMark > 3 && valid.evidence.markerAngle > 3);
  data.stage.points[1].x = "C_x+1.2*sin(phi)";
  const bad = inspectInvariants(data, spin);
  assert.ok(bad.failed > 0);
  assert.match(bad.issue, /固连标记.*转角/);
  data.stage.objects[0].angle = "-phi";
  assert.match(inspectInvariants(data, spin).issue, /读数 read/);
});

test("同一指针经过整圈及多圈，角标单位和取模不影响几何；错误倍数必须拒绝", () => {
  const data = rotor();
  data.stage.readings[0] = { key: "ang", label: "旋转角", expr: "phi+2*pi", unit: "rad" };
  data.stage.objects[1].readout = "ang";
  assert.equal(inspectInvariants(data, spin).failed, 0);
  data.stage.readings[0].expr = "phi*2";
  assert.ok(inspectInvariants(data, spin).failed > 0);
});

test("排除参照线、角度约定翻转、非固连、变长和周期采样二义性", () => {
  const fixture = rotor();
  fixture.stage.points[1].x = "C_x+1.2*sin(phi)";
  for (const [q, edit] of [
    ["指针可以独立转动。", () => {}],
    ["指针读数顺时针为正。", () => {}],
    ["指针，y轴向下。", () => {}],
    [spin, (d) => (d.stage.objects[1].label = "固定参考线")],
    [spin, (d) => (d.stage.points[1].x = "C_x+t*sin(phi)")],
    [spin, (d) => Object.assign(d.controls[0], { step: 0.5, discrete: true })],
  ]) {
    const data = structuredClone(fixture);
    edit(data);
    const out = inspectInvariants(data, q);
    assert.equal(out.failed, 0, q);
    assert.equal(out.evidence?.rotorMark, undefined, q);
  }
});

function apparatus() {
  return {
    driver: "u",
    controls: [{ key: "u", label: "装置转角", unit: "°", min: 0, max: 90, value: 40, step: 1 }],
    stage: {
      points: [
        { id: "P", x: 1, y: 2 },
        { id: "Q", x: 4, y: 2 },
        { id: "R", x: 6, y: 2 },
        { id: "tip", x: 6, y: "2+u/90" },
      ],
      values: [{ key: "angle", expr: "u*pi/180" }],
      objects: [
        { type: "block", at: "P", w: 0.2, h: 2, label: "竖直轴" },
        { type: "block", at: "Q", w: 0.2, h: 2, label: "透光轴", angle: "angle" },
        { type: "arrow", from: "R", to: "tip", label: "强度" },
      ],
      readings: [{ key: "fraction", label: "相对强度", expr: "cos(angle)^2" }],
    },
  };
}
const axes = "画出可转动部件的透光轴方向，观察角度变化。";
test("轴向按半圈周期验证，转动方向未约定时允许一个全局的反向选择", () => {
  for (const angle of ["angle", "-angle", "angle+pi", "mod(angle+pi/3,pi)"]) {
    const data = apparatus();
    data.stage.objects[1].angle = angle;
    const result = inspectInvariants(data, axes);
    assert.equal(result.failed, 0, angle);
    assert.ok(result.evidence.axisRotation > 3);
  }
});

test("仅改变光强箭头长度不能证明转轴在动，数值自洽也需测到真实转角", () => {
  for (const angle of [undefined, "0", "2*angle", "abs(angle-pi/4)"]) {
    const data = apparatus();
    data.stage.objects[1].angle = angle;
    const result = inspectInvariants(data, axes);
    assert.ok(result.failed > 0, String(angle));
    assert.match(result.issue, /转角/);
    assert.equal(inspectInvariants(data, "改变入射光强，保留竖直轴。").failed, 0);
  }
});

test("以时间驱动时从图中直接测量轴向增量，独立复核标签上绑定的角读数", () => {
  const data = apparatus();
  Object.assign(data.controls[0], { unit: "s", label: "时间" });
  const surface = data.stage.objects[1];
  surface.readout = "phi";
  data.stage.readings.push({ key: "phi", expr: "u+180", unit: "°", label: "主轴角度" });
  const valid = inspectInvariants(data, axes);
  assert.equal(valid.failed, 0);
  assert.ok(valid.evidence.axisReadout > 0);
  data.stage.readings[1].expr = "0.5*u";
  assert.match(inspectInvariants(data, axes).issue, /读数 phi/);
  data.stage.readings[1].label = "相对另一片夹角";
  assert.equal(inspectInvariants(data, axes).failed, 0);
});
