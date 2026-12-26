import test from "node:test";
import assert from "node:assert/strict";
import { inspectInvariants } from "./scene-invariants.mjs";

const q = "底板以30厘米每秒向右运动，顶板每秒向左走30厘米。圆环与两板接触均无滑动。";
function plates(lower = 0, upper = 0) {
  const stage = {
    unit: "cm",
    values: [],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "H", x: "5*cos(6*t)", y: "5*sin(6*t)" },
      { id: "A", x: 0, y: -6 - lower },
      { id: "B", x: 0, y: 6 + upper },
    ],
    objects: [
      { type: "circle", label: "圆环", at: "O", r: 5 },
      { type: "point", label: "标记", at: "H" },
      { type: "block", label: "底板", at: "A", w: 50, h: 2 },
      { type: "block", label: "顶板", at: "B", w: 50, h: 2 },
    ],
    readings: [{ key: "alpha", expr: "6*t", unit: "rad", label: "转角" }],
  };
  return {
    stage,
    driver: "t",
    controls: [{ key: "t", unit: "s", label: "时间", min: 0, max: 1, value: 0, step: 0.01 }],
  };
}
test("certain material gaps remain conflicts when more than one support is separated", () => {
  const v = plates(0.7, 1);
  const result = inspectInvariants(v, q);
  assert.equal(result.evidence.contactGap, 1);
  assert.match(result.issue, /底板.*间隙 0.7.*顶板.*间隙 1/);
  assert.match(inspectInvariants(plates(0, -0.3), q).issue, /顶板.*穿入 0.3/);
  const exact = inspectInvariants(plates(), q);
  assert.ok(!exact.failed && exact.evidence.contactPair > 5);
  assert.ok(!inspectInvariants(plates(0.01, 0.04), q).failed);
});
test("a single visible translated polygon retains the same clearance under reversed winding", () => {
  for (const flip of [true, false]) {
    const v = plates(0, 0);
    v.stage.objects.splice(2, 2, {
      type: "area",
      points: flip ? ["A", "B", "C", "D"] : ["D", "C", "B", "A"],
      label: "皮带",
    });
    v.stage.points.splice(
      2,
      2,
      { id: "A", x: 6, y: "-30+t" },
      { id: "B", x: 6, y: "30+t" },
      { id: "C", x: 7, y: "30+t" },
      { id: "D", x: 7, y: "-30+t" },
    );
    assert.match(
      inspectInvariants(v, "皮带以1厘米每秒向上运动，圆环与皮带接触不打滑。").issue,
      /皮带.*间隙 1/,
    );
    assert.equal(inspectInvariants(v, "皮带以1厘米每秒向右运动，圆环与皮带接触不打滑。").failed, 0);
  }
});
test("no hard inference from unclear labels, schematic outlines, extra contact layers, deformation or unknown speeds", () => {
  for (const text of [
    q + "考虑板的压缩形变。",
    q.replace("均无滑动", "是否无滑动"),
    "圆环无滑动。",
    q + "画外框示意。",
    q.replace("向左", "前后"),
  ]) {
    assert.equal(inspectInvariants(plates(0.5, 0.4), text).failed, 0);
  }
  for (const edit of [
    (v) => (v.stage.objects[0].label = "参考圆"),
    (v) => (v.stage.objects[2].label = "底板轮廓"),
    (v) => (v.stage.objects[2].label = "底座"),
    (v) => (v.stage.objects[3].label = "底板"),
    (v) => v.stage.objects.push({ type: "ball", at: "H", r: 0.1 }),
    (v) => {
      v.stage.points.push({ id: "E", x: -12, y: 5 }, { id: "F", x: 12, y: 5 });
      v.stage.objects.push({ type: "line", from: "E", to: "F", label: "外层" });
    },
    (v) => {
      for (const o of v.stage.objects.slice(2)) o.h = "2+0.3*t";
    },
  ]) {
    const v = plates(1, 0.9);
    edit(v);
    assert.equal(inspectInvariants(v, q).failed, 0);
  }
});
