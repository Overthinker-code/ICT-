import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { normalizeStage } from "./stage-recovery.mjs";
import { stageLab } from "./stage-tool.mjs";

const basic = () => ({
  title: "位移",
  controls: [{ key: "t", min: 0, max: 4, value: 1, unit: "s" }],
  values: [{ key: "dx", expr: "2*t" }],
  points: [{ id: "A", x: "dx", y: 1 }],
  objects: [{ type: "point", at: "A" }],
  readings: [{ key: "dist", expr: "A_x", label: "横向位移", unit: "cm" }],
});
const compile = (s) => stageCompiler(stageLab(s).input);

test("比较结果是 0 或 1，嵌套分段、等号边界与显式 select 分支一致", () => {
  const s = basic();
  s.readings = [
    { key: "open", expr: "(A.x≥4)" },
    { key: "state", expr: "t < 1 ? 1 : t == 1 ? 2 : 3" },
    { key: "sign", expr: "2*(t > 1 ? 1 : -1)" },
    { key: "cap", expr: "if(max(t,0) < 2,t,2)" },
    { key: "direct", expr: "select(t<1,42,9)" },
  ];
  const m = compile(s);
  for (const t of [0, 0.999, 1, 1.99, 2, 4]) {
    assert.deepEqual(m.frame({ t }).measurements, {
      open: Number(2 * t >= 4),
      state: t < 1 ? 1 : t === 1 ? 2 : 3,
      sign: t > 1 ? 2 : -2,
      cap: Math.min(t, 2),
      direct: t < 1 ? 42 : 9,
    });
  }
  for (const expr of ["0<t<4", "t?1:0", "t==0?1:1/t", "if(select(t>0,1,0),1,0)", "t<1?globalThis.X:2"]) {
    assert.throws(() => compile({ ...basic(), readings: [{ key: "v", expr }] }), expr);
  }
});

test("参数曲线只绑定局部坐标，范围仍取滑块；不捕获未知量、全局量或保留名", () => {
  const curve = { type: "curve", param: "t", domain: [0, "t+1"], x: "t", y: "t*t+1e-3" };
  const s = { ...basic(), objects: [curve] };
  const m = compile(s);
  for (const t of [0, 1.5, 4]) {
    const f = m.frame({ t });
    assert.equal(f.measurements.dist, 2 * t);
    assert.deepEqual(f.objects[0].nodes.at(-1), { x: t + 1, y: (t + 1) ** 2 + 1e-3 });
  }
  const change = (patch) => compile({ ...s, objects: [{ ...curve, ...patch }] });
  assert.equal(change({ param: "u", x: "v", y: "t*v" }).frame({ t: 3 }).objects[0].nodes.at(-1).y, 12);
  for (const patch of [
    { param: "u" },
    { param: "u", x: "v", y: "k*v" },
    { param: "pi" },
    { param: "constructor" },
    { param: "u", x: "u", y: "1/(u-.1201)" },
  ])
    assert.throws(() => change(patch));
});

test("狭窄开关区间独立取样，精确命中临界值也会触发约束复核", () => {
  const s = basic();
  s.values[0].expr = "t>0.33331 and t<0.33332 ? 1 : 0";
  const m = compile(s);
  assert.equal(m.frame({ t: 0.333315 }).points.A.x, 1);
  assert.equal(m.frame({ t: 0.33332 }).points.A.x, 0);
  s.checks = [{ left: "select(t==0.33332,2,0)", right: 0 }];
  assert.throws(() => compile(s), /约束未满足/);
});

test("初始振幅为零时固定其他参数独立验证驱动，只有读数变化仍拒绝", () => {
  const s = basic();
  s.controls.push({ key: "amp", min: 0, max: 2, value: 0 });
  s.values[0].expr = "amp*sin(2*pi*t)";
  assert.equal(compile(s).frame({ t: 0.25, amp: 2 }).points.A.x, 2);
  s.values[0].expr = "amp";
  s.readings.push({ key: "time", expr: "t" });
  assert.throws(() => compile(s), /没有响应/);
});

