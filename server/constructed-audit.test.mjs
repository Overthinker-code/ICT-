import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { preparePlot, auditPlot } from "./constructed-audit.mjs";
import {
  openBoxNet,
  rotatingVessel,
  vesselPlot,
  fibreLesson,
  enclosurePlot,
  crossedBars,
} from "./plot-physics.mjs";
import { verifyToolExperiment } from "./experiment-verification.mjs";
import { currentObservation } from "./lab-replay.mjs";
import { predictChange } from "./counterfactual.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { diagramCandidate } from "./concept-lab.mjs";
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + " != " + y);
function build(raw) {
  const scene = preparePlot(raw);
  const { type, parameters, inputs } = scene;
  const solved = evaluateDomain(type, parameters, inputs);
  const check = verifyToolExperiment("math", { scene, ...solved });
  const item = {
    server: "math",
    scene: JSON.stringify(scene),
    defaults: JSON.stringify(parameters),
    parameter_keys: JSON.stringify(Object.keys(parameters)),
    measurements: JSON.stringify(solved.measurements),
  };
  return { scene, check, item, ...solved };
}
const plot = (inputs, parameters = { u: 1 }) => ({
  type: "constructed_plot",
  parameters,
  inputs: { controls: { u: { min: 0, max: 2 } }, ...inputs },
});
test("曲线参数、固定常量、读数依赖和坐标轴重名可消解，原始请求不变", () => {
  const raw = plot(
    {
      controls: { x: { min: "0", max: "sqrt(4)" } },
      points: [{ label: "P", x: "x", y: "area" }],
      readings: [
        { key: "base", expression: "x*L", label: "宽" },
        { key: "area", expression: "base*2", label: "面积" },
      ],
    },
    { x: 1, L: 3 },
  );
  const { scene, check, measurements } = build(raw);
  assert.deepEqual(scene.parameters, { ctrlX: 1 });
  assert.equal(scene.inputs.points[0].dragX, "ctrlX");
  assert.ok(check.ok);
  assert.equal(measurements.area, 6);
  assert.equal(raw.inputs.points[0].x, "x");
  assert.throws(() => preparePlot(plot({ readings: [{ key: "r", expression: "r+1" }] })), /循环/);
});
test("抽样拒绝滑块空转、非默认点的奇异读数与双参数组合越界", () => {
  const point = { label: "P", x: "u", y: 0 };
  assert.match(build(plot({ points: [{ ...point, x: 0 }] })).check.issues[0].message, /不影响/);
  const pole = (expression) => ({ label: "商", key: "ratio", expression });
  assert.equal(build(plot({ points: [point], readings: [pole("1/(u-1.5)")] })).check.ok, false);
  const pair = plot(
    {
      controls: { u: { min: 0, max: 2 }, v: { min: 0, max: 2 } },
      points: [point],
      readings: [pole("1/(u+v)")],
    },
    { u: 1, v: 1 },
  );
  assert.equal(build(pair).check.ok, false);
});
test("折叠成单点的参数曲线按自变量重建，显式竖线不被改坏", () => {
  const { scene, check } = build(
    plot({
      curves: [
        { x: "u", y: "u^2", min: 0, max: 2 },
        { x: "u", y: "t" },
      ],
    }),
  );
  assert.deepEqual(
    scene.inputs.curves.map((c) => [c.x, c.y]),
    [
      ["t", "t^2"],
      ["u", "t"],
    ],
  );
  assert.ok(check.ok);
});
test("实测错例：梯脚不是中点横坐标，轨迹逐点跟随中点，重复连线归一", () => {
  const inputs = {
    controls: { u: { min: 0, max: 10 } },
    window: [-1, 11, -1, 11],
    points: [
      { label: "梯脚", x: "u", y: 0 },
      { label: "梯顶", x: 0, y: "sqrt(100-u*u)" },
      { label: "中点", x: "u/2", y: "sqrt(100-u*u)/2" },
    ],
    segments: [
      ["梯脚", "梯顶"],
      ["梯顶", "梯脚"],
    ],
    curves: [{ label: "梯子中点轨迹", x: "t", y: "sqrt(100-t*t)/2", min: 0, max: 10 }],
  };
  const { scene, check } = build(plot(inputs, { u: 3 }));
  assert.ok(check.ok);
  assert.ok(check.rules.includes("线段中点"));
  const c = scene.inputs.curves[0];
  const compile = scalarCompiler(inputs.controls);
  for (let t = 0; t <= 10; t += 0.25)
    close(Math.hypot(compile(c.x, true)({}, t), compile(c.y, true)({}, t)), 5);
  c.x = "t";
  assert.throws(() => auditPlot({ u: 3 }, {}, scene.inputs, true), /轨迹/);
  inputs.points[2].x = "u";
  assert.equal(build(plot(inputs, { u: 3 })).check.ok, false);
});
test("独立从图形计算距离和轮廓面积，不能只依赖模型给的公式", () => {
  const raw = plot({
    title: "矩形",
    points: [
      { label: "A", x: 0, y: 0 },
      { label: "B", x: "u", y: 0 },
      { label: "C", x: "u", y: 2 },
      { label: "D", x: 0, y: 2 },
    ],
    segments: [
      ["A", "B"],
      ["D", "C"],
      ["A", "D"],
      ["B", "C"],
    ],
    readings: [
      { key: "area", label: "面积", expression: "2*u" },
      { key: "edge", label: "|AB|", expression: "u" },
    ],
  });
  assert.ok(build(raw).check.ok);
  raw.inputs.readings[1].expression = "2*u";
  assert.equal(build(raw).check.ok, false);
  raw.inputs.readings[1].expression = "u";
  raw.inputs.readings[0].expression = "u+1";
  assert.equal(build(raw).check.ok, false);
});
test("旋转液面覆盖临界点，复核等面积环带水量、对称与读数", () => {
  const q = "透明圆柱杯内半径 5 cm，杯高16 cm，水深10 cm。绕竖直中心轴转动，何时溢出？g取9.8。";
  const spec = rotatingVessel(q);
  assert.equal(rotatingVessel(q.replace("深10", "深4")), undefined);
  const raw = vesselPlot(spec);
  const { scene, check, item } = build(raw);
  assert.ok(check.ok);
  const omega = scene.inputs.controls.omega.max;
  const { measurements: m } = currentObservation(item, { values: { omega }, measurements: { edge: 999 } });
  close(m.center, 0.04);
  close(m.edge, 0.16);
  close(m.clearance, 0);
  assert.throws(() => currentObservation(item, { values: { omega: omega + 1 } }));
  raw.inputs.curves[0].y += "+0.01";
  assert.equal(build(raw).check.ok, false);
});
test("光纤折射临界、预测与端面角改动后的读数来自服务端", () => {
  const q = "光纤芯1.48，包层1.46，空气中最大入射角？";
  const { scene, item, check } = build(fibreLesson(q).args);
  assert.ok(check.ok);
  assert.equal(fibreLesson(q + "改成渐变光纤"), undefined);
  const state = (theta) => currentObservation(item, { values: { theta }, measurements: { incidence: 999 } });
  const before = state(10),
    after = state(20);
  close(after.measurements.acceptance, 14.03337841);
  assert.ok(before.measurements.incidence > before.measurements.critical);
  assert.ok(after.measurements.incidence < after.measurements.critical);
  assert.match(
    predictChange(item, scene.type, before.values, scene.inputs, before).public.prompt,
    /侧壁入射角/,
  );
});
test("等分围栏由总长和道数决定，拖到极值可见完整矩形", () => {
  const q = "用84米篱笆靠墙围矩形，两条和墙垂直的隔栏把它等分成三块，墙那边不用围，如何使面积最大？";
  assert.equal(enclosurePlot(q.replace("三块", "四块")), undefined);
  const { item, check } = build(enclosurePlot(q));
  assert.ok(check.ok);
  const m = currentObservation(item, { values: { depth: 10.5 } }).measurements;
  close(m.area, 441);
  close(m.perimeter, 84);
});
test("实体可调需求避开静态步骤图，交叉连杆用整杆而非半杆", () => {
  const q =
    "两根等长2米的杆在中点铰接成X型，台面水平，底端间距从0.4到1.9米调节，画图给高度读数，间距1.2米时多高？";
  assert.equal(presentationMode(q), "canvas");
  assert.equal(diagramCandidate(q, "canvas"), false);
  assert.equal(presentationMode(q + "不用画图"), "text");
  const raw = crossedBars(q),
    { measurements, check } = build(raw);
  assert.ok(check.ok);
  close(measurements.height, 1.6);
  close(measurements.pivot, 0.8);
  raw.inputs.readings[0].expression = "sqrt(1-d*d/4)";
  assert.equal(build(raw).check.ok, false);
});

