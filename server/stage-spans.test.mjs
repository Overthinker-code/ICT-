import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { spanAlternative } from "./stage-spans.mjs";
import { stageLab } from "./stage-tool.mjs";
const question = "拖动载荷查看各层形变和分界位置";
function fixture() {
  return {
    controls: [{ key: "load", min: 0, max: 3, step: 0.5, value: 1 }],
    values: [{ key: "u", expr: "load/10" }],
    points: [
      { id: "J", x: "3+u", y: 1 },
      { id: "E", x: "7+3*u", y: 1 },
    ],
    objects: [
      { type: "rect", at: [5, 1], w: 4, h: 0.5, label: "乙" },
      { type: "rect", at: [2, 1], w: 2, h: 1, label: "甲" },
      { type: "line", from: [1, 0], to: [1, 2], label: "固定端" },
      { type: "line", from: [3, 0], to: [3, 2], dashed: true },
      { type: "line", from: [7, 0], to: [7, 2], dashed: true },
      { type: "point", at: "E", label: "外端" },
      { type: "point", at: "J", label: "接头" },
      { type: "arrow", from: "E", dx: 1, dy: 0 },
    ],
    readings: [{ key: "delta", label: "伸长", expr: "3*u" }],
  };
}
const propose = (s, q = question) => spanAlternative(s, stageLab(s).input, q);
test("乱序异厚矩形由同一接点驱动，保留箭头、基准线和实测量", () => {
  const s = fixture(),
    copy = structuredClone(s);
  const repair = propose(s);
  assert.deepEqual(s, copy);
  const input = stageLab(repair.source).input;
  assert.equal(repair.verify(input), true);
  const model = stageCompiler(input);
  for (const load of [0, 0.125, 1, 3]) {
    const f = model.frame({ load });
    const [b, a, wall, joint, end, , , arrow] = f.objects;
    assert.deepEqual(a.nodes[0], { x: 1, y: 0.5 });
    assert.equal(a.nodes[1].x, f.points.J.x);
    assert.equal(b.nodes[0].x, f.points.J.x);
    assert.ok(Math.abs(b.nodes[1].x - f.points.E.x) < 1e-9);
    assert.equal(b.nodes[2].y, 1.25);
    assert.deepEqual(arrow.nodes[0], f.points.E);
    assert.deepEqual(
      [wall, joint, end].map((o) => o.nodes[0].x),
      [1, 3, 7],
    );
    assert.ok(Math.abs(f.measurements.delta - 0.3 * load) < 1e-9);
  }
});
test("顶端固定的竖直三块用左下角定义，非整档端点不脱开", () => {
  const s = fixture();
  s.controls[0].max = 3.2;
  s.points = ["A", "B", "C"].map((id, i) => ({ id, x: 0, y: i + "+" + (3 - i) + "*u" }));
  s.objects = [
    ...[0, 1, 2].map((y) => ({ type: "rect", x: -0.25, y, w: 0.5, h: 1 })),
    ...[0, 1, 2, 3].map((y) => ({
      type: "line",
      from: [-1, y],
      to: [1, y],
      label: y === 3 ? "固定端" : "初始面",
    })),
    ...s.points.map((p) => ({ type: "point", at: p.id })),
  ];
  const repair = propose(s),
    input = stageLab(repair.source).input;
  assert.equal(repair.verify(input), true);
  const f = stageCompiler(input).frame({ load: 3.2 });
  for (let i = 0; i < 3; i++) {
    const o = f.objects[i],
      p = f.points[s.points[i].id];
    const end = i === 2 ? 3 : f.points[s.points[i + 1].id].y;
    assert.deepEqual(o.nodes[0], { x: -0.25, y: p.y });
    assert.ok(Math.abs(o.nodes[2].y - end) < 1e-9);
  }
});
test("结构不唯一、运动越界、非仿射与参考标记不足时不介入", () => {
  for (const mutate of [
    (s) => s.objects.splice(4, 1),
    (s) => (s.objects[0].w = 3),
    (s) => (s.objects[3].label = "固定端"),
    (s) => (s.objects[1].at[1] = 1.2),
    (s) => (s.objects[0].shape = "section"),
    (s) => s.objects.push({ type: "point", at: "E" }),
    (s) => (s.points[0].y = "1+u"),
    (s) => (s.points[0].x = "3+20*u"),
    (s) => (s.points[0].x = "3+u+sin(4*pi*load)"),
    (s) => (s.points[0].x = "3.1+u"),
  ]) {
    const s = fixture();
    mutate(s);
    assert.equal(propose(s), undefined, String(mutate));
  }
  assert.equal(propose(fixture(), "刚体长度不变，标出移动边界"), undefined);
  assert.equal(propose(fixture(), "在两个静止标尺上观察位置"), undefined);
});
test("局部修复的复核排除读数改写、边界篡改和物件缺失", () => {
  const repair = propose(fixture()),
    after = stageLab(repair.source).input;
  assert.equal(repair.verify(after), true);
  for (const mutate of [
    (s) => (s.readings[0].expr = "3*u+sin(4*pi*load)"),
    (s) => s.objects[0].points.reverse(),
    (s) => (s.points[0].x = "3+2*u"),
    (s) => (s.shapeSource.objects[0].h = 3),
    (s) => s.objects.pop(),
  ]) {
    const changed = structuredClone(after);
    mutate(changed);
    assert.equal(repair.verify(changed), false, String(mutate));
  }
});

test("完整编译路径只修正一次，已有动态边界原样通过", () => {
  const original = fixture();
  const lab = stageLab(original, undefined, question);
  assert.equal(lab.verification.spanRestored, true);
  const replay = stageLab(lab.repairedSource, undefined, question);
  assert.ok(!replay.verification.spanRestored);
  assert.deepEqual(replay.input, lab.input);
  const staticLab = stageLab(original, undefined, "观察各物块原有位置");
  assert.ok(!staticLab.verification.spanRestored);
});
