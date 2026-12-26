import test from "node:test";
import assert from "node:assert/strict";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { compileSystem } from "./stage-system.mjs";

function source(system) {
  const [x, y] = system.unknowns;
  return {
    title: "联立约束下的端点",
    controls: [{ key: "m", min: 1, max: 5, value: 2, label: "参数" }],
    system,
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "A", x, y: y ?? 0 },
    ],
    objects: [{ type: "line", from: "O", to: "A" }],
    readings: system.unknowns.map((key) => ({ key, label: "解" + key })),
  };
}
const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), a + " ≠ " + b);

test("每次拖动先解含参约束，再以原式核对画布上实际使用的解", () => {
  const args = source({ unknowns: ["u", "v"], equations: ["m*u+v=F", "u-v=2"] });
  args.values = [{ key: "F", expr: "3*m" }];
  assert.equal(composeStage(args).error, undefined);
  const { input } = stageLab(args);
  const saved = JSON.parse(JSON.stringify(input));
  const model = stageCompiler(saved);
  const frames = [];
  for (let i = 0; i <= 128; i++) {
    const m = 1 + (4 * i) / 128;
    const f = model.frame({ m });
    const { u, v } = f.measurements;
    close(v, m / (m + 1));
    close(u, v + 2);
    close(f.points.A.x, u);
    close(f.points.A.y, v);
    frames.push(f.measurements);
  }
  assert.deepEqual(model.frame({ m: 1 }).measurements, frames[0]);
  // If a later edit changes a generated coefficient, the original equation
  // must still detect the discrepancy even though the altered system solves.
  saved.values.find((row) => row.expr === "m").expr = "m+1";
  assert.throws(() => stageCompiler(saved).frame({ m: 2 }), /联立约束 1/);
});

test("按变量名提取隐式等式，允许未知量出现在两侧、嵌套括号与独立非线性系数", () => {
  const data = source({
    unknowns: ["x"],
    equations: ["-(m+1)*(x-3)+2*x/3=sin(m)*x+1.2e-2"],
  });
  const model = stageCompiler(stageLab(data).input);
  for (const m of [1, 2.8, 4.9]) {
    const expected = (3 * (m + 1) - 0.012) / (m + 1 - 2 / 3 + Math.sin(m));
    close(model.frame({ m }).measurements.x, expected);
  }
  const sides = source({ unknowns: ["x"], rows: [{ left: "(1+m)*(2+x)", right: "3*x-1+2*x*m" }] });
  close(stageCompiler(stageLab(sides).input).frame({ m: 2 }).measurements.x, 7 / 4);
});

test("随操纵量改变配置的四元系统逐帧换主元，单次异常不能污染上一个解", () => {
  const args = source({
    unknowns: ["a", "b", "c", "d"],
    rows: [
      { coefficients: ["m-3", 1, 0, 0], rhs: "(m-3)*m+2" },
      { coefficients: [1, 0, 0, 0], rhs: "m" },
      { coefficients: [0, 1, "m-3", 0], rhs: "2+(m-3)*(-3)" },
      { coefficients: ["m", 0, 1, 1], rhs: "m^2-3+4" },
    ],
  });
  assert.throws(() => stageLab(args), /不独立|退化/);
  // Replay a previously valid scene whose range has since been extended.
  args.controls[0].max = 2.5;
  const { input } = stageLab(args);
  input.controls[0].max = 5;
  const model = stageCompiler(input);
  for (const m of [4, 2.5, 3, 2.5, 4, 1, 5]) {
    if (m === 3) {
      assert.throws(() => model.frame({ m }), /不独立|退化/);
      continue;
    }
    const { a, b, c, d } = model.frame({ m }).measurements;
    close(a, m);
    close(b, 2);
    close(c, -3);
    close(d, 4);
  }
});

test("接触高度参与符号约束，改变臂长后角速度重算", () => {
  const args = source({
    unknowns: ["vel", "spin"],
    rows: [
      { contactY: "m/2", speed: 2 },
      { contactY: "-m/2", speed: -4 },
    ],
  });
  const model = stageCompiler(stageLab(args).input);
  for (const m of [1, 2, 3, 5]) {
    const { vel, spin } = model.frame({ m }).measurements;
    close(vel, -1);
    close(spin, -6 / m);
  }
});

