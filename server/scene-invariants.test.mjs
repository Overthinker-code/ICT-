import test from "node:test";
import assert from "node:assert/strict";
import { inspectInvariants } from "./scene-invariants.mjs";
import { compareLaws, unitScale } from "./scene-bindings.mjs";

const control = { key: "s", unit: "m", min: 0, max: 8, value: 0 };
function build(points, objects, driver = control, readings = [{ key: "travel", unit: "m", expr: "s" }]) {
  return { controls: [driver], driver: driver.key, stage: { points, objects, readings, unit: "m" } };
}

// Set up a family of poses with an arbitrary rigid motion of the whole
// frame, with an optional moving belt. No angle or sign is given to the audit.
function pose({ direction = 1, slope = 0, wrong = false, belt = 0, spin, flip = false } = {}) {
  const c = Math.cos(slope),
    u = Math.sin(slope);
  const p = (id, x, y) => ({
    id,
    x: "4+(" + x + ")*(" + c + ")-(" + y + ")*(" + u + ")",
    y: "-2+(" + x + ")*(" + u + ")+(" + y + ")*(" + c + ")",
  });
  const moving = "(" + (direction + belt) + ")*s";
  const theta = "(" + (wrong ? direction : -direction) + ")*s/2";
  return build(
    [
      p("A", "-12+(" + belt + ")*s", 0),
      p("B", "12+(" + belt + ")*s", 0),
      p("O", moving, 2),
      p("P", moving + "+2*sin(" + theta + ")", "2-2*cos(" + theta + ")"),
    ],
    [
      { type: "track", from: flip ? "B" : "A", to: flip ? "A" : "B" },
      { type: "circle", at: "O", r: 2, ...(spin && { type: "wheel", angle: spin }) },
      { type: "line", from: "O", to: "P" },
      { type: "point", at: "P" },
      { type: "trail", at: "P" },
    ],
    control,
    [{ key: "position", unit: "m", expr: "P_x" }],
  );
}

test("two matching but wrong laws are refuted by contact kinematics", () => {
  const v = pose({ wrong: true });
  const claims = {
    spec: { controls: [control], readings: [{ key: "position", unit: "m" }] },
    laws: [{ read: "position", expr: "4+s+2*sin(s/2)" }],
  };
  const [law] = compareLaws(claims, v);
  assert.ok(law.checked > 2);
  assert.equal(law.disagree, 0);
  const inv = inspectInvariants(v, "保持无滑动滚动。");
  assert.ok(inv.checked >= 4 && inv.failed >= 3);
  assert.match(inv.issue, /接触点相对轨道速度为零/);
});

test("signed rolling is invariant to support direction, incline, translation and a moving belt", () => {
  for (const direction of [-1, 1])
    for (const slope of [-0.4, 0, 1.28])
      for (const flip of [true, false]) {
        const options = { direction, slope, flip, belt: -1 };
        const inv = inspectInvariants(pose(options), "pure rolling");
        assert.ok(inv.checked > 5);
        assert.equal(inv.failed, 0);
        assert.ok(inspectInvariants(pose({ ...options, wrong: true }), "pure rolling").failed > 5);
      }
});

test("renderer wheel and material point are independent witnesses", () => {
  const badSpin = inspectInvariants(pose({ spin: "s/2" }), "无滑动");
  assert.ok(badSpin.evidence.noSlip > 2 && badSpin.evidence.noSlipMark > 2);
  assert.match(badSpin.issue, /接触处在滑动/);
  const badPoint = inspectInvariants(pose({ spin: "-s/2", wrong: true }), "无滑动");
  assert.match(badPoint.issue, /轮缘点/);
});

test("unknown assumptions, slip comparisons, finite rail misses and non-material contact get no certificate", () => {
  const scene = pose({ wrong: true });
  const unknown = { checked: 0, failed: 0 };
  for (const question of ["沿斜轨运动", "比较纯滚动和滑动", "是否无滑动？", "并不是纯滚动", "打滑与无滑动"])
    assert.deepEqual(inspectInvariants(scene, question), unknown, question);
  const brief = structuredClone(scene);
  brief.stage.points[1].x = 7;
  assert.ok(inspectInvariants(brief, "不打滑").unchecked);
  const contact = structuredClone(scene);
  contact.stage.points[3].x = "O_x";
  contact.stage.points[3].y = 0 - 2;
  assert.ok(inspectInvariants(contact, "不打滑").unchecked);
});

test("fixed length is checked between slider quarter points; variable lengths remain unconstrained", () => {
  const bars = build(
    [
      { id: "L", x: 3, y: 4 },
      { id: "R", x: "5+sin(pi*s)", y: 4 },
    ],
    [{ type: "rod", from: "L", to: "R" }],
    { ...control, unit: "s" },
  );
  assert.ok(inspectInvariants(bars, "刚性杆绕定点运动").failed > 1);
  for (const q of ["", "伸缩杆", "固定左端，观察受热膨胀后的杆长", "弹簧连接两车", "刚性杆的投影"])
    assert.equal(inspectInvariants(bars, q).checked, 0);
  bars.stage.points[1].x = "3+2*cos(s)";
  bars.stage.points[1].y = "4+2*sin(s)";
  assert.equal(inspectInvariants(bars, "定长直杆").failed, 0);
});

test("SI scale names are case sensitive; length and area differ", () => {
  assert.equal(unitScale("cm²", "m^2"), 10 ** -4);
  assert.equal(unitScale("Pa", "kPa"), 0.001);
  assert.equal(unitScale("m", "m²"), undefined);
  assert.equal(unitScale("KPa", "kPa"), undefined);
});

function frameGeometry(sx = "s", sy = 0) {
  return build(
    [
      { id: "A", x: "s", y: 0 },
      { id: "B", x: "s+2", y: 0 },
      { id: "C", x: sx, y: sy },
      { id: "D", x: "s", y: 2 },
      { id: "M", x: "s+1", y: 0 },
    ],
    [
      { type: "line", from: "A", to: "B" },
      { type: "line", from: "C", to: "D" },
      { type: "point", at: "M" },
    ],
  );
}

