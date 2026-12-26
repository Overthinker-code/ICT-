import test from "node:test";
import assert from "node:assert/strict";
import { queryStage } from "./stage-evidence.mjs";
const scene = (expr, min = 0, max = 1, value = 0.25, unit = "m") => ({
  verification: { checked: true, ok: true },
  driver: "t",
  controls: [{ key: "t", label: "时间", unit: "s", min, max, value }],
  stage: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "P", x: "1+t", y: 2 },
    ],
    objects: [{ type: "line", from: "A", to: "P" }],
    readings: [{ key: "q", label: "测量值", unit, expr }],
  },
});
const q = (v, threshold = 0) =>
  queryStage(
    v,
    ["above", "below", "min", "max"].map((op) => ({
      read: "q",
      op,
      ...(["above", "below"].includes(op) && { value: threshold }),
    })),
  );

import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
const cars = {
  title: "最近距离",
  unit: "m",
  driver: "time",
  controls: [{ key: "time", label: "时间", unit: "s", min: 0, max: 20, value: 0 }],
  points: [
    { id: "A", x: "-90+6*time", y: 0 },
    { id: "B", x: 0, y: "-120+10*time" },
  ],
  objects: [
    { type: "point", at: "A" },
    { type: "point", at: "B" },
    { type: "line", from: "A", to: "B" },
  ],
  readings: [{ key: "gap", label: "车距", unit: "m", distance: ["A", "B"] }],
};
const panel = {
  title: "遮光板",
  unit: "cm",
  driver: "x",
  controls: [{ key: "x", label: "水平位移", unit: "cm", min: -3, max: 3, value: 0 }],
  points: [
    { id: "A", x: -1, y: -2 },
    { id: "B", x: 1, y: -2 },
    { id: "C", x: 1, y: 2 },
    { id: "D", x: -1, y: 2 },
    { id: "P", x: "x", y: 0, drag: "x" },
  ],
  objects: [
    { type: "area", points: ["A", "B", "C", "D"], shape: "plate" },
    { type: "circle", at: "P", r: 1, shape: "disk" },
  ],
  readings: [{ key: "lit", label: "有效受光面积", unit: "cm²", overlap: ["disk", "plate"] }],
};
const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " ≠ " + expected);
const range = (from, to, leftClosed = false, rightClosed = false) => ({ from, to, leftClosed, rightClosed });

test("相向驶近路口的车距由图元复算，查询不篡改题设或采用旧读数", () => {
  const { verified } = composeStage(cars);
  const current = { ...verified, values: { gap: 99999 } };
  const before = structuredClone(current);
  const [interval, min, max, point] = queryStage(current, [
    { read: "gap", op: "below", value: 20, unit: "m" },
    { read: "gap", op: "min", unit: "m" },
    { read: "gap", op: "max" },
    { read: "gap", op: "at", value: 1, unit: "s" },
  ]);
  assert.deepEqual(current, before);
  assert.equal(interval.driver, "time");
  assert.equal(interval.unit, "m");
  assert.equal(interval.driverUnit, "s");
  assert.equal(interval.approximate, true);
  assert.equal(interval.threshold, 20);
  assert.equal(interval.intervals.length, 1);
  const d = Math.sqrt(3480 ** 2 - 4 * 136 * 22100);
  const [entry] = interval.intervals;
  close(entry.from, (3480 - d) / 272);
  close(entry.to, (3480 + d) / 272);
  assert.equal(entry.leftClosed || entry.rightClosed, false);
  close(min.at, 3480 / 272, 1e-6);
  close(min.value, Math.hypot(90 - 6 * min.at, 120 - 10 * min.at));
  assert.equal(max.at, 0);
  assert.equal(max.value, 150);
  close(point.value, Math.hypot(84, 110));
});

test("可拖动圆窗扫过板面，半圆面积和相切位置由相交几何独立复算", () => {
  const { verified } = composeStage(panel);
  const [half, any, full, at] = queryStage(verified, [
    { read: "lit", op: "above", value: Math.PI / 2, unit: "cm²" },
    { read: "lit", op: "above", value: 0 },
    { read: "lit", op: "max" },
    { read: "lit", op: "at", value: 1, unit: "cm" },
  ]);
  close(half.intervals[0].from, -1);
  close(half.intervals[0].to, 1);
  assert.deepEqual(any.intervals, [range(-2, 2)]);
  close(full.at, 0);
  close(full.value, Math.PI);
  close(at.value, Math.PI / 2);
});

