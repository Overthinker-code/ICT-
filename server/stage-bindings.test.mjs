import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { preparePlot } from "./constructed-audit.mjs";
import { verifyExperiment, verifyToolExperiment } from "./experiment-verification.mjs";
import { auditStage, checkStageFrame } from "./stage-audit.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";

function plate() {
  return {
    title: "矩形薄片",
    unit: "cm",
    driver: "w",
    controls: [{ key: "w", label: "板宽", min: 2, max: 10, value: 6, unit: "cm" }],
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "A", x: "w", y: 0 },
      { id: "B", x: "w", y: 4 },
      { id: "D", x: 0, y: 4 },
      { id: "middle", between: ["O", "B"] },
    ],
    objects: [
      { type: "area", points: ["O", "A", "B", "D"] },
      { type: "point", at: "middle", label: "质心 G", readout: "@xy" },
    ],
    readings: [
      { key: "xG", label: "重心横坐标", expr: "w/2", unit: "cm" },
      { key: "yG", label: "G 的纵坐标", expr: 2, unit: "cm" },
    ],
  };
}
function reject(scene, reason) {
  const result = composeStage(scene);
  assert.equal(result.status, "needs_clarification", result.summary);
  assert.equal(result.repairCanvas, true);
  assert.equal(result.html, undefined);
  assert.match(result.summary, reason);
}

test("同一质心的横纵坐标必须与画面一致，默认值碰巧相同不够", () => {
  const s = plate(), lab = stageLab(s);
  assert.ok(lab.verification.rules.some(x => x.includes("点坐标")));
  s.points[4] = { id: "middle", x: 3, y: 2 };
  const compiler = stageCompiler(s);
  assert.equal(compiler.frame().measurements.xG, 3);
  reject(s, /middle_x/);
  const report = auditStage(s);
  assert.equal(report.ok, false);
  assert.equal(report.issues[0].code, "reading-binding");
  assert.match(report.issues[0].message, /w=/);
  // These two scalar readings are what the original formula produced.
  // Even a replay with the exact same formulas has to check the visible dot.
  assert.throws(() => checkStageFrame(s, { w: 8 }, { xG: 4, yG: 2 }), /middle_x/);
  const valid = checkStageFrame(s, { w: 6 }, { xG: 3, yG: 2 });
  assert.ok(valid.rules.some(x => x.includes("点坐标")));
});

test("换标记、换读数、改旧场景走同一复核，失配时保留原始点", () => {
  for (const [mark, label] of [
    ["G（重心）", "质心 y 坐标"],
    ["质心（CM）", "y_CM"],
    ["G（质心）", "重心 G 的纵坐标（cm）"],
    ["质心 G", "重心纵坐标 y_G"],
    ["重心（x，y）", "质心 ȳ"],
    ["质心", "重心的纵坐标"],
    ["点 P", "P 的纵坐标"],
    ["P", "yP"],
    ["Q (3,2)", "y(Q)"],
    ["小车", "小车纵坐标 y"],
    ["G：重心", "质心 y"],
    ["G点（质心）", "G 的纵坐标"],
  ]) {
    const s = plate();
    s.objects[1].label = mark;
    s.readings[1] = { key: "readY", label, expr: "w/3", unit: "cm" };
    reject(s, /middle_y/);
  }
  const prior = { ...stageLab(plate()), version: "one", state: { w: 8 } };
  const before = structuredClone(prior.input.points);
  const revision = reviseStage(prior, {
    version: prior.version,
    readings: [{ key: "xG", expr: 3 }],
  });
  assert.equal(revision.error, true);
  assert.match(revision.summary, /middle_x/);
  assert.deepEqual(prior.input.points, before);
});

test("参考位置、偏移、换算单位和多义标记不作绝对坐标断言", () => {
  for (const [label, unit, expr] of [
    ["初始重心横坐标", "cm", 3],
    ["重心横坐标变化量", "cm", "w/2-3"],
    ["相对 A 的重心横坐标", "cm", "-w/2"],
    ["重心横坐标", "m", "w/200"],
    ["重心横向速度", "cm/s", 0],
    ["G 的横坐标", "px", "100+w*10"],
  ]) {
    const s = plate();
    s.readings[0] = { key: "reference", label, unit, expr };
    stageLab(s);
  }
  const s = plate();
  s.objects.push({ type: "point", at: "O", label: "重心 H" });
  s.readings[0].expr = 0;
  stageLab(s);
  const hidden = plate();
  hidden.points[4] = { id: "middle", x: "max(6,w)/2", y: 2 };
  hidden.objects[1].show = "w>=6";
  stageLab(hidden);
  const offset = plate();
  offset.objects.push({ type: "point", at: "D", label: "原点 O" });
  offset.readings[1].expr = -2;
  stageLab(offset);
  const inverted = plate();
  inverted.objects.push({ type: "arrow", from: "D", to: "O", label: "y 轴" });
  inverted.readings[1].expr = -2;
  stageLab(inverted);
});

