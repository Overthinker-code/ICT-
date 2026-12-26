import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";

const shape = (overrides = {}) => ({
  type: "contour",
  param: "i",
  count: "n",
  shape: "P",
  fill: 0.24,
  readout: "S",
  x: "3*cos(2*pi*i/n)",
  y: "2*sin(2*pi*i/n)",
  ...overrides,
});
const scene = (overrides = {}, fields = {}) => ({
  title: "离散截面",
  unit: "cm",
  controls: [{ key: "n", min: 3, max: 128, value: 6, label: "顶点数" }],
  objects: [shape(overrides)],
  readings: [
    { key: "ratio", expr: "S/(6*pi)", label: "面积占比" },
    { key: "S", region: "P", unit: "cm²", label: "截面积" },
  ],
  ...fields,
});

test("每个离散刻度重新闭合轮廓，实测面积可在其他读数中引用，重放不依赖合成锚点", () => {
  const lab = stageLab(scene());
  assert.equal(lab.verification.samples, 126);
  assert.ok(lab.verification.rules.includes("轮廓面积逐边复算"));
  const input = JSON.parse(JSON.stringify(lab.input));
  assert.deepEqual(input.points, []);
  assert.equal(input.controls[0].discrete, true);
  assert.equal(input.controls[0].step, 1);
  const model = stageCompiler(input);
  for (const n of [6, 3, 4, 17, 128, 6]) {
    const frame = model.frame({ n }),
      { nodes, fill } = frame.objects[0];
    assert.equal(nodes.length, n);
    assert.equal(fill, 0.24);
    assert.equal(frame.vars.i, undefined);
    assert.deepEqual(nodes[0], { x: 3, y: 0 });
    const expected = n * 3 * Math.sin((2 * Math.PI) / n);
    assert.ok(Math.abs(frame.measurements.S - expected) < 1e-10);
    assert.ok(Math.abs(frame.measurements.ratio - expected / (6 * Math.PI)) < 1e-10);
    assert.equal(nodes, model.frame({ n }).objects[0].nodes);
    assert.ok(Object.isFrozen(nodes) && nodes.every(Object.isFrozen));
    checkStageFrame(input, { n }, frame.measurements);
  }
  assert.throws(() => model.frame({ n: 4.5 }), /离散/);
  assert.equal(composeStage(scene()).error, undefined);
});

test("局部索引只取整数，可生成凹轮廓、顺时针轮廓，两个轮廓各自保存作用域", () => {
  const radius = "(1+mod(i,2))";
  const { input } = stageLab(
    scene(
      {},
      {
        controls: [{ key: "k", min: 3, max: 22, value: 4, step: 1, discrete: true }],
        values: [{ key: "n", expr: "2*k" }],
        objects: [
          shape({ count: "2*k", x: radius + "*cos(pi*i/k)", y: radius + "*sin(pi*i/k)" }),
          shape({ shape: "Q", x: "1e7+cos(-pi*i/k)", y: "sin(-pi*i/k)", readout: "T" }),
        ],
        readings: [
          { key: "S", region: "P" },
          { key: "T", region: "Q" },
        ],
      },
    ),
  );
  const model = stageCompiler(input);
  for (const k of [4, 11, 22]) {
    const { measurements, objects } = model.frame({ k });
    assert.equal(objects[0].nodes.length, 2 * k);
    assert.equal(objects[1].nodes.length, 2 * k);
    assert.ok(Math.abs(measurements.S - 2 * k * Math.sin(Math.PI / k)) < 1e-10);
    assert.ok(Math.abs(measurements.T - k * Math.sin(Math.PI / k)) < 1e-8);
  }
});

test("轮廓可与其他凸区域直接测交，真实交叠跟随离散刻度", () => {
  const { input } = stageLab(
    scene(
      {},
      {
        objects: [shape(), { type: "rect", shape: "Q", x: -5, y: -3, w: 10, h: 6 }],
        readings: [
          { key: "S", region: "P" },
          { key: "A", overlap: ["P", "Q"] },
        ],
      },
    ),
  );
  const model = stageCompiler(input);
  for (const n of [3, 19, 97]) {
    const { A, S } = model.frame({ n }).measurements;
    assert.ok(Math.abs(A - S) < 1e-10);
  }
});

