import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";

function chord() {
  return {
    title: "滑动弦与延长线交点",
    driver: "h",
    unit: "cm",
    controls: [{ key: "h", label: "纵坐标", unit: "cm", min: -5, max: 5, value: 3 }],
    values: [
      { key: "gap", expr: "P_x-M_x" },
      { key: "rad", expr: "5" },
    ],
    // Reverse definition order intentionally: the intersection of AB and CD
    // need not be in either segment, nor must the circle be declared first.
    points: [
      { id: "I", cross: ["A", "B", "C", "D"] },
      { id: "P", secant: ["A", "B", "O"], radius: "rad", side: 1 },
      { id: "M", secant: ["A", "B", "O"], radius: "rad", side: -1 },
      { id: "A", x: -7, y: "h", drag: "h" },
      { id: "B", x: 7, y: "h" },
      { id: "O", x: 0, y: 0 },
      { id: "C", x: 1, y: -7 },
      { id: "D", x: 1, y: -6 },
    ],
    objects: [
      { type: "line", from: "A", to: "B" },
      { type: "circle", at: "O", r: "rad" },
      { type: "point", at: "M" },
      { type: "point", at: "P" },
      { type: "point", at: "I" },
    ],
    readings: [
      { key: "span", label: "弦长", unit: "cm", distance: ["M", "P"] },
      { key: "signed", label: "横坐标之差", unit: "cm", expr: "gap" },
      { key: "height", expr: "I_y" },
    ],
  };
}

test("线线与线圆约束支持前向引用、延长线、双分支、切点和任意操作后回代", () => {
  const lab = stageLab(chord());
  assert.ok(lab.verification.rules.includes("交点与两直线共线"));
  assert.ok(lab.verification.rules.includes("线圆交点、半径与分支方向"));
  const model = stageCompiler(lab.input);
  for (const h of [-5, -3, 0, 1.75, 4.999999999, 5]) {
    const {
      points: { I, P, M },
      measurements,
    } = model.frame({ h });
    const x = Math.sqrt((5 - h) * (5 + h));
    assert.equal(I.x, 1);
    assert.equal(I.y, h);
    assert.equal(P.x, x);
    assert.equal(M.x, x ? -x : 0);
    assert.equal(measurements.signed, 2 * x);
    assert.equal(measurements.span, 2 * x);
    assert.equal(checkStageFrame(lab.input, { h }, measurements).checked, true);
    assert.throws(() => checkStageFrame(lab.input, { h }, { ...measurements, span: 10.1 }));
  }
});

test("旋转、平移或反转直线时保留几何定义，反转只互换正负分支", () => {
  const scene = chord();
  const anchors = scene.points.slice(3);
  const [A, B, O, C, D] = anchors;
  Object.assign(A, { x: -7, y: "h" });
  Object.assign(B, { x: 7, y: "h" });
  for (const p of [A, B, O, C, D]) {
    const { x, y } = p;
    p.x = "300+0.6*(" + x + ")-0.8*(" + y + ")";
    p.y = "-240+0.8*(" + x + ")+0.6*(" + y + ")";
  }
  for (const side of [1, -1]) {
    const points = stageCompiler(scene).frame({ h: 3 }).points;
    assert.ok(Math.abs(points.P.x - (300 + side * 2.4 - 2.4)) < 1e-11);
    assert.ok(Math.abs(points.P.y - (-240 + side * 3.2 + 1.8)) < 1e-11);
    assert.ok(Math.abs(points.I.x - 298.2) < 1e-11);
    assert.ok(Math.abs(points.I.y + 237.4) < 1e-11);
    scene.points[1].secant = ["B", "A", "O"];
  }
});

test("不可达、平行、重合、零半径、混用约束及循环引用时原子拒绝，说明失败点", () => {
  for (const [edit, issue] of [
    [
      (a) => {
        a.controls[0].max = 6;
      },
      /不可达/,
    ],
    [
      (a) => {
        a.points[7].x = 2;
        a.points[7].y = -7;
      },
      /平行/,
    ],
    [
      (a) => {
        a.points[0].cross = ["A", "B", "B", "A"];
      },
      /平行/,
    ],
    [
      (a) => {
        a.points[0].cross[2] = "D";
      },
      /端点重合/,
    ],
    [
      (a) => {
        a.points[1].radius = 0;
      },
      /圆半径/,
    ],
    [
      (a) => {
        a.points[1].side = 0;
      },
      /分支/,
    ],
    [
      (a) => {
        a.points[1].x = 5;
      },
      /一种定位/,
    ],
    [
      (a) => {
        a.points[3].x = "P_y";
      },
      /循环依赖/,
    ],
    [
      (a) => {
        a.points[6].x = "I_x";
      },
      /循环依赖/,
    ],
  ]) {
    const raw = chord();
    edit(raw);
    const failed = composeStage(raw);
    assert.ok(failed.error && failed.repairCanvas && !failed.html, failed.summary);
    assert.match(failed.summary, issue);
  }
});

test("学生追问时沿用控件值，切换约束不会保留旧求解模式", () => {
  const lab = stageLab(chord());
  const next = reviseStage(
    { ...lab, version: "v", state: { h: 4 } },
    {
      version: "v",
      points: [
        { id: "P", side: -1 },
        { id: "I", foot: ["O", "A", "B"] },
      ],
    },
    "改到另一个交点，把辅助点改成垂足",
  );
  assert.ok(next.html, next.summary);
  assert.equal(next.verified.values.span.value, 0);
  assert.equal(next.verified.values.height.value, 4);
  assert.ok(!Object.hasOwn(next.verified.stage.points[0], "cross"));
  assert.equal(lab.input.points[1].side, 1);
});

test("在线性拖动的两次采样之间查出平行奇点，允许离散跳转", () => {
  const raw = chord();
  raw.points[6] = { id: "C", x: 0, y: "h" };
  raw.points[7] = { id: "D", x: 1, y: "2*h-0.1234567" };
  assert.throws(() => stageLab(raw), /平行/);
  Object.assign(raw.controls[0], { discrete: true, step: 1 });
  assert.ok(stageLab(raw).verification.checked);
});