function triangle() {
  const s = plate();
  s.objects = [{ type: "area", points: ["A", "B", "O"] }];
  s.readings = [
    { key: "diagonal", label: "线段 OB 的长度", expr: "sqrt(w^2+16)", unit: "cm" },
    { key: "size", label: "三角形 ABO 的面积", expr: "2*w", unit: "cm²" },
  ];
  return s;
}
test("指定线段和三角形从实际端点复算，长度允许端点反序，面积与绕序无关", () => {
  stageLab(triangle());
  for (const label of ["线段 OB 的长度", "|BO|", "O 到 B 的距离", "OB"]) {
    const s = triangle();
    s.readings[0] = { key: "diagonal", label, distance: ["A", "O"], unit: "cm" };
    reject(s, /distance/);
  }
  for (const label of ["三角形 OBA 面积", "△ABO的面积", "面积△BOA"]) {
    const s = triangle();
    s.readings[1] = { key: "size", label, expr: 12, unit: "cm²" };
    reject(s, /面积/);
  }
  for (const label of ["△ABO 面积最大值", "△ABO 有向面积", "△ABO 面积变化率", "△ABO 面积比"]) {
    const s = triangle();
    s.readings[1] = { key: "other", label, expr: 0 };
    stageLab(s);
  }
});

test("端点名 X、Y 不能被误读成横纵坐标，局部长度允许大平移下的消减误差", () => {
  for (const name of ["X", "Y"]) {
    const s = plate();
    s.points.push({ id: name, x: "w", y: 6 });
    s.objects.push({ type: "line", from: "A", to: name }, { type: "point", at: "A" });
    s.readings.push({ key: "side", label: "A" + name, expr: 6, unit: "cm" });
    stageLab(s);
    s.readings.at(-1).expr = "w";
    reject(s, /distance/);
  }
  const s = triangle();
  s.points[0].x = 9e8;
  s.points[1].x = s.points[2].x = "900000000+0.00001";
  s.points[2].y = "w*100";
  s.readings[0] = { key: "tiny", label: "|OA|", expr: 1e-5, unit: "cm" };
  s.readings[1].expr = "w/2000";
  stageLab(s);
  s.readings[1].expr = "w";
  reject(s, /面积/);
});

test("直接标距必须和可见标距线一致，其他量纲、参考标尺及速度箭头不受影响", () => {
  const s = plate();
  s.objects.push({ type: "dimension", from: "O", to: "A", readout: "w", label: "宽度" });
  stageLab(s);
  s.objects.at(-1).to = "B";
  reject(s, /标距/);
  s.objects.at(-1).type = "arrow";
  stageLab(s);
  s.objects.at(-1).type = "dimension";
  s.readings.push({ key: "t", label: "时间", unit: "s", expr: "w/10" });
  s.objects.at(-1).readout = "t";
  stageLab(s);
  s.objects.at(-1).readout = "w";
  s.objects.at(-1).label = "原始宽度参考";
  stageLab(s);
});

test("百分比看渲染后的箭头，允许自动迁移、固定基准和多种比例", () => {
  const s = plate();
  s.controls.push({ key: "ratio", unit: "%", label: "转换效率", min: 0, max: 100, value: 10 });
  s.readings.push({ key: "after", label: "输出", unit: "J", expr: "2*ratio" });
  const arrow = { type: "arrow", from: "O", to: "B", label: "10%" };
  s.objects.push(arrow);
  for (const label of ["10%", "ratio=10%", "基准 10%", "固定 20%"]) {
    arrow.label = label;
    stageLab(s);
  }
  for (const label of ["转换效率 10%", "转换效率（10%）"]) {
    arrow.label = label;
    reject(s, /readout/);
  }
  arrow.label = "转换效率";
  arrow.readout = "ratio";
  stageLab(s);
  delete arrow.readout;
  arrow.label = "10%";
  s.controls.push({ key: "other", unit: "%", label: "参考效率", min: 1, max: 100, value: 10 });
  s.readings.push({ key: "baseline", expr: "other/100" });
  stageLab(s);
});

