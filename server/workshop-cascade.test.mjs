import test from "node:test";
import assert from "node:assert/strict";
import { anchor, jointResiduals, railCoordinates } from "../labs/joints.mjs";
import { frameAt, handlePoint, projectHandle, workshopHandle } from "../labs/workshop.mjs";
import { auditWorkshop } from "./scene-audit.mjs";
import { inspectWorkshop, workshopSnapshot } from "./workshop.mjs";
import { repairWorkshopTravel } from "./workshop-joints.mjs";

const near=(a,b,eps=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<eps,a+" ≠ "+b);
const part=(label,shape,at,extra)=>({label,shape,at,...extra});
const brief="演示转轮怎样带动串联机构。";
const plan=(actors,angles,relations=[])=>({
  layout:"workshop",title:"串联装配",opening:"比较两处输出的方向和幅度。",actors,links:[],relations,
  steps:angles.map((phi,i)=>({label:"阶段 "+i,focus:actors[0].label,text:"观察两处连接点。",
    move:i?[[actors[0].label,...actors[0].at.slice(0,4),phi,0]]:[]})),
});
function compile(raw,q=""){
  const before=structuredClone(raw);
  const result=inspectWorkshop(raw,q);
  assert.ok(result.lab,result.error);
  assert.deepEqual(raw,before);
  const saved=JSON.parse(JSON.stringify(result.lab));
  const recheck=auditWorkshop(saved.input);
  assert.ok(recheck.ok,JSON.stringify(recheck));
  assert.ok(recheck.checks.includes("全行程可达性"));
  return saved;
}
function series({direction=1,angle=0,r=5,travel=18,phases=[0,90,180,270,360]}={}){
  const rad=angle*Math.PI/180, c=Math.cos(rad), s=Math.sin(rad);
  const at=(d)=>[50+c*direction*(d-20),30+s*direction*(d-20)];
  const actors=[
    part("输入盘","wheel",[...at(0),2*r,2*r,angle+phases[0],0]),
    part("甲槽","surface",[...at(18),18,1,angle,0]),
    part("前座","block",[...at(18),4,5,angle,0],{slide:"甲槽"}),
    part("上游杆","rod",[...at(9),18,1.4,angle,0],{bar:["输入盘",1,0,"前座",direction]}),
    part("乙槽","surface",[...at(40),travel,1,angle,0]),
    part("后座","block",[...at(40),4,5,angle,0],{slide:"乙槽"}),
    part("下游杆","rod",[...at(29),22,1.4,angle,0],{bar:["前座",0,0,"后座",direction]}),
  ];
  return plan(actors,phases.map(p=>p+angle));
}

test("串联双滑块独立解析解在镜像、旋转、乱序、反向和重复回放中一致",()=>{
  for(const direction of [-1,1])for(const angle of [0,90,-90,37,148]){
    const phases=[-20,700];
    const raw=series({direction,angle,phases});
    // Remove grid round-off for the closed-form comparison by reading the
    // real signed offset between the initial centres from the fitted design.
    const canonical=compile(raw).input;
    raw.actors.reverse();
    const {actors,frames}=compile(raw).input;
    const ids=canonical.actors.map(({label})=>actors.findIndex(a=>a.label===label));
    const baseline=structuredClone(frames);
    for(let k=0;k<=300;k++){
      const progress=k%2===0?k/6:100-(k+1)/6;
      const solved=frameAt(frames,progress).poses;
      const p=ids.map(id=>solved[id]),[drive,rail,first,,other,last]=p;
      const t=(phases[0]+(phases[1]-phases[0])*progress/100)*Math.PI/180;
      const [a,b]=railCoordinates(rail,drive),r=drive[2]/2,L=r*18/5;
      const q=a+r*Math.cos(t)+direction*Math.sqrt(L*L-(b+r*Math.sin(t))**2);
      near(railCoordinates(rail,first)[0],q);
      const [x,y]=railCoordinates(other,first);
      near(railCoordinates(other,last)[0],x+direction*Math.sqrt((r*22/5)**2-y*y));
      for(const residual of jointResiduals(solved,frames[0].joints))near(residual.error,0);
      const original=frameAt(canonical.frames,progress).poses;
      p.forEach((pose,i)=>pose.forEach((v,k)=>near(v,original[i][k])));
    }
    assert.deepEqual(frames,baseline);
  }
});

test("只给起止两个相同姿态，拖动下游滑块仍能沿同一段往返",()=>{
  const two=compile(series({phases:[0,360]})).input;
  const five=compile(series()).input;
  const handle=workshopHandle(two.frames,5,two.actors[5]);
  assert.ok(handle.travel);
  for(const direction of [1,-1]){
    let p=direction===1?0:100;
    for(let i=1;i<=50;i++){
      const expect=direction===1?i*2:100-i*2;
      const target=frameAt(five.frames,expect).poses[5];
      p=projectHandle(two.frames,5,...handlePoint(target,handle),p,handle,direction);
      near(p,expect,2e-5);
    }
  }
});