test("不能把有限个状态数值吻合的非线性项作为线性约束，也不能读未声明量", () => {
  for (const eq of [
    "x*x=2",
    "x/(1+x)=2",
    "x^(1+1)=2",
    "m^x=9",
    "abs(x)=m",
    "x*(x-1)*(x-2)=0",
    "x=1=2",
    "m*x=undeclared",
    "x+1=2;alert(3)",
    "x=({}).foo",
  ]) {
    const args = source({ unknowns: ["x"], equations: [eq] });
    assert.throws(() => stageLab(args), Error, eq);
  }
  for (const system of [
    { unknowns: ["x"], rows: [{ coefficients: ["x"], rhs: 1 }] },
    { unknowns: ["x"], equations: ["x=m"], rows: [{ coefficients: [1], rhs: 2 }] },
    { unknowns: ["x"], equations: ["x=x+1"] },
    { unknowns: ["x", "y"], equations: ["x+y=m", "2*x+2*y=1"] },
    { unknowns: ["x", "y"], equations: ["x+y=m", "x+1.00000000000001*y=1"] },
  ]) {
    assert.throws(() => stageLab(source(system)));
  }
});

test("系数全零、精度丢失与循环依赖不得静默伪造唯一解", () => {
  assert.throws(() => stageLab(source({ unknowns: ["u"], equations: ["(m-3)*u=4"] })), /全为零/);
  const cyclic = source({ unknowns: ["u"], equations: ["k*u=1"] });
  cyclic.values = [{ key: "k", expr: "2*u" }];
  assert.throws(() => stageLab(cyclic), /循环依赖/);
  const input = { controls: [], values: [], checks: [] };
  assert.throws(() => compileSystem(input, { unknowns: ["v"], equations: ["v^2=3"] }), /线性/);
  assert.deepEqual(input, { controls: [], values: [], checks: [] });
});

test("区间内部的孤立奇异点不能被粗采样跳过，离散操作只核验可达档位", () => {
  const args = source({
    unknowns: ["u", "v"],
    equations: ["u+(m-2.1234567)*v=2*m", "u+(m-2.1234567)*(1+m-2.1234567)*v=2*m+(m-2.1234567)^2"],
  });
  const bad = source({ unknowns: ["u", "v"], equations: ["u+(m-2.1234567)*v=m", "(m-2.1234567)*u=1"] });
  assert.throws(() => stageLab(bad), /可达范围内退化/);
  assert.throws(() => stageLab(args), /可达范围内退化/);
  Object.assign(args.controls[0], { discrete: true, step: 1 });
  const m = stageCompiler(stageLab(args).input);
  for (const tick of [1, 2, 3, 4, 5]) close(m.frame({ m: tick }).measurements.v, 1);
});

function mismatchedScene() {
  const data = source({ unknowns: ["u", "v"] });
  delete data.system;
  data.values = [
    { key: "F", expr: "3*m" },
    { key: "u", expr: "F/3" },
    { key: "v", expr: "F/2" },
  ];
  data.checks = [
    { label: "总量", left: "m*u+v", right: "F" },
    { label: "差值", left: "u-v", op: "eq", right: 2 },
    { label: "非负", left: "v", op: "ge", right: 0 },
  ];
  return data;
}

test("独立联立约束失败后只替换求解式，保留未知量以外的定义及全部检查", () => {
  const data = mismatchedScene();
  const before = structuredClone(data);
  const lab = stageLab(data);
  assert.deepEqual(data, before);
  assert.deepEqual(lab.verification.solvedOutputs, ["u", "v"]);
  assert.deepEqual(lab.input.checks, data.checks);
  assert.deepEqual(lab.repairedSource.values, [data.values[0]]);
  assert.deepEqual(lab.repairedSource.points, data.points);
  const saved = JSON.parse(JSON.stringify(lab.repairedSource));
  const fresh = stageLab(saved);
  assert.equal(fresh.repairedSource, undefined);
  assert.deepEqual(lab.input, fresh.input);
  const model = stageCompiler(lab.input);
  for (let i = 0; i <= 100; i++) {
    const m = 1 + i / 25;
    const frame = model.frame({ m });
    close(frame.points.A.x, 2 + m / (m + 1));
    close(frame.measurements.v, m / (m + 1));
  }
  const tool = composeStage(data);
  assert.equal(tool.error, undefined);
  assert.deepEqual(tool.verified.verification.solvedOutputs, ["u", "v"]);
});

test("从投影读数恢复原变量名，区分独立的值和控制量", () => {
  const data = mismatchedScene();
  data.readings = [
    { key: "left", label: "左", expr: "u" },
    { key: "right", label: "右", expr: "v" },
  ];
  const lab = stageLab(data);
  assert.deepEqual(
    lab.input.readings.map((r) => r.key),
    ["left", "right"],
  );
  close(lab.initial.left, 8 / 3);
  close(lab.initial.right, 2 / 3);
});

