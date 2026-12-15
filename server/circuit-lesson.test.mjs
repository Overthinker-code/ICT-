import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../physics-mcp/service.mjs";
import { circuitLesson } from "./circuit-lesson.mjs";

const q="电源电压 9 V 且内阻不计，两个电阻 6 Ω、3 Ω 并联。画个电路图，告诉我各支路电流。";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" != "+b);

test("并联电阻未接仪表时，端电压与总电流不含额外分流",()=>{
  const plan=circuitLesson(q),scene=evaluate(plan.args);
  assert.deepEqual(plan.args.parameters,{voltage:9,r1:6,r2:3});
  assert.equal(scene.status,"ok");
  assert.deepEqual(scene.measurements,{terminal:9,i1:1.5,i2:3,total:4.5,t:0});
  assert.doesNotMatch(scene.summary,/含内阻|电压表|电流表/);
  assert.ok(!scene.measurementKeys.includes("meter"));
  assert.match(plan.body,/1\.5 A.*3 A.*4\.5 A/);
  const open=evaluate({scene:scene.scene,changes:{closed:0}});
  assert.equal(open.samples[0].total,0);
  const loaded=evaluate({scene:scene.scene,changes:{voltmeter:1e5}});
  near(loaded.samples[0].total,4.50009);
  assert.match(loaded.summary,/0\.00009 A/);
  const nonIdeal=evaluate({scene:scene.scene,changes:{sourceResistance:1,ammeter:1}});
  near(nonIdeal.samples[0].total,9/(1+21/10));
  for(const text of ["电源12伏，电阻R1=8欧和R2=4欧并联，求支路电流。","电动势为4.5V，9Ω和3Ω并联，不计电源内阻，画出电路图。"])
    assert.equal(evaluate(circuitLesson(text).args).status,"ok",text);
});

test("拒绝其他接法、未定参数、额外负载与超出量程",()=>{
  for(const question of [q.replace("并联","串联"),q.replace("内阻不计","内阻为 0.5 Ω"),
    q.replace("6 Ω","x Ω"),q.replace("3 Ω","0 Ω"),q.replace("9 V","120 V"),
    q+"还接有一个电压表。",q+"开关此时断开。",q+"求每个电阻的电功率。"])
    assert.equal(circuitLesson(question),null,question);
});

test("连接表理想伏安表无需大电阻替代，实际电表计入分流",()=>{
  const network={nodes:["P","M","N"].map(id=>({id})),positive:"P",negative:"N",probe:"V",
    branches:[{id:"A",kind:"ammeter",from:"P",to:"M"},{id:"R1",kind:"resistor",from:"M",to:"N",resistance:6},
      {id:"R2",kind:"resistor",from:"P",to:"N",resistance:3},{id:"V",kind:"voltmeter",from:"P",to:"N"}]};
  const build=parameters=>evaluate({type:"circuit_network",parameters:{voltage:9,...parameters},network});
  const ideal=build({});
  assert.equal(ideal.status,"ok");
  near(ideal.observables.totalCurrent,4.5);
  near(ideal.observables.probeVoltage,9);
  near(ideal.observables.probeCurrent,0);
  near(ideal.topology.branches[0].current,1.5);
  near(ideal.observables.powerResidual,0);
  network.branches[3].resistance=1e5;
  const loaded=build({});
  near(loaded.observables.totalCurrent,4.50009);
  near(loaded.observables.probeCurrent,9e-5);
  network.branches.push({id:"W",kind:"wire",from:"P",to:"N"});
  assert.equal(build({}).status,"needs_clarification");
  const short=build({internalResistance:3});
  near(short.observables.totalCurrent,3);
  near(short.observables.terminalVoltage,0);
  near(short.observables.powerResidual,0);
});

test("并联支持数值省略前导零和共同单位，拒绝烧断或额外任务",()=>{
  for(const [question,voltage,r1,r2] of [
    ["12V电源并联30Ω与15Ω，求总电流。",12,30,15],
    ["电源24V，电阻60和120欧姆并联，电流各是多少？",24,60,120],
    ["电压为6V，电阻为0.25kΩ和0.5kΩ，并联求电流。",6,250,500],
    ["电源电压3V，电阻.5Ω和1Ω并联，求总电流。",3,.5,1],
  ])assert.deepEqual(circuitLesson(question).args.parameters,{voltage,r1,r2});
  for(const more of ["有一条支路已烧断。","再求一分钟通过的电荷量。","只给数值。","如果取走后一支路呢？"])
    assert.equal(circuitLesson(q+more),null);
  assert.equal(circuitLesson(q.replace("并联","未并联")),null);
});

import { lampsLesson } from "./lamps.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
test("串联按题中顺序分压，区分等分猜想和电源条件",()=>{
  for(const text of ["3 Ω 和 7 Ω 串联接 10 V，求各自电压。","10伏电源串两个电阻3欧和7欧，会各分5伏吗？"]){
    const lab=lampsLesson(text);
    near(circuitReadings(lab.defaults).totalCurrent,1);
    assert.match(lab.opening,/3 V.*7 V/);
    assert.match(lab.opening,/不会平分/);
  }
  for(const text of ["3Ω与7Ω串联，电流多少？","3Ω与7Ω串联接10伏，内阻1欧","3Ω与7Ω串联接20伏","3Ω与7Ω、8Ω串联接10伏"])
    assert.equal(lampsLesson(text),undefined);
});