test("严格阈值同时处理端点、平台、切触和空集", () => {
  assert.deepEqual(q(scene("t"))[0].intervals, [range(0, 1, false, true)]);
  assert.deepEqual(q(scene("1-t"))[0].intervals, [range(0, 1, true, false)]);
  assert.deepEqual(q(scene("max(0,t-.413)"))[0].intervals, [range(0.413, 1, false, true)]);
  const [high, low] = q(scene("(t-.37)^2"));
  assert.deepEqual(high.intervals, [range(0, 0.37, true), range(0.37, 1, false, true)]);
  assert.deepEqual(low.intervals, []);
  const [a, b, min, max] = q(scene("0"));
  assert.deepEqual(a.intervals, []);
  assert.deepEqual(b.intervals, []);
  assert.equal(min.value, 0);
  assert.equal(max.value, 0);
});

test("周期终点舍入与微弱真信号相区分", () => {
  const [above, below, min, max] = q(scene("sin(2*pi*t)"));
  assert.deepEqual(above.intervals, [range(0, 0.5)]);
  assert.deepEqual(below.intervals, [range(0.5, 1)]);
  close(min.at, 0.75);
  close(max.at, 0.25);
  assert.deepEqual(q(scene("1e-10*t"))[0].intervals, [range(0, 1, false, true)]);
  assert.deepEqual(q(scene("select(t<.5,.0001,1000000000)"))[0].intervals, [range(0, 1, true, true)]);
});

test("阶跃保留开闭区间、孤立值与极窄开关窗口", () => {
  assert.deepEqual(q(scene("select(t<.317,0,select(t<.317001,1,0))"), 0.5)[0].intervals, [
    range(0.317, 0.317001, true, false),
  ]);
  assert.deepEqual(q(scene("select(t==.327,1,0)"))[0].intervals, [range(0.327, 0.327, true, true)]);
  assert.deepEqual(q(scene("select(t<=0,1,0)"))[0].intervals, [range(0, 0, true, true)]);
});

test("其余参数固定，两个非字面根落在同一网格内仍可找到", () => {
  let seed = 549;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 24; i++) {
    const u = random() * 0.95,
      v = u + 10 ** (-1 - 6 * random()) * 0.45;
    const plan = scene("(t-u)*(t-v)");
    plan.controls.push(
      { key: "u", label: "A", min: -1, max: 2, value: u },
      { key: "v", label: "B", min: -1, max: 2, value: v },
    );
    const [, below] = q(plan);
    assert.deepEqual(below.fixed, { u, v });
    assert.equal(below.intervals.length, 1);
    close(below.intervals[0].from, u);
    close(below.intervals[0].to, v);
  }
});

test("奇点、高频或超过扫描预算不声称空集，独立点读数仍可返回", () => {
  for (const expr of ["1/(t-.5)", "sin(100*pi*t)", "sin(320*pi*t)"]) {
    const result = queryStage(scene(expr), [
      { read: "q", op: "above", value: 0 },
      { read: "q", op: "at", value: 1 },
    ]);
    assert.equal(result.length, 1);
    assert.equal(result[0].op, "at");
    close(result[0].value, expr.startsWith("1") ? 2 : 0);
  }
});

test("拒绝单位错配、未核实图形、离散轴的不可达设置、未知读数和越界位置，限制查询个数", () => {
  const plan = scene("t");
  const point = { read: "q", op: "at", value: 0 };
  assert.deepEqual(
    queryStage(plan, [
      { ...point, unit: "m" },
      { ...point, op: "above", unit: "s" },
      { ...point, value: NaN },
      { ...point, value: 1.01 },
      { ...point, read: "constructor" },
      { ...point, op: "eval" },
    ]),
    [],
  );
  assert.equal(
    queryStage(
      plan,
      Array.from({ length: 99 }, (_, i) => ({ ...point, value: i / 100 })),
    ).length,
    6,
  );
  assert.deepEqual(queryStage({ ...plan, verification: { checked: true, ok: false } }, [point]), []);
  assert.deepEqual(queryStage(null, [point]), []);
  Object.assign(plan.controls[0], { discrete: true, step: 0.25 });
  assert.deepEqual(queryStage(plan, [{ ...point, value:0.1 }]), []);
  assert.equal(queryStage(plan,[point])[0].value, 0);
});

