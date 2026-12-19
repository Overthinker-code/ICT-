import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { sceneAffinity, stagePrompt, focusedDefinitions } from "./scene-affinity.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { composeStage, stageLab, stageTool } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { compileHelix, helixQuantities, verifyHelix } from "./stage-helix.mjs";

const source = { mass: 3e-6, charge: 2e-6, field: .75, parallel: 2, perpendicular: 5 };
const question = "带正电粒子质量 3×10⁻⁶ kg，电荷量 2 μC，在 750 mT 匀强磁场中，初速度平行磁场的分量为 2 m/s，垂直分量是 500 cm/s，转动视角看螺距和半径。";
const geo = { radius: 2, pitch: -5, period: 3, hand: "ccw" };
const tau = 2*Math.PI;
function near(a,b,scale = 0) {
  assert.ok(Math.abs(a-b)<=2e-10*Math.max(Math.abs(a),Math.abs(b),scale), a+" ≠ "+b);
}

test("只为可表达的螺线题聚焦。二维磁圆和带电场的复合运动仍分别选型", async () => {
  const focus = sceneAffinity(question);
  assert.deepEqual(focus,{method:"compose_scene",protocol:"helix"});
  assert.match(stagePrompt(focus),/parallel/);
  const defs = [{function:{name:"x",parameters:stageTool.inputSchema}}];
  const active = focusedDefinitions(focus,defs,new Map([["x",stageTool]]));
  assert.deepEqual(Object.keys(active[0].function.parameters.properties),["title","unit","helix"]);
  assert.equal(sceneAffinity("画周期 3 秒、半径 5 cm、螺距 4 cm 的空间螺线。").protocol,"helix");
  for (const q of [question+"另有电场。", question+"考虑相对论修正。","速度 3 m/s 的带电粒子垂直进入匀强磁场，半径多大？"])
    assert.notEqual(sceneAffinity(q)?.protocol,"helix");
  process.env.DB_PATH=":memory:";
  const {subjectRequest}=await import("./scene-history.mjs");
  const wrong=subjectRequest({server:"physics",name:"physics_build",arguments:{type:"magnetic"}},{mode:"canvas",query:question,confirmed:[]});
  assert.equal(wrong.repairCanvas,true);
  assert.match(wrong.error,/helix/);
});

test("SI 换算包含上下标、工程前缀与分速度。错量纲、缺项和基数错位拒绝", () => {
  assert.deepEqual(helixQuantities(question),source);
  assert.deepEqual(helixQuantities(question.normalize("NFKC")),source);
  assert.deepEqual(helixQuantities("粒子带负电，电荷量 6 nC，速度 5 m/s。"),{charge:-6*1e-9});
  assert.deepEqual(helixQuantities("磁场 1 T，另一处 2 T，速率 6 m/s。"),{});
  const lab=stageLab({helix:{}},null,question);
  assert.equal(lab.input.unit,"m");
  assert.deepEqual(lab.input.helix.source,source);
  const args={mass:"3 mg",charge:"2 \\times 10^{-6}\\,\\mathrm{C}",field:"750 mT",parallel:"2 m·s⁻¹",perpendicular:"18 km/h"};
  assert.deepEqual(compileHelix(args,"cm",question).helix.source,source);
  assert.throws(()=>compileHelix({...source,mass:3},"m",question),/质量.+SI/);
  assert.throws(()=>compileHelix({...source,parallel:"2 m"}),/轴向/);
  assert.throws(()=>compileHelix({...source,field:"2 m/s"}),/磁感应/);
  assert.throws(()=>compileHelix(geo,"m",question),/磁场原始/);
  assert.throws(()=>compileHelix({...geo,mass:1}),/混用/);
  assert.throws(()=>compileHelix({...geo,period:0}),/正周期/);
  assert.throws(()=>compileHelix({...geo,hand:"?"}),/顺时针/);
  assert.throws(()=>compileHelix({...geo,hand:["cw"]}),/顺时针/);
  assert.throws(()=>compileHelix({}),/缺少/);
  for(const patch of [{mass:-1},{field:0},{charge:0},{perpendicular:0},{perpendicular:-3},{parallel:Infinity},{parallel:4e8}])
    assert.throws(()=>compileHelix({...source,...patch}));
});