test("strict source geometry is independent of graph-defined readings and anchor type", () => {
  const scene = frameGeometry();
  const good = inspectInvariants(scene, "已知 AB = CD，AB⊥CD，AB=200 cm，M 是线段 AB 的中点。");
  assert.equal(good.failed, 0);
  assert.deepEqual(Object.keys(good.evidence), ["equal", "normal", "length", "midpoint"]);
  for (const claim of ["AB∥CD", "AB长3米", "C是AB的中点"])
    assert.match(inspectInvariants(scene, claim).issue, /实测/);
  const bad = frameGeometry("s+s^2", 0);
  assert.ok(inspectInvariants(bad, "AB=CD").failed > 2);
  assert.ok(inspectInvariants(bad, "AB⊥CD").failed > 2);
});

test("questions, projected scales, invisible anchors and unsupported labels are not fixed constraints", () => {
  const scene = frameGeometry();
  for (const q of [
    "何时 AB=CD？",
    "判断 AB∥CD",
    "AB∥CD 时",
    "初态 AB∥CD",
    "若 AB∥CD，能否成立",
    "XY=AB",
    "三维投影。AB=CD。",
    "AB=200 kg",
    "AB=50%的CD",
  ])
    assert.equal(inspectInvariants(scene, q).checked, 0, q);
  scene.stage.objects[2].show = 0;
  assert.equal(inspectInvariants(scene, "M为AB中点").checked, 0);
  delete scene.stage.unit;
  assert.equal(inspectInvariants(scene, "AB=10 cm").checked, 0);
});

test("independent identity catches SI scaling failures, skipping ambiguous states", () => {
  const v = build(
    [{ id: "A", x: "s", y: 2 }],
    [{ type: "point", at: "A" }],
    { ...control, label: "速度", unit: "cm/s" },
    [
      { key: "mass", expr: 200, label: "质量", unit: "g" },
      { key: "E", expr: "s^2/100", label: "动能", unit: "mJ" },
    ],
  );
  const good = inspectInvariants(v, "小球向右平动");
  assert.ok(good.checked > 4 && !good.failed);
  v.stage.readings[1].expr = "s^2";
  assert.ok(inspectInvariants(v, "小球向右平动").failed > 4);
  assert.equal(inspectInvariants(v, "小球向右滚动").checked, 0);
  v.stage.readings.push({ key: "mass2", expr: 1, label: "质量", unit: "kg" });
  assert.equal(inspectInvariants(v, "小球向右平动").checked, 0);
});

test("replay varies independent secondary controls without treating length edits as an elapsed time", () => {
  const v = frameGeometry();
  v.controls.push({ key: "f", min: 0, max: 1, value: 1 });
  v.stage.points[4].x = "s+f";
  const inv = inspectInvariants(v, "M是AB的中点");
  assert.ok(inv.checked > inv.failed && inv.failed > 4);
  assert.match(inv.issue, /"f":0.317/);
});

test("incompatible input or malformed model never supplies evidence", () => {
  for (const value of [null, {}, { stage: { objects: [] } }, { stage: { points: [] } }])
    assert.deepEqual(inspectInvariants(value, "AB=CD"), { checked: 0, failed: 0 });
});

test("a constant reported total cannot cover up varying kinetic plus potential energies", () => {
  const v = frameGeometry();
  v.controls[0].unit = "s";
  v.stage.readings = [
    { key: "k", unit: "J", label: "动能", expr: "s^2" },
    { key: "p", unit: "mJ", label: "重力势能", expr: "100000-s^2*1000" },
    { key: "sum", unit: "J", label: "总机械能", expr: 100 },
  ];
  const question = "机械能守恒。";
  const good = inspectInvariants(v, question);
  assert.ok(good.checked > 10 && !good.failed);
  v.stage.readings[1].expr = "100000+s^2*1000";
  assert.match(inspectInvariants(v, question).issue, /动能与势能之和/);
  assert.equal(inspectInvariants(v, "判断机械能是否守恒").checked, 0);
  v.controls[0].unit = "m";
  assert.equal(inspectInvariants(v, question).checked, 0);
});

test("conserved totals follow the requested system and quantity only", () => {
  const v = frameGeometry();
  v.controls[0].unit = "s";
  v.stage.readings = [
    { key: "linear", unit: "kg·m/s", label: "总动量", expr: "s" },
    { key: "angular", unit: "kg·m²/s", label: "总角动量", expr: 3 },
  ];
  assert.equal(inspectInvariants(v, "角动量守恒").failed, 0);
  assert.match(inspectInvariants(v, "动量守恒").issue, /总动量/);
  assert.equal(inspectInvariants(v, "不再满足动量守恒").checked, 0);
});

test("a design target alone isn't a mandate for the full sweep", () => {
  assert.equal(inspectInvariants(frameGeometry(), "AB ∥ CD？").checked, 0);
});

test("real composeScene + semantic review cannot accept two wrong laws through a third vote", async () => {
  const { composeStage } = await import("./stage-tool.mjs");
  const { reviewConstruction } = await import("./scene-review.mjs");
  const q = "保持纯滚动。";
  const original = pose({ wrong: true });
  const args = {
    ...original.stage,
    title: "沿轨运动",
    driver: "s",
    controls: [{ ...control, label: "位置" }],
  };
  args.readings[0].label = "横坐标";
  const wrong = composeStage(args, undefined, q);
  assert.ok(wrong.html, wrong.summary);
  let attempts = 0;
  const options = {
    question: q,
    signal: new AbortController().signal,
    plan: {
      spec: { geometry: "圆沿轨运动", controls: [control], readings: args.readings },
      tests: [],
      laws: [{ read: "position", expr: "4+s+2*sin(s/2)" }],
    },
    makeTurn: () => {
      attempts++;
      return async () => ({
        text: JSON.stringify({ status: "ok", requested: "无滑动", shown: "圆与轨道相切" }),
      });
    },
  };
  const review = await reviewConstruction({ ...options, verified: wrong.verified });
  assert.equal(attempts, 0);
  assert.equal(review.status, "conflict");
  assert.equal(review.lawMismatches, 0);
  assert.ok(review.lawChecks > 2 && review.constraintFailures > 2);
  const fixed = composeStage({ ...args, points: pose().stage.points }, undefined, q);
  assert.ok(fixed.html, fixed.summary);
  options.plan.laws[0].expr = "4+s-2*sin(s/2)";
  const corrected = await reviewConstruction({ ...options, verified: fixed.verified });
  assert.equal(attempts, 1);
  assert.equal(corrected.status, "consistent");
  assert.equal(corrected.constraintFailures, 0);
  assert.ok(corrected.constraintChecks > 4);
});

