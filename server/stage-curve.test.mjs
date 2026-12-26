import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { curveBands } from "../labs/stage-curve.mjs";
import { camera, invertPath } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";
import { stageLab } from "./stage-tool.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";

const curve = (overrides = {}) => ({
  type: "curve",
  param: "s",
  min: -3,
  max: 3,
  x: "s",
  y: "a-s^2",
  label: "轮廓",
  ...overrides,
});
const scene = (object = curve(), overrides = {}) => ({
  title: "轮廓变化",
  driver: "a",
  controls: [{ key: "a", label: "高度", min: -2, max: 2, value: 1, step: 0.1 }],
  points: [],
  objects: [object],
  readings: [{ key: "height", label: "顶点高度", expr: "a" }],
  ...overrides,
});

test("solid curves cover the entire stroke, retaining linked measurements on replay", () => {
  const { input } = stageLab(scene());
  assert.deepEqual(input.bounds, { left: -3, right: 3, bottom: -11, top: 2 });
  const model = stageCompiler(input);
  for (const a of [-2, 0, 0.733, 2]) {
    const shot = model.frame({ a });
    assert.equal(shot.measurements.height, a);
    assert.equal(shot.vars.s, undefined);
    const nodes = shot.objects[0].nodes;
    assert.equal(nodes[0].x, -3);
    assert.equal(nodes.at(-1).x, 3);
    assert.equal(nodes.find((p) => p.x === 0).y, a);
    for (const p of nodes) assert.equal(p.y, a - p.x ** 2);
    checkStageFrame(input, { a }, shot.measurements);
  }
});

test("parameter scope is independent across curves, coordinate probes and dragging", () => {
  const { input } = stageLab(
    scene(null, {
      points: [{ id: "P", x: "a", y: 0, drag: "a" }],
      objects: [
        curve({ min: 0, max: "2*pi", x: "P_x+2*cos(s)", y: "sin(s)" }),
        curve({ min: 0, max: "a+3", x: "s", y: "0" }),
        { type: "point", at: "P", label: "中心" },
      ],
    }),
  );
  const model = stageCompiler(input);
  const shot = model.frame({ a: 0.75 });
  const [ellipse, baseline] = shot.objects;
  assert.ok(ellipse.nodes.length > 32);
  assert.ok(Math.abs(ellipse.nodes.at(-1).y) < 1e-12);
  for (const p of ellipse.nodes) assert.ok(Math.abs(((p.x - 0.75) / 2) ** 2 + p.y ** 2 - 1) < 1e-12);
  assert.equal(baseline.nodes.at(-1).x, 3.75);
  assert.deepEqual(model.probe({ a: 0.75 }).P, shot.points.P);
  assert.ok(
    Math.abs(invertPath(model, model.defaults, input.points[0], { x: -1.25, y: 0 }, 120) + 1.25) < 1e-4,
  );
  assert.equal(model.frame({ a: -1 }).objects[1].nodes.at(-1).x, 2);
});

test("adaptive stroke handles sharp endpoints, changes in resolution and high-frequency aliasing", () => {
  const arc = curve({ min: -1, max: 1, y: "a*sqrt(1-s^2)" });
  const report = scanStage(scene(arc));
  assert.ok(report.verification.domainChecks > 0);
  const model = stageCompiler(scene(arc));
  const nodes = model.frame().objects[0].nodes;
  assert.ok(nodes.length > model.frame({ a: 0 }).objects[0].nodes.length);
  for (let i = 1; i < nodes.length; i++) {
    const p = nodes[i - 1],
      q = nodes[i];
    const x = (p.x + q.x) / 2;
    assert.ok(Math.abs(Math.sqrt(1 - x ** 2) - (p.y + q.y) / 2) < 0.001);
  }
  const wave = (y) => stageCompiler(scene(curve({ min: 0, max: 1, y }))).frame().objects[0].nodes;
  assert.ok(wave("a+sin(12*pi*s)").length > 100);
  assert.throws(() => wave("a+sin(4096*pi*s)"), /过快|间断/);
});