test("分点坐标和倒序中间量逐项展开，读取其它读数且固定参数", () => {
  const v = scene("base*(1-t)+M_y/2");
  v.controls.push({ key: "k", label: "尺度", value: 3, min: 1, max: 4 });
  v.stage.values = [
    { key: "offset", expr: "P_x+t" },
    { key: "local", expr: "k*t" },
  ];
  v.stage.points = [
    { id: "M", between: ["A", "P"], ratio: "t/2" },
    { id: "P", x: "1+local", y: "offset" },
    { id: "A", x: 1, y: 1 },
  ];
  v.stage.readings.push({ key: "base", label: "横坐标", expr: "M_x" });
  // M_x=1+1.5t², M_y=1+2t².
  const rows = q(v);
  assert.equal(rows.length, 4);
  for (const r of rows) assert.deepEqual(r.polynomialAscending, [1.5, -1, 2.5, -1.5]);
  v.controls[1].value = 1;
  assert.deepEqual(q(v)[0].polynomialAscending, [1.5, -1, 1, -0.5]);
});

test("有理系数、常数、自引同名中间量、科学计数法、乘幂运算顺序", () => {
  const v = scene("q");
  v.stage.values = [{ key: "q", expr: "1/3-1e-3*t^2+(t-.1)^3" }];
  const [a] = queryStage(v, [{ read: "q", op: "at", value: 0.25 }]);
  assert.deepEqual(a.polynomialAscending, [997 / 3000, 0.03, -0.301, 1]);
  assert.deepEqual(q(scene("0"))[0].polynomialAscending, [0]);
  assert.deepEqual(q(scene("-t^2+2*t^2"))[0].polynomialAscending, [0, 0, 1]);
});

test("无符号证明时不以采样拟合冒充多项式，数值查询仍可用", () => {
  for (const expr of [
    "select(t<.99999,t,t*.8)",
    "1/(1+t)",
    "cos(t)",
    "t^4",
    "abs(t)",
    "sqrt(t^2)",
    "(1e12+t/1000)-1e12",
  ]) {
    const [row] = queryStage(scene(expr), [{ read: "q", op: "at", value: 0 }]);
    assert.equal("polynomialAscending" in row, false, expr);
  }
  const [dist] = queryStage(composeStage(cars).verified, [{ read: "gap", op: "min" }]);
  assert.equal("polynomialAscending" in dist, false);
});

test("控件限定的窄开关窗口和禁用读数", () => {
  const v = scene("select(t<u,0,select(t<v,1,0))");
  v.controls.push(
    { key: "u", label: "开", value: 0.435621, min: 0, max: 1 },
    { key: "v", label: "关", value: 0.435622, min: 0, max: 1 },
  );
  assert.deepEqual(q(v, 0.5)[0].intervals, [range(0.435621, 0.435622, true)]);
  const w = scene("t");
  w.stage.span = {};
  w.stage.readings[0].key = "height";
  assert.deepEqual(queryStage(w, [{ read: "height", op: "at", value: 0.5 }]), []);
});

test("解析切点确定开端点，浮点极值附近不会多出一小段平台", () => {
  const [, below] = q(scene("t*(1-t)"), 0.25);
  assert.deepEqual(below.intervals, [range(0, 0.5, true), range(0.5, 1, false, true)]);
  const [high, , min] = q(scene("(t-1/3)^2"));
  assert.deepEqual(high.intervals, [range(0, 1 / 3, true), range(1 / 3, 1, false, true)]);
  assert.equal(min.at, 1 / 3);
  assert.equal(min.value, 0);
});

test("切点和相邻穿越根各自独立", () => {
  const [above, below] = q(scene("(t-.3)^2*(t-.30000002)"));
  assert.deepEqual(above.intervals, [range(0.30000002, 1, false, true)]);
  assert.deepEqual(below.intervals, [range(0, 0.3, true), range(0.3, 0.30000002)]);
});