test("equilibrium can be solved from two nonparallel directions and the remaining load", () => {
  const v = build(
    [
      { id: "O", x: 0, y: 0 },
      { id: "A", x: 1, y: 0 },
      { id: "B", x: 0, y: 2 },
      { id: "C", x: -3, y: -4 },
    ],
    [
      { type: "arrow", from: "O", to: "A", readout: "u" },
      { type: "arrow", from: "O", to: "B", readout: "v" },
      { type: "arrow", from: "O", to: "C", readout: "f" },
    ],
    control,
    [
      { key: "u", unit: "kN", expr: "0.003*s" },
      { key: "v", unit: "N", expr: "4*s" },
      { key: "f", unit: "N", expr: "5*s" },
    ],
  );
  const q = "三力平衡。";
  const inv = inspectInvariants(v, q);
  assert.ok(inv.checked > 5 && !inv.failed);
  v.stage.readings[0].expr = "0.001*s";
  assert.match(inspectInvariants(v, q).issue, /解得 u=3 N，v=4 N/);
  for (const t of ["判断三力平衡", "五力平衡", "将三力平衡分解"])
    assert.equal(inspectInvariants(v, t).checked, 0);
  delete v.stage.objects[2].readout;
  assert.equal(inspectInvariants(v, q).checked, 0);
});

test("single-period signals and bounded fractions use the displayed units", () => {
  const v = frameGeometry();
  v.stage.readings = [
    { key: "freq", unit: "Hz", label: "频率", expr: "s+1" },
    { key: "period", unit: "ms", label: "周期", expr: "1000/(s+1)" },
    { key: "ratio", unit: "%", label: "占比", expr: "s*12.5" },
    { key: "gain", unit: "%", label: "增长率", expr: "s*100" },
  ];
  const inv = inspectInvariants(v, "");
  assert.ok(inv.checked > 10 && !inv.failed);
  v.stage.readings[2].expr = "s*20";
  assert.match(inspectInvariants(v, "").issue, /100/);
  v.stage.readings[2].expr = "0";
  v.stage.readings[1].unit = "s";
  assert.match(inspectInvariants(v, "").issue, /频率/);
});

function clock(fields, opts = {}, position = { x: 0, y: 0 }) {
  return build(
    [{ id: "P", ...position }],
    [{ type: "ball", at: "P" }],
    { key: "t", label: "时间", unit: "s", value: 0, min: 0, max: 4, ...opts },
    fields.map(([label, unit, expr], i) => ({ key: "r" + i, label, unit, expr })),
  );
}

test("replayed SI position and velocity derivatives flag direction and acceleration errors independently", () => {
  const v = clock(
    [
      ["横坐标", "cm", "100+0.0002*t^2"],
      ["水平速度", "m/s", "0.004*t"],
      ["水平加速度", "cm/s²", 400],
    ],
    { unit: "ms", max: 4000, step: 10 },
  );
  const ok = inspectInvariants(v, "");
  assert.ok(ok.evidence?.rate > 8 && !ok.failed, JSON.stringify(ok));
  v.stage.readings[1].expr = "-0.004*t";
  const bad = inspectInvariants(v, "");
  assert.ok(bad.failed > 8);
  assert.match(bad.issue, /对 r0 估算变化率/);
  v.stage.readings[1].expr = "0.004*t";
  v.stage.readings[2].expr = -400;
  assert.match(inspectInvariants(v, "").issue, /对 r1 估算变化率/);
});

test("a single object can supply axes and vector speed; projected, impure and ambiguous scenes cannot", () => {
  const v = clock(
    [
      ["水平速度", "m/s", 3],
      ["速率", "m/s", 5],
    ],
    {},
    { x: "3*t", y: "-4*t" },
  );
  const good = inspectInvariants(v, "");
  assert.ok(good.checked > 8 && !good.failed);
  v.stage.readings[0].expr = -3;
  v.stage.readings[1].expr = 4;
  assert.ok(inspectInvariants(v, "").failed > 8);
  for (const q of ["仅示意，不按比例", "向左为正。", "采用投影视图", "相对于小车的观察者"])
    assert.equal(inspectInvariants(v, q).checked, 0, q);
  v.stage.objects.push({ type: "point", at: "P" });
  assert.equal(inspectInvariants(v, "").checked, 0);
});

test("work/power and rotation channels handle sign, unit conversion and angle wrapping", () => {
  const v = clock([
    ["累计做功", "kJ", "-3*t^2"],
    ["瞬时功率", "W", "-6000*t"],
    ["转角", "度", "mod(720*t,360)"],
    ["角速度", "rad/s", "4*pi"],
    ["转速", "rpm", 120],
  ]);
  const good = inspectInvariants(v, "");
  assert.ok(good.checked > 9 && !good.failed, JSON.stringify(good));
  v.stage.readings[1].expr = "-6*t";
  v.stage.readings[3].expr = "-4*pi";
  assert.ok(inspectInvariants(v, "").failed > 6);
});

test("ignore non-time controls, discrete frames, steps, quantised plateaus and incompatible units", () => {
  const fields = [
    ["转角", "°", "t"],
    ["角速度", "rad/s", 32],
  ];
  for (const options of [
    { discrete: true, step: 0.01 },
    { step: 1 },
    { label: "周期" },
    { unit: "米" },
    { label: "时间常数" },
  ])
    assert.equal(inspectInvariants(clock(fields, options), "").checked, 0);
  for (const expr of ["floor(20*t)", "step(t-1)", "select(t-2,10,1)"]) {
    const v = clock([["转角", "°", expr], fields[1]]);
    assert.equal(inspectInvariants(v, "").checked, 0, expr);
  }
  const invalid = clock([
    ["横坐标", "m", "t"],
    ["水平速度", "m/s²", 44],
  ]);
  assert.equal(inspectInvariants(invalid, "").checked, 0);
});

