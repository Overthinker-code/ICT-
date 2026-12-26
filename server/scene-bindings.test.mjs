import { stageCompiler } from "../labs/stage-model.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { alignExperiment, compareLaws, measuredQueries, vectorFrames } from "./scene-bindings.mjs";
import { experimentPlan, replayPlan } from "./scene-review.mjs";
import { composeStage } from "./stage-tool.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";

const args = {
  title: "位移与平方量",
  controls: [{ key: "d", label: "位移", min: 0, max: 3, value: 1, unit: "m" }],
  points: [
    { id: "origin", x: 0, y: 0 },
    { id: "P", x: "d", y: 2 },
  ],
  objects: [
    { type: "rect", at: "origin", x: 0, y: 0, w: 3, h: 2 },
    { type: "arrow", from: "P", dx: -2, dy: 1, label: "方向" },
  ],
  readings: [{ key: "S_r", label: "投影", unit: "m²", expr: "d^2+1" }],
};
const { verified } = composeStage(args);
const request = {
  geometry: "0 < u ≤ 3",
  controls: [{ key: "u", name: "位移", unit: "m" }],
  readings: [{ key: "S", name: "投影的面积", unit: "m^2", law: "1+u^2" }],
  tests: [{ set: { u: 2 }, read: "S", want: 5 }],
  queries: [{ read: "S", op: "above", value: 5 }],
};
const plan = experimentPlan(JSON.stringify(request));
test("Independent laws and states bind through measures, labels and units", () => {
  assert.ok(verified);
  assert.equal(replayPlan(plan, verified).tested, 1);
  assert.equal(JSON.stringify(plan.spec).includes("u^2"), false);
  const [check] = compareLaws(plan, verified);
  assert.ok(check.checked >= 4);
  assert.equal(check.disagree, 0);
  const results = measuredQueries(verified, [{ read: "S_r", op: "max" }], plan);
  assert.equal(results.find((r) => r.op === "max").at, 3);
  assert.equal(results.find((r) => r.op === "at").value, 5);
  const [interval] = results.find((r) => r.op === "above").intervals;
  assert.ok(Math.abs(interval.from - 2) < 1e-7 && !interval.leftClosed && interval.rightClosed);
});
test("A second binding cannot steal an exact match, fields are never zipped by unit or order", () => {
  const v = structuredClone(verified);
  v.stage.readings.push({ key: "S", unit: "cm²", label: "面积" });
  assert.deepEqual(alignExperiment(plan, v).tests, []);
  const ambiguous = structuredClone(plan);
  ambiguous.spec.readings[0].key = "T";
  assert.deepEqual(alignExperiment(ambiguous, verified).spec.readings, []);
  ambiguous.spec.readings.push({ key: "S_r", unit: "m²", name: "别名" });
  ambiguous.spec.readings[0].name = "投影";
  assert.deepEqual(
    alignExperiment(ambiguous, verified).spec.readings.map((r) => r.key),
    ["S_r"],
  );
  const wrong = structuredClone(plan);
  wrong.spec.controls[0].unit = "mm";
  assert.deepEqual(alignExperiment(wrong, verified).queries, []);
  assert.deepEqual(compareLaws(wrong, verified), []);
});
test("Law checks identify reversed signs, cannot execute code or supply reported values", () => {
  const other = structuredClone(plan);
  other.laws[0].expr = "-1-u^2";
  const [mismatch] = compareLaws(other, verified);
  assert.equal(mismatch.disagree, mismatch.checked);
  assert.equal(mismatch.example.actual, 2);
  other.laws[0].expr = "process.exit()";
  assert.deepEqual(compareLaws(other, verified), []);
  other.tests[0].want = 413;
  assert.equal(measuredQueries(verified, [], other).find((t) => t.op === "at").value, 5);
});
test("Component arrows preserve direction across frames and cannot silently replace a defined endpoint", () => {
  const frames = vectorFrames(verified);
  assert.equal(frames.length, 3);
  for (const {
    arrows: [a],
  } of frames)
    assert.deepEqual([a.dx, a.dy], [-2, 1]);
  const bad = structuredClone(args);
  bad.objects[1].to = "origin";
  assert.ok(composeStage(bad).error);
  bad.objects.pop();
  bad.objects[0].y = 2;
  assert.ok(composeStage(bad).error);
});
test("Explicit manipulation and observation do not require a known subject or named unit", () => {
  assert.equal(sceneAffinity("在 1 到 8 间调门限，实时读取偏差。").interactive, true);
  assert.equal(sceneAffinity("拖 k 从 1 到 10，想看净收益和滞后量。").interactive, true);
  assert.equal(sceneAffinity("只要文字，拖 k 从 1 到 10，想看净收益和滞后量。"), null);
});

