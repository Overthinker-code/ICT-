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

test("带示意轮廓的时间图以读数和实测轨迹识别异量纲，单独闭合轮廓仍保持等比", () => {
  const spec = {
    controls: { elapsed: { label: "累计时间", min: 2, max: 9 } },
    window: [0, 15, -5, 102],
    curves: [{ label: "变化", x: "t*elapsed", y: "92-8*elapsed*t", min: 0, max: 1 }],
    points: [
      { label: "动点", x: "elapsed", y: "92-8*elapsed", dragX: "elapsed" },
      { label: "A", x: 10, y: 5 }, { label: "B", x: 13, y: 5 },
      { label: "C", x: 13, y: 90 }, { label: "D", x: 10, y: 90 },
    ],
    segments: [edge("A", "B"), edge("B", "C"), edge("C", "D"), edge("D", "A")],
    readings: [{ key: "amount", label: "余量", expression: "92 - 8*elapsed" }],
  };
  for (const elapsed of [2, 3.125, 9]) {
    const { diagram, readings } = solve(spec, { elapsed });
    assert.equal(diagram.equal, false);
    assert.equal(diagram.fills.length, 1);
    assert.equal(diagram.markers[0].y, readings[0].value);
    assert.deepEqual(diagram.series[0].points.at(-1), [elapsed, readings[0].value]);
  }
  for (const change of [
    (s) => s.readings.pop(),
    (s) => s.curves[0].y = "91-8*elapsed*t",
    (s) => s.controls.elapsed.label = "横向长度",
    (s) => s.title = "平面几何",
    (s) => s.curves.pop(),
  ]) {
    const geometry = structuredClone(spec);
    change(geometry);
    assert.equal(solve(geometry, { elapsed: 4 }).diagram.equal, true);
  }
});

test("散点跨度多数倍时保留读数，动态重合点仍有各自的颜色和标签", () => {
  const spec = {
    window: [0, 3, 0, 900],
    controls: { state: { label: "方向（0=左，1=右）", min: 0, max: 1, step: 1 } },
    points: [
      { label: "A", x: 1, y: 400 },
      { label: "B", x: 2, y: 800 },
      { label: "M", x: "1+state", y: "400+400*state" },
    ],
  };
  const model = constructionDomain(h, spec, []);
  assert.deepEqual(model.fields.state.choices, ["左", "右"]);
  for (const state of [0, 1]) {
    const { diagram } = model.solve({ state });
    assert.equal(diagram.equal, false);
    assert.equal(diagram.markers.length, 3);
    const fixed = diagram.markers[state], live = diagram.markers.at(-1);
    assert.deepEqual([live.x, live.y], [fixed.x, fixed.y]);
    assert.equal(live.dynamic, true);
    assert.notEqual(live.color, fixed.color);
  }
  spec.controls.state.label = "距离";
  assert.equal(constructionDomain(h, spec, []).fields.state.choices, undefined);
});

test("窄峰跟随动点，非整步长横坐标是实际曲线顶点，折线弦误差受限", () => {
  const spec = {
    controls: { a: { label: "峰的位置", min: 0, max: 1 } },
    window: [0, 1, -0.1, 1.1],
    curves: [{ min: 0, max: 1, y: "1/(1+900000*(t-a)^2)" }],
    points: [{ label: "P", x: "a", y: 1, dragX: "a" }],
  };
  for (const a of [.000005, .2000176, .6180339887499, .999936]) {
    const { diagram } = solve(spec, { a });
    const path = diagram.series[0].points;
    assert.ok(path.some(([x, y]) => x === a && y === 1));
    assert.ok(path.length < 4096);
    for (const [i, [x, y]] of path.slice(1).entries()) {
      const [s, z] = path[i];
      assert.ok(x > s);
      const exact = 1 / (1 + 900000 * ((x + s) / 2 - a) ** 2);
      assert.ok(500 * Math.abs(exact - (y + z) / 2) < .5);
    }
  }
});

test("陡直实线不断开，水平或竖直极点不跨接，过密信号有采样总预算", () => {
  const graph = (x, y) => solve({ window: [0, 1, -1, 1], curves: [{ min: 0, max: 1, x, y }] }).diagram;
  assert.equal(graph("t", "50000*(t-.1379)").series.length, 1);
  for (const axis of [0, 1]) {
    const pole = "1/(t-0.30741)";
    const { series } = axis ? graph("t", pole) : graph(pole, "t");
    assert.equal(series.length, 2);
    for (const { points } of series) assert.ok(points.every((p) => p[axis] * points[0][axis] > 0));
  }
  const curves = Array.from({ length: 12 }, () => ({ min: 0, max: 1, y: "sin(880*pi*t)" }));
  const { diagram } = solve({ window: [0, 1, -1, 1], curves });
  assert.equal(diagram.series.length, 12);
  assert.ok(diagram.series.every(({ points }) => points.some(([, y]) => Math.abs(y) > .5)));
  assert.ok(diagram.series.reduce((n, { points }) => n + points.length, 0) <= 12 * 441 + 6144);
});