function elbow(length){
  const raw=series({r:6,phases:[2.35,362.35]});
  // The first centre goes from x=42 to x=54. Its leftmost point is
  // between uniform five-degree samples. Vertical rail x=65 is 23 away.
  raw.actors[4].at=[65,40,36,1,90,0];
  raw.actors[5].at=[65,45,6,4,90,0];
  raw.actors[6].at[2]=length;
  return raw;
}
test("前级死点落在采样间隙，第二级的精确相切和微小不可达有不同结论",()=>{
  compile(elbow(23));
  assert.match(inspectWorkshop(elbow(22.999)).error,/够不到/);
  const pose=compile(elbow(23)).input.frames;
  const atTurn=frameAt(pose,(180-2.35)*100/360).poses;
  near(atTurn[2][1],atTurn[5][1],1e-6);
  compile(series({r:6,travel:12,phases:[2.35,362.35]}));
  assert.match(inspectWorkshop(series({r:6,travel:11.999,phases:[2.35,362.35]})).error,/行程/);
});

test("复合行程的局部修复仅延长无尺寸示意中的专用导轨",()=>{
  const raw=series({r:6,travel:8,phases:[2.35,362.35]});
  const before=structuredClone(raw);
  const fixed=repairWorkshopTravel(raw,brief);
  assert.ok(fixed);
  assert.deepEqual(raw,before);
  assert.deepEqual(fixed.changes,[{label:"乙槽",field:"width",from:8,to:12}]);
  before.actors[4].at[2]=12;
  assert.deepEqual(fixed.plan,before);
  assert.deepEqual(compile(raw,brief).input.audit.adjustments,fixed.changes);
  assert.equal(repairWorkshopTravel(fixed.plan,brief),null);
  for(const q of ["按图","轨长为8厘米","给定尺寸","能否通过","不能改原有尺寸","两导轨等长"]){
    assert.equal(repairWorkshopTravel(raw,brief+q),null);
    assert.ok(inspectWorkshop(raw,brief+q).error);
  }
  assert.equal(repairWorkshopTravel(elbow(22.999),brief),null);
});

test("滑架带动固定端摇杆，再由摇杆控制仪表，三个支路均由同一姿态复算",()=>{
  const raw=series({r:6});
  raw.actors.splice(4,3,
    part("支点","block",[70,18,4,4,0,0]),
    part("摆臂","rod",[70,26,17,2,90,0],{pin:["支点",0,0,-1,0]}),
    part("过渡杆","rod",[58,32,20,1.5,0,0],{bar:["前座",0,0,"摆臂",-1]}),
    part("角度表","gauge",[84,12,14,9,0,50]));
  raw.relations=[{kind:"affine",from:"摆臂",to:"角度表",input:"angle",output:"amount",gain:1}];
  for(const sign of [-1,1]){
    raw.actors[6].bar[4]=sign;
    const lab=compile(raw), frames=lab.input.frames;
    for(let k=0;k<=100;k++){
      const pose=frameAt(frames,k).poses;
      const [,,slider,,base,rocker,rod,gauge]=pose;
      const [x,y]=anchor(rocker,1,0);
      near(Math.hypot(slider[0]-x,slider[1]-y),rod[2]);
      near(Math.hypot(base[0]-x,base[1]-y),rocker[2]);
      assert.ok(sign*((slider[0]-base[0])*(y-base[1])-(slider[1]-base[1])*(x-base[0]))>0);
      near(gauge[5],50+rocker[4]-frames[0].poses[5][4]);
      near(workshopSnapshot(lab,{progress:k}).transmission[0].output.value,gauge[5],1e-6);
    }
  }
});

test("连接杆上的任意局部销可作为下一级连杆驱动点",()=>{
  const raw=series({phases:[0,360]});
  raw.actors[6].bar=["上游杆",.5,.2,"后座",1];
  raw.actors[6].at[2]=27;
  const {frames}=compile(raw).input;
  for(let i=0;i<=360;i++){
    const p=frameAt(frames,i/3.6).poses;
    const a=anchor(p[3],.5,.2);
    near(Math.hypot(a[0]-p[5][0],a[1]-p[5][1]),p[6][2]);
  }
});

test("整圈请求须覆盖一整周，反复小幅摆动不能补足，重开也核验",()=>{
  for(const phases of [[0,10],[0,120,0,120,0],[0,180,300]]) {
    const raw=series({phases});
    assert.match(inspectWorkshop(raw,"演示输入盘转动一圈。").error,/整圈/);
    assert.match(inspectWorkshop(raw,"Show a full turn of this crank").error,/整圈/);
  }
  const partial=series({phases:[0,10]});
  partial.actors.splice(4,3);
  partial.actors[3].at[2]=2.5;
  partial.actors[1].at=[40,30,25,1,0,0];
  assert.ok(inspectWorkshop(partial).lab);
  assert.match(inspectWorkshop(partial,"按给定尺寸检查转盘连续转动。").error,/够不到/);
  const long=compile(series({phases:[0,-360]}),"演示输入盘转动一圈。").input;
  assert.ok(auditWorkshop(long).checks.includes("整圈转角覆盖"));
  long.frames[1].poses[0][4]=0;
  assert.equal(auditWorkshop(long).ok,false);
});
