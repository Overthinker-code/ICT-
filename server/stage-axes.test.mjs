import test from "node:test";
import assert from "node:assert/strict";
import { stageAxes, chartView, chartPoints, chartStatus } from "../labs/stage-axes.mjs";
import { stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { camera, invertPath } from "../labs/stage-layout.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { paintStage } from "../labs/stage-painter.mjs";

const source = {
  title: "随时间变化的负荷",
  controls: [{ key: "wH", min: 100, max: 900, value: 520, step: 10, unit: "kW", label: "峰值负荷" }],
  values: [
    { key: "tG", expr: 1 },
    { key: "tH", expr: 2 },
    { key: "tJ", expr: 5 },
    { key: "wG", expr: 80 },
    { key: "wJ", expr: 120 },
  ],
  points: [
    { id: "G", x: "tG", y: "wG" },
    { id: "H", x: "tH", y: "wH" },
    { id: "J", x: "tJ", y: "wJ" },
  ],
  objects: [
    { type: "line", from: "G", to: "H" },
    { type: "line", from: "H", to: "J", dashed: true },
    { type: "point", at: "H", label: "峰值" },
  ],
  readings: [{ key: "delta", expr: "wH-wJ", unit: "kW", label: "负荷变化" }],
};
const labels = { x: { label: "时间", unit: "h" }, y: { label: "功率", unit: "kW" } };

test("独立量纲来自轴声明或原始量符号，未知单位不补猜，像素反变换保持数值", () => {
  const { input } = stageLab(source);
  assert.deepEqual(stageAxes(input), { x: { label: "t", unit: "" }, y: { label: "w", unit: "kW" } });
  const explicit = stageLab({ ...source, axes: labels }).input;
  const axes = stageAxes(explicit);
  assert.deepEqual(axes, labels);
  const points = chartPoints(explicit);
  assert.equal(points[1].drag, "wH");
  assert.equal(explicit.points[1].drag, undefined);
  const model = stageCompiler(explicit);
  for (const [w, h] of [
    [560, 340],
    [960, 480],
    [1220, 660],
  ]) {
    const view = chartView(input.bounds, w, h, axes);
    const A = view.screen({ x: 1, y: 80 }),
      B = view.screen({ x: 5, y: 900 });
    assert.ok(B.x - A.x > w * 0.5);
    assert.ok(A.y - B.y > h * 0.5);
    for (const wH of [100, 260, 520, 900]) {
      const frame = model.frame({ wH });
      const at = view.world(view.screen(frame.points.H));
      assert.ok(Math.abs(at.x - 2) < 1e-9);
      assert.ok(Math.abs(at.y - wH) < 1e-9);
      const t = invertPath(model, { wH: 200 }, points[1], at, view.scale, view.scaleY);
      assert.ok(Math.abs(t - wH) < 0.01);
      assert.ok(chartStatus(axes, frame, [points[1]], "H").includes(wH + " kW"));
    }
  }
});

test("狭长的机构和空间几何不会因数值范围悬殊而拉伸", () => {
  const { input } = stageLab(source);
  const geometry = { ...input, unit: "m" };
  assert.equal(stageAxes(geometry), undefined);
  assert.equal(
    stageAxes({ ...input, axes: { x: { label: "长", unit: "mm" }, y: { label: "宽", unit: "m" } } }),
    undefined,
  );
  assert.equal(stageAxes({ ...input, controls: [] }), undefined);
  const withAxes = { ...input, axes: labels };
  for (const type of ["circle", "spring", "rod", "wheel", "ball", "gear", "track", "dimension"])
    assert.equal(stageAxes({ ...withAxes, objects: [...input.objects, { type }] }), undefined);
  assert.equal(stageAxes({ ...withAxes, readings: [{ distance: ["G", "J"] }] }), undefined);
  assert.equal(stageAxes({ ...withAxes, points: [{ id: "Q", foot: ["G", "H", "J"] }] }), undefined);
  const view = camera(input.bounds, 850, 460);
  const O = view.screen({ x: 0, y: 0 }),
    P = view.screen({ x: 2, y: 2 });
  assert.ok(Math.abs(P.x - O.x + P.y - O.y) < 1e-10);
});

test("关系图虚线在两种外观均可绘制，修改控件保留轴名称和线型", () => {
  const lab = stageLab({ ...source, axes: labels });
  const { input } = lab;
  const result = reviseStage(
    { ...lab, version: "v", state: { wH: 500 } },
    { version: "v", controls: [{ key: "wH", value: 610 }] },
  );
  assert.equal(result.error, undefined);
  assert.deepEqual(result.verified.stage.axes, labels);
  assert.equal(result.verified.stage.objects[1].dashed, true);
  const model = stageCompiler(input);
  const shot = model.frame({ wH: 580 });
  const view = chartView(input.bounds, 802, 389, stageAxes(input));
  for (const look of ["classic", "mist"]) {
    const dashes = [],
      labelsDrawn = [];
    const ctx = new Proxy(
      {
        canvas: { ownerDocument: { documentElement: { dataset: { look } } } },
        createLinearGradient: () => ({ addColorStop() {} }),
        measureText: (s) => ({ width: String(s).length * 11 }),
        fillText: (s) => labelsDrawn.push(s),
        setLineDash: (row) => dashes.push(row),
      },
      { get: (o, k) => o[k] ?? (() => {}) },
    );
    paintStage(ctx, view, shot, { input, measure: [], cache: new Map() });
    assert.ok(dashes.some((row) => row.join() === "7,5"));
    assert.ok(labelsDrawn.includes("时间 / h"));
    assert.ok(labelsDrawn.includes("功率 / kW"));
  }
});

test("只声明独立轴即可支持数值坐标、极小或极大跨度，原有测量精度不变", () => {
  const axes = { x: { label: "电压", unit: "V" }, y: { label: "响应电流", unit: "A" } };
  const box = { left: -2e6, right: 5e6, bottom: -4e-7, top: 5e-6 };
  const view = chartView(box, 920, 400, axes);
  assert.ok(view.chart.x.ticks.length > 2 && view.chart.y.ticks.length > 2);
  const value = { x: 8.12345e5, y: 4.321e-6 };
  const result = view.world(view.screen(value));
  assert.ok(Math.abs(result.y - value.y) < 1e-17);
  assert.ok(Math.abs(result.x - value.x) < 1e-8);
});

test("无单位曲边图启用数值轴，显式轴优先，不改变同形物理装置的比例", () => {
  const raw = {
    title: "两条函数曲线围成的面积",
    controls: [{ key: "a", label: "参数", min: 0.5, max: 2, value: 1, step: 0.1 }],
    points: [
      { id: "L", x: "-a", y: "a^2" },
      { id: "R", x: "a", y: "a^2" },
    ],
    objects: [
      { type: "curve", param: "s", min: -2, max: 2, x: "s", y: "s^2" },
      { type: "curve", param: "u", min: -2, max: 2, x: "u", y: "2*a^2-u^2" },
      { type: "area", vertices: ["L", "R"], boundaries: [0, 1] },
    ],
    readings: [{ key: "A", label: "面积", expr: "8*a^3/3" }],
  };
  const { input } = stageLab(raw);
  const xy = { x: { label: "x", unit: "" }, y: { label: "y", unit: "" } };
  assert.deepEqual(stageAxes(input), xy);
  assert.deepEqual(stageAxes({ ...input, axes: labels }), labels);
  const [f, g, region] = input.objects;
  const segment = { type: "line", from: "L", to: "R" };
  assert.deepEqual(stageAxes({ ...input, objects: [f, segment, region] }), xy);
  for (const change of [
    { unit: "m" },
    { controls: [{ ...input.controls[0], unit: "cm" }] },
    { readings: [{ ...input.readings[0], unit: "mm²" }] },
    { objects: [f, { ...segment, role: "rod" }, region] },
    { objects: [f, g] },
    { objects: [f, { ...g, x: "cos(u)" }, region] },
    { objects: [f, g, { ...region, boundaries: [0, 2] }] },
    { objects: [f, g, { ...region, boundaries: undefined }] },
    { objects: [segment, segment, region] },
  ])
    assert.equal(stageAxes({ ...input, ...change }), undefined);
});

test("同单位坐标轴在宽屏与竖屏下不改变矢量夹角",()=>{
  const axes={x:{label:"水平分量",unit:"N"},y:{label:"竖直分量",unit:"N"}};
  for(const [w,h] of [[900,350],[470,630]]){
    const camera=chartView({left:-1,right:3,bottom:-9,top:4},w,h,axes);
    const a=camera.screen({x:0,y:0}),b=camera.screen({x:2,y:2});
    assert.ok(Math.abs((b.x-a.x)-(a.y-b.y))<1e-9);
    assert.ok(Math.abs(camera.world(b).x-2)<1e-9);
  }
});

test("细长动态剖面有固定纵向放大和等比对照，坐标与读数不变", () => {
  const curve = { type: "curve", param: "u", x: "u", min: -10, max: 10 };
  const { input } = stageLab({
    title: "比较两条动态剖面", unit: "m", driver: "t",
    controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: 3, value: 1, step: 0.01 }],
    points: [{ id: "P", x: "t", y: 0.015 }],
    objects: [
      { ...curve, y: "0.015*max(0,1-abs(u-t))" },
      { ...curve, y: "-0.01*max(0,1-abs(u+t))" },
      { type: "point", at: "P" },
    ],
    readings: [{ key: "height", expr: "P_y*1000", unit: "mm" }],
  });
  const axes = stageAxes(input);
  assert.equal(axes.magnified, true);
  assert.equal(axes.y.display, "cm");
  const view = chartView(input.bounds, 660, 330, axes);
  const metric = chartView(input.bounds, 660, 330, { ...axes, magnified: false });
  assert.ok(view.scaleY > view.scale * 100);
  assert.equal(metric.scaleY, metric.scale);
  const model = stageCompiler(input);
  for (let k = 0; k <= 300; k++) {
    const { objects, measurements } = model.frame({ t: k / 100 });
    assert.equal(measurements.height, 15);
    const p = objects[0].nodes.reduce((a, b) => a.y > b.y ? a : b);
    assert.ok(Math.abs(p.y - 0.015) * view.scaleY < 0.25);
    for (const camera of [view, metric]) {
      const q = camera.world(camera.screen(p));
      assert.ok(Math.hypot(q.x-p.x, q.y-p.y) < 1e-11);
    }
  }
  const withObject = o => ({ ...input, objects: input.objects.concat(o) });
  for (const other of [
    withObject({ type: "arrow" }),
    withObject({ type: "line", from: "P", to: "Z" }),
    withObject({ ...curve, x: "u+1", y: "u" }),
    { ...input, objects: input.objects.slice(0, 1) },
    { ...input, controls: [{ unit: "m" }] },
    { ...input, readings: [{ unit: "m", distance: ["P","Q"] }] },
    { ...input, bounds: { ...input.bounds, top: 1 } },
  ]) assert.equal(stageAxes(other), undefined);
});