test("显式读数和其它读数的转折点参与同一轮极值与窄区间搜索", () => {
  const target = Math.SQRT2 / 3;
  const v = scene("max(0,1-10000*abs(t-sqrt(2)/3))");
  const queries = [
    { read: "q", op: "max" },
    { read: "q", op: "above", value: 0.5 },
    { read: "q", op: "at", value: target },
  ];
  const [peak, above, probe] = queryStage(v, queries);
  assert.equal(peak.value, 1);
  assert.equal(peak.at, probe.at);
  assert.equal(peak.value, probe.value);
  assert.equal(above.sampledOnly, true);
  assert.equal(above.intervals.length, 1);
  close(above.intervals[0].from, target - 0.00005, 1e-13);
  close(above.intervals[0].to, target + 0.00005, 1e-13);
  assert.deepEqual(queryStage(v, [...queries].reverse()), [probe, above, peak]);

  const w = scene("max(0,1-10000*abs(t-.137*3.1))");
  w.stage.readings.push({ key: "other", label: "高度", expr: "-(t-.137*3.1)^2" });
  const [best, other] = queryStage(w, [queries[0], { read: "other", op: "max" }]);
  close(best.at, other.at);
  close(best.value, 1);
});

test("两个网格都跨过的分数时刻也可定位，未知跳跃边界不得声称没有事件", () => {
  const queries = [{ read: "q", op: "max" }, { read: "q", op: "above", value: 0.5 }];
  const [peak, above] = queryStage(scene("max(0,1-10000*abs(t-1/3))"), queries);
  close(peak.at, 1 / 3);
  assert.equal(above.intervals.length, 1);
  const [top, window] = queryStage(scene("select(abs(t-1/3)<.0001,1,0)"), queries);
  assert.equal(top.value, 1);
  if (window) assert.ok(window.intervals.some(r => r.from < top.at && r.to > top.at));
});

test("查询回放保留原约束，拒绝失效的中间帧及跨越它的全域结论", () => {
  const { stage, controls, driver } = scene("t");
  const chart = {
    ...stage, controls, driver,
    checks: [{ left: "select(abs(t-.317)<.0001,1,0)", right: 0, label: "区间限制" }],
  };
  const { verified } = composeStage(chart);
  assert.deepEqual(verified.stage.checks, chart.checks);
  assert.throws(() => stageCompiler(stageLab(chart).input).frame({ t: 0.317 }), /区间限制/);
  const rows = queryStage(verified, [
    { read: "q", op: "at", value: 0.317 },
    { read: "q", op: "max" },
    { read: "q", op: "above", value: 0 },
    { read: "q", op: "at", value: 0.1 },
  ]);
  assert.deepEqual(rows.map(r => [r.op, r.at, r.value]), [["at", 0.1, 0.1]]);
  assert.deepEqual(queryStage(verified, [{ read: "q", op: "max" }]), []);
});

test("离散全程枚举，区分首次达标与严格超过，保留前后反例及多个可行段", () => {
  const v = scene("(t-2)^2",0,4,0.5);
  Object.assign(v.controls[0],{discrete:true,step:0.5});
  const [a,b,c,d,e] = queryStage(v,["atLeast","above","atMost","max","at"].map(op=>({
    read:"q",op,...(op!=="max" && {value:1})
  })));
  assert.equal(a.enumerated,9);
  assert.deepEqual(a.runs.map(r=>[r.first.at,r.last.at]),[[0,1],[3,4]]);
  assert.deepEqual(a.runs[1].before,{at:2.5,value:0.25});
  assert.deepEqual(b.runs.map(r=>[r.first.at,r.last.at]),[[0,0.5],[3.5,4]]);
  assert.equal(c.runs[0].last.at,3);
  assert.equal(d.value,4);
  assert.equal(e.value,1);
  assert.equal(queryStage(v,[{op:"at",read:"q",value:0.3}]).length,0);
  v.controls[0].step=0.001;
  assert.deepEqual(queryStage(v,[{op:"min",read:"q"}]),[]);
});