test("Only finite literal constants join an independent law, and they stay private", () => {
  const p = experimentPlan(
    JSON.stringify({
      ...request,
      constants: { b: 1, u: 55, extra: "2", constructor: 1 },
      readings: request.readings.map((r) => ({ ...r, law: "b+u*u" })),
    }),
  );
  assert.deepEqual(p.constants, { b: 1 });
  assert.equal(compareLaws(p, verified)[0].disagree, 0);
  assert.ok(!("constants" in p.spec));
});
test("Object captions distinguish what the object is from what is measured", () => {
  const v = structuredClone(args);
  const lab = stageCompiler({
    ...v,
    driver: "d",
    objects: [{ type: "circle", at: "origin", r: 1, readout: "S_r", label: "圆盘" }],
  });
  assert.match(lab.frame().objects[0].label, /圆盘 · 投影 2 m²/);
});

const cmPlan = () =>
  experimentPlan(
    JSON.stringify({
      geometry: "位移与投影",
      controls: [{ key: "d", name: "位移", unit: "cm" }],
      readings: [{ key: "S", name: "投影", unit: "cm²", law: "d^2+10000" }],
      tests: [{ set: { d: 200 }, read: "S", want: 50000 }],
      queries: [
        { op: "at", value: 100, read: "S" },
        { op: "above", value: 50000, read: "S" },
        { op: "max", read: "S" },
      ],
    }),
  );

test("SI conversion distinguishes driver probes, output thresholds and independent law variables", () => {
  const input = cmPlan(),
    original = structuredClone(input);
  const bound = alignExperiment(input, verified);
  assert.deepEqual(bound.tests, [{ set: { d: 2 }, read: "S_r", want: 5 }]);
  assert.equal(bound.spec.controls[0].unit, "m");
  assert.equal(bound.spec.readings[0].unit, "m²");
  assert.equal(replayPlan(input, verified).tested, 1);
  assert.equal(compareLaws(input, verified)[0].disagree, 0);
  const qs = measuredQueries(verified, [], input);
  assert.equal(qs.find((q) => q.op === "at").value, 2);
  assert.equal(qs.find((q) => q.op === "max").at, 3);
  assert.ok(Math.abs(qs.find((q) => q.op === "above").intervals[0].from - 2) < 1e-7);
  assert.deepEqual(input, original);
  input.laws[0].expr = "d^2-10000";
  const bad = compareLaws(input, verified)[0];
  assert.equal(bad.example.independent, 0);
  assert.equal(bad.example.actual, 2);
  assert.equal(bad.disagree, bad.checked);
});

test("Different quantities, ambiguous aliases, incompatible case and percentage changes stay unbound", () => {
  for (const [from, to] of [
    ["MPa", "mpa"],
    ["cm²", "cm"],
    ["m s", "s"],
    ["%", ""],
    ["", "%"],
    ["K", "°C"],
  ]) {
    const input = cmPlan(),
      graph = structuredClone(verified);
    input.spec.readings[0].unit = from;
    graph.stage.readings[0].unit = to;
    assert.deepEqual(alignExperiment(input, graph).tests, []);
    assert.deepEqual(compareLaws(input, graph), []);
  }
  const input = cmPlan(),
    graph = structuredClone(verified);
  graph.stage.readings[0].label = "反向投影";
  assert.deepEqual(alignExperiment(input, graph).queries, []);
  graph.stage.readings[0].label = "投影";
  graph.stage.readings.push({ ...graph.stage.readings[0], key: "S_out" });
  assert.deepEqual(alignExperiment(input, graph).tests, []);
});

test("Tiny SI magnitudes cannot hide orders-of-magnitude errors in the independent comparison", () => {
  const input = cmPlan(),
    graph = structuredClone(verified);
  input.spec.readings[0].unit = "pF";
  graph.stage.readings[0].unit = "F";
  graph.stage.readings[0].expr = "(d^2+1)*1e-8";
  assert.equal(compareLaws(input, graph)[0].disagree, 0);
  graph.stage.readings[0].expr = "(d^2+1)*1e-10";
  const bad = compareLaws(input, graph)[0];
  assert.equal(bad.disagree, bad.checked);
});

test("交叉复算同时改变独立控件，发现仅沿默认轴核验遗漏的耦合项", () => {
  const controls = [
    {key:"u",label:"水平距离",unit:"m",value:0,min:-4,max:4,step:.1},
    {key:"v",label:"竖直距离",unit:"m",value:0,min:-5,max:5,step:.1},
  ];
  const stage = {
    controls, driver:"u",
    points:[{id:"A",x:0,y:0},{id:"B",x:"u",y:"v"}],
    objects:[{type:"point",at:"A"},{type:"point",at:"B"}],
    readings:[{key:"s",unit:"m²",label:"面积",expr:"u^2+v^2"}],
  };
  const law = {spec:{controls,readings:stage.readings},laws:[{read:"s",expr:"(u+v)^2"}]};
  const [bad]=compareLaws(law,{stage,controls,driver:"u"});
  assert.ok(bad.disagree>=2 && bad.example.set.u*bad.example.set.v!==0);
  assert.ok(bad.checked<=13);
  stage.readings[0].expr="u^2+v^2+2*u*v";
  assert.equal(compareLaws(law,{stage,controls,driver:"u"})[0].disagree,0);
});