test("undefined intervals, jumps and poles between grid nodes fail closed", () => {
  for (const y of [
    "1/s",
    "tan(pi*s)",
    "a+step(s-.123)",
    "a+(s-.123)/(s-.123)",
    "a+1/((s-.121)^2+(a-.146)^2)",
    "sqrt(1-s^2-a^2)",
  ])
    assert.throws(() => scanStage(scene(curve({ y }))), /曲线|根号|分母|正切/);
  // No pole at the default. A growing interval crosses a removable hole.
  assert.throws(() => scanStage(scene(curve({ min: 0, max: "3+a", y: "a+(s-4.131)/(s-4.131)" }))), /分母/);
  assert.throws(() => scanStage(scene(curve({ max: "a-1" }))), /参数范围/);
});

test("bounds and local variable names use the restricted scalar grammar", () => {
  for (const invalid of [
    { param: "a" },
    { param: "height" },
    { param: "constructor" },
    { x: "s.x" },
    { param: "pi" },
    { x: "globalThis.alert(1)" },
    { y: undefined },
    { min: "s" },
    { min: 4 },
    { max: 1e12 },
    { x: 0, y: "a" },
    { at: "P" },
  ])
    assert.throws(() => stageCompiler(scene(curve(invalid))).frame(), undefined, JSON.stringify(invalid));
  assert.throws(() => stageCompiler(scene(null, { objects: Array.from({ length: 9 }, () => curve()) })), /8/);
  assert.throws(() => stageCompiler(scene(curve(), { readings: [{ key: "v", expr: "s" }] })), /未声明/);
});

test("both looks draw a solid path and place captions within the shared viewport", () => {
  const { input } = stageLab(scene());
  const shot = stageCompiler(input).frame();
  const view = camera(input.bounds, 800, 480);
  for (const look of ["classic", "mist"]) {
    const strokes = [];
    let segments, dash;
    const ctx = new Proxy(
      {
        canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
        measureText: (s) => ({ width: s.length * 13 }),
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
        beginPath() {
          segments = 0;
        },
        lineTo() {
          segments++;
        },
        setLineDash(value) {
          dash = value;
        },
        stroke() {
          strokes.push({ segments, dash });
        },
      },
      { get: (obj, k) => obj[k] ?? (() => {}) },
    );
    const labels = paintStage(ctx, view, shot, { input, paths: {}, measure: [], cache: new Map() });
    assert.ok(strokes.some((s) => s.segments === shot.objects[0].nodes.length - 1 && !s.dash.length));
    const b = labels.find((item) => item.s === "轮廓").box;
    assert.ok(b.x > 0 && b.y > 0 && b.x + b.w < view.width && b.y + b.h < view.height);
  }
});

test("moving horizontal baselines drive the scene and the camera without changing the curve", () => {
  const { input } = stageLab(scene(curve({ min: -1, max: 1, x: "-s", y: "s^2", baseY: "2*a" })));
  const { bounds, verification } = scanStage(input);
  assert.deepEqual(bounds, { left: -1, right: 1, bottom: -4, top: 4 });
  assert.ok(verification.rules.some((rule) => rule.includes("基线")));
  const model = stageCompiler(input),
    path = model.frame().objects[0].nodes;
  for (const [a, sides] of [
    [-2, [1]],
    [0, [1, 1]],
    [0.2, [1, -1, 1]],
    [2, [-1]],
  ]) {
    const shot = model.frame({ a });
    const o = shot.objects[0];
    assert.equal(o.baseY, 2 * a);
    assert.equal(o.nodes, path);
    assert.deepEqual(
      curveBands(o.nodes, o.baseY).map((b) => b.side),
      sides,
    );
    checkStageFrame(input, { a }, shot.measurements);
  }
});