function movingArrow() {
  const s = plate();
  s.points.push({ id: "tip", x: "(w-6)/10", y: 0 });
  s.readings.push({ key: "v", label: "速度", expr: "w-6", unit: "m/s" });
  s.objects.push({ type: "arrow", from: "O", to: "tip", label: "速度", readout: "v" });
  return s;
}

test("独立箭头端点允许过零、变号和缩放，同一锚点无法表达非零矢量", () => {
  const s = movingArrow();
  const lab = stageLab(s);
  assert.ok(lab.verification.rules.includes("箭头端点"));
  const arrow = s.objects.at(-1);
  arrow.to = arrow.from;
  const compiler = stageCompiler(s);
  const atRest = compiler.frame({ w: 6 });
  checkStageFrame(s, { w: 6 }, atRest.measurements);
  const moving = compiler.frame({ w: 8 });
  assert.throws(() => checkStageFrame(s, { w: 8 }, moving.measurements), /2m\/s.*引用 O/);
  const audit = auditStage(s);
  assert.equal(audit.issues[0].code, "arrow-endpoints");
  reject(s, /w=.*引用 O/);
  delete arrow.readout;
  for (const label of ["速度", "v=0 m/s", "重力", "浮力", "回复力", "3 m/s 向左"]) {
    arrow.label = label;
    reject(s, /引用 O/);
  }
});

test("同一时刻两个不同锚点重合时，须有对应的非零矢量数值才能拒绝", () => {
  const s = movingArrow(), arrow = s.objects.at(-1), reading = s.readings.at(-1);
  reading.expr = 3;
  for (const unit of ["N", "m/s²", "km/h", "m/s"]) {
    reading.unit = unit;
    reject(s, /w=6.*标出的量.*坐标重合/);
  }
  delete arrow.readout;
  reject(s, /坐标重合/);
  arrow.label = "向心力 F = 9 N";
  reject(s, /9N.*坐标重合/);
  for (const label of ["沿轨迹", "初始速度 3 m/s", "最大速度", "位移", "t=3s", "方向"]) {
    arrow.label = label;
    stageLab(s);
  }
  arrow.label = "时间";
  arrow.readout = "v";
  reading.unit = "s";
  stageLab(s);
});

test("始终为零、仅在静止时显示的箭头，以及隐藏图元均跳过", () => {
  const s = movingArrow(), arrow = s.objects.at(-1);
  arrow.to = "O";
  arrow.show = "w==6";
  stageLab(s);
  delete arrow.show;
  s.readings.at(-1).expr = 0;
  stageLab(s);
  delete arrow.readout;
  for (const label of ["0 N", "速度", "速度 v", "v = 0", "合力为零", "合力为0", "零向量", "初速度", "静止"]) {
    arrow.label = label;
    stageLab(s);
  }
  arrow.label = "9 N";
  arrow.show = 0;
  stageLab(s);
});

function bar(type, label, x = 3) {
  const s = plate();
  s.points.push({ id: "tip", x, y: 4 });
  s.objects.push({ type, from: "O", to: "tip", label });
  return s;
}
test("直段标注只比较同单位的两端距离，兼容编号、括号和合理舍入", () => {
  for (const [type, name] of [
    ["track", "滑道2（长6 cm）"],
    ["track", "滑道 2  6 厘米"],
    ["line", "滑轨甲(长 6 cm)"],
    ["rod", "连杆 AB 6 cm"],
    ["rod", "L=6cm"],
    ["dimension", "6 cm"],
  ]) {
    const s = bar(type, name);
    // The dedicated linkage compiler may reject rigid rods even earlier.
    reject(s, /实际相距 5cm.*6cm|杆长标注与端点实测不符/);
    assert.equal(auditStage(s).issues[0].code, "length-caption");
    s.objects.at(-1).label = name.replace("6", "5");
    assert.ok(stageLab(s).verification.rules.includes("直段长度标注"));
  }
  for (const label of ["4 cm", "4.1 cm", "4.12 cm", "4.123 cm", "4.1231 cm", "4.12e0 cm"])
    stageLab(bar("track", label, 1));
  reject(bar("track", "4.13 cm", 1), /实际相距/);
  const s = bar("track", "短滑道 7.21cm", "w");
  assert.equal(Math.hypot(s.controls[0].value, 4).toFixed(2), "7.21");
  reject(s, /实际相距/);
});

