import test from "node:test";
import assert from "node:assert/strict";
import { inspectInvariants } from "./scene-invariants.mjs";

function frame(arrows, c = { key: "a", unit: "°", label: "偏转角", min: 0, max: 65, step: 1, value: 20 }) {
  const stage = {
    unit: "m",
    points: [{ id: "p", x: 0, y: 0 }],
    objects: [],
    values: [{ key: "th", expr: "a*pi/180" }],
    readings: [{ key: "s", label: "行程", expr: "a", unit: "m" }],
  };
  for (const [label, x, y, type = "arrow"] of arrows) {
    const to = "n" + stage.objects.length;
    stage.points.push({ id: to, x, y });
    stage.objects.push({ label, from: "p", to, type });
  }
  return { stage, driver: "a", controls: [c] };
}

test("relative projection uses the actual reference in a rotated drawing", () => {
  const flight = (sign = 1) =>
    frame([
      ["风速", -3, 4],
      ["机头", "4*cos(th)-(" + sign + ")*3*sin(th)", "3*cos(th)+(" + sign + ")*4*sin(th)"],
    ]);
  const q = "飞机从垂直气流方向开始向逆风方向偏。";
  const wrong = inspectInvariants(flight(), q);
  assert.ok(wrong.evidence.vectorBearing > 5 && wrong.failed === wrong.checked);
  assert.match(wrong.issue, /投影.*应为负/);
  assert.equal(inspectInvariants(flight(-1), q).failed, 0);
  assert.equal(inspectInvariants(flight(), q.replace("逆风", "顺风")).failed, 0);
  const bearing = "风速向西，机头从正南向东偏。";
  assert.ok(inspectInvariants(flight(), bearing).failed > 0);
});

test("named mathematical vectors obey explicit sign only, not arbitrary screen axes", () => {
  const v = frame([
    ["参考向量", 0, 1],
    ["偏转向量", "cos(th)", "sin(th)"],
  ]);
  const q = "从垂线向参考向量的反方向偏转。";
  assert.ok(inspectInvariants(v, q).failed > 0);
  for (const text of [
    "向参考向量的正方向偏转。",
    "任意偏转。",
    "判断是否向参考向量的反方向偏转。",
    "先向参考向量的反方向偏转，再向参考向量的正方向偏转。",
  ])
    assert.equal(inspectInvariants(v, text).failed, 0);
  for (const edit of [
    (u) => (u.controls[0].min = -30),
    (u) => (u.controls[0].max = 120),
    (u) => (u.controls[0].unit = "ms"),
    (u) => (u.stage.points[1].x = "sin(th)"),
    (u) => (u.stage.points[2].y = "0.5+sin(th)"),
    (u) => u.stage.objects.push({ ...u.stage.objects[0] }),
    (u) => (u.stage.objects[1].type = "line"),
  ]) {
    const copy = structuredClone(v);
    edit(copy);
    assert.equal(inspectInvariants(copy, q).checked, 0);
  }
});

test("use a single metrically oriented surface for gravity, normal and tangential forces", () => {
  const v = frame([
    ["导轨", -6, 6, "track"],
    ["重力", 0, -1],
    ["法向力", 4, 4],
    ["滑动摩擦力", 2, -2],
  ]);
  const q = "观察运动物体在 45° 导轨上的受力图。";
  const ok = inspectInvariants(v, q);
  assert.ok(ok.evidence.contactAxis > 10 && !ok.failed);
  for (const [i, x, y, pattern] of [
    [2, -1, -1, /竖直向下/],
    [3, 0, 1, /垂直接触面/],
    [4, 1, 1, /平行接触面/],
  ]) {
    const copy = structuredClone(v);
    Object.assign(copy.stage.points[i], { x, y });
    assert.match(inspectInvariants(copy, q).issue, pattern);
  }
  v.stage.points[2].x = -1;
  for (const other of ["受力分析。", "20° 斜面上的受力。", "45° 和 30° 受力对比。", q + "仅关注重力分量。"])
    assert.equal(inspectInvariants(v, other).checked, 0);
  v.stage.points[1].x = "-6+th";
  assert.equal(inspectInvariants(v, q).failed, 0);
});
