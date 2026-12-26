import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { reviseStage } from "./stage-revision.mjs";

const graph = {
  title: "升降测点",
  controls: [{ key: "t", min: 0, max: 4, value: 2, unit: "s" }],
  values: [{ key: "h", expr: "2*t+1" }],
  points: [{ id: "P", x: "t", y: "h", drag: "t" }],
  objects: [{ type: "point", at: "P", readout: "h" }],
  readings: [{ key: "h", label: "高度", unit: "m", expr: "h" }],
};

test("有独立生产者时幂等引用与同名读数保留原标识、坐标和后续计算", () => {
  for (const expr of [
    "  h ",
    "((h))",
    "+(h)",
    "(h)*1.0",
    "1e0*h",
    "h/1",
    "h^1",
    " ((2.0 * t + 1)) ",
    undefined,
  ]) {
    const plan = {
      ...graph,
      values: [
        { key: "h", expr: "(h)" },
        ...graph.values,
        { key: "h", expr: "2 * t + 1" },
        { key: "h", expr: "h" },
      ],
      readings: [
        { key: "sum", expr: "h+P_y" },
        { key: "h", ...(expr === undefined ? {} : { expr }) },
      ],
    };
    const lab = stageLab(plan);
    assert.equal(lab.input.values.length, 1);
    assert.equal(lab.input.readings[1].expr, "h");
    assert.deepEqual(lab.initial, { sum: 10, h: 5 });
    const f = stageCompiler(lab.input).frame({ t: 3.25 });
    assert.deepEqual(f.points.P, { x: 3.25, y: 7.5 });
    assert.deepEqual(f.measurements, { sum: 15, h: 7.5 });
    assert.equal(plan.values.length, 4);
  }
});

test("别名链和按原括号展开的同一表达式共享读数，修改源量后能重新求值", () => {
  const spec = {
    ...graph,
    values: [
      { key: "h", expr: "base*rise" },
      { key: "rise", expr: "max(0,5-t)" },
      { key: "base", expr: "2+t" },
      { key: "alias", expr: "h" },
    ],
    readings: [
      { key: "h", expr: "(2+t)*max(0,5-t)" },
      { key: "alias", expr: "((base*rise))" },
    ],
  };
  const artifact = composeStage(spec);
  assert.ok(artifact.html, artifact.summary);
  const prior = { ...readConceptScene(artifact.html), version: artifact.scene.version, state: { t: 3 } };
  assert.deepEqual(
    prior.input.readings.map((r) => r.expr),
    ["h", "alias"],
  );
  const edit = reviseStage(prior, { version: prior.version, values: [{ key: "base", expr: "6+t" }] });
  assert.ok(edit.html, edit.summary);
  const f = stageCompiler(readConceptScene(edit.html).input).frame();
  assert.equal(f.points.P.y, 18);
  assert.deepEqual(f.measurements, { h: 18, alias: 18 });
});

test("控件自映射、显式坐标与两个数据源整合，重名时保留已有 readt 和事件、变化率", () => {
  const spec = {
    ...graph,
    values: [
      { key: "t", expr: "t" },
      { key: "P_x", expr: "P_x" },
      { key: "P_y", expr: "3*t" },
      { key: "readt", expr: "2*t" },
    ],
    points: [{ id: "P", x: "t", y: " (P_y) ", drag: "t" }],
    objects: [{ type: "point", at: "P", readout: "P_y" }],
    readings: [
      { key: "t", expr: "( t )" },
      { key: "readt", expr: "readt" },
      { key: "P_y", expr: "3*t" },
      { key: "speed", rateOf: "t", expr: 1 },
    ],
    events: [{ key: "t", op: "first", target: 2.5 }],
  };
  const lab = stageLab(spec);
  const key = lab.input.readings[0].key;
  assert.notEqual(key, "readt");
  assert.equal(lab.input.events[0].key, key);
  assert.equal(lab.input.readings[3].rateOf, key);
  assert.ok(Math.abs(lab.input.stops.find((s) => s.event).set.t - 2.5) < 1e-7);
  assert.deepEqual(lab.initial, { [key]: 2, readt: 4, P_y: 6, speed: 1 });
});

test("真环未被别名折叠，异式、伪引用、令牌粘连和函数名混用仍遭拒绝", () => {
  for (const expr of [
    "h*1000",
    "h+1",
    "h/t*t",
    "2*(t+1)",
    "5",
    "2*t+1+t*(t-4)*(t-2)",
    "2*t + 1)",
    "(2*t+1)()",
    "",
  ]) {
    assert.throws(() => stageLab({ ...graph, readings: [{ key: "h", expr }] }), /重复/);
  }
  for (const values of [
    [{ key: "h", expr: "h" }],
    [{ key: "h", expr: "(h)*1" }],
    [{ key: "h", expr: "P_y" }],
    [
      { key: "h", expr: "n" },
      { key: "n", expr: "h" },
    ],
  ])
    assert.throws(() => stageLab({ ...graph, values }), /循环/);
  assert.throws(() => stageLab({ ...graph, values: [...graph.values, { key: "h", expr: "t" }] }), /重复/);
  assert.throws(
    () =>
      stageLab({
        ...graph,
        readings: [
          { key: "h", expr: "h" },
          { key: "q", expr: "a" },
          { key: "a", expr: "q" },
        ],
      }),
    /循环/,
  );
  const words = {
    ...graph,
    values: [
      { key: "uv", expr: "3*t" },
      { key: "h", expr: "uv" },
    ],
    readings: [{ key: "h", expr: "u v" }],
  };
  assert.throws(() => stageLab(words), /重复/);
  const call = {
    ...graph,
    values: [
      { key: "sin", expr: "t" },
      { key: "h", expr: "sin(t)" },
    ],
    readings: [{ key: "h", expr: "t(t)" }],
  };
  assert.throws(() => stageLab(call), /重复/);
});