test("single discontinuities and underresolved oscillations cannot trigger hard failure", () => {
  const v = clock([
    ["角位移", "rad", "abs(t-2)"],
    ["角速度", "rad/s", "select(t-2,1,-1)"],
  ]);
  const good = inspectInvariants(v, "");
  assert.ok(good.checked > 3 && !good.failed, JSON.stringify(good));
  v.stage.readings[0].expr = "sin(500*t)";
  v.stage.readings[1].expr = "500*cos(500*t)";
  v.controls[0].step = 0.05;
  assert.equal(inspectInvariants(v, "").failed, 0);
});

test("different owners, unresolved sign and large absolute offsets give no decisive contradiction", () => {
  const v = clock([
    ["A横坐标", "m", "t^2"],
    ["B水平速度", "m/s", 4],
  ]);
  assert.equal(inspectInvariants(v, "").checked, 0);
  const signed = clock([
    ["位移", "m", "t^2"],
    ["速度", "m/s", "-2*t"],
  ]);
  assert.equal(inspectInvariants(signed, "二维运动").checked, 0);
  assert.ok(inspectInvariants(signed, "质点做一维直线运动，向右为正。").failed > 3);
  const offset = clock([
    ["横坐标", "m", "1e9+t/100000"],
    ["水平速度", "m/s", 0.00001],
  ]);
  assert.equal(inspectInvariants(offset, "").failed, 0);
});

test("second derivatives do not depend on having a velocity readout or its formula", () => {
  const v = clock([["竖直加速度", "m/s²", -10]], {}, { x: "2*t", y: "16+3*t-5*t^2" });
  const inv = inspectInvariants(v, "");
  assert.ok(inv.checked > 5 && !inv.failed);
  v.stage.readings[0].expr = 10;
  assert.match(inspectInvariants(v, "").issue, /二阶变化率/);
  v.stage.points[0].y = "10*t";
  v.stage.readings[0].expr = 2;
  assert.ok(inspectInvariants(v, "").failed > 3);
});

test("infer named derivatives from matched states, without assuming the model declared rateOf", () => {
  for (const [source, rate, unit] of [
    [["受光面积", "m²", "t^2"], ["受光面积的变化率", "cm^2/s", "20000*t"], "s"],
    [["雪深", "mm", "2*t"], ["雪面上升速度", "cm/h", 0.2], "小时"],
    [["温度", "℃", "10-2*t"], ["温度下降速率", "K/min", 2], "min"],
    [["阀门位置", "mm", "2*t"], ["dr0/dt", "m/s", 2], "ms"],
    [["转角", "rad", "3*t"], ["角速度 ω", "°/s", "540/pi"], "s"],
    [["载气体积", "mL", "t^3"], ["载气体积变化率", "cm³/min", "180*t^2"], "s"],
  ]) {
    const v = clock([source, rate], { label: "实验时间", unit });
    const ok = inspectInvariants(v);
    assert.ok(ok.evidence?.rate >= 3 && !ok.failed, JSON.stringify({ source, rate, ok }));
    v.stage.readings[1].expr = "2*(" + rate[2] + ")";
    assert.ok(inspectInvariants(v).failed >= 3);
  }
});

test("do not infer a local derivative from wrong subjects, phases, time scales or ambiguous states", () => {
  for (const [source, rate, question] of [
    [
      ["气球高度", "m", "t"],
      ["气球下降速度", "m/s", 0],
    ],
    [["气球高度", "m", "t"], ["气球上升速度", "m/s", 3], "相对参考系运动"],
    [
      ["潜艇深度", "m", "t"],
      ["潜艇上升速度", "m/s", 3],
    ],
    [
      ["A电压", "V", "t"],
      ["B电压变化率", "mV/s", 3],
    ],
    [
      ["A电压", "V", "t"],
      ["A电压平均变化率", "mV/s", 3],
    ],
    [
      ["体积", "mL", "t"],
      ["体积变化率", "cm³/m", 3],
    ],
  ])
    assert.equal(inspectInvariants(clock([source, rate]), question).checked, 0);
  const ambiguous = clock([
    ["面积", "m²", "t"],
    ["面积", "m²", "t^2"],
    ["面积变化率", "m²/s", 3],
  ]);
  assert.equal(inspectInvariants(ambiguous).checked, 0);
});

test("a single bad rate and unresolvable aliases cannot trigger repeated independent contradictions", () => {
  const v = clock([
    ["转角", "rad", "t^2"],
    ["角速度", "rad/s", "select(abs(t-2)>0.001,2*t,0)"],
  ]);
  assert.equal(inspectInvariants(v, "").checked, 0);
  const q = clock([
    ["横坐标", "m", "a"],
    ["水平加速度", "m/s²", 20],
  ]);
  q.stage.values = [{ key: "a", expr: "floor(t)" }];
  assert.equal(inspectInvariants(q, "").checked, 0);
});

// Each inverted partner has exactly the same drawn path. Sweeping phases
// separately from frequency catches stencils which alias at sampled turns.
test("512 rotation probes separate reversed signs from high-frequency aliasing", () => {
  for (const step of [undefined, 0.001, 0.01, 0.02])
    for (const omega of [0.1, 0.4, 1, 2, 5, 10, 15, 20, 50, 100, 120, 200, 1000, 3200, 6400, 9700])
      for (const phase of [0.11, 1.7, 3, 4.31])
        for (const sign of [1, -1]) {
          const a = "(" + phase + "+" + omega + "*t)";
          const v = clock(
            [
              ["水平速度", "m/s", -3 * omega * sign + "*sin" + a],
              ["竖直加速度", "m/s²", -3 * omega * omega * sign + "*sin" + a],
            ],
            { step, max: 1, value: 0.5 },
            { x: "2+3*cos" + a, y: "3*sin" + a },
          );
          const inv = inspectInvariants(v, "");
          assert.ok(inv.checked >= 3, JSON.stringify({ phase, omega, step, sign }));
          assert.equal(inv.failed > 0, sign < 0, JSON.stringify({ phase, omega, step, sign }));
        }
});