test("表按单项、具名映射或嵌套 JSON 提供时，保持时序、标签、量纲和原始声明", () => {
  const s = {
    title: "面积",
    controls: { t: { min: 1, max: 4, step: 0.5, initial: 1 } },
    points: JSON.stringify({ A: [0, 0], B: ["t", 0], C: { x: "B.x", y: "B.x × 2" } }),
    objects: { type: "polygon", points: ["A", "B", "C"], label: "A.x 不改", readout: "面内面积" },
    readings: { S: { area: ["A", "B", "C"], label: "面内面积", unit: "cm²" } },
    checks: [{ label: "比例", left: "C.y−2×B.x", op: "eq", right: 0 }],
  };
  const prior = structuredClone(s),
    n = normalizeStage(s);
  assert.deepEqual(s, prior);
  assert.deepEqual(normalizeStage(n), n);
  assert.deepEqual(n.objects[0], { type: "area", points: ["A", "B", "C"], label: "A.x 不改", readout: "S" });
  const m = compile(s);
  for (let t = 1; t <= 4; t += 0.5) {
    const f = m.frame({ t });
    assert.equal(f.measurements.S, t ** 2);
    assert.deepEqual(f.points.C, { x: t, y: 2 * t });
  }
});

test("无锚点声明时只组装已定义的两轴；片段坐标不能代替完整点", () => {
  const s = {
    ...basic(),
    values: { P_x: "t", P_y: "3*t", Q_x: "P.x+1", Q_y: "P.y−1" },
    points: [],
    objects: JSON.stringify([
      { type: "segment", start: "P", end: "Q" },
      { type: "circle", center: "P", radius: 0.1 },
    ]),
    readings: [{ key: "d", distance: ["P", "Q"] }],
  };
  const m = compile(s);
  for (const t of [0, 1, 2.5, 4]) {
    const f = m.frame({ t });
    assert.deepEqual(f.objects[0].nodes, [
      { x: t, y: 3 * t },
      { x: t + 1, y: 3 * t - 1 },
    ]);
    assert.ok(Math.abs(f.measurements.d - Math.SQRT2) < 1e-9);
  }
  delete s.values.Q_y;
  assert.throws(() => compile(s), /先定义锚点|未声明/);
});

test("先用读数驱动锚点时按依赖提升纯公式，显示顺序不动，循环仍报错", () => {
  const s = {
    ...basic(),
    controls: [{ id: "t", min: 0, max: 4, default: 2 }],
    values: { dx: "gap+2" },
    readings: [
      { key: "dist", expr: "A.x" },
      { key: "gap", expression: "speed*t" },
      { id: "speed", formula: "2+1e-2" },
    ],
  };
  const m = compile(s);
  assert.deepEqual(
    m.readings.map((r) => r.key),
    ["dist", "gap", "speed"],
  );
  for (const t of [0, 1, 2, 4]) assert.equal(m.frame({ t }).measurements.dist, 2.01 * t + 2);
  s.readings[2].formula = "A.x";
  assert.throws(() => compile(s), /循环依赖/);
});

test("等义变换不掩盖错误公式、非法属性、歧义标注、零点与约束冲突", () => {
  for (const expr of ["A.z", "A.x.extra", "A.constructor", "globalThis.key", "A[x]", "X.x", "3π", "Q...x"]) {
    const s = basic();
    s.readings[0].expr = expr;
    assert.throws(() => compile(s));
  }
  const s = basic();
  s.objects[0].readout = "横向位移";
  s.readings.push({ key: "D", label: "横向位移", expr: "t" });
  assert.throws(() => compile(s), /readout/);
  assert.throws(
    () => compile({ ...basic(), controls: [{ key: "t", min: 1, max: 4, default: 2, initial: 3 }] }),
    /初始值/,
  );
  assert.throws(() => compile({ ...basic(), points: { P: { id: "A", x: "dx", y: 1 } } }), /有限数组/);
  assert.throws(() => compile({ ...basic(), points: { A: ["dx", "1÷t"] } }), /定义域|零|范围/);
  assert.throws(
    () => compile({ ...basic(), checks: [{ left: "A.x", right: "t", op: "eq", label: "关系" }] }),
    /约束未满足/,
  );
});