test("显式联动与旧版赋值标注使用当前画面，不把高度、投影、时间或示意图当作直段长度", () => {
  const s = bar("track", "滑道长度");
  const track = s.objects.at(-1);
  track.to = "A";
  track.readout = "w";
  stageLab(s);
  track.to = "tip";
  reject(s, /直段长度与端点/);
  delete track.readout;
  track.label = "L=5cm";
  s.readings.push({ key: "L", label: "边长", expr: "w", unit: "cm" });
  reject(s, /实际相距/);
  track.to = "A";
  stageLab(s);
  for (const label of ["斜面 30°", "高度 4cm", "水平投影 3cm", "滑道 1.2m", "参考杆 2cm",
    "总长 11 cm", "约 7 cm", "用时 3 s", "杆端速率 10cm/s", "0—10 cm", "距挡杆 1cm"])
    stageLab(bar("track", label));
  stageLab(bar("line", "基线 2cm"));
  stageLab(bar("spring", "原长 6cm"));
});


function mathPlot() {
  return {
    type: "constructed_plot",
    parameters: { w: 6 },
    inputs: {
      title: "等质量两点的重心",
      controls: { w: { label: "横向距离", min: 2, max: 10 } },
      window: [-1, 11, -1, 9],
      points: [
        { label: "A", x: 0, y: 0 },
        { label: "B", x: "w", y: "w-2" },
        { label: "合成重心", x: "cx", y: "cy" },
      ],
      segments: [{ from: "A", to: "B" }],
      readings: [
        { key: "cx", label: "合成质心 x", expression: "w/2" },
        { key: "cy", label: "合成重心 y", expression: "(w-2)/2" },
      ],
    },
  };
}
function mathReports(source) {
  const scene = preparePlot(source);
  const { type, parameters, inputs } = scene;
  const frame = p => evaluateDomain(type, p, inputs);
  const tool = verifyToolExperiment("math", { scene, ...frame(parameters) });
  const replay = p => verifyExperiment({
    kind: type, input: inputs, parameters: p, measurements: frame(p).measurements,
  });
  return { tool, replay };
}
test("数学构图工具的全域复核和当前帧复算都从实际点读取坐标", () => {
  const correct = mathPlot();
  const { tool, replay } = mathReports(correct);
  assert.ok(tool.ok && tool.rules.includes("标记点坐标与读数"));
  assert.ok(replay({ w: 4 }).ok);
  for (const axis of ["x", "y"]) {
    const source = mathPlot();
    source.inputs.points[2][axis] = axis === "x" ? 3 : 2;
    const { tool, replay } = mathReports(source);
    assert.ok(replay(source.parameters).ok);
    for (const report of [tool, replay({ w: 4 })]) {
      assert.equal(report.ok, false);
      assert.equal(report.issues[0].code, "reading-binding");
      assert.match(report.issues[0].message, /w=.*合成重心/);
      assert.ok(report.issues[0].message.includes("读数 c" + axis));
    }
    assert.equal(source.inputs.points[2][axis], axis === "x" ? 3 : 2);
  }
});

test("数学构图按唯一名称核对绝对坐标，保留单位换算、相对坐标和同名点", () => {
  for (const [point, label] of [
    ["重心 G", "x(G)"], ["P", "P 横坐标"], ["合成重心 C", "合成质心横坐标"],
    ["小车", "小车的 x 坐标"], ["G（质心）", "重心 x"],
  ]) {
    const source = mathPlot(), input = source.inputs;
    input.unit = "cm";
    input.points[2] = { label: point, x: 4, y: "cy" };
    input.readings[0].label = label;
    input.readings[0].unit = "厘米";
    const { tool } = mathReports(source);
    assert.equal(tool.issues[0]?.code, "reading-binding", label);
    input.readings[0].unit = "m";
    input.readings[0].expression = "w/200";
    assert.ok(mathReports(source).tool.ok);
  }
  for (const label of ["相对 B 的合成重心 x", "合成重心横坐标变化量", "初始合成重心 x", "重心 x"]) {
    const source = mathPlot();
    source.inputs.points[2].x = 3;
    source.inputs.readings[0].label = label;
    assert.ok(mathReports(source).tool.ok);
  }
  const source = mathPlot();
  source.inputs.points.push({ label: "合成重心 H", x: 4, y: 6 });
  source.inputs.points[2].x = 3;
  assert.ok(mathReports(source).tool.ok);
});