test("沿磁场与沿 +z 不混用，观察方向不改变场方向。明确电子或正电子时电量取相应符号",()=>{
  const q="电子质量 9.11×10⁻³¹ kg，电量大小 1.6×10⁻¹⁹ C，沿磁场方向 3e4 m/s，垂直分量 4e4 m/s，磁场沿 −z，大小 0.2 T。";
  const src={mass:9.11e-31,charge:-1.6e-19,field:-.2,parallel:-3e4,perpendicular:4e4};
  assert.deepEqual(helixQuantities(q),src);
  const lab=stageLab({helix:{}},null,q);
  assert.equal(lab.input.helix.sign,-1);
  assert.ok(lab.input.helix.rise<0);
  assert.throws(()=>compileHelix({...src,parallel:3e4},"m",q),/轴向分速度/);
  assert.deepEqual(helixQuantities(q.replace("电子","正电子").replace("沿磁场","逆着磁场")),
    {...src,charge:1.6e-19,parallel:3e4});
  assert.deepEqual(helixQuantities("B = −0.8 T，v垂=1 m/s，v_z=2 m/s"),{field:-.8,parallel:2,perpendicular:1});
  assert.deepEqual(helixQuantities("磁场 1 T，从 −z 看，平行和垂直分量分别为 3 和 4 m/s"),{field:1});
});

test("实际讲解、章节与回放沿用同一条轨迹。改电量后保留原观察相位", () => {
  const artifact=composeStage({title:"螺线",helix:{}},null,question);
  assert.ok(artifact.html);
  const {stage,evidence,verification}=artifact.verified;
  assert.ok(verification.checked);
  assert.deepEqual(stage.helix,source);
  assert.match(evidence.law,/顺时针/);
  near(evidence.helix.radius,10);
  near(evidence.helix.period,2*tau);
  near(evidence.helix.pitch,4*tau);
  const [start,quarter,half,one,two]=evidence.observations.map(frame=>frame.read);
  assert.deepEqual([start.x,start.y,quarter.x,quarter.y,half.x,half.y,one.x,one.y,two.x,two.y],
    [10,0,0,-10,-10,0,10,0,10,0]);
  const old={...stageLab({helix:source}),state:{turn:.25},version:"a"};
  const next=reviseStage(old,{version:"a",helix:{charge:"−2 μC"}});
  assert.deepEqual(next.verified.evidence.helix.source,{...source,charge:-2e-6});
  assert.equal(next.verified.evidence.initial.read.y,10);
  assert.equal(next.verified.evidence.initial.read.x,0);
  assert.equal(old.input.helix.source.charge,source.charge);
});

test("方向按 q v × B 判定，升降由轴向速度单独决定。相反符号、极小量及纯圆", () => {
  for (const charge of [-1,1])for(const field of [-1,1])for(const parallel of [-5,0,7]){
    const s={mass:3,charge:3*charge,field:2*field,parallel,perpendicular:8};
    const {input}=stageLab({helix:s});
    const model=stageCompiler(input);
    for(const n of [0,.03125,.25,.432,.5,1,1.763,2]){
      const frame=model.frame({turn:n});
      const {x,y,z,radius,period,pitch,speed}=frame.measurements;
      near(radius,4);near(period,Math.PI);near(pitch,Math.abs(parallel)*Math.PI);
      near(x,4*Math.cos(tau*n),4);near(y,-4*charge*field*Math.sin(tau*n),4);
      near(z,n*Math.PI*parallel);near(speed,Math.hypot(8,parallel));
      verifyHelix(input.helix,frame,input);
      assert.ok(checkStageFrame(input,{turn:n},frame.measurements).checked);
    }
  }
  const tiny=stageLab({helix:{mass:"9.109×10⁻³¹ kg",charge:"-1.602e-19 C",field:500,parallel:1,perpendicular:2}});
  const model=stageCompiler(tiny.input),m=model.frame({turn:.25}).measurements;
  assert.ok(m.period<1e-12 && m.y>0);
  assert.ok(checkStageFrame(tiny.input,{turn:.25},m).checked);
  for(const patch of [{z:0},{y:-m.y},{time:0},{radius:0},{x:1},{extra:1}])
    assert.throws(()=>checkStageFrame(tiny.input,{turn:.25},{...m,...patch}));
});

test("纯几何可用有符号螺距，旋向从 +z 端定义。检测存档与读数篡改", () => {
  const lab=stageLab({helix:geo,unit:"cm"}), input=lab.input;
  const shot=stageCompiler(input).frame({turn:.25});
  assert.equal(input.unit,"cm");
  assert.equal(input.helix.field,false);
  assert.equal(shot.measurements.pitch,5);
  assert.equal(shot.measurements.z,-1.25);
  assert.equal(shot.measurements.y,2);
  assert.equal(shot.measurements.time,.75);
  verifyHelix(input.helix,shot,input);
  for(const patch of [{sign:-1},{rise:5},{speed:0},{unit:"m"},{radius:1},{field:true}])
    assert.throws(()=>verifyHelix({...input.helix,...patch},shot,input));
  const copy=structuredClone(input);
  copy.readings.find(r=>r.key==="time").unit="ms";
  assert.throws(()=>verifyHelix(input.helix,shot,copy),/单位/);
  const edited=structuredClone(input);
  edited.values.find(r=>r.key==="phase").expr="-2*pi*turn";
  assert.throws(()=>checkStageFrame(edited,{turn:.25},shot.measurements));
});
