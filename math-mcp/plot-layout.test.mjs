import assert from "node:assert/strict";
import test from "node:test";
import { domainUtilities } from "./domains/shared.mjs";
import { constructionDomain } from "./domains/construction.mjs";
import { renderDomain } from "./domains/index.mjs";
const h = domainUtilities();
const solve = (spec, p = {}) => constructionDomain(h, spec, []).solve(p);
const edge = (from, to) => ({ from, to });
test("周期参数轨迹在缩放参数的整个范围保持等比，不随帧跳动或切掉底边", () => {
  const spec = {
    title: "卫星轨迹",
    controls: { radius: { label: "半径", min: 2, max: 5 } },
    window: [-4, 4, -1.5, 6],
    curves: [{ label: "轨道", min: 0, max: Math.PI * 2, x: "radius*cos(t)", y: "radius*sin(t)" }],
  };
  const a = solve(spec, { radius: 2 }),
    b = solve(spec, { radius: 5 });
  assert.equal(b.diagram.equal, true);
  assert.deepEqual(a.diagram.bounds, b.diagram.bounds);
  const [l, r, lo, hi] = a.diagram.bounds;
  assert.ok(l < -5 && r > 5 && lo < -5 && hi > 5);
  assert.deepEqual(spec.window, [-4, 4, -1.5, 6]);
});
test("同一横轴两种量纲分栏，测量值和时间顺序不变", () => {
  const spec = { title: "两组观测数据", window: [0, 4, 0, 900], points: [], segments: [] };
  for (const [k, field] of ["样本数", "占比"].entries()) {
    const indices = [1, 2, 3];
    spec.points.push(...indices.map((x) => ({ label: field + x, x, y: k ? x * 20 : x * 150 })));
    spec.segments.push(edge(field + 3, field + 2), edge(field + 2, field + 1));
  }
  const { diagram, secondary } = solve(spec);
  assert.equal(diagram.ordinate, true);
  assert.ok(!diagram.equal);
  assert.deepEqual(diagram.slots, [1, 2, 3]);
  assert.equal(secondary.syncX, true);
  assert.deepEqual(
    secondary.markers.map((m) => m.y),
    [20, 40, 60],
  );
  assert.ok(secondary.bounds[3] < diagram.bounds[3]);
  assert.match(renderDomain("constructed_plot", {}, spec), /function constructionFrame/);
});
test("零基线列和测量表达式成对才用柱；闭合三角形保持欧氏几何尺度", () => {
  const spec = { title: "两个季度", window: [0, 3, 0, 1000], points: [], segments: [], readings: [] };
  for (const x of [1, 2]) {
    spec.points.push({ label: "B" + x, x, y: 0 }, { label: "T" + x, x, y: 125 * x });
    spec.segments.push(edge("T" + x, "B" + x));
    spec.readings.push({ label: "第" + x + "季度", key: "q" + x, expression: 125 * x });
  }
  assert.deepEqual(
    solve(spec).diagram.columns.map((c) => c.label),
    ["第1季度", "第2季度"],
  );
  spec.readings.reverse();
  assert.equal(solve(spec).diagram.columns[0].label, "第1季度");
  spec.readings[0].expression = 100;
  assert.equal(solve(spec).diagram.columns, undefined);
  const triangle = {
    title: "三点",
    points: [
      { x: 0, y: 0, label: "A" },
      { x: 1, y: 1, label: "B" },
      { x: 2, y: 0, label: "C" },
    ],
    segments: [edge("A", "B"), edge("B", "C"), edge("C", "A")],
  };
  assert.ok(solve(triangle).diagram.equal);
});
test("数轴放大区间保留小数书写与真实顺序，函数图不得被缩减成数轴", () => {
  const spec = {
    window: [-1, 1, -1, 1],
    points: ["0.010", "0.0103", "-0.05"].map((label) => ({ label, x: +label, y: 0 })),
  };
  assert.deepEqual(
    solve(spec).diagram.ruler.map((v) => v.label),
    ["-0.05", "0.010", "0.0103"],
  );
  spec.curves = [{ label: "另一个量", y: "t^2" }];
  assert.ok(!solve(spec).diagram.ruler);
});