test("中间量和同名换算读数分开，只有标注和测量使用显示单位", async () => {
  const { measuredQueries } = await import("./scene-bindings.mjs");
  const base = { ...graph, readings: [{ key: "h", label: "毫米高度", unit: "mm", expr: "h*1000" }] };
  const g = structuredClone(base);
  const a = composeStage(g);
  assert.ok(a.html, a.summary);
  const row = a.verified.stage.readings[0],
    alias = row.key;
  assert.notEqual(alias, "h");
  assert.equal(a.verified.stage.objects[0].readout, alias);
  assert.equal(a.verified.values[alias].value, 5000);
  const [sample] = measuredQueries(a.verified, [{ read: "h", op: "at", value: 3 }]);
  assert.equal(sample.value, 7000);
  const model = stageCompiler(readConceptScene(a.html).input);
  assert.equal(model.frame({ t: 3 }).points.P.y, 7);
  assert.deepEqual(g, base);
  for (const expr of ["h*2", "h*0", "h/t", "h + 10", "h/(10-10)", "h*1000 - 2"]) {
    assert.throws(() => stageLab({ ...g, readings: [{ ...g.readings[0], expr }] }), /重复/);
  }
});

test("对象标注的中间量自动绑定唯一直接读数，保留控件、原始变量和坐标", () => {
  const spec = {
    ...graph,
    objects: [
      ...graph.objects,
      { type: "point", at: "P", readout: "t" },
      { type: "point", at: "P", readout: "@xy" },
    ],
    readings: [
      { key: "height", label: "高度", unit: "m", expr: "((h))" },
      { key: "millimetres", label: "毫米高度", unit: "mm", expr: "1000*h" },
      { key: "elapsed", label: "时间", unit: "s", expr: "t" },
    ],
  };
  const lab = stageLab(spec);
  assert.deepEqual(lab.input.objects.map(o => o.readout), ["height", "t", "@xy"]);
  const shot = stageCompiler(lab.input).frame({ t: 3 });
  assert.match(shot.objects[0].label, /7 m$/);
  assert.equal(shot.points.P.y, 7);
  assert.equal(spec.objects[0].readout, "h");
});

test("对象引用没有唯一直接读数，不能猜读数或吞掉单位冲突", () => {
  for (const readings of [
    [{ key: "a", expr: "h" }, { key: "b", expr: "(h)" }],
    [{ key: "a", expr: "1000*h", unit: "mm" }],
    [{ key: "a", expr: "h/t*t" }],
    [{ key: "a", expr: "2*t+1" }],
  ]) assert.throws(() => stageLab({ ...graph, readings }), /readout/);
  assert.throws(() => stageLab({
    ...graph,
    objects: [{ ...graph.objects[0], label: "h=5 mm" }],
    readings: [{ key: "height", expr: "h", unit: "m" }],
  }), /单位/);
});

test("显式换算的整条原式前乘或后乘十进制幂，读数与作图分离", () => {
  for (const [source, expr, factor, unit] of [
    ["2*t+1", "1000 * (2*t+1)", 1000, "mm"],
    ["2*t+1", "((2.00*t + 1.0)*1e-3)", 0.001, "kPa"],
    ["2*t", "2*t*1e3", 1000, "mA"],
    ["2*t", "1e6*2*t", 1e6, "μC"],
    ["max(2*t,1)", "100*max(2*t,1)", 100, "%"],
  ]) {
    const lab = stageLab({
      ...graph,
      values: [{ key: "h", expr: source }],
      readings: [{ key: "h", expr, unit }],
    });
    const row = lab.input.readings[0];
    assert.equal(row.expr, factor+"*h");
    assert.equal(row.key,lab.input.objects[0].readout);
    assert.notEqual(row.key,"h");
    const frame = stageCompiler(lab.input).frame({t:3});
    assert.equal(frame.measurements[row.key],factor*frame.points.P.y);
  }
});

test("局部乘法、奇点消去、混合比例或未知单位不认作整式换算", () => {
  for (const [expr,unit="mm"] of [
    ["1000*2*t+1"], ["2*t+1*1000"], ["1000*(2*t+1)/t*t"],
    ["1000*((2*t+1)/t*t)"], ["-1000*(2*t+1)"], ["10*100*(2*t+1)"],
    ["(2*t+1)*5"], ["1e13*(2*t+1)"], ["(2*t+1)*1000",""],
    ["(2*t+1)*1000","unknown"], ["(2*t+1)*1000","m A"],
  ]) assert.throws(()=>stageLab({...graph,readings:[{key:"h",expr,unit}]}), /重复/);
  assert.throws(()=>stageLab({
    ...graph,
    values:[{key:"h",expr:"1/(t-2)"}],
    readings:[{key:"h",expr:"1000*(1/(t-2))",unit:"mm"}],
  }), /零|有限|定义域|无效|范围/);
});