test("a tangent guide on the far side is not a second no-slip support", () => {
  const v = pose();
  v.stage.points.push({ id: "C", x: -10, y: 2 }, { id: "D", x: 16, y: 2 });
  v.stage.objects.push({ type: "guide", from: "C", to: "D" });
  const good = inspectInvariants(v, "无滑动");
  assert.ok(good.checked && !good.failed);
  v.stage.objects.at(-1).type = "track";
  const ambiguous = inspectInvariants(v, "无滑动");
  assert.ok(ambiguous.unchecked && !ambiguous.failed);
});

test("an independent counterexample is retained if a later control sweep is singular", () => {
  const v = pose({ wrong: true });
  v.controls.push({ key: "j", min: 0, max: 1, value: 0.5 });
  v.stage.readings[0].expr = "1/(j-0.317)";
  const inv = inspectInvariants(v, "保持纯滚动");
  assert.ok(inv.failed > 2);
  assert.match(inv.issue, /轮缘点/);
});

// Keep the roller fixed while an arbitrarily inclined plane translates
// under it. Also reverse polygon winding and put the support over the disk.
function conveyor({ slope, wrong, type = "area", flip = false, direction = 1, above = false }) {
  const v = pose({ slope, wrong, flip, direction, belt: -direction });
  const s = Math.sin(slope),
    c = Math.cos(slope);
  // Shift contact from the lower edge of the wheel to the upper edge, keeping
  // the same angular velocity and reversing the direction of translation.
  const baseMove = direction * (above ? 1 : -1);
  function point(id, x, y) {
    return {
      id,
      x: `4+(${x}+(${baseMove})*s)*(${c})-(${y})*(${s})`,
      y: `-2+(${x}+(${baseMove})*s)*(${s})+(${y})*(${c})`,
    };
  }
  const y = above ? 4 : 0,
    side = above ? 1 : -1;
  if (type === "area") {
    v.stage.points.splice(
      0,
      2,
      point("A", -12, y),
      point("B", 12, y),
      point("C", 10, y + side),
      point("D", -10, y + side),
    );
    const points = ["A", "B", "C", "D"];
    v.stage.objects[0] = { type: "area", points: flip ? points.reverse() : points };
  } else {
    v.stage.points.push(point("H", 0, y + side / 2));
    v.stage.objects[0] = { type: "block", at: "H", w: 24, h: 1, angle: slope };
  }
  return v;
}

test("convex face and oriented block rolling use relative travel, independent of slope or winding", () => {
  for (const slope of [-1.3, 0, 0.6])
    for (const type of ["block", "area"])
      for (const direction of [-1, 1])
        for (const flip of [false, true])
          for (const above of [false, true]) {
            const options = { slope, type, direction, flip, above };
            const good = inspectInvariants(conveyor(options), "无滑动");
            assert.ok(good.checked > 5 && !good.failed, JSON.stringify({ options, good }));
            const bad = inspectInvariants(conveyor({ ...options, wrong: true }), "无滑动");
            assert.ok(bad.failed > 5, JSON.stringify({ options, bad }));
          }
});

test("a stationary or penetrating surface, a deformed block and ambiguous contacts do not certify rolling", () => {
  const v = conveyor({ slope: 0 });
  for (const n of v.stage.points.slice(0, 4)) {
    n.x = n.x.replace("(-1)*s", "0");
    n.y = n.y.replace("(-1)*s", "0");
  }
  const uncertain = inspectInvariants(v, "无滑动");
  assert.ok(!uncertain.failed && !uncertain.checked);
  assert.match(uncertain.unchecked, /未发生切向位移/);
  for (const n of v.stage.points.slice(0, 2)) n.y = "-1.9";
  const overlap = inspectInvariants(v, "无滑动");
  assert.ok(!overlap.failed && !overlap.checked);
  assert.match(overlap.unchecked, /支撑内部 0.1/);
  const deform = conveyor({ slope: 0.5, type: "block" });
  deform.stage.objects[0].w = "24+s";
  assert.ok(inspectInvariants(deform, "无滑动").unchecked);
  const crossed = conveyor({ slope: 0 });
  crossed.stage.objects[0].points = ["A", "B", "D", "C"];
  assert.ok(inspectInvariants(crossed, "无滑动").unchecked);
});

test("a fixed material mark must preserve its affine coordinates, including a reversed member and mixed units", () => {
  const v = build(
    [
      { id: "D", x: "3*cos(s)", y: "3*sin(s)" },
      { id: "E", x: "5*cos(s)", y: "5*sin(s)" },
      { id: "H", x: "4.5*cos(s)", y: "4.5*sin(s)" },
    ],
    [
      { type: "rod", from: "D", to: "E" },
      { type: "point", at: "H" },
    ],
  );
  const q = "沿梁距 E 端 50 厘米处安装探头 H。";
  const exact = inspectInvariants(v, q);
  assert.ok(exact.evidence.marker > 5 && !exact.failed, JSON.stringify(exact));
  v.stage.points[2].y = "4.0*sin(s)";
  assert.match(inspectInvariants(v, q).issue, /分点比/);
  for (const prefix of ["三维投影", "如果", "初始", "可移动"])
    assert.equal(inspectInvariants(v, prefix + q).checked, 0);
  v.stage.objects.push({ type: "rod", from: "E", to: "D" });
  assert.equal(inspectInvariants(v, q).checked, 0);
});

