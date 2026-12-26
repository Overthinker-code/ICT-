import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { authoredShapes } from "./stage-shapes.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";

const turn = {key:"phi", label:"夹角", angle:["A","B","C"], unit:"°"};
const plan = {
  title:"定点测角",
  controls:[{key:"t", min:-2, max:2, value:1, step:0.01}],
  points:[{id:"A", x:-3, y:0}, {id:"B", x:0, y:0}, {id:"C", x:2, y:"2*t"}],
  objects:[{type:"line",from:"B",to:"A"}, {type:"line",from:"B",to:"C", readout:"phi"}],
  readings:[turn],
};
const near = (x,y) => assert.ok(Math.abs(x-y)<1e-11,x+" != "+y);

test("取中间点为顶点，无向夹角支持两种单位、反向以及共线", () => {
  const lab = stageLab({...plan, readings:[
    turn,
    {...turn,key:"reverse",angle:["C","B","A"],unit:"rad"},
    {key:"dist",distance:["A","B"]},
  ]});
  assert.ok(lab.verification.rules.includes("三点夹角独立复算"));
  const model = stageCompiler(lab.input);
  for (const t of [-2,-1,-1e-9,0,1e-9,1,2]) {
    const frame = model.frame({t});
    const m = frame.measurements;
    near(m.phi,180-Math.atan(Math.abs(t))*180/Math.PI);
    near(m.reverse,m.phi*Math.PI/180);
    near(m.dist,3);
    assert.ok(checkStageFrame(lab.input,{t},m).checked);
    assert.throws(()=>checkStageFrame(lab.input,{t},{...m,phi:m.phi-1}));
  }
  const acute = stageLab({...plan, points:[{id:"A",x:3,y:0}, ...plan.points.slice(1)]});
  const probe = stageCompiler(acute.input);
  near(probe.frame({t:0}).measurements.phi,0);
  near(probe.frame({t:1e-9}).measurements.phi,Math.atan(1e-9)*180/Math.PI);
});

test("独立复算用实际三点，计算公式或单位被篡改时拒绝同错的画面和读数", () => {
  for (const change of [{expr:"45"}, {unit:"rad"}]) {
    const {input} = stageLab(plan);
    Object.assign(input.readings[0],change);
    const wrong = stageCompiler(input).frame({t:1}).measurements;
    assert.throws(()=>checkStageFrame(input,{t:1},wrong), /夹角/);
  }
});

test("无效顶点、与公式混填、单位歧义及中途零长度射线不能生成虚假角度", () => {
  for (const change of [
    {unit:""}, {unit:"m"}, {angle:["A","B"]}, {angle:["A","A","C"]},
    {angle:["A","Q","C"]}, {expr:45}, {distance:["A","C"]}, {region:"R"},
  ]) assert.throws(()=>stageLab({...plan,readings:[{...turn,...change}]}),/angle|夹角/);
  const bad = {...plan,points:[...plan.points.slice(0,2),{id:"C",x:"t",y:0}]};
  assert.throws(()=>stageLab(bad),/夹角.*顶点重合.*t=0/);
  const artifact = composeStage(bad);
  assert.equal(artifact.html,undefined);
});

test("夹角编辑复用同源射线，恢复原始字段，不积累辅助量", () => {
  const spec = {
    ...plan,
    values:[{key:"unitRay0",expr:7}],
    readings:[turn,{...turn,key:"rads",unit:"rad"}],
  };
  const artifact = composeStage(spec);
  assert.ok(artifact.html,artifact.summary);
  const original = readConceptScene(artifact.html);
  assert.deepEqual(authoredShapes(original.input).values,spec.values);
  assert.equal(authoredShapes(original.input).readings[0].expr,undefined);
  assert.equal(original.input.values.length,5);
  const prior = {...original,version:artifact.scene.version,state:{t:1}};
  const updated = reviseStage(prior,{version:prior.version,points:[{id:"C",x:-2,y:"2*t"}]});
  assert.ok(updated.html,updated.summary);
  const current = readConceptScene(updated.html);
  assert.equal(current.input.values.length,5);
  near(stageCompiler(current.input).frame({t:1}).measurements.phi,45);
});

test("从唯一同源射线对测量夹角，不把独立的补角公式当作实测值", () => {
  const source = {
    controls: [{key:"x",min:1,max:4,value:1}],
    points: [{id:"O",x:0,y:0},{id:"P",x:1,y:0},{id:"Q",x:1,y:"x"}],
    objects: [
      {type:"line",from:"O",to:"P",label:"方向线 1"},
      {type:"line",from:"O",to:"Q",label:"方向线 2"},
    ],
    values:[{key:"phi",expr:"pi-atan(x)"}],
    readings:[{key:"phi",label:"两条方向线夹角",unit:"rad",expr:"phi"}],
  };
  const {input} = stageLab(source);
  assert.deepEqual(input.readings[0].angle,["P","O","Q"]);
  for (const x of [1,2,4]) {
    const {measurements} = stageCompiler(input).frame({x});
    assert.ok(Math.abs(measurements.phi - Math.atan(x)) < 1e-10);
    checkStageFrame(input,{x},measurements);
  }
  assert.equal(source.values.length,1);
  const extra = {type:"line",from:"P",to:"Q",label:"方向线 3"};
  assert.equal(stageLab({...source,objects:[...source.objects,extra]}).input.readings[0].angle,undefined);
  const checks=[{label:"独立角定义",left:"phi",right:"pi-atan(x)",op:"eq"}];
  assert.equal(stageLab({...source,checks}).input.readings[0].angle,undefined);
});