test("crossing lobes use the actual stroke, including exact zeros and flat portions", () => {
  const nodes = [
    [0, 3],
    [1, -1],
    [2, 0],
    [3, 0],
    [4, 2],
    [5, 4],
  ].map(([x, y]) => ({ x, y }));
  const [positive, negative, last] = curveBands(nodes, 0);
  assert.deepEqual(positive.nodes.at(-1), { x: 0.75, y: 0 });
  assert.equal(positive.nodes.at(-1), negative.nodes[0]);
  assert.equal(negative.nodes[1], nodes[1]);
  assert.equal(negative.nodes.at(-1), nodes[2]);
  assert.deepEqual(last.nodes, nodes.slice(3));
  assert.deepEqual(curveBands(nodes.slice(2, 4), 0), []);
  const object = stageCompiler(scene(curve({ y: "1-s^2", baseY: 0 }))).frame().objects[0];
  const lobes = curveBands(object.nodes, object.baseY);
  assert.deepEqual(
    lobes.map((b) => b.side),
    [-1, 1, -1],
  );
  const integral = (ps) => ps.slice(1).reduce((v, p, i) => v + ((p.x - ps[i].x) * (p.y + ps[i].y)) / 2, 0);
  assert.ok(Math.abs(lobes.reduce((v, b) => v + integral(b.nodes), 0) - integral(object.nodes)) < 1e-10);
});

test("baseY requires a single-valued function, including at the ends of a sweep", () => {
  for (const x of [0, "s^2", "cos(s)", "(s+2.99999)^2", "s^3-0.0000001*s", "(s+4+a)^2"])
    assert.throws(() => scanStage(scene(curve({ x, baseY: 0 }))), /折返|单调/);
  assert.doesNotThrow(() => scanStage(scene(curve({ x: "s^3", baseY: 0 }))));
  assert.doesNotThrow(() => scanStage(scene(curve({ x: "s^2", y: "a+s" }))));
  assert.throws(() => stageCompiler(scene(curve({ baseY: "s" }))), /未声明/);
  assert.throws(() => scanStage(scene(curve({ baseY: "1/(a-0.11341)" }))), /分母/);
  assert.throws(() => scanStage(scene(curve({ baseY: 2e9 }))), /baseY/);
  assert.throws(
    () =>
      stageCompiler(
        scene(
          { type: "point", at: "P", baseY: 0 },
          {
            points: [{ id: "P", x: 0, y: "a" }],
          },
        ),
      ),
    /baseY/,
  );
});

test("canvas fills only the lobes up to the shared baseline before drawing a solid outline", () => {
  const input = scene(curve({ y: "a-s^2", baseY: 0 }));
  const shot = stageCompiler(input).frame();
  const view = camera(scanStage(input).bounds, 800, 480);
  const events = [];
  let path;
  const ctx = new Proxy(
    {
      measureText: (s) => ({ width: s.length * 13 }),
      beginPath() {
        path = [];
      },
      moveTo(x, y) {
        path.push({ x, y });
      },
      lineTo(x, y) {
        path.push({ x, y });
      },
      fill() {
        if (this.fillStyle.endsWith("32")) events.push({ path, type: "fill", color: this.fillStyle });
      },
      stroke() {
        if (this.lineWidth === 2.2) events.push({ path, type: "stroke" });
      },
    },
    { get: (obj, k) => obj[k] ?? (() => {}) },
  );
  paintStage(ctx, view, shot, { input, paths: {}, measure: [], cache: new Map() });
  assert.deepEqual(
    events.map((e) => e.type),
    ["fill", "fill", "fill", "stroke"],
  );
  assert.equal(events[0].color, events[2].color);
  assert.notEqual(events[0].color, events[1].color);
  const base = view.screen({ x: 0, y: 0 }).y;
  for (const event of events.slice(0, 3)) {
    assert.equal(event.path[0].y, base);
    assert.equal(event.path.at(-1).y, base);
  }
  assert.deepEqual(events.at(-1).path, shot.objects[0].nodes.map(view.screen));
});