test("三角形与外框共顶点时按指定点复算面积，两段等长取决于图上坐标", () => {
  const raw = plot({
    title: "三角形 DPQ",
    points: [
      { label: "A", x: 0, y: 0 },
      { label: "B", x: 8, y: 0 },
      { label: "D", x: 0, y: 8 },
      { label: "P", x: "u", y: 0 },
      { label: "Q", x: 8, y: "u" },
    ],
    segments: [
      ["P", "Q"],
      ["Q", "D"],
      ["D", "P"],
      ["A", "B"],
      ["A", "D"],
    ],
    readings: [
      { key: "len", label: "AP = BQ", expression: "u" },
      { key: "S", label: "三角形 DPQ 面积", expression: "(u*u-8*u+64)/2" },
    ],
  });
  const { check } = build(raw);
  assert.ok(check.ok);
  assert.ok(check.rules.includes("指定三角形面积"));
  raw.inputs.readings[1].expression = "32";
  assert.equal(build(raw).check.ok, false);
});
test("同单位的两项读数相加应等于对应总量，不能由界面伪造", () => {
  const raw = plot({
    points: [{ label: "P", x: "u", y: 0 }],
    readings: [
      { label: "去程时间（小时）", key: "a", expression: "u" },
      { label: "回程时间（小时）", key: "b", expression: "2-u" },
      { label: "往返总时间（小时）", key: "s", expression: 2 },
    ],
  });
  assert.ok(build(raw).check.rules.includes("分量之和"));
  raw.inputs.readings[2].expression = 3;
  assert.equal(build(raw).check.ok, false);
});

