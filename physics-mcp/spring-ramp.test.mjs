import assert from "node:assert/strict";
import test from "node:test";
import { springRampType, solveSpringRamp } from "./spring-ramp.mjs";
import { springRampRequest } from "./spring-ramp-source.mjs";
import { evaluate } from "./service.mjs";

const scaled={incoming:1.2,common:1,peakTime:1,travelA:.36,slopeSin:.6,symbolic:1};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+" != "+expected);
const atEvent=(trajectory,label)=>trajectory.at(trajectory.events.find(item=>item.label===label).t);

test("接触按弹性压缩连续推进，滑回水平面后才允许再次接触",()=>{
  const d=solveSpringRamp(scaled);
  assert.equal(d.terminal,"");
  assert.equal(d.events.length,11);
  close(d.at(0).v[1],1.2);
  const peak=atEvent(d,"第一次最大压缩");
  close(peak.v[0],1);
  close(peak.v[1],1);
  close(peak.t,1);
  close(peak.springEnergy,.6);
  close(d.readings.exactCompression,.768);
  close(d.readings.simCompression,2.4/Math.PI);
  close(d.readings.inferredMu,.45);
  const separation=atEvent(d,"第一次分离");
  close(separation.compression,0);
  close(separation.v[0],2);
  close(separation.v[1],.8);
  const returned=atEvent(d,"A 返回水平面");
  const second=atEvent(d,"第二次接触");
  assert.ok(returned.t<second.t);
  close(returned.x[0],d.ramp.foot);
  close(returned.v[0],-1);
  close(second.x[0]-second.x[1],d.springs[0].rest);
  close(atEvent(d,"第二次分离").v[0],2);
  close(d.readings.firstHeight,d.readings.secondHeight);
  const secondPeak=atEvent(d,"第二次最大压缩");
  assert.ok(secondPeak.springEnergy>peak.springEnergy);
});

test("改变摩擦和题给高度比会真正重算分支",()=>{
  const original=solveSpringRamp(scaled);
  const perturbed=solveSpringRamp({...scaled,rampFriction:.38});
  close(perturbed.ramp.foot,original.ramp.foot);
  assert.ok(perturbed.readings.speedReturn>original.readings.speedReturn);
  assert.ok(perturbed.readings.secondHeight>perturbed.readings.firstHeight);
  const staticA=solveSpringRamp({...scaled,rampFriction:.85});
  assert.match(staticA.terminal,/停在最高点/);
  assert.equal(staticA.events.some(event=>event.label==="第二次接触"),false);
  const another=solveSpringRamp({...scaled,peakRatio:.94});
  close(another.readings.secondHeight/another.readings.firstHeight,.94);
  assert.throws(()=>solveSpringRamp({...scaled,travelA:.1}),/差异过大/);
});

test("另一组有量纲题设从实际输入恢复，不使用符号题参数",()=>{
  const question="质量 m=0.2kg 的 A 静止在光滑水平面上，B 与轻质弹簧连接，以 v0=6m/s 向 A 运动。"
    +"t=0.2s 时 A、B 共速，共速的速度 v1=5m/s，A 位移 xA=0.36m。0.4s 时分离。"
    +"A 滑上粗糙的斜面，然后滑下，与一直在水平面的 B 再次碰撞。第二次达到的最高点与前一次相同，sin37°=0.6。";
  const inferred=springRampRequest({type:"mechanics_track"},question);
  assert.equal(inferred.parameters.attached,1);
  assert.equal(inferred.parameters.symbolic,0);
  const withGuessedFields=springRampRequest({type:springRampType,
    parameters:{g:10,rampFriction:.33},source:{originalText:question+" g=10 m/s²"}},question);
  assert.equal(withGuessedFields.parameters.g,undefined);
  assert.equal(withGuessedFields.parameters.rampFriction,undefined);
  const withGivenGravity=springRampRequest({type:springRampType},question+" 取 g=10 m/s²");
  assert.equal(withGivenGravity.parameters.g,10);
  const built=evaluate({type:springRampType,question,...inferred,output:"canvas"});
  assert.equal(built.status,"ok");
  assert.equal(built.timeUnit,"s");
  close(built.measurements.massB,1);
  close(built.measurements.firstSpringEnergy,3);
  close(built.measurements.speedReturn,5);
  close(built.measurements.secondOutgoing,10);
  close(built.measurements.firstHeight,built.measurements.secondHeight);
  assert.match(built.explanation,/0\.768/);
  const ratioQuestion=question.replace("第二次达到的最高点与前一次相同","第二次上坡的最高点是第一次高度的 0.94 倍");
  const ratioInput=springRampRequest({type:"mechanics_track"},ratioQuestion);
  assert.equal(ratioInput.parameters.peakRatio,.94);
  const ratioScene=evaluate({type:springRampType,question:ratioQuestion,...ratioInput,output:"canvas"});
  close(ratioScene.measurements.secondHeight/ratioScene.measurements.firstHeight,.94);
  assert.ok(ratioScene.explanation.includes("h_2/h_1=0.94"));
  assert.doesNotMatch(ratioScene.explanation,/两个最高点等高/);
  assert.equal(built.events.at(-1).label,"A 第二次到达最高点");
  const changed=evaluate({scene:built.scene,changes:{rampFriction:.38},output:"compute"});
  assert.equal(changed.status,"ok");
  close(changed.measurements.inferredMu,.45);
  const reset=evaluate({scene:changed.scene,reset:true});
  close(reset.measurements.firstHeight,reset.measurements.secondHeight);
});