test("拒绝范围外顶点数、索引碰撞、混合定位、退化、重合及自交边界", () => {
  for (const count of [2, 3.2, 129, "n+128", "n/2", "1e8"])
    assert.throws(() => stageLab(scene({ count })), /count/);
  for (const param of ["n", "S", "pi", "constructor"]) assert.throws(() => stageLab(scene({ param })));
  for (const bad of [{ min: 0 }, { points: ["A", "B", "C"] }, { at: "A" }, { w: 3 }, { baseY: 0 }])
    assert.throws(() => stageLab(scene(bad)), /contour/);
  assert.throws(() => stageLab(scene({ x: "i/(i-4)" })), /i=4/);
  assert.throws(() => stageLab(scene({ x: "1e9+i" })), /越界/);
  assert.throws(() => stageLab(scene({ x: "mod(i,n-1)", y: "0" })), /重合|重叠|相触/);
  assert.throws(() => stageLab(scene({ x: "i", y: "i" })), /退化|重叠|相触/);
  assert.throws(() => stageLab(scene({ count: 5, x: "cos(4*pi*i/5)", y: "sin(4*pi*i/5)" })), /自交/);
  assert.throws(() => stageLab(scene({ x: "cos(2*pi*i/(n-1))", y: "sin(2*pi*i/(n-1))" })), /重合|重叠|相触/);
  assert.throws(() => stageLab(scene({ show: "1" })), /可见/);
});

test("绑定式面积不能被同名预测公式替换，非初值错误也会被逐边复算发现", () => {
  assert.throws(() => stageLab(scene({}, { readings: [{ key: "S", region: "P", expr: "1" }] })), /region/);
  assert.throws(
    () =>
      stageLab(
        scene(
          {},
          {
            readings: [{ key: "S", expr: "3*n*sin(2*pi/n)+select(n==57,1,0)", label: "截面积", unit: "cm²" }],
          },
        ),
      ),
    /实测/,
  );
});

test("画布保留闭合填色，顶点标记随间距变密而淡出", () => {
  const { input } = stageLab(scene());
  const view = camera(input.bounds, 800, 480),
    model = stageCompiler(input);
  for (const n of [3, 128]) {
    const arcs = [],
      fills = [];
    let stroke;
    const ctx = new Proxy(
      {
        measureText: (s) => ({ width: s.length * 12 }),
        beginPath() {
          stroke = { nodes: [], closed: false };
        },
        moveTo(x, y) {
          stroke.nodes.push([x, y]);
        },
        lineTo(x, y) {
          stroke.nodes.push([x, y]);
        },
        closePath() {
          stroke.closed = true;
        },
        arc(_x, _y, r) {
          if (r === 2.8) arcs.push(r);
        },
        fill() {
          if (this.fillStyle === "#0c77703d") fills.push(stroke);
        },
      },
      { get: (obj, k) => obj[k] ?? (() => {}) },
    );
    paintStage(ctx, view, model.frame({ n }), { input, paths: {}, measure: [], cache: new Map() });
    assert.equal(fills.length, 1);
    assert.equal(fills[0].nodes.length, n);
    assert.equal(fills[0].closed, true);
    assert.equal(arcs.length, n === 3 ? n : 0);
  }
});

test("分段条件和取整按真实索引计算，动态凹阶梯的面积由节点实测", () => {
  const { input } = stageLab(
    scene(
      {
        count: "2*(n+1)",
        x: "select(i==0,0,n-floor((i-1)/2))",
        y: "floor(i/2)",
      },
      {
        controls: [{ key: "n", min: 1, max: 63, value: 3, discrete: true, step: 1 }],
        readings: [{ key: "S", label: "填充面积", region: "P" }],
      },
    ),
  );
  const model = stageCompiler(input);
  for (let n = 1; n <= 63; n++) {
    const { measurements, objects } = model.frame({ n });
    assert.equal(objects[0].nodes.length, 2 * (n + 1));
    assert.equal(measurements.S, (n * (n + 1)) / 2);
  }
});