test("a deforming connection is not a rigid member; its conserved energy can still be checked", () => {
  const v = build(
    [
      { id: "X", x: 0, y: 0 },
      { id: "Y", x: "2+cos(s)", y: 0 },
    ],
    [{ type: "rod", from: "X", to: "Y" }],
    { ...control, unit: "s" },
    [
      { key: "U", label: "弹性势能", unit: "mJ", expr: "1000*cos(s)^2" },
      { key: "K", label: "动能", unit: "J", expr: "sin(s)^2" },
    ],
  );
  const q = "轻弹簧水平自由振动，机械能守恒。";
  const good = inspectInvariants(v, q);
  assert.ok(good.evidence.conserved > 5 && !good.failed);
  v.stage.readings[1].expr = "0.5*sin(s)^2";
  assert.match(inspectInvariants(v, q).issue, /动能与势能之和/);
  assert.equal(inspectInvariants(v, "竖直" + q).checked, 0);
});

function pairedSurfaces(center = "s/1000", angle = "2*s/1000") {
  return build(
    [
      { id: "D", x: center, y: 0 },
      { id: "H", x: "D_x+cos(" + angle + ")", y: "sin(" + angle + ")" },
      { id: "N", x: 4, y: 1 },
      { id: "M", x: -4, y: 1 },
      { id: "J", x: -4, y: -1 },
      { id: "K", x: 4, y: -1 },
    ],
    [
      { type: "circle", at: "D", r: 1 },
      { type: "line", from: "H", to: "D" },
      { type: "point", at: "H" },
      { type: "line", from: "N", to: "M", label: "顶板" },
      { type: "line", from: "J", to: "K", label: "底板" },
    ],
    { ...control, unit: "ms", label: "时间", max: 1400 },
  );
}
test("opposed named contacts determine the centre velocity and angular direction without supplied angular laws", () => {
  const q = "底板以 300 cm/s 向右运动，顶板每秒向左移动 1 米。与二者均无滑动。";
  const exact = inspectInvariants(pairedSurfaces(), q);
  assert.ok(
    exact.evidence.contactPair > 4 && exact.evidence.noSlipMark > 4 && !exact.failed,
    JSON.stringify(exact),
  );
  assert.match(exact.unchecked, /刻线/);
  assert.match(exact.reference, /角速度 2 rad\/s（逆时针）/);
  const reverse = inspectInvariants(pairedSurfaces(undefined, "-2*s/1000"), q);
  assert.match(reverse.issue, /角速度 2 rad\/s/);
  const shift = inspectInvariants(pairedSurfaces("0"), q);
  assert.match(shift.issue, /轮心切向位移/);
  assert.ok(inspectInvariants(pairedSurfaces(), "变速，" + q).unchecked);
  assert.ok(inspectInvariants(pairedSurfaces(), "上下接触均无滑动。").unchecked);
});
test("a single translated boundary in the fixed-centre frame can establish the sign", () => {
  const q = "导板以 2 m/s 向左滑行，接触无滑动。";
  const v = pairedSurfaces("0");
  v.stage.objects.pop();
  v.stage.objects.at(-1).label = "导板";
  const exact = inspectInvariants(v, q);
  assert.ok(exact.evidence.noSlipMark > 4 && exact.unchecked && !exact.failed);
  assert.ok(inspectInvariants(v, q.replace("左", "右")).failed > 4);
  for (const bad of [
    q.replace("导板", "橡胶"),
    q.replace("左", "前"),
    q.replace("2 m/s", "2 m"),
    q.replace("向左", "向左或向右"),
  ]) {
    const result = inspectInvariants(v, bad);
    assert.ok(result.unchecked && !result.failed && !result.checked);
  }
});

// A painted rim mark with no spoke, no trail and no angular readout. The
// same assembly can be rotated by 90° or translated along its tangent.
function printRoll({ vertical = false, wrong = false, offset = 0, trace = false } = {}) {
  const x = vertical ? "0" : offset + "*s/1000",
    y = vertical ? offset + "*s/1000" : "0";
  const speed = vertical ? 8 : -120;
  const angle = ((speed - offset) / 8) * (wrong ? -1 : 1) + "*s/1000";
  const vertex = (id, u, v) => ({ id, x: vertical ? v : u, y: vertical ? u : v });
  const stage = build(
    [
      { id: "C", x, y },
      { id: "Z", x: "C_x+8*cos(" + angle + ")", y: "C_y+8*sin(" + angle + ")" },
      vertex("L", -60, vertical ? 8 : -8),
      vertex("R", 60, vertical ? 8 : -8),
      vertex("M", 60, vertical ? 10 : -10),
      vertex("N", -60, vertical ? 10 : -10),
    ],
    [
      { type: "circle", at: "C", r: 8 },
      { type: "point", at: "Z", label: "印刷标记" },
      { type: "area", points: ["L", "R", "M", "N"], label: vertical ? "板面" : "带面" },
    ],
    { ...control, min: 0, max: 400, unit: "ms", label: "时间" },
  );
  stage.stage.unit = "cm";
  if (trace) {
    const shift = speed + "*s/1000";
    stage.stage.points.push(vertex("A", shift, vertical ? 8 : -8), vertex("B", shift, vertical ? 10 : -10));
    stage.stage.objects.push({ type: "line", from: "A", to: "B", label: "刻线" });
  }
  return stage;
}

test("one semantic contact binds an isolated rim marker and moving surface across times and units", () => {
  for (const vertical of [false, true])
    for (const offset of [0, 2])
      for (const trace of [false, true]) {
        const q = vertical
          ? "钢板以80毫米每秒向上移动，接触处无滑移。"
          : "向左输送的皮带每秒前进1.2米，保持无滑动。";
        const options = { vertical, offset, trace };
        const ok = inspectInvariants(printRoll(options), q);
        assert.ok(ok.evidence?.noSlipMark > 5 && !ok.failed, JSON.stringify({ options, ok }));
        assert.match(ok.reference, vertical ? /逆时针/ : /顺时针/);
        assert.equal(Boolean(ok.unchecked), !trace);
        const bad = inspectInvariants(printRoll({ ...options, wrong: true }), q);
        assert.ok(bad.failed > 5 && !bad.reference, JSON.stringify({ options, bad }));
        assert.match(bad.issue, /轮缘点 Z/);
      }
});

