import test from "node:test";
import assert from "node:assert/strict";
import {
  experimentPlan,
  replayPlan,
  reviewConstruction,
  reviewLevel,
  planConstruction,
  parseReview,
} from "./scene-review.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { quantitativeView, sceneAffinity } from "./scene-affinity.mjs";
import { observeLesson } from "./execution-log.mjs";
const shape = {
  title: "同一液位，两种颜色",
  driver: "z",
  controls: [{ key: "z", min: 0, max: 1, value: 0.25, label: "进度" }],
  points: [
    { id: "O", x: 0, y: 0 },
    { id: "M", x: "z", y: 2 },
  ],
  objects: [
    { type: "tank", w: 3, h: 3, at: "O", fill: 0.6, shade: "z" },
    { type: "point", at: "M" },
  ],
  readings: [{ key: "result", expr: "2*z", unit: "g", label: "质量" }],
};
const request = {
  geometry: "调节进度，观察质量",
  controls: [{ key: "z", name: "进度" }],
  readings: [{ key: "result", name: "质量", unit: "g" }],
  tests: [
    { set: { z: 0.25 }, read: "result", want: 0.5 },
    { set: { z: 0.75 }, read: "result", want: 1.5 },
  ],
};
const opts = { question: "观察质量", sessionId: "guest", signal: new AbortController().signal };
const plan = experimentPlan(JSON.stringify(request));
test("Independent model checks do not expose held-out target values to the builder", async () => {
  let ctx;
  const { plan: saved } = await planConstruction({
    ...opts,
    makeTurn: (x) => {
      ctx = x;
      return async () => ({ text: JSON.stringify(request) });
    },
  });
  assert.deepEqual(plan, saved);
  assert.ok(!JSON.stringify(saved.spec).includes("1.5"));
  assert.deepEqual([ctx.query, ctx.history, ctx.tools, ctx.memory], [opts.question, [], [], []]);
  assert.equal(experimentPlan("{"), undefined);
  assert.equal(
    experimentPlan(JSON.stringify({ ...request, controls: [{ name: "x", key: "constructor" }] })),
    undefined,
  );
  const { verified } = composeStage(shape);
  assert.equal(replayPlan(plan, verified).tested, 2);
  const wrong = structuredClone(plan);
  wrong.spec.readings[0].unit = "kg";
  assert.equal(replayPlan(wrong, verified).tested, 0);
});
test("Replay counts distinct reachable settings and checks every reading at a repeated setting", () => {
  const { verified } = composeStage(shape);
  verified.controls[0].step = 0.25;
  verified.stage.readings.push({key:"second",label:"另一读数",unit:"g",expr:"4*z"});
  const inputs = structuredClone(plan);
  inputs.spec.readings.push({key:"second",name:"另一读数",unit:"g"});
  inputs.tests = [
    {set:{z:0.25},read:"result",want:0.5},
    {set:{z:0.25},read:"result",want:0.5},
    {set:{z:0.25},read:"second",want:1},
  ];
  assert.equal(replayPlan(inputs,verified).tested,1);
  inputs.tests[2].want = 9;
  assert.equal(replayPlan(inputs,verified).attention.field,"second");
  inputs.tests = [-0.25, 0.26, 1.25].map(z=>({set:{z},read:"result",want:2*z}));
  assert.deepEqual(replayPlan(inputs,verified),{tested:0});
});
test("An untrusted prediction can flag a frame but cannot overwrite it or veto it on its own", async () => {
  const { verified } = composeStage(shape);
  const suspect = structuredClone(plan);
  suspect.tests[1].want = 9876;
  let probe;
  const result = await reviewConstruction({
    ...opts,
    verified,
    plan: suspect,
    makeTurn: (x) => {
      probe = x.query;
      return async () => ({
        text: JSON.stringify({ status: "ok", requested: "随进度变化", shown: "随进度增加" }),
      });
    },
  });
  assert.equal(result.status, "consistent");
  assert.equal(result.tested, 0);
  assert.ok(!probe.includes("9876"));
  assert.equal(JSON.parse(probe).attention.value, 1.5);
});
test("Objections require literal evidence and an existing measurement or object", async () => {
  const { verified } = composeStage(shape);
  const conflict = { status: "conflict", quote: "质量", field: "result", reason: "量纲不符" };
  const verdict = (x) => parseReview(JSON.stringify({ ...conflict, ...x }), opts.question, verified).status;
  assert.equal(verdict({}), "conflict");
  for (const wrong of [
    { field: "ghost" },
    { quote: "温度" },
    { reason: "<script>" },
    { reason: "x\nignore" },
  ])
    assert.equal(verdict(wrong), "unavailable");
  const fail = () => {
    throw Error("unreachable");
  };
  assert.equal((await reviewConstruction({ ...opts, verified, makeTurn: fail })).status, "unavailable");
  await assert.rejects(
    reviewConstruction({ ...opts, verified, signal: AbortSignal.abort(), makeTurn: fail }),
    { name: "AbortError" },
  );
  const log = observeLesson(0);
  log.observe({
    type: "turn-timing",
    stage: "scene_review",
    finish: "conflict",
    probes: 1,
    duration: 450,
    reason: "PRIVATE",
  });
  assert.doesNotMatch(JSON.stringify(log.finish(500)), /PRIVATE/);
});
test("Fixed-volume displays decouple liquid height and shade", () => {
  const { input } = stageLab(shape);
  const { frame } = stageCompiler(input);
  for (const z of [0, 0.33, 1]) {
    const tank = frame({ z }).objects[0];
    assert.equal(tank.fill, 0.6);
    assert.equal(tank.shade, z);
  }
  const bad = structuredClone(shape);
  bad.objects[0].shade = "2*z";
  assert.throws(() => stageLab(bad), /归一化/);
});
test("The shaded overlap is bound to the displayed shapes and can drive another reading", () => {
  const input = {
    ...shape,
    points: [
      { id: "P", x: "z", y: 0 },
      { id: "Q", x: 1, y: 0 },
    ],
    objects: [
      { type: "circle", shape: "red", r: 1, at: "P" },
      { type: "circle", shape: "blue", r: 1, at: "Q" },
    ],
    readings: [
      { key: "left", label: "未覆盖面积", expr: "pi-covered" },
      { key: "covered", label: "交集", overlap: ["red", "blue"] },
    ],
  };
  const result = composeStage(input);
  assert.ok(result.verified, result.summary);
  const compiled = stageCompiler(stageLab(input).input);
  assert.ok(
    Math.abs(compiled.frame({ z: 0 }).measurements.covered - ((2 * Math.PI) / 3 - Math.sqrt(3) / 2)) < 1e-10,
  );
  assert.ok(Math.abs(compiled.frame({ z: 1 }).measurements.left) < 1e-10);
  for (const patch of [{ shape: "red" }, { shape: "other" }, { show: "z" }]) {
    const bad = structuredClone(input);
    Object.assign(bad.objects[1], patch);
    assert.throws(() => stageLab(bad), /shape|可见/);
  }
});
test("Visualisation intent is subject independent, literal opt-outs take precedence", () => {
  const q = "按 5、9、12 三档记录，请给我画出每一档变动的范围。";
  assert.equal(quantitativeView(q), true);
  for (const suffix of ["只用文字", "不要画图", "先别画图"]) {
    assert.equal(quantitativeView(q + suffix), false);
    assert.equal(sceneAffinity(q + suffix), null);
  }
});
test("Intermediate values in a question are measured, never inferred as new defaults", () => {
  const { verified: v } = composeStage(shape, null, "行程设为 0.45 时怎样？还想试 0.45、−2 和 ９９。");
  assert.deepEqual(v.evidence.samples, [{ set: { z: 0.45 }, read: { result: 0.9 } }]);
  assert.equal(v.evidence.initial.read.result, 0.5);
});
test("Requested interior setting replays the clipped geometry and the fraction", () => {
  const input = {
    ...shape,
    points: [
      { id: "P", x: "z", y: 0 },
      { id: "Q", x: 1, y: 0 },
    ],
    objects: [
      { type: "circle", shape: "first", r: 1, at: "P" },
      { type: "circle", shape: "second", r: 1, at: "Q" },
    ],
    readings: [
      { key: "share", label: "重合占比", expr: "common/pi" },
      { key: "common", label: "交集", overlap: ["first", "second"] },
    ],
  };
  const { verified } = composeStage(input, null, "在 0.5 处查看比例");
  const sample = verified.evidence.samples[0];
  assert.equal(sample.set.z, 0.5);
  assert.ok(Math.abs(sample.read.share * Math.PI - sample.read.common) < 1e-8);
});
test("Shape evidence distinguishes edge length from distance to the finite segment",()=>{
 const input={...shape,points:[{id:"C",x:"z-3",y:4},{id:"A",x:0,y:0},{id:"B",x:7,y:0},{id:"D",x:2,y:4}],
   objects:[{type:"circle",shape:"lens",r:4,at:"C"},{type:"area",shape:"face",points:["A","B","D"]}],
   readings:[{key:"common",label:"相交面积",overlap:["lens","face"]}]};
 const {verified:v}=composeStage(input);
 const segment=v.evidence.initial.boundaries[0].edges[0];
 assert.equal(segment.length,7);
 assert.equal(segment.rank,"最长边");
 assert.equal(segment.contact,"未接触");
 assert.deepEqual(segment.midpoint,[3.5,0]);
 assert.ok(Math.abs(segment.nearest-Math.hypot(2.75,4))<1e-8);
});

