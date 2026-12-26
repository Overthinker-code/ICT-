import { test } from "node:test";
import assert from "node:assert/strict";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { camera, arrange, invertPath } from "../labs/stage-layout.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { liveConcept, verifyConcept } from "./experiment-probes.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";
import { currentObservation, canVerify } from "./lab-replay.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { deriveObservation } from "./scene-observation.mjs";

const arm = {
  title: "双杆定位与两支装配",
  unit: "cm",
  driver: "height",
  controls: [
    { key: "height", min: -2, max: 4, value: 1, label: "靶点高度", unit: "cm" },
    { key: "bend", label: "装配支路", min: 0, max: 1, value: 1, step: 1, discrete: true },
  ],
  points: [
    { id: "A", x: 0, y: 0 },
    { id: "C", x: 5, y: "height", drag: "height" },
    { id: "B", meet: ["A", "C"], radii: [4, 3], side: "2*bend-1" },
  ],
  objects: [
    { type: "guide", from: "A", to: "C" },
    { type: "trail", at: "B" },
    { type: "rod", from: "A", to: "B", label: "主杆", tone: "jade" },
    { type: "rod", from: "B", to: "C", label: "从杆", tone: "blue" },
    { type: "pin", at: "A", label: "基座" },
    { type: "point", at: "B", label: "铰接点", tone: "amber" },
    { type: "point", at: "C", label: "靶点", tone: "amber" },
  ],
  readings: [
    { key: "span", label: "伸距", unit: "cm", distance: ["A", "C"] },
    { key: "elevation", label: "肘高", unit: "cm", expr: "B_y" },
  ],
  checks: [{ label: "第一杆的几何长度", left: "B_x^2+B_y^2", op: "eq", right: 16 }],
  stops: [
    { title: "下方", set: { height: -2 }, note: "观察短臂" },
    { title: "等高", set: { height: 0 } },
    { title: "升高", set: { height: 4 } },
  ],
};
const trough = {
  title: "注入与旁路",
  driver: "time",
  unit: "m",
  controls: [{ key: "time", min: 0, max: 7, value: 5, label: "注入时间", unit: "s" }],
  values: [
    { key: "inlet", expr: "2*time" },
    { key: "held", expr: "min(inlet,8)" },
    { key: "loss", expr: "max(inlet-held,0)" },
  ],
  points: [
    { id: "V", x: 1, y: 2 },
    { id: "W", x: 5, y: 1.5 },
    { id: "H", x: 2, y: "held/2" },
    { id: "P", x: "time", y: 5, drag: "time" },
  ],
  objects: [
    { type: "tank", at: "V", w: 2, h: 4, fill: "held/8", label: "容器" },
    { type: "tank", at: "W", w: 2, h: 3, fill: "loss/6", label: "回收" },
    { type: "point", at: "P" },
    { type: "point", at: "H" },
  ],
  readings: [
    { key: "retained", label: "留存", unit: "m³", expr: "held" },
    { key: "overflow", label: "溢出", unit: "m³", expr: "loss" },
  ],
  checks: [{ label: "体积平衡", left: "retained+overflow", right: "inlet" }],
};

test("两圆交点反代、分支方向和逆向拖动共用一份状态", () => {
  const lab = stageLab(arm);
  const model = stageCompiler(lab.input);
  assert.ok(lab.verification.samples >= 128);
  for (const bend of [0, 1])
    for (const height of [-2, 0, 1, 4]) {
      const p = { height, bend },
        state = model.frame(p),
        { B: A, C } = state.points;
      assert.ok(Math.abs(Math.hypot(A.x, A.y) - 4) < 1e-10);
      assert.ok(Math.abs(Math.hypot(A.x - C.x, A.y - C.y) - 3) < 1e-10);
      assert.equal(5 * A.y - height * A.x > 0, !!bend);
      assert.ok(checkStageFrame(lab.input, p, state.measurements).checked);
      const recovered = invertPath(model, lab.defaults, arm.points[1], C, 45);
      assert.ok(Math.abs(height - recovered) < 0.00001);
    }
  assert.throws(() => model.frame({ height: 1, bend: 0.4 }), /离散/);
  assert.throws(() => model.frame({ height: 9, bend: 0 }), /范围/);
});

