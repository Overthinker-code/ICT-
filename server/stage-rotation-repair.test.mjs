import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { inspectInvariants } from "./scene-invariants.mjs";
import { repairRotorMarkers } from "./stage-rotation-repair.mjs";
import { stageLab } from "./stage-tool.mjs";

const q = "运动过程中轮心向右平移，轮上有固连指针，观察旋转方向。";
function fixture() {
  return {
    title: "轮缘标记",
    controls: [{ key: "t", unit: "s", label: "时间", min: 0, max: 3, step: 0.01, value: 0.5 }],
    driver: "t",
    values: [{ key: "phi", expr: "-1.5*pi*t" }],
    points: [
      { id: "C", x: "t", y: "cos(t)" },
      { id: "P", x: "C_x+1.4*sin(phi)", y: "C_y+1.4*cos(phi)" },
    ],
    objects: [
      { type: "wheel", at: "C", r: 2, angle: "phi+pi/5" },
      { type: "line", from: "C", to: "P", label: "固连指针" },
    ],
    readings: [{ key: "read", expr: "mod(phi*180/pi,360)", label: "指针角度", unit: "°" }],
    checks: [],
  };
}
const inspect = (stage) => inspectInvariants({ stage, controls: stage.controls, driver: stage.driver }, q);

test("整条建模流程修复移动轮心上的反向标记，保留初相与独立角读数", () => {
  const stage = fixture();
  assert.ok(inspect(stage).failed > 0);
  const inp = stageLab(stage, undefined, q).input;
  assert.equal(inspect(inp).failed, 0);
  assert.equal(inp.points[1].center, "C");
  const model = stageCompiler(inp),
    original = stageCompiler(stage);
  for (let i = 0; i <= 300; i++) {
    const t = i / 100;
    const row = model.probeState({ t });
    const { C, P } = row.points;
    const a = -1.5 * Math.PI * t;
    assert.ok(Math.abs(P.x - C.x + 1.4 * Math.sin(a)) < 1e-7);
    assert.ok(Math.abs(P.y - C.y - 1.4 * Math.cos(a)) < 1e-7);
    assert.deepEqual(row.measurements, original.probeState({ t }).measurements);
  }
  assert.deepEqual(repairRotorMarkers(inp, q), []);
});

test("明确标记停在初始位置时可恢复旋转，读数使用弧度", () => {
  const stage = fixture();
  stage.points[1] = { id: "P", x: "C_x-1.4", y: "C_y" };
  stage.readings[0] = { key: "read", expr: "phi", unit: "rad", label: "指针转角" };
  assert.deepEqual(repairRotorMarkers(stage, q), ["P"]);
  assert.equal(inspect(stage).failed, 0);
  const { C, P } = stageCompiler(stage).probeState({ t: 1 }).points;
  assert.ok(Math.abs(P.x - C.x) < 1e-6 && Math.abs(P.y - C.y + 1.4) < 1e-6);
});

test("语义、拓扑或物理读数有歧义时保持输入不变", () => {
  for (const edit of [
    (d) => (d.readings = []),
    (d) => (d.readings[0].expr = "-phi*180/pi"),
    (d) => d.readings.push({ ...d.readings[0], key: "another" }),
    (d) => (d.points[1].drag = "t"),
    (d) => d.points.push({ id: "T", x: "P_x+1", y: "P_y" }),
    (d) => d.objects.push({ type: "line", from: "P", to: "C" }),
    (d) => (d.objects[1].label = "参考指针"),
    (d) => (d.objects[1].readout = "missing"),
    (d) => (d.points[1] = { id: "P", center: "C", radius: 1, angle: "2*phi" }),
    (d) => (d.points[1] = { id: "P", center: "C", radius: "t+1", angle: "-phi" }),
    (d) => Object.assign(d.controls[0], { discrete: true, step: 2 / 3 }),
    (d) => (d.points[1] = { id: "P", center: "C", radius: 1, angle: "phi" }),
  ]) {
    const d = fixture();
    edit(d);
    const before = structuredClone(d);
    assert.deepEqual(repairRotorMarkers(d, q), [], String(edit));
    assert.deepEqual(d, before);
  }
  for (const question of ["指针可以独立旋转", "指针顺时针为正", "镜像指针"]) {
    assert.deepEqual(repairRotorMarkers(fixture(), question), []);
  }
});

test("同一批标记中另一路仍不匹配时，候选修复全部回退", () => {
  const stage = fixture();
  stage.points.push({ id: "D", x: 12, y: 1 }, { id: "Q", center: "D", radius: 1, angle: "3*phi" });
  stage.objects.push(
    { type: "gear", at: "D", r: 2, teeth: 24, angle: "2*phi" },
    { type: "line", from: "D", to: "Q", label: "标记" },
  );
  stage.readings.push({ key: "other", expr: "2*phi", unit: "rad", label: "另一轮转角" });
  const before = structuredClone(stage);
  assert.ok(inspect(stage).failed > 0);
  assert.deepEqual(repairRotorMarkers(stage, q), []);
  assert.deepEqual(stage, before);
  stage.points.at(-1).angle = "-2*phi";
  assert.deepEqual(repairRotorMarkers(stage, q), ["P", "Q"]);
  assert.equal(inspect(stage).failed, 0);
});

test("隐式分段、机械参照和被动轴不能靠运动标记自动替换", () => {
  const stage = fixture();
  stage.points[1].x = "C_x+1.4*sin(phi)*select(t>1.12345,1,1)";
  assert.deepEqual(repairRotorMarkers(stage, q), []);
  const assembly = {
    driver: "a",
    controls: [{ key: "a", label: "转角", unit: "°", min: 0, max: 180, value: 0, step: 1 }],
    points: [{ id: "O", x: 1, y: 2 }],
    objects: [{ type: "block", at: "O", label: "轴线", w: 3, h: 0.1 }],
    readings: [{ key: "amount", unit: "", label: "透过率", expr: "cos(a*pi/180)^2" }],
  };
  const before = structuredClone(assembly);
  assert.deepEqual(repairRotorMarkers(assembly, "观察转动轴线时透过率怎样变化"), []);
  assert.deepEqual(assembly, before);
});