test("do not bind a short label to another moving object, a second speed, a competing surface or a tracking point", () => {
  const q = "输送带以1.2m/s向左运动，保持无滑动。";
  const v = printRoll({ wrong: true });
  for (const phrase of [
    q.replace("输送带", "导轨"),
    q.replace("输送带", "输送带上的圆盘"),
    q.replace("向左", "向上"),
    q + "滑块另以20cm/s向右运动。",
    q.replace("输送带", "两个输送带"),
    q.replace("无滑动", "是否无滑动"),
    q.replace("以", "初速度为"),
    q.replace("向左", "向左或向右"),
  ])
    assert.equal(inspectInvariants(v, phrase).checked, 0, phrase);
  const other = structuredClone(v);
  other.stage.points.push({ id: "A", x: 22, y: 8 }, { id: "B", x: -22, y: 8 });
  other.stage.objects.push({ type: "line", from: "A", to: "B", label: "上表面" });
  assert.equal(inspectInvariants(other, q).checked, 0);
  other.stage.objects[2].label = other.stage.objects[3].label = "导板";
  assert.equal(inspectInvariants(other, q.replace("输送带", "导板")).checked, 0);
  const marker = structuredClone(v);
  Object.assign(marker.stage.objects[1], { type: "ball", r: 0.3 });
  assert.ok(inspectInvariants(marker, q).failed > 5);
  v.stage.objects[1].label = "接触点标记";
  assert.equal(inspectInvariants(v, q).checked, 0);
  v.stage.objects[1].label = "红点";
  v.stage.points.push({ id: "U", x: "-Z_x", y: "-Z_y" });
  v.stage.objects.push({ type: "point", at: "U", label: "蓝点" });
  assert.equal(inspectInvariants(v, q).checked, 0);
});

test("moving band endpoints determine rolling without text speed or a prescribed angle", () => {
  const v = printRoll();
  v.stage.objects[2] = { type: "band", from: "R", to: "L" };
  v.stage.points[2].x = "-60-.12*s";
  v.stage.points[3].x = "60-.12*s";
  const q = "表面与印辊无滑动。";
  const ok = inspectInvariants(v, q);
  assert.ok(ok.checked > 4 && !ok.failed);
  v.stage.points[2].x = "-60+.12*s";
  v.stage.points[3].x = "60+.12*s";
  assert.ok(inspectInvariants(v, q).failed > 4);
});

test("system momentum computed from individual bodies exposes a fake constant total even in mixed units", () => {
  const v = frameGeometry();
  v.controls[0].unit = "s";
  v.stage.readings = [
    { key: "ma", unit: "g", label: "甲的质量", expr: 500 },
    { key: "mb", unit: "kg", label: "乙质量", expr: 1 },
    { key: "va", unit: "m/s", label: "甲速度", expr: "1+s" },
    { key: "vb", unit: "cm/s", label: "乙速度", expr: "-50*(s+1)" },
    { key: "staticP", unit: "kg·m/s", label: "总动量", expr: 0 },
  ];
  const q = "两辆小车一维运动，系统动量守恒。";
  const good = inspectInvariants(v, q);
  assert.ok(good.evidence.conserved > 12 && !good.failed, JSON.stringify(good));
  v.stage.readings[3].expr = "-50*(s+1.1)+2*s";
  assert.match(inspectInvariants(v, q).issue, /有向 Σmv/);
  for (const variant of [
    "三辆车一维运动，系统动量守恒。",
    "两辆小车相对速度在变，整个系统动量守恒。",
    "一维角动量守恒。",
    "判断一维系统动量是否守恒。",
  ])
    assert.equal(inspectInvariants(v, variant).failed, 0);
  v.stage.readings[3].label = "乙速度大小";
  assert.equal(inspectInvariants(v, q).failed, 0);
});
test("closed-system translational kinetic energy uses all named masses, never speed-squared sums alone", () => {
  const v = frameGeometry();
  v.controls[0].unit = "s";
  v.stage.readings = [
    { key: "ma", unit: "kg", label: "m_A", expr: 4 },
    { key: "mb", unit: "kg", label: "m_B", expr: 1 },
    { key: "va", unit: "m/s", label: "v_A", expr: "sin(s)" },
    { key: "vb", unit: "m/s", label: "v_B", expr: "2*cos(s)" },
  ];
  const q = "A 与 B 沿同一直线运动，系统总动能守恒。";
  const good = inspectInvariants(v, q);
  assert.ok(good.checked > 5 && !good.failed, JSON.stringify(good));
  v.stage.readings[3].expr = "cos(s)";
  assert.match(inspectInvariants(v, q).issue, /Σmv²/);
  assert.equal(inspectInvariants(v, "弹簧压缩时" + q).checked, 0);
});

