import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { authoredShapes } from "./stage-shapes.mjs";

const scene = (halfplanes, overrides = {}) => ({
  title: "线性约束的交集",
  unit: "cm",
  controls: [{ key: "t", min: -1, max: 7, value: 2, step: 0.1, label: "截距" }],
  objects: [
    {
      type: "clip",
      x: 0,
      y: 0,
      w: 4,
      h: 2,
      halfplanes,
      shape: "P",
      label: "交集",
      readout: "S",
      fill: 0.22,
      ...overrides,
    },
  ],
  readings: [{ key: "S", label: "面积", unit: "cm²", region: "P" }],
});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " != " + expected);

test("斜线扫过矩形，交集为空、点、三至五边形或全域，测量和外框随重放一致", () => {
  const raw = scene([[1, 1, "t"]]);
  const { input, verification } = stageLab(raw);
  assert.ok(verification.rules.some((s) => s.includes("半平面")));
  const model = stageCompiler(JSON.parse(JSON.stringify(input)));
  for (const [t, count, area] of [
    [-1, 0, 0],
    [0, 1, 0],
    [1, 3, 0.5],
    [2, 3, 2],
    [3, 4, 4],
    [4, 4, 6],
    [5, 5, 7.5],
    [6, 4, 8],
    [7, 4, 8],
  ]) {
    const frame = model.frame({ t });
    near(frame.measurements.S, area);
    assert.equal(frame.objects.find((o) => o.index === 0)?.nodes.length ?? 0, count);
    assert.equal(frame.objects.find((o) => o.index === 1).nodes.length, 4);
    checkStageFrame(input, { t }, frame.measurements);
  }
  const restored = authoredShapes(input);
  assert.equal(restored.objects.length, 1);
  assert.equal(restored.points.length, 0);
  assert.equal(stageLab(restored).input.objects.length, 2);
  assert.equal(composeStage(raw).error, undefined);
});

test("水平、竖直、同向重合、反向重合及相离的半平面使用相同裁剪规则", () => {
  for (const [planes, area] of [
    [
      [
        [1, 0, "t"],
        [2, 0, "2*t"],
      ],
      (t) => 2 * Math.max(0, Math.min(4, t)),
    ],
    [[[0, -1, "-t"]], (t) => 4 * Math.max(0, Math.min(2, 2 - t))],
    [
      [
        [1, 0, "t"],
        [-1, 0, -1],
      ],
      (t) => 2 * Math.max(0, Math.min(4, t) - 1),
    ],
    [
      [
        [1e-10, 0, "1e-10*t"],
        [0, 1, 1],
      ],
      (t) => Math.max(0, Math.min(4, t)),
    ],
  ]) {
    const model = stageCompiler(stageLab(scene(planes)).input);
    for (const t of [-1, 0, 0.25, 1, 1.499, 2, 3, 4, 6]) near(model.frame({ t }).measurements.S, area(t));
  }
  const model = stageCompiler(
    stageLab(
      scene([
        [1, 0, "t"],
        [-1, 0, "-t"],
      ]),
    ).input,
  );
  for (const t of [0, 1, 2, 4]) {
    const frame = model.frame({ t });
    assert.equal(frame.measurements.S, 0);
    assert.equal(frame.objects[0].type, "line");
    assert.ok(frame.objects[0].nodes.every((p) => p.x === t));
  }
});

test("过中心的任意法线恰将矩形面积平分，旋转过水平或垂直时没有斜率奇点", () => {
  const { input } = stageLab(scene([["cos(t)", "sin(t)", "2*cos(t)+sin(t)"]]));
  const model = stageCompiler(input);
  for (const t of [0, 0.6, Math.PI / 2, Math.PI, 1.5 * Math.PI, Math.PI * 2]) {
    near(model.frame({ t }).measurements.S, 4);
    checkStageFrame(input, { t }, { S: 4 });
  }
});

test("多个裁剪共用外框，交集与区域面积在空集时为零", () => {
  const raw = scene([[1, 0, "t"]]);
  raw.objects.push({ ...raw.objects[0], shape: "Q", readout: "T", halfplanes: [[0, 1, 1]] });
  raw.readings.push({ key: "T", region: "Q" }, { key: "U", overlap: ["P", "Q"] });
  const { input } = stageLab(raw);
  assert.equal(input.objects.length, 3);
  const model = stageCompiler(input);
  for (const t of [-1, 0, 1, 2, 3, 4, 7]) {
    const { S, T, U } = model.frame({ t }).measurements;
    near(S, 2 * U);
    near(T, 4);
    near(U, Math.max(0, Math.min(4, t)));
  }
});

test("拒绝非法法线、系数、宽高和错误测量，覆盖非初值和空集", () => {
  for (const planes of [
    [],
    [[1, 2]],
    [[1, 2, 3, 4]],
    Array(9).fill([1, 0, "t"]),
    [[0, 0, "t"]],
    [["t", 0, 1]],
  ])
    assert.throws(() => stageLab(scene(planes)), /裁剪|法向量/);
  for (const props of [{ w: 0 }, { h: -1 }, { h: "t" }, { angle: 0.2 }, { show: "1" }])
    assert.throws(() => stageLab(scene([[1, 0, "t"]], props)));
  const forged = scene([[1, 0, "t"]]);
  forged.readings = [{ key: "S", label: "面积", unit: "cm²", expr: "select(t<0,1,min(t,4)*2)" }];
  assert.throws(() => stageLab(forged), /空集面积/);
});

test("点对定义的半平面穿过窗口角点，竖直时无斜率奇点，编辑保留原始几何关系",()=>{
  const args=scene([{nearer:["A","B"]}]);
  args.points=[{id:"A",x:0,y:0},{id:"B",x:"t",y:2}];
  const {input}=stageLab(args);
  const model=stageCompiler(input);
  assert.deepEqual(authoredShapes(input).objects[0].halfplanes,[{nearer:["A","B"]}]);
  // Area is the integral of clamp(1+t²/4−tx/2,0,2) dx over [0,4].
  for(let t=-1;t<=7;t+=.125){
    const {measurements}=model.frame({t});
    const n=1024;
    let sum=0;
    for(let i=0;i<n;i++)sum+=Math.min(2,Math.max(0,1+t*t/4-t*(i+.5)*2/n))*4/n;
    assert.ok(Math.abs(sum-measurements.S)<.00003);
  }
});

test("有向边与等距分区可组合，顺序反转得到互补区域",()=>{
  const areas=[];
  for(const pair of [["A","B"],["B","A"]]){
    const args=scene([{leftOf:pair},{nearer:["A","C"]}]);
    args.points=[{id:"A",x:0,y:0},{id:"B",x:4,y:"t"},{id:"C",x:4,y:0}];
    const {input}=stageLab(args);
    areas.push(stageCompiler(input).frame({t:2}).measurements.S);
  }
  near(areas[0],3);near(areas[1],1);
  for(const v of [{nearer:["X","X"]},{nearer:["A","bad()"]},{unknown:true}])
    assert.throws(()=>stageLab(scene([v])),/半平面/);
});
