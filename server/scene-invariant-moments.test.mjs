import test from "node:test";
import assert from "node:assert/strict";
import { inspectInvariants } from "./scene-invariants.mjs";

const check = (stage, q) =>
  inspectInvariants(
    { stage, driver: "p", controls: [{ key: "p", unit: "cm", min: 2, max: 8, value: 5, step: 0.2 }] },
    q,
  );

// A translated parallelogram of application points, with unrelated
// drawing lengths. Only the physical direction and readout carry force.
function frame(gap) {
  const stage = { unit: "cm", values: [], objects: [], points: [], readings: [] };
  for (const [i, x, y, dx, dy] of [
    ["A", 0, 0, 7, 0],
    ["B", "p", 0, 0, 3],
    ["C", "p", gap, -1, 0],
    ["D", 0, 8, 0, -1],
  ]) {
    stage.points.push(
      { id: i, x, y },
      { id: i + "t", x: "(" + x + ")+(" + dx + ")", y: "(" + y + ")+(" + dy + ")" },
    );
    stage.objects.push({ type: "arrow", from: i, to: i + "t", readout: "force" + i });
    stage.readings.push({ key: "force" + i, unit: "N", expr: "3" });
  }
  return stage;
}
test("signed cross products use application lines, not count or arrow lengths", () => {
  const q = "刚体保持四力平衡。";
  const v = frame("-p");
  const good = check(v, q);
  assert.ok(good.evidence.momentBalance > 5 && !good.failed);
  const wrong = check(frame("p"), q);
  assert.equal(wrong.evidence.forceBalance, wrong.evidence.momentBalance);
  assert.match(wrong.issue, /合力矩为 0.12 N·m/);
  for (const s of [
    "刚体四力的合力为零。",
    "四力平衡的多边形。",
    "三维刚体四力平衡。",
    "刚体四力平衡，另有外加力矩。",
  ]) {
    assert.equal(check(frame("p"), s).failed, 0);
  }
});

// Two reactions with unbound downward arrows. Checking all load
// assignments avoids mistaking the creation order for a physical pairing.
function platform(swapped) {
  const stage = { unit: "cm", points: [], objects: [], readings: [] };
  for (const [name, x, dy, label] of [
    ["A", 0, 1, "支座 F1"],
    ["B", 10, 1, "支座 F2"],
    ["C", "p", -1, "载荷"],
    ["D", 4, -1, "重物"],
    ["E", 6, -1, "自重"],
  ]) {
    stage.points.push({ id: name, x, y: 1 }, { id: name + "a", x, y: 1 + dy });
    stage.objects.push({ type: "arrow", label, from: name, to: name + "a" });
  }
  const right = "(4*p+3*4+2*6)/10",
    left = "9-" + right;
  stage.readings = [
    { key: "F1", label: "左反力", unit: "mN", expr: "1000*(" + (swapped ? right : left) + ")" },
    { key: "F2", label: "右反力", unit: "N", expr: swapped ? left : right },
  ];
  return stage;
}
const given = "水平平台有两个支座，自重 2000 mN，另有 3 牛和 4 N 的两个载荷。";
test("possible moments include every assignment and consistent SI conversions", () => {
  const v = platform(false);
  assert.equal(check(v, given).failed, 0);
  const wrong = platform(true);
  const a = check(wrong, given);
  assert.ok(a.evidence.momentBalance > 0);
  assert.match(a.issue, /F2 应在/);
  wrong.objects.reverse();
  assert.deepEqual(check(wrong, given), a);
});
test("withhold moment claims if loads, scale, sign, supports or equilibrium are uncertain", () => {
  for (const q of [
    given + "还有 2 N 的负载。",
    given + "受冲击。",
    given + "有力偶。",
    given + "另有绳拉力。",
    "请演示两个支点。",
  ]) {
    assert.equal(check(platform(true), q).failed, 0);
  }
  for (const edit of [
    (v) => (v.objects[0].label = "支座"),
    (v) => (v.unit = "px"),
    (v) => (v.objects[0].label = "支座 F2"),
    (v) => (v.objects[2].show = 0),
    (v) => (v.points[5].y = 3),
    (v) => (v.points[7].x = 3),
    (v) => (v.readings[0].unit = "kg"),
    (v) => (v.readings[1].expr = "-1"),
  ]) {
    const v = platform(true);
    edit(v);
    assert.equal(check(v, given).evidence?.momentBalance, undefined);
  }
});
