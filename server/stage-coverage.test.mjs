import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { scanStage, checkStageFrame } from "./stage-audit.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { inspectOverlaps } from "./stage-witness.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";
import { overlapArea } from "../labs/stage-overlap.mjs";

const disk = { type: "circle", shape: "spot", x: "d", y: 0, r: "radius" };
const window = { type: "rect", shape: "plate", x: 0, y: -4, w: 4, h: 8 };
const pair = ["spot", "plate"];
const s = {
  title: "交叠区域",
  controls: [
    { key: "d", min: -3, max: 3, value: 0 },
    { key: "radius", min: 0.5, max: 2, value: 1 },
  ],
  objects: [disk, window],
  readings: [
    { key: "joint", overlap: pair },
    { key: "lit", overlap: pair, fractionOf: "spot", unit: "%" },
    { key: "covered", overlap: pair.slice().reverse(), fractionOf: "plate" },
  ],
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " != " + expected);

test("同一对边界无论有几个读数都只绘制一遍交集，拖动时复用实际圆心和半径", () => {
  const { input } = stageLab(s);
  const model = stageCompiler(input),
    view = camera(input.bounds, 800, 480);
  for (const look of ["mist", "classic"])
    for (const d of [-0.68, 0, 0.95]) {
      const arcs = [];
      let clips = 0,
        fills = 0;
      const ctx = new Proxy(
        {
          canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
          measureText: (text) => ({ width: text.length * 12 }),
          arc(x, y, r) {
            if (!clips) arcs.push([x, y, r]);
          },
          clip() {
            clips++;
          },
          fillRect() {
            if (clips === 2) fills++;
          },
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
        },
        { get: (obj, k) => obj[k] ?? (() => {}) },
      );
      const radius = 1.3;
      paintStage(ctx, view, model.frame({ d, radius }), { input, paths: {}, measure: [], cache: new Map() });
      assert.equal(clips, 2);
      assert.equal(fills, 1);
      const center = view.screen({ x: d, y: 0 });
      assert.deepEqual(arcs, [[center.x, center.y, radius * view.scale]]);
    }
});

test("近内切的小圆与大圆、尺度相差悬殊的弓形不因面积相减被误判", () => {
  const input = {
    objects: [
      { type: "circle", shape: "A" },
      { type: "circle", shape: "B" },
    ],
    readings: [{ key: "m", overlap: ["A", "B"], fractionOf: "B" }],
  };
  for (const r of [1e-3, 1, 10])
    for (const R of [10, 100, 1e4]) {
      for (const delta of [1e-10, 1e-8, 0.25, 1, 1.9]) {
        const a = { index: 0, type: "circle", r: R, nodes: [{ x: 0, y: 0 }] };
        const b = { index: 1, type: "circle", r, nodes: [{ x: R - r + delta * r, y: 0 }] };
        inspectOverlaps(input, [a, b], { m: overlapArea(a, b, b) });
      }
    }
});

test("交叠面积、不同分母的覆盖率与实际画面同步，改变半径后重新测量", () => {
  const { input } = stageLab(s);
  const model = stageCompiler(input);
  assert.ok(scanStage(input).verification.rules.some((r) => r.includes("交集")));
  for (const radius of [0.5, 1, 1.321, 2])
    for (const [d, pct] of [
      [-radius, 0],
      [0, 50],
      [radius, 100],
    ]) {
      const f = model.frame({ d, radius });
      const expected = (Math.PI * radius ** 2 * pct) / 100;
      near(f.measurements.joint, expected);
      near(f.measurements.lit, pct);
      near(f.measurements.covered, expected / 32);
      assert.ok(checkStageFrame(input, { d, radius }, f.measurements).checked);
    }
  const f = model.frame();
  assert.throws(() => inspectOverlaps(input, f.objects, { ...f.vars, lit: 49 }), /交集/);
  assert.throws(() => inspectOverlaps(input, [{ ...f.objects[0], r: 2 }, f.objects[1]], f.vars), /交集/);
  assert.throws(
    () => inspectOverlaps(input, [{ ...f.objects[0], type: "area" }, f.objects[1]], f.vars),
    /交集/,
  );
});

test("两圆重合、内含、相切及分离时的覆盖率依照真实边界复算", () => {
  const { input } = stageLab({ ...s, objects: [disk, { type: "circle", shape: "plate", at: [0, 0], r: 1 }] });
  const model = stageCompiler(input);
  const expected = [
    [0, 2, 25],
    [0, 1, 100],
    [1, 1, (2 / 3 - Math.sqrt(3) / (2 * Math.PI)) * 100],
    [2, 1, 0],
    [3, 1, 0],
  ];
  for (const [d, radius, pct] of expected) {
    const f = model.frame({ d, radius });
    near(f.measurements.lit, pct);
    inspectOverlaps(input, f.objects, f.vars);
  }
});

test("显式拒绝用额外三角形代表圆弧交集、未指定分母、错误量纲和手算替代", () => {
  const triangle = {
    type: "area",
    vertices: [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    readout: "joint",
  };
  assert.throws(() => stageLab({ ...s, objects: [...s.objects, triangle] }), /替代多边形/);
  for (const patch of [
    { unit: "%" },
    { fractionOf: "other" },
    { fractionOf: "spot", unit: "cm²" },
    { expr: "1" },
  ])
    assert.throws(() => stageLab({ ...s, readings: [{ key: "x", overlap: pair, ...patch }] }));
});