function star(offset = 0) {
  const anchors = {
    J: ["s-4", 3],
    K: ["s+2", 3],
    L: ["s", -1],
    M: ["s", 11],
    X: ["s+1", `4+${offset}`],
    Y: ["s-2", 1],
    W: ["s", `3+${offset}`],
  };
  return build(
    Object.entries(anchors).map(([id, [x, y]]) => ({ id, x, y })),
    Object.keys(anchors).map((at) => ({ type: "point", at })),
  );
}
test("intersection is independently reconstructed through reversed lines and alternate source syntax", () => {
  for (const q of [
    "直线JK和ML相交于点W。",
    "点 W 为 LM 与 KJ 的交点。",
    "连接 KJ、LM，交点记作 W。",
    "线段ML和线段JK的交点是W点。",
  ]) {
    const good = inspectInvariants(star(), q);
    assert.ok(good.evidence?.intersection > 3 && !good.failed, q + JSON.stringify(good));
    const bad = inspectInvariants(star(0.1), q);
    assert.ok(bad.failed > 3, q);
    assert.match(bad.issue, /叉积.*cross/);
  }
});
test("source concurrency, collinearity and incidence are tested without an explicit intersection point", () => {
  for (const q of [
    "直线JK、ML、XY三线共点。",
    "J、K、W三点共线。",
    "W在边JK上滑动。",
    "点W是线段KJ上的一点。",
  ]) {
    assert.ok(inspectInvariants(star(), q).checked > 0 && !inspectInvariants(star(), q).failed, q);
    assert.ok(inspectInvariants(star(0.7), q).failed > 0, q);
  }
});
test("the directed domain differs between a line, a finite segment and either ray", () => {
  const v = star();
  v.stage.points.at(-1).x = "s+5";
  for (const q of ["W在射线JK上", "W在直线KJ上"])
    assert.ok(inspectInvariants(v, q).checked > 0 && !inspectInvariants(v, q).failed);
  for (const q of ["W在射线KJ上", "W在JK上"]) assert.ok(inspectInvariants(v, q).failed > 0);
});
test("do not infer a unique intersection at coincident or unresolved lines or from targets and hidden objects", () => {
  const v = star(0.1);
  for (const q of [
    "如果 JK 与 LM 交于 W。",
    "判断 JKW 三点共线。",
    "W 在 JK 上吗？",
    "W在JK的延长线上。",
    "JK与KJ交于W。",
    "JK与MN交于W。",
    "证明W是JK与LM的交点。",
    "W在弧JK上。",
  ])
    assert.equal(inspectInvariants(v, q).checked, 0, q);
  const q = "JK 与 LM 交于 W。";
  v.stage.objects.at(-1).show = 0;
  assert.equal(inspectInvariants(v, q).checked, 0);
  delete v.stage.objects.at(-1).show;
  v.stage.points[3].x = "s+1";
  v.stage.points[3].y = "-1+1e-10";
  assert.equal(inspectInvariants(v, q).checked, 0);
});

function vectorDiagram({ slope = 0, sign = 1, swap = false, names = ["推力", "拉力", "合力"] } = {}) {
  const vec = (id, x, y) => ({
    id,
    x: "s+(" + x + ")*cos(" + slope + ")-(" + y + ")*sin(" + slope + ")",
    y: "(" + x + ")*sin(" + slope + ")+(" + y + ")*cos(" + slope + ")",
  });
  const arrows = ["A", "B", "C"].map((to, i) => ({ type: "arrow", from: "O", to, label: names[i] }));
  if (swap) arrows.reverse();
  return build(
    [vec("O", 0, 0), vec("A", 7, 0), vec("B", 1, 2), vec("C", "(" + sign + ")*(11+s)", 3)],
    arrows,
  );
}
test("a resultant must be inside the cone of two measured directions, at independent scales and all orientations", () => {
  for (const [names, q] of [
    [["推力", "拉力", "合力"], "请画出两力和合力。"],
    [["a", "b", "向量和"], "两个向量相加。"],
    [["气流", "飞机相对空气", "实际速度"], "速度合成示意图。"],
    [["风速", "相对速度", "对地速度"], "看看飞机的相对速度与合速度。"],
  ]) {
    for (const slope of [-0.59, 0, 1.88])
      for (const swap of [false, true]) {
        const config = { slope, swap, names };
        const exact = inspectInvariants(vectorDiagram(config), q);
        assert.ok(exact.evidence?.vectorCone > 3 && !exact.failed, q);
        assert.match(inspectInvariants(vectorDiagram({ ...config, sign: -1 }), q).issue, /正向夹角/);
      }
  }
});
test("head-to-tail, degenerate and unrelated triples are not a known vector cone", () => {
  const v = vectorDiagram({ sign: -1 });
  for (const q of ["作用力", "三维合力的投影", "比较两个力", "向量差"])
    assert.equal(inspectInvariants(v, q).checked, 0);
  const q = "力的合成";
  v.stage.objects[1].from = "A";
  assert.equal(inspectInvariants(v, q).checked, 0);
  v.stage.objects[1].from = "O";
  v.stage.points[2].y = 0;
  assert.equal(inspectInvariants(v, q).checked, 0);
});

test("共点力图省略唯一已知重力时，从题设恢复载荷并用单位向量独立求解", () => {
  const q="重为 0.08 kN 的物体保持静止。";
  const v=build(
    [{id:"O",x:"s",y:0},{id:"P",x:"s-3",y:4},{id:"Q",x:"s+6",y:8}],
    [{type:"arrow",from:"O",to:"P",label:"u"},{type:"arrow",from:"O",to:"Q",readout:"v"}],
    control,
    [{key:"u",label:"张力一",unit:"N",expr:"50"},{key:"v",label:"拉力二",unit:"N",expr:"50"}],
  );
  const ok=inspectInvariants(v,q);
  assert.ok(ok.checked>0 && !ok.failed);
  v.stage.readings[0].expr="25";
  v.stage.readings[1].expr="25";
  assert.match(inspectInvariants(v,q).issue,/向下重力 80 N.*解得 u=50 N，v=50 N/);
  for(const suffix of ["另有 20 N 的拉力。","判断失去平衡时刻。","计入摩擦。","向下为正。"])
    assert.equal(inspectInvariants(v,q+suffix).failed,0);
  v.stage.objects[0].from="P";
  assert.equal(inspectInvariants(v,q).failed,0);
});

test("固连标记的力臂独立于滚动接触半径，保持转动方向与固定距离", () => {
  for (const arm of [0.35, 1.2, 3.1, 7.75]) {
    for (const direction of [-1, 1]) {
      for (const wrong of [true, false]) {
        const v = pose({ slope: -0.23, flip: true, direction, wrong, belt: 0.25 });
        const point = v.stage.points[3];
        for (const key of ["x", "y"])
          point[key] = point[key].replaceAll("2*sin(", arm + "*sin(").replaceAll("2*cos(", arm + "*cos(");
        v.stage.objects[2].label = "指针";
        const audit = inspectInvariants(v, "纯滚动，指针与圆盘固连。");
        assert.ok(audit.evidence?.noSlipMark > 2, JSON.stringify(audit));
        assert.equal(!!audit.failed, wrong);
        if (wrong) assert.match(audit.issue, /固连点/);
        for (const desc of ["独立转动的指针", "铰接且可相对转动", "参考线", "不随轮转动的指针"])
          assert.equal(inspectInvariants(v, "纯滚动，" + desc).failed, 0);
      }
    }
  }
});