test("手动修订、欠定、不独立、静态样本、测量量和非线性条件均不可悄悄拟合", () => {
  assert.throws(() => stageLab(mismatchedScene(), { state: { m: 1 } }), /约束未满足/);
  for (const edit of [
    (d) => d.checks.splice(1, 1),
    (d) => (d.checks[1].left = "m*u+v"),
    (d) => (d.checks[0] = { left: "u+v", right: 4 }),
    (d) => (d.values[1].expr = 4),
    (d) => (d.values[1].expr = "m"),
    (d) => (d.checks[1].left = "u*v"),
    (d) => (d.checks[2].right = 1),
    (d) => (d.readings[0] = { key: "span", distance: ["O", "A"] }),
    (d) => (d.checks[1] = { left: "u", right: 2 }),
    (d) => d.checks.push({ left: "m*u+v", right: 0 }),
  ]) {
    const data = mismatchedScene();
    edit(data);
    assert.throws(() => stageLab(data), /约束未满足|退化|线性|独立/);
  }
});

test("控件 e 在等式和矩阵两种行格式中都绑定到同一滑杆，并保留科学计数法", () => {
  for (const name of ["rows", "equations"]) {
    for (const row of ["e*u=1e-2", { left: "e*u", right: "1e-2" }, { coefficients: ["e"], rhs: "1e-2" }]) {
      const data = source({ unknowns: ["u"], [name]: [row] });
      data.controls[0].key = "e";
      const { input } = stageLab(data);
      const model = stageCompiler(input);
      for (const e of [1, 3.5, 5])
        close(model.frame({ [input.controls[0].key]: e }).measurements.u, 0.01 / e);
    }
  }
});

test("不能绕开从图中测得的位置，即使这一读数还依赖驱动量", () => {
  const data = mismatchedScene();
  data.points.push({ id: "B", x: "m", y: 1 });
  data.values.push({ key: "len", expr: "hypot(B_x,B_y)" });
  data.values[1].expr = "len+m";
  assert.throws(() => stageLab(data), /约束未满足/);
});

test("初态恰好满足的错误公式在后续档位暴露后仍可重建，正确原式保持不动", () => {
  const data = mismatchedScene();
  data.values[1].expr = "m+2/3";
  data.values[2].expr = "m/3";
  const lab = stageLab(data);
  assert.deepEqual(lab.verification.solvedOutputs, ["u", "v"]);
  data.values[1].expr = "m/(m+1)+2";
  data.values[2].expr = "m/(m+1)";
  assert.equal(stageLab(data).repairedSource, undefined);
});

test("附加测量问题不会阻断联立方程修复，原问题与约束均保持不变", () => {
  const data = mismatchedScene();
  data.queries = [{ op: "at", value: 3, read: "u" }];
  const lab = stageLab(data);
  assert.deepEqual(lab.verification.solvedOutputs, ["u", "v"]);
  assert.deepEqual(lab.repairedSource.queries, data.queries);
  assert.deepEqual(lab.input.checks, data.checks);
  close(stageCompiler(lab.input).frame({ m: 3 }).measurements.u, 2.75);
});

test("约束已齐而漏给求解式时，按未绑定的具名读数补出唯一方程组", () => {
  for (const useChecks of [true, false]) {
    const data = mismatchedScene();
    data.values = [data.values[0]];
    if (!useChecks) {
      data.system = { equations: ["m*u+v=F", "u-v=2"] };
      data.checks = data.checks.slice(2);
    }
    const before = structuredClone(data);
    const lab = stageLab(data);
    assert.deepEqual(data, before);
    for (const given of data.checks) assert.ok(lab.input.checks.some(c => c.label === given.label));
    for (const m of [1, 2.2, 3.9, 5]) {
      const {measurements, points} = stageCompiler(lab.input).frame({m});
      close(points.A.x, 2 + m / (m + 1));
      close(measurements.v, m / (m + 1));
    }
  }
});

test("漏列名的系数矩阵、几何测量、秩亏或非线性条件均不能猜解", () => {
  for (const edit of [
    d => d.checks.splice(1, 1),
    d => d.checks[1].left = "m*u+v",
    d => d.checks[1].left = "u*v",
    d => d.readings[0].distance = ["O", "A"],
    d => d.system = {equations: [{coefficients:[1,1],rhs:4},{coefficients:[1,-1],rhs:2}]},
    d => d.checks[2].right = 1,
    d => d.values.push({key:"u",expr:"m"}),
  ]) {
    const data = mismatchedScene();
    data.values = [data.values[0]];
    edit(data);
    assert.throws(() => stageLab(data));
  }
});