test("面积驻点取自实际多项式，文字结论不能把 24 误报成 16", async () => {
  const { areaCheckFor, checkedAreaText } = await import("./constructed-audit.mjs");
  for (const length of [8, 12, 16]) {
    const raw = plot({
      controls: { u: { min: 0, max: length } },
      points: [
        { label: "P", x: "u", y: 0 },
        { label: "D", x: 0, y: length },
        { label: "Q", x: length, y: "u" },
      ],
      readings: [
        {
          key: "A",
          label: "三角形 DPQ 面积",
          expression: "0.5*(u^2-" + length + "*u+" + length * length + ")",
        },
      ],
    });
    const { check } = build(raw);
    assert.ok(check.ok);
    const obs = [{ has_view: true, verified: { verification: check } }];
    const proof = areaCheckFor("面积最小值是多少", obs);
    assert.equal(proof.optimum.value, (3 * length * length) / 8);
    assert.equal(proof.optimum.x, length / 2);
    assert.match(checkedAreaText("最小面积为 16。", proof), new RegExp(String(proof.optimum.value)));
    assert.match(checkedAreaText("$$S_{\\min}=16$$\n", proof), new RegExp(String(proof.optimum.value)));
    assert.equal(checkedAreaText("最小面积为 16√2。", proof), "最小面积为 16√2。");
    assert.equal(areaCheckFor("只给一个提示", obs), undefined);
    raw.inputs.readings[0].expression = "0.5*(" + length * length + "-u*u)";
    assert.equal(build(raw).check.ok, false);
  }
});

test("一端固定时可直接拖动滑块，等长杆的全行程满足铰点约束", () => {
  const s = crossedBars("剪式升降台，两根等长 1.2 m 的杆在中点铰接，一端固定在底座，另一端沿底座水平滑动。");
  const { scene, check, item } = build(s);
  assert.ok(check.ok);
  assert.equal(scene.inputs.points[0].x, 0);
  assert.equal(scene.inputs.points[1].dragX, "d");
  close(currentObservation(item, { values: { d: 1.2 } }).measurements.height, 0);
  close(currentObservation(item, { values: { d: 0 } }).measurements.height, 1.2);
});