test("状态和读数可回放，伪造值被替换，读数差异会被核验器拒绝", () => {
  const a = composeStage(arm);
  assert.equal(a.scene?.type, "dynamicScene", a.summary);
  const item = readConceptScene(a.html);
  assert.ok(verifyConcept(item).ok);
  assert.ok(a.html.includes("data-interactive-timeline"));
  const data = conceptSource(a.html);
  assert.ok(data.length < 5500);
  assert.deepEqual(readConceptScene(refreshConceptView(data)), item);
  const values = { ...item.defaults, height: 0 };
  const measurements = liveConcept(item.kind, item.input, values).measurements;
  assert.equal(measurements.span, 5);
  assert.equal(deriveObservation(item, values).span, 5);
  assert.equal(
    verifyExperiment({
      kind: item.kind,
      parameters: values,
      measurements: { ...measurements, span: 12 },
      input: item.input,
    }).ok,
    false,
  );
  const row = {
    server: a.server,
    tool: a.tool,
    html: data,
    defaults: JSON.stringify(a.defaults),
    parameter_keys: JSON.stringify(a.parameterKeys),
    measurement_keys: JSON.stringify(a.measurementKeys),
    scene: JSON.stringify(a.scene),
  };
  assert.ok(canVerify(row));
  assert.equal(currentObservation(row, { values, measurements: { span: 28 } }).measurements.span, 5);
});

test("连续两容器在临界点前后守恒，超限或无效联动不能交付", () => {
  const lab = stageLab(trough),
    model = stageCompiler(lab.input);
  for (const time of [0, 3.99, 4, 4.01, 7]) {
    const {
      objects,
      measurements: { retained, overflow },
    } = model.frame({ time });
    assert.equal(retained + overflow, time * 2);
    assert.equal(retained, Math.min(time * 2, 8));
    assert.ok(objects[0].fill <= 1);
  }
  const a = structuredClone(trough);
  a.objects[0].fill = "inlet/8";
  assert.throws(() => stageLab(a), /液面比例/);
  const b = structuredClone(trough);
  b.values[2].expr = "0";
  assert.throws(() => stageLab(b), /体积平衡/);
  const c = structuredClone(arm);
  c.points[1].drag = "bend";
  assert.throws(() => stageLab(c), /拖动关系/);
});

test("比等距采样更窄的极点、不可达构型、错名、超额与代码均被隔离", () => {
  for (const [field, value, err] of [
    ["points", [{ id: "X", x: 1, y: "0;document.cookie" }], /不支持|乘号/],
    ["readings", [{ key: "z", expr: "1/(time-2.192064)" }], /分母/],
    ["objects", [{ type: "embed", at: "P" }], /未知物件/],
    ["objects", Array(65).fill({ type: "ball", at: "P" }), /有限数组/],
    ["objects", [{ type: "rod", from: "P", to: "ghost" }], /先定义/],
    ["values", [{ key: "toString", expr: "1" }], /保留/],
    ["values", [{ key: "x", expr: "max(time)" }], /需要/],
    ["values", [{ key: "x", expr: "max(time,3,4)" }], /held/],
  ]) {
    const bad = composeStage({ ...trough, checks: [], [field]: value });
    assert.ok(bad.error);
    assert.equal(bad.html, undefined);
    assert.match(bad.summary, err);
  }
  const a = structuredClone(arm);
  a.controls[0].max = 9;
  assert.throws(() => stageLab(a), /不可达/);
  const dead = structuredClone(arm);
  dead.objects = [
    { type: "pin", at: "A" },
    { type: "point", at: "A" },
  ];
  assert.throws(() => scanStage(dead), /没有响应/);
});

