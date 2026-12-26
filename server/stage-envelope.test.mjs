import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab } from "./stage-tool.mjs";
import { envelopeRestored } from "./stage-envelope.mjs";

const question = "请画图，拖动小球沿导轨移动。";
const rail = () => ({
  controls: [{ key: "s", min: -5, max: 5, step: 1, value: 0 }],
  points: [
    { id: "A", x: -2, y: 0 },
    { id: "B", x: 2, y: 0 },
    { id: "P", x: "s", y: 0 },
  ],
  objects: [
    { type: "track", from: "A", to: "B" },
    { type: "ball", at: "P" },
    { type: "point", at: "A" },
    { type: "point", at: "B" },
  ],
  readings: [{ key: "dist", expr: "hypot(P_x-A_x,P_y-A_y)" }],
});

test("斜轨覆盖非整档上限，不挪动共用锚点或改变读数", () => {
  const spec = rail();
  spec.controls[0].max = 5.25;
  spec.points = [
    { id: "A", x: 1, y: 2 },
    { id: "B", x: 5, y: -2 },
    { id: "P", x: "3+s", y: "-s" },
  ];
  const original = structuredClone(spec);
  const before = stageCompiler(stageLab(spec).input);
  const lab = stageLab(spec, null, question);
  assert.equal(lab.verification.adjustedRail, true);
  assert.deepEqual(spec, original);
  const after = stageCompiler(lab.input);
  for (const s of [-5, -2, 0.25, 5, 5.25]) {
    const a = before.frame({ s }), b = after.frame({ s });
    assert.deepEqual(b.objects[0].nodes, [{ x: -2, y: 5 }, { x: 8.25, y: -5.25 }]);
    assert.deepEqual(b.objects.slice(1), a.objects.slice(1));
    assert.deepEqual(b.measurements, a.measurements);
  }
});

test("插入轨端后，自动生成的箭头仍绑定小球中心", () => {
  const spec = rail();
  spec.objects.push({ type: "arrow", from: "P", dx: "s/2", dy: 1 });
  const lab = stageLab(spec, null, question);
  assert.equal(lab.verification.adjustedRail, true);
  const arrow = stageCompiler(lab.input).frame({ s: 4 }).objects.at(-1);
  assert.deepEqual(arrow.nodes, [{ x: 4, y: 0 }, { x: 6, y: 1 }]);
});

test("离散轨道逐档取极值，连续轴不能凭刻度点证明直线运动", () => {
  const spec = rail();
  spec.controls[0].discrete = true;
  spec.points[2].x = "s+select(s=2,6,0)";
  const { input } = stageLab(spec, null, question);
  assert.equal(stageCompiler(input).frame().objects[0].nodes[1].x, 8);
  const curve = rail();
  curve.points[2].y = "sin(2*pi*s)";
  assert.ok(!stageLab(curve, null, question).verification.adjustedRail);
});

test("不改变题设明确的轨长、离轨行为或歧义场景", () => {
  for (const q of ["", question + "轨道长度为 4 米。", question + "导轨尺寸固定。", question + "何时脱离轨道？"])
    assert.ok(!stageLab(rail(), null, q).verification.adjustedRail, q);
  for (const change of [
    (a) => { a.objects[0].label = "导轨 4 m"; },
    (a) => { a.objects[1].show = "select(abs(s-0.25)<0.1,0,1)"; },
    (a) => { a.points[0].x = "s-2"; },
    (a) => a.points.push({ id: "railEnd", x: 0, y: 1 }),
    (a) => { a.controls[0].step = 0.01; },
  ]) {
    const spec = rail();
    change(spec);
    assert.ok(!stageLab(spec, null, question).verification.adjustedRail, String(change));
  }
});

test("复检拒绝删轨、偏轨、移动旧锚点和篡改非默认档读数", () => {
  const before = stageLab(rail()).input;
  const after = stageLab(rail(), null, question).input;
  assert.equal(envelopeRestored(before, after, question), true);
  for (const damage of [
    (a) => a.objects.shift(),
    (a) => { a.points.find(p => p.id === a.objects[0].from).y = 1; },
    (a) => { a.points.find(p => p.id === a.objects[0].to).x = "5+sin(2*pi*s)"; },
    (a) => { a.points.find(p => p.id === "B").x = 3; },
    (a) => { a.readings[0].expr += "+select(s=2,1,0)"; },
  ]) {
    const altered = structuredClone(after);
    damage(altered);
    assert.equal(envelopeRestored(before, altered, question), false, String(damage));
  }
});