test("动态反馈带入边界数据，铰点的竖直投影不可当成半杆长", async () => {
  const { checkedLinkageText } = await import("./constructed-audit.mjs");
  const s = crossedBars("两根等长1.2米的杆在中点铰接成X型，一端固定在底座，另一端沿底座水平滑动。");
  const { check } = build(s);
  const end = check.sweep.checkpoints.find((v) => v.at === 1.2);
  assert.deepEqual(end.values, [0, 0, 1.2]);
  const result = checkedLinkageText("H = h + \\frac{L}{2}，台面比铰点再高半根杆。", check.linkage);
  assert.match(result, /降至 0 m/);
  assert.match(result, /1\.03923/);
  assert.equal(
    checkedLinkageText("半杆的长度为 L/2，铰点高度是 H/2。", check.linkage),
    "半杆的长度为 L/2，铰点高度是 H/2。",
  );
});

test("两点间距由位置复算，原式在起点正确仍需检查其余时刻", () => {
  const raw = plot(
    {
      title: "两船的位置",
      controls: { u: { label: "时间（小时）", min: 0, max: 4 } },
      points: [
        { label: "甲", x: "-12+4*u", y: 0 },
        { label: "乙", x: 0, y: "-6+3*u" },
      ],
      segments: [{ from: "甲", to: "乙" }],
      readings: [{ key: "dist", label: "两船距离（海里）", expression: "sqrt((12-4*u)^2+(6+3*u)^2)" }],
    },
    { u: 0 },
  );
  assert.throws(() => auditPlot({ u: 0 }, { dist: Math.sqrt(180) }, raw.inputs, true), /两点间距/);
  const { check, scene, item } = build(raw);
  assert.ok(check.ok);
  close(check.metricExtrema.minimum.x, 2.64);
  close(check.metricExtrema.minimum.value, 2.4);
  close(evaluateDomain(scene.type, { u: 4 }, scene.inputs).measurements.dist, Math.sqrt(52));
  const reading = currentObservation(item, { values: { u: 0 }, measurements: { dist: 999 } });
  close(reading.measurements.dist, Math.sqrt(180));
  assert.match(
    predictChange(item, scene.type, reading.values, scene.inputs, reading).public.prompt,
    /两船距离/,
  );
  raw.inputs.readings[0].label = "距离平方";
  assert.equal(preparePlot(raw).inputs.readings[0].expression, raw.inputs.readings[0].expression);
});
test("纸盒展开图的剪角、折线与三次体积公式一致，检查退化位置和换参", () => {
  for (const [l, w, x, v] of [
    [30, 18, 8 - Math.sqrt(19), 886.552639418182],
    [24, 15, 3, 486],
  ]) {
    const q = "长" + l + "厘米、宽" + w + "厘米的纸板在四角剪去一样的正方形制成无盖盒，求最大体积。";
    const { check, scene, item } = build(openBoxNet(q));
    assert.ok(check.ok);
    close(check.metricExtrema.maximum.x, x);
    close(check.metricExtrema.maximum.value, v);
    const reading = currentObservation(item, { values: { cut: 2 } });
    assert.match(
      predictChange(item, scene.type, reading.values, scene.inputs, reading).public.prompt,
      /体积/,
    );
    for (const cut of [0, w / 2])
      close(evaluateDomain(scene.type, { cut }, scene.inputs).measurements.volume, 0);
    scene.inputs.points[3].x = l + 1;
    assert.equal(build(scene).check.ok, false);
    assert.equal(openBoxNet(q + "考虑纸板厚度"), undefined);
  }
});
test("动点图中仅有数值变化需要重建，静态参考图仍可单独读数", () => {
  const raw = plot({
    title: "滑动的两点",
    points: [
      { label: "P", x: 0, y: 0 },
      { label: "Q", x: 1, y: 1 },
    ],
    segments: [{ from: "P", to: "Q" }],
    readings: [{ key: "mass", label: "质量", expression: "u" }],
  });
  assert.equal(build(raw).check.ok, false);
  raw.inputs.title = "固定位置";
  assert.ok(build(raw).check.ok);
});