test("同尺度投影、转动点和分点约束随滚动角计算，标签不互相遮住", () => {
  const s = {
    driver: "t",
    controls: [{ key: "t", min: 0, max: 2 * Math.PI, value: 0, label: "相位" }],
    points: [
      { id: "O", x: "t", y: 1 },
      { id: "P", center: "O", angle: "-t-pi/2", radius: 1 },
      { id: "M", between: ["O", "P"] },
    ],
    objects: [
      { type: "wheel", r: 1, at: "O", angle: "-t" },
      { type: "ball", at: "M" },
    ],
    readings: [{ key: "high", expr: "P_y" }],
  };
  const lab = stageLab(s);
  const frame = stageCompiler(lab.input).frame({ t: Math.PI });
  assert.equal(frame.points.M.y, 1.5);
  assert.equal(frame.measurements.high, 2);
  for (const width of [356, 640, 900]) {
    const view = camera(lab.input.bounds, width, 320);
    const point = view.screen({ x: 0, y: 0 }),
      q = view.screen({ x: 1, y: 1 });
    assert.ok(Math.abs(q.x - point.x - (point.y - q.y)) < 1e-9);
    const items = Array.from({ length: 5 }, (_, id) => ({ id, w: 42, h: 20, anchor: { x: 180, y: 150 } }));
    const labels = arrange(items, [], view);
    assert.equal(labels.length, items.length);
    for (const { box: a } of labels)
      for (const { box: b } of labels)
        assert.ok(a === b || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  }
});

import { reviseStage, stageCandidate, editGuide } from "./stage-revision.mjs";
import { balanceAt } from "./stage-balance.mjs";
function selected(artifact, values = {}) {
  const item = readConceptScene(artifact.html);
  return { ...item, version: artifact.scene.version, state: { ...item.defaults, ...values } };
}
const stock = {
  title: "分段储量",
  balance: {
    initial: 30,
    capacity: 70,
    unit: "L",
    timeUnit: "min",
    label: "蓄水量",
    rates: [{ at: 0, in: 6, out: 2 }],
  },
};
test("同图保留两次流量方案，切换、刚满和溢出按时刻复算", () => {
  const a = composeStage(stock),
    old = selected(a);
  assert.equal(old.input.controls[0].max, 10);
  const b = reviseStage(old, {
    version: old.version,
    balance: { rates: [...stock.balance.rates, { at: 4, in: 6, out: 0 }] },
  });
  assert.ok(b.html, b.summary);
  const revised = selected(b),
    model = stageCompiler(revised.input);
  for (const [elapsed, total, prior, flow, excess] of [
    [0, 30, 30, 4, 0],
    [4, 46, 46, 6, 0],
    [8, 70, 62, 6, 0],
    [10, 70, 70, 6, 12],
  ]) {
    const f = model.frame({ elapsed });
    assert.equal(f.vars.total, total);
    assert.equal(f.vars.flow, flow);
    assert.equal(f.measurements.prior, prior);
    assert.equal(f.vars.excess, excess);
    assert.equal(f.objects.find((o) => o.type === "tank").fill, total / 70);
  }
  assert.equal(old.input.balance.current.rates.length, 1);
  assert.equal(revised.input.balance.current.until, 8);
  assert.equal(old.input.unit, "");
  assert.match(editGuide(revised), /revise_scene/);
  assert.ok(revised.input.stops.some((s) => s.set.elapsed === 8));
  assert.ok(revised.input.stops.some((s) => s.set.elapsed === 4));
});

test("分段存量可多次越过边界，不能把超额支出算成负的体积", () => {
  const raw = {
    capacity: 12,
    initial: 8,
    until: 20,
    rates: [
      { at: 0, in: 1, out: 5 },
      { at: 4, in: 7, out: 1 },
      { at: 7, in: 0, out: 2 },
      { at: 9, in: 2, out: 2 },
    ],
  };
  const { input } = stageLab({ balance: raw });
  const model = stageCompiler(input);
  for (const [elapsed, total, excess, deficit] of [
    [1, 4, 0, 0],
    [2, 0, 0, 0],
    [4, 0, 0, 8],
    [6, 12, 0, 8],
    [7, 12, 6, 8],
    [9, 8, 6, 8],
    [20, 8, 6, 8],
  ]) {
    const f = model.frame({ elapsed }),
      b = balanceAt(raw, elapsed);
    for (const [key, value] of Object.entries({ total, excess, deficit })) {
      assert.equal(f.vars[key], value);
      assert.equal(b[key], value);
    }
  }
  const invalid = structuredClone(input);
  invalid.objects[0].fill = "0.5";
  assert.throws(() => scanStage(invalid), /收支/);
  for (const update of [
    { initial: 13 },
    { rates: [{ at: 2, in: 1, out: 2 }] },
    { until: 0 },
    { rates: [{ at: 0, in: -2, out: 4 }] },
  ])
    assert.throws(() => stageLab({ balance: { ...raw, ...update } }));
});

test("局部编辑以所选版本为准，保留当前操作并拒绝不可解的变动", () => {
  const prior = selected(composeStage(arm), { bend: 0, height: 1.25 });
  const patch = {
    version: prior.version,
    points: [{ id: "C", x: 4.4 }],
    objects: [{ index: 2, tone: "amber" }],
  };
  const result = reviseStage(prior, patch);
  assert.ok(result.html, result.summary);
  const { input } = selected(result);
  assert.deepEqual(result.defaults, { height: 1.25, bend: 0 });
  assert.equal(input.objects[2].type, "rod");
  assert.equal(input.objects[2].tone, "amber");
  assert.equal(prior.input.objects[2].tone, "jade");
  assert.equal(input.points[1].y, "height");
  assert.equal(input.points[1].x, 4.4);
  assert.equal(prior.input.points[1].x, 5);
  for (const bad of [
    { version: "stale" },
    { points: [{ id: "C", x: 22 }] },
    { objects: [{ index: 999 }] },
    {
      controls: [
        { key: "height", value: 0 },
        { key: "height", value: 1 },
      ],
    },
  ]) {
    const failure = reviseStage(prior, { ...patch, ...bad });
    assert.equal(failure.error, true);
    assert.equal(failure.html, undefined);
  }
});

test("无关问题、其他对话、来自其他实验的选取或已隐藏的画布不参与修改", () => {
  const a = composeStage(arm);
  const real = { id: "real", tool: a.tool, scene: JSON.stringify(a.scene), html: conceptSource(a.html) };
  const read = (sql, chat, owner, ref) => {
    assert.match(sql, /c\.id=\? AND c\.user=\?/);
    assert.match(sql, /c\.deleted=0/);
    assert.match(sql, /html IS NOT NULL/);
    if ([chat, owner].join("") === "a1" && (!ref || ref === real.id)) return real;
  };
  const get = (q, experiment, owner = "1", chat = "a") => stageCandidate(read, owner, chat, q, experiment);
  assert.equal(get("只改尺寸").version, a.scene.version);
  assert.equal(get("求导"), undefined);
  assert.equal(get("只改尺寸", undefined, "2"), undefined);
  assert.equal(get("只改尺寸", undefined, "1", "b"), undefined);
  assert.equal(get("只改尺寸", { id: "not-this", server: "visual" }), undefined);
  assert.equal(get("只改尺寸", { id: "real", server: "visual", version: "stale" }), undefined);
  assert.equal(get("只改尺寸", { id: "real", server: "math" }), undefined);
});

test("重复的同名表达式绑定中间量，重名异式与不完整的离散格点拒绝", () => {
  const a = structuredClone(trough);
  a.unit = "L";
  a.readings[0] = { key: "held", expr: "min(inlet,8)" };
  a.checks = [];
  assert.equal(stageLab(a).input.unit, "");
  a.readings[0].expr = "min(inlet,88)";
  assert.throws(() => stageLab(a), /重复/);
  const b = structuredClone(arm);
  b.controls[1].step = 0.4;
  assert.throws(() => stageLab(b), /离散/);
});

test("有界二连杆跨越内外可达边界，控制点与实物末端保持独立", () => {
  for (const [a, b] of [
    [2, 2],
    [6, 2],
    [2, 6],
    [1.4, 0.9],
  ]) {
    const lab = stageLab({
      unit: "m",
      chain: {
        origin: [1, -1],
        lengths: [a, b],
        targets: [
          [9, 1],
          [4, 1],
          [1, -1],
        ],
      },
    });
    const model = stageCompiler(lab.input);
    for (const gx of [1, 1 + Math.abs(a - b), 1 + (a + b) / 2, 9])
      for (const branch of [0, 1]) {
        const state = { gx, gy: -1, branch };
        const {
          points: { J, P, O, T },
          measurements: m,
        } = model.frame(state);
        const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
        assert.ok(Math.abs(d(J, O) - a) < 1e-9);
        assert.ok(Math.abs(d(J, P) - b) < 1e-9);
        assert.ok(Math.abs(m.residual - d(T, P)) < 1e-9);
        assert.ok(Math.abs(m.residual - Math.max(0, gx - 1 - a - b, Math.abs(a - b) - gx + 1)) < 1e-9);
        assert.equal(m.span, gx - 1);
        assert.ok(checkStageFrame(lab.input, state, m).checked);
      }
  }
  const lab = stageLab({
    chain: {
      lengths: [4, 3],
      targets: [
        [4, 3],
        [8, 0],
      ],
    },
  });
  const goal = lab.input.stops.find((s) => s.set.gx === 8);
  const shot = stageCompiler(lab.input).frame(goal.set);
  assert.equal(shot.measurements.residual, 1);
  assert.equal(shot.points.P.x, 7);
  assert.equal(shot.points.T.x, 8);
  const bad = structuredClone(lab.input);
  bad.values.find((v) => v.key === "lenB").expr = 3.1;
  assert.throws(() => scanStage(bad), /第二段|偏差|可达/);
});

const optics = {
  title: "反射方向",
  unit: "cm",
  controls: [{ key: "opening", min: 10, max: 160, value: 90, label: "夹角", unit: "°" }],
  values: [{ key: "t", expr: "opening*pi/360" }],
  points: [
    { id: "O", x: 0, y: 0 },
    { id: "U", center: "O", radius: 10, angle: "t", drag: "opening" },
    { id: "V", center: "O", radius: 10, angle: "-t" },
    { id: "A", between: ["O", "U"] },
    { id: "B", between: ["O", "V"] },
  ],
  optics: {
    surfaces: [
      { edge: ["O", "U"], hit: "A" },
      { edge: ["O", "V"], hit: "B" },
    ],
    span: 6,
  },
  stops: [
    { title: "垂直", set: { opening: 90 } },
    { title: "转动", set: { opening: 60 } },
  ],
};
test("双向反射光路遵循矢量反射定律，镜外演示段止于下次反射前", () => {
  const a = composeStage(optics);
  assert.ok(a.html, a.summary);
  const scene = selected(a);
  const model = stageCompiler(scene.input);
  for (let opening = 10; opening <= 160; opening += 0.5) {
    const {
      points: { beamStart, beamEnd, A, B },
      measurements,
    } = model.frame({ opening });
    assert.ok(Math.abs(measurements.beamChange - 2 * Math.min(opening, 180 - opening)) < 1e-7);
    const dot = (A.x - beamStart.x) * (beamEnd.x - B.x) + (A.y - beamStart.y) * (beamEnd.y - B.y);
    if (opening === 90) assert.ok(dot < 0);
    assert.ok(checkStageFrame(scene.input, { opening }, measurements).checked);
  }
  const child = reviseStage(scene, { version: scene.version, controls: [{ key: "opening", value: 60 }] });
  assert.ok(child.html, child.summary);
  assert.ok(Math.abs(child.verified.values.beamChange.value - 120) < 1e-7);
  const bad = structuredClone(scene.input);
  bad.objects.find((o) => o.type === "ray").from = "O";
  assert.throws(() => scanStage(bad), /光线/);
  const invalid = structuredClone(optics);
  invalid.points[3].ratio = 1.01;
  assert.throws(() => stageLab(invalid), /镜面/);
});

test("单镜采用真实光源，入射角以法线为基准，镜面外点不作为反射点", () => {
  const s = stageLab({
    title: "一道光",
    driver: "d",
    controls: [{ key: "d", min: -4, max: 4, value: 0 }],
    points: [
      { id: "O", x: -5, y: 0 },
      { id: "U", x: 5, y: 0 },
      { id: "A", x: 0, y: 0 },
      { id: "S", x: "d", y: 4, drag: "d" },
    ],
    optics: { surfaces: [{ edge: ["O", "U"], hit: "A" }], source: "S", span: 3 },
  });
  const model = stageCompiler(s.input);
  for (const d of [-4, 0, 4]) {
    const {
      measurements: m,
      points: { beamEnd },
    } = model.frame({ d });
    assert.ok(Math.abs(m.beamIncidence0 - (d ? 45 : 0)) < 1e-7);
    assert.ok(Math.abs(m.beamChange - (d ? 90 : 180)) < 1e-7);
    assert.ok(beamEnd.y > 0);
    assert.ok(Math.abs(beamEnd.x + (3 * d) / Math.hypot(d, 4)) < 1e-7);
  }
});

test("分段条件的等号归属独立于采样间距，显式拒绝链式比较", () => {
  const raw = {
    title: "分段运动",
    controls: [{ key: "a", min: 0, max: 360, value: 45 }],
    points: [{ id: "X", x: 0, y: "select(a<90, a*12/90, select(a<180,12,(360-a)*12/180))" }],
    readings: [
      { key: "val", expr: "X_y" },
      { key: "stage", expr: "select(a>=90,2,1)" },
    ],
    objects: [{ type: "ball", at: "X", r: 1 }],
  };
  const m = stageCompiler(stageLab(raw).input);
  for (const [a, val] of [
    [0, 0],
    [45, 6],
    [90, 12],
    [135, 12],
    [180, 12],
    [270, 6],
    [360, 0],
  ]) {
    assert.deepEqual(m.frame({ a }).measurements, { val, stage: a >= 90 ? 2 : 1 });
  }
  raw.points[0].y = "select(20<a<100,2,1)";
  assert.throws(() => stageLab(raw), /表达式/);
});

test("两种肘位的方位、相对转角和不可达距离来自各自公开的快照", () => {
  const a = composeStage({
    title: "双连杆",
    chain: {
      lengths: [4, 3],
      targets: [
        [4, 3],
        [8, 0],
      ],
    },
  });
  const [up, down, far] = a.verified.evidence.observations;
  assert.deepEqual([up.read.baseAngle, up.read.jointAngle], [0, 90]);
  assert.ok(Math.abs(down.read.baseAngle - 73.7397953) < 1e-6);
  assert.equal(down.read.jointAngle, -90);
  assert.deepEqual(far.goal, [8, 0]);
  assert.deepEqual(far.tip, [7, 0]);
  assert.equal(far.read.residual, 1);
});

test("交角超过直角时也按首尾传播方向的较小夹角读数", () => {
  const a = composeStage({ title: "反射方向", optics: { angles: [90, 60, 110] } });
  assert.deepEqual(
    a.verified.evidence.observations.map((o) => o.read.beamChange),
    [180, 120, 140],
  );
  const live = selected(a);
  const model = stageCompiler(live.input);
  for (const record of a.verified.evidence.observations) {
    const { measurements } = model.frame(record.set);
    assert.ok(Math.abs(measurements.beamChange - record.read.beamChange) < 1e-7);
  }
});

test("按原始装配修改连杆和齿轮，保留学生已转过的角度", () => {
  const stages = [
    [
      { title: "四杆", unit: "mm", linkage: { lengths: [20, 45, 40, 35], fixed: 4, crank: 1 } },
      { linkage: { lengths: [20, 43, 42, 35] } },
    ],
    [
      {
        title: "齿轮齿条",
        driver: "a",
        unit: "mm",
        controls: [{ key: "a", min: 0, max: 180, value: 45, unit: "°", label: "转角" }],
        points: [
          { id: "O", x: 0, y: 0 },
          { id: "A", x: -55, y: -20 },
          { id: "B", x: 55, y: -20 },
        ],
        objects: [{ type: "gear", r: 20, teeth: 24, at: "O", label: "主动轮" }],
        rolling: { kind: "rack", gear: "O", rack: ["A", "B"], side: "bottom" },
      },
      { objects: [{ index: 0, teeth: 32 }] },
    ],
  ];
  for (const [input, delta] of stages) {
    const a = composeStage(input);
    assert.ok(a.html, a.summary);
    const key = a.verified.driver;
    const before = selected(a, { [key]: 35 });
    const after = reviseStage(before, { version: before.version, ...delta });
    assert.ok(after.html, after.summary);
    assert.equal(selected(after).defaults[key], 35);
    if (delta.objects) assert.equal(selected(after).input.rolling.teeth, 32);
    else assert.deepEqual(selected(after).input.assembly.lengths, [20, 43, 42, 35]);
  }
});

test("局部改写轨迹后重算向量；截短时间时舍弃越界的原始时刻", () => {
  const result = composeStage({
    title: "平面轨迹",
    unit: "m",
    motion: { x: "3*t", y: "2*t^2", range: [0, 3], times: [1, 0, 2] },
  });
  assert.deepEqual(result.verified.evidence.initial.decomposition, [3.2, 2.4]);
  const before = selected(result, { t: 1.5 });
  const b = reviseStage(before, { version: before.version, motion: { y: "t^3" } });
  assert.ok(b.html, b.summary);
  assert.equal(selected(b).defaults.t, 1.5);
  assert.equal(b.verified.evidence.initial.read.vy, 6.75);
  const c = reviseStage(before, { version: before.version, motion: { range: [0, 0.25] } });
  assert.equal(selected(c).defaults.t, 0);
  const halt = composeStage({
    title: "回转点",
    unit: "m",
    motion: { x: "t^2", y: "t^3", range: [-1, 1], initial: 0 },
  });
  assert.equal(halt.verified.evidence.initial.decomposition, null);
});

test("允许可见条件使用关系运算，拒绝程序和属性表达式", () => {
  const base = structuredClone(arm);
  base.objects[0].show = "height>0.1";
  const model = stageCompiler(stageLab(base).input);
  assert.equal(
    model.frame({ height: 0, bend: 1 }).objects.some((o) => o.index === 0),
    false,
  );
  assert.equal(
    model.frame({ height: 1, bend: 1 }).objects.some((o) => o.index === 0),
    true,
  );
  for (const show of ["height>=0;fetch(1)", "window.value>2", "height>0>0"]) {
    base.objects[0].show = show;
    assert.throws(() => stageLab(base));
  }
});

test("同名量和函数按词法分离，核对步序、临界值和等价读数", () => {
  const scene = {
    title:"步进与信号",
    driver:"step",
    controls:[{key:"step",min:0,max:4,value:1,step:1,discrete:true,label:"时刻"}],
    values:[{key:"ceil",expr:"ceil(step / 2)"},{key:"max",expr:"max(0, 2 - step)"}],
    points:[{id:"A",x:"step",y:"ceil",drag:"step"},{id:"B",x:0,y:"-max"}],
    objects:[{type:"point",at:"A"},{type:"line",from:"A",to:"B"}],
    readings:[{key:"ceil",expr:"ceil( step/2 )"},{key:"switched",expr:"step(step-2)"},{key:"max",expr:"max"}],
    stops:[{title:"阈值",set:{step:2}}]
  };
  const lab=stageLab(scene);
  assert.deepEqual(lab.defaults,{step:1});
  const sim = stageCompiler(lab.input);
  for(let step=0;step<=4;step++) {
    const frame=sim.frame({step});
    assert.deepEqual(frame.measurements,{ceil:Math.ceil(step/2),switched:Number(step>=2),max:Math.max(2-step,0)});
  }
  for(const bad of ["step(1,2)","max.apply(1,2)","2 step","step.constructor","step(step)(1)","unbound(1)"]) {
    assert.throws(()=>stageLab({...scene,readings:[{key:"q",expr:bad}]}),bad);
  }
  assert.throws(()=>stageLab({...scene,readings:[{key:"max",expr:"max(2,step)"}]}),/重复/);
});