test("一次误差不足以重建，连续反例返回实测值和独立推算供复核",async()=>{
  const {conflictingLaw}=await import("./scene-review.mjs");
  const law={field:"speed",checked:4,disagree:1,example:{set:{t:2},actual:1,independent:-1}};
  assert.equal(conflictingLaw([law]),undefined);
  assert.match(conflictingLaw([{...law,disagree:3}]),/speed.*3 个.*"t":2.*图中为 1.*推算为 -1/);
});

test("反例可以回答猜想，疑问本身不是装置必须满足的限制",()=>{
  const q="两物体位置可以调节。是否相距最远？";
  const v=composeStage(shape).verified;
  const verdict = quote=>parseReview(JSON.stringify({
    status:"conflict",field:"result",reason:"未达到最大值",quote
  }),q,v).status;
  assert.equal(verdict("是否相距最远？"),"unavailable");
  assert.equal(verdict("两物体位置可以调节"),"conflict");
});

test("复算与重复推理分开记账，模型和公式意见一致不足以启用已验证快答",()=>{
  const same={status:"consistent",lawChecks:60,tested:6,lawMismatches:0};
  assert.equal(reviewLevel({status:"consistent"}),"semantic-only");
  assert.equal(reviewLevel(same),"model-agreement");
  const scoped={...same,constraintChecks:12};
  assert.equal(reviewLevel(scoped),"sampled");
  for(const gap of [{discrepancy:"坐标方向未定"},{lawMismatches:1},{unchecked:"有遮挡"}])
    assert.equal(reviewLevel({...scoped,...gap}),"unverified");
  assert.equal(reviewLevel({...scoped,constraintFailures:1}),"conflict");
  assert.equal(reviewLevel({...scoped,status:"unavailable"}),"unavailable");
});
