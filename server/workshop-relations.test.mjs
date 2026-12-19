import assert from "node:assert/strict";
import test from "node:test";
import { anchor, railCoordinates } from "../labs/joints.mjs";
import { beltGeometry, frameAt } from "../labs/workshop.mjs";
import { inspectWorkshop, workshopSnapshot, workshopGuideFor, workshopIntent } from "./workshop.mjs";
import { auditWorkshop, workshopAuditFeedback } from "./scene-audit.mjs";
import { componentLayout } from "./workshop-components.mjs";

const near=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<t,a+" ≠ "+b);
const part=(label,shape,at,options)=>({label,shape,at,...options});
const relation=(kind,from,to,params)=>({kind,from,to,...params});
const affine=(from,input,to,output,gain)=>relation("affine",from,to,{input,output,gain});
const page=(actors,relations,moves)=>({
  layout:"workshop",title:"联动观察",opening:"从输入端开始观察各部件的变化。",actors,relations,links:[],
  steps:moves.map((move,i)=>({label:"阶段 "+i,text:"对照初始状态。",focus:actors[0].label,move})),
});
const checked=(raw,q="")=>{
  const before=structuredClone(raw);
  const {lab,error}=inspectWorkshop(raw,q);
  assert.ok(lab,error);
  assert.deepEqual(raw,before);
  const reopened=JSON.parse(JSON.stringify(lab));
  const review=auditWorkshop(reopened.input);
  assert.ok(review.ok,JSON.stringify(review));
  return reopened;
};
const twin=(d=20)=>page([
  part("甲","wheel",[23,30,24,24,30,0]),
  part("乙","wheel",[23+d,30,16,16,17,0]),
],[relation("mesh","甲","乙")],[[],[["甲",23,30,24,24,150,0]]]);

test("多级外啮合、同轴与开式或交叉带由半径和初始角复算，物件和声明顺序无关",()=>{
  for(const crossed of [false,true])for(const reversed of [false,true]){
    const raw=twin();
    raw.actors.push(part("丙","wheel",[43,30,12,12,10,0]),part("丁","wheel",[78,18,10,10,-5,0]));
    raw.relations.unshift(relation("belt","丙","丁",{crossed}),relation("shaft","乙","丙"));
    if(reversed){raw.actors.reverse();raw.relations.reverse();}
    const lab=checked(raw), frames=lab.input.frames;
    for(const progress of [0,25.43,61.2,99.89,12.43,100,0]){
      const poses=frameAt(frames,progress).poses;
      if(reversed)poses.reverse();
      const [a,b,c,d]=poses;
      const angle=1.2*progress;
      near(a[4]-30,angle);
      near(b[4]-17,-1.5*angle);
      near(c[4]-10,b[4]-17);
      near(d[4]+5,(crossed?-1:1)*1.2*(c[4]-10));
      const value=workshopSnapshot(lab,{progress}).transmission.find(e=>e.to==="丁");
      near(value.output.change,d[4]+5,1e-6);
      assert.equal(value.output.unit,"°");
    }
  }
});
test("传动带直线和两端圆弧都在真实公切点相接",()=>{
  for(const crossed of [false,true])for(const [x,y] of [[52,18],[11,49],[95,55],[-20,31]]){
    const a=[20,17,18], b=[x,y,10];
    const geometry=beltGeometry(a,b,crossed);
    for(const [p,q] of [geometry.first,geometry.second]){
      near(Math.hypot(p[0]-a[0],p[1]-a[1]),9);
      near(Math.hypot(q[0]-b[0],q[1]-b[1]),5);
      const tangent=[q[0]-p[0],q[1]-p[1]];
      for(const [end,center] of [[p,a],[q,b]]){
        near((end[0]-center[0])*tangent[0]+(end[1]-center[1])*tangent[1],0);
      }
    }
    for(const [arc,start,end] of [[geometry.arcA,geometry.second[0],geometry.first[0]],
      [geometry.arcB,geometry.first[1],geometry.second[1]]]){
      for(const [p,theta] of [[start,arc[3]],[end,arc[4]]]){
        near(p[0],arc[0]+arc[2]*Math.cos(theta));
        near(p[1],arc[1]+arc[2]*Math.sin(theta));
      }
    }
  }
  assert.equal(beltGeometry([12,20,20],[20,20,16],true),null);
});

function rack({angle=0,side=-1,reverse=false,length=30}={}){
  const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  const at=q=>[50+q*c,30+q*s];
  const center=[50-side*10*s,30+side*10*c];
  const wheel=theta=>[...center,16,16,theta,0];
  const slider=q=>[...at(q),length,4,angle,0];
  return page([
    part("驱动轮","wheel",wheel(0)),part("导轨","surface",[50,30,30,1,angle,0]),
    part("齿条","rod",slider(-5*side),{slide:"导轨"}),
    part("表盘","gauge",[84,12,14,10,0,20]),
  ],[relation("rack",reverse?"齿条":"驱动轮",reverse?"驱动轮":"齿条"),
    affine("齿条","travel","表盘","amount",side*4)],
  [[],[reverse?["齿条",...slider(5*side)]:["驱动轮",...wheel(80)]]]);
}
test("轮与齿条双向驱动适用于两侧以及水平、竖直、斜向导轨，缩放保留图纸增益",()=>{
  for(const angle of [0,90,-90,37])for(const side of [-1,1])for(const reverse of [true,false]){
    const lab=checked(rack({angle,side,reverse}));
    const f=lab.input.frames;
    for(let i=0;i<=50;i++){
      const [wheel,rail,slider,dial]=frameAt(f,i*2).poses;
      const [q,b]=railCoordinates(rail,slider);
      const displacement=q-railCoordinates(rail,f[0].poses[2])[0];
      near(b,0);
      near(displacement,side*wheel[2]*wheel[4]*Math.PI/360);
      near(dial[5],20+side*4*displacement/f[0].unitScale);
      near(workshopSnapshot(lab,{progress:i*2}).transmission[1].output.value,dial[5],1e-6);
    }
  }
  assert.match(inspectWorkshop(rack({length:11})).error,/越过轮缘/);
  const spaced=rack();
  spaced.actors[0].at[1]++;
  spaced.steps[1].move[0][2]++;
  assert.match(inspectWorkshop(spaced).error,/相切/);
});
test("一个输入同时驱动平移、形变与量值，刚性尺寸和无效通道拒绝",()=>{
  const raw=page([
    part("浮筒","vessel",[20,30,12,32,0,20]),
    part("读数","gauge",[70,12,14,9,0,10]),
    part("气囊","balloon",[55,32,5,8,0,0]),
    part("指针","arrow",[32,39,6,3,0,50]),
  ],[affine("读数","amount","气囊","height",.1),affine("浮筒","amount","读数","amount",1.5),
    affine("浮筒","amount","气囊","width",.2),affine("浮筒","amount","指针","y",-.32)],
  [[],[["浮筒",20,30,12,32,0,70]]]);
  const lab=checked(raw), frames=lab.input.frames, k=frames[0].unitScale;
  for(let i=0;i<=50;i++){
    const [,gauge,bag,arrow]=frameAt(frames,i*2).poses;
    near(gauge[5],10+1.5*i);
    near(bag[2]/k,5+.2*i);
    near(bag[3]/k,8+.15*i);
    near((arrow[1]-frames[0].poses[3][1])/k,-.32*i);
  }
  for(const mutate of [
    p=>p.actors[2].shape="block",p=>p.relations[0].input="travel",p=>p.relations[0].output="travel",
    p=>p.relations[2].gain=-.5,p=>p.relations[1].gain=2,
    p=>p.relations.push(affine("气囊","width","浮筒","amount",.1)),
    p=>p.relations.push(affine("浮筒","amount","读数","amount",1)),
  ]) {
    const broken=structuredClone(raw);mutate(broken);
    assert.ok(inspectWorkshop(broken).error,String(mutate));
  }
});

test("闭链的非线性位移可继续驱动读数，首尾相等时也检查中间量值",()=>{
  const angles=[2.35,362.35];
  const wheel=phi=>[20,30,12,12,phi,0];
  const raw=page([
    part("轮盘","wheel",wheel(angles[0])),
    part("槽","surface",[40,30,20,1,0,0]),
    part("滑架","block",[46,30,6,6,0,0],{slide:"槽"}),
    part("推杆","rod",[36,30,20,1.5,0,0],{bar:["轮盘",1,0,"滑架",1]}),
    part("行程表","gauge",[67,13,13,9,0,80]),
  ],[affine("滑架","travel","行程表","amount",6)], [[],[["轮盘",...wheel(angles[1])]]]);
  const lab=checked(raw), f=lab.input.frames;
  near(f[0].poses[4][5],f[1].poses[4][5]);
  const turn=(180-angles[0])*100/360;
  const low=frameAt(f,turn).poses[4][5];
  assert.ok(low<8.1&&low>8);
  const shift=(80-low)/6;
  raw.relations[0].gain=(80+.0001)/shift;
  assert.match(inspectWorkshop(raw).error,/量值超出/);
  raw.relations[0].gain=6;
  raw.relations.push(affine("行程表","amount","滑架","travel",.1));
  assert.match(inspectWorkshop(raw).error,/成环|重复驱动/);
});

test("不能丢弃陌生字段、冲突的手填量、非法端点或未驱动的联动",()=>{
  for(const mutate of [
    p=>p.constraints=[{kind:"gear"}],p=>p.actors[1].gear=["甲",-1],p=>p.relations[0].extra=true,
    p=>p.relations[0].kind="unknown",p=>p.relations[0].from="失踪",p=>p.relations[0].to="甲",
    p=>p.relations.push(relation("mesh","乙","甲")),p=>p.relations.push({...p.relations[0]}),
    p=>p.steps[1].move.push(["乙",43,30,16,16,197,0]),
    p=>p.actors[0].at[3]=22,p=>p.actors[1].at[1]++,p=>p.steps[1].move[0][1]++,
    p=>p.steps[1].move[0][5]=30,p=>p.relations[0]=affine("甲","angle","乙","angle",0),
    p=>p.relations[0]=affine("甲","angle","乙","angle",Infinity),
    p=>p.relations[0]=affine("甲","amount","乙","angle",1),
    p=>p.relations[0]=affine("甲","angle","乙","amount",1),
    p=>p.steps[1].text="乙顺时针转动180°。",p=>p.steps[1].text="乙逆时针转动90°。",
  ]){
    const raw=twin();mutate(raw);
    assert.ok(inspectWorkshop(raw).error,String(mutate));
  }
  const raw=twin();
  raw.steps[1].text="乙逆时针转动180°。";raw.steps[1].move.push(["乙",43,30,16,16,-163,0]);
  checked(raw);
  assert.match(workshopGuideFor("演示相互啮合的齿轮带动滑块"),/relations/);
  assert.ok(workshopIntent("演示转轮带动2个滑块的运动"));
  assert.ok(!workshopIntent("演示转轮带动滑块运动，半径为2厘米"));
});
test("仅在自由示意中吸附独立轮，给定尺寸、原图、相邻装配不得改变",()=>{
  const raw=twin(20.4), q="画出外啮合的运动。";
  const lab=checked(raw,q);
  const change=lab.input.audit.adjustments[0];
  assert.equal(change.field,"mesh");
  near(change.from[0],43.4);near(change.to[0],43);
  for(const fixed of ["给定尺寸","按原图","两轮间距20厘米","按指定的比例","间隙不能改"])
    assert.ok(inspectWorkshop(raw,q+fixed).error);
  const attached=structuredClone(raw);
  attached.actors.push(part("端点","block",[51,30,2,2,0,0],{pin:["乙",1,0,0,0]}));
  assert.ok(inspectWorkshop(attached,q).error);
  assert.ok(inspectWorkshop(twin(22),q).error);
  const blocked=twin(19.6);
  blocked.actors.push(part("止挡","wall",[51.8,30,2,4,0,0]));
  assert.ok(inspectWorkshop(blocked,q).error);
});

test("明确传动不可省去约束，装配提示按问题选取",()=>{
  const raw=twin();
  raw.relations=[];
  raw.steps[1].move.push(["乙",43,30,16,16,-163,0]);
  for(const [q,kind] of [
    ["演示一对外啮合的齿轮。","mesh"],
    ["演示齿轮带动齿条。","rack"],
    ["演示两轮同轴传动。","shaft"],
    ["演示两轮交叉皮带传动。","belt"],
  ]){
    assert.ok(inspectWorkshop(raw,q).error.includes(kind));
    assert.ok(workshopGuideFor(q).includes(kind));
  }
  checked(raw,"演示两个不啮合的圆盘独立转动。");
  const crossed=twin(23);
  crossed.relations[0].kind="belt";
  assert.match(inspectWorkshop(crossed,"演示两轮交叉皮带传动。").error,/crossed/);
  crossed.relations[0].crossed=true;
  checked(crossed,"演示两轮交叉皮带传动。");
  const short=workshopGuideFor("演示液位上升");
  assert.doesNotMatch(short,/齿轮|摇杆|曲柄|定长绳/);
  assert.ok(short.length<1300);
});

test("轮心可用固定支座，圆盘外的局部铰点和支点移动不通过",()=>{
  const raw=twin();
  raw.actors.push(part("支座","block",[23,30,2,2,0,0]));
  raw.actors[0].pin=["支座",0,0,0,0];
  const {input}=checked(raw);
  const anchor=input.frames[0].joints[0];
  anchor.at=[1,1];
  assert.equal(auditWorkshop(input).issues[0].code,"invalid-joint");
  raw.actors[0].pin[3]=1;
  raw.actors[0].pin[4]=1;
  assert.match(inspectWorkshop(raw).error,/轮廓之外/);
  raw.actors[0].pin=["支座",0,0,0,0];
  raw.steps[1].move.push(["支座",26,30,2,2,0,0]);
  assert.match(inspectWorkshop(raw).error,/固定中心/);
});

test("整圈的方向和对象同时核对，连续转动还要检查下游未画出的整周行程",()=>{
  const raw=twin();
  raw.steps[1].move[0][5]=390;
  const q="演示甲顺时针转一整圈。";
  const {input}=checked(raw,q);
  assert.match(inspectWorkshop(raw,"演示甲逆时针转一整圈。").error,/转向/);
  assert.match(inspectWorkshop(raw,"演示乙顺时针转一整圈。").error,/转向/);
  checked(raw,"演示乙逆时针转一整圈。");
  input.conditions.turn.direction=-1;
  assert.ok(!auditWorkshop(input).ok);
  const short=rack();
  assert.ok(inspectWorkshop(short).lab);
  assert.match(inspectWorkshop(short,"已知驱动轮连续旋转，观察联动。").error,/导轨行程|齿条末端/);
});

test("同一支座上的非相邻部件仍需避让，明示的几何关系在重开后保留",()=>{
  const raw=page([
    part("支架","block",[35,30,40,3,0,0]),
    part("转臂","rod",[24,25,25,5,-40,0],{pin:["支架",-1,0,-1,0]}),
    part("止挡","block",[35,30,4,4,0,0],{pin:["支架",0,0,0,0]}),
  ],[],[[],[["转臂",24,25,25,5,40,0]]]);
  const q="演示转臂与止挡不得穿透。";
  const failed=inspectWorkshop(raw,q);
  assert.ok(failed.report.issues.some(i=>i.code==="penetration"&&i.details.value===100));
  checked(raw,"演示前后分层，止挡与转臂沿视线重叠。");
  raw.relations.push(relation("separate","转臂","止挡"));
  assert.ok(inspectWorkshop(raw).error);
  raw.steps[1].move[0][5]=-27;
  const lab=checked(raw);
  const frames=lab.input.frames;
  frames[1].poses[1][4]=40;
  const a=anchor(frames[1].poses[0],-1,0), b=anchor(frames[1].poses[1],-1,0);
  frames[1].poses[1][0]+=a[0]-b[0];frames[1].poses[1][1]+=a[1]-b[1];
  assert.ok(auditWorkshop(lab.input).issues.some(i=>i.code==="penetration"));
});

test("回放独立识别绳长、平行四杆、传动、阀门和装配元数据的篡改",()=>{
  const rope=page([
    part("轮","wheel",[50,13,20,20,0,0],{rope:["左","右"]}),
    part("左","block",[40,41,8,7,0,0]),part("右","block",[60,28,8,7,0,0]),
  ],[],[[],[["左",40,31,8,7,0,0]],[["左",40,40,8,7,0,0]]]);
  const pair=checked(rope).input;
  const parallel=page([
    part("固定梁","wall",[50,12,60,2,0,0]),
    part("吊杆甲","rod",[35,25,1,26,0,0],{pin:["固定梁",-.5,0,0,-1]}),
    part("吊杆乙","rod",[65,25,1,26,0,0],{pin:["固定梁",.5,0,0,-1]}),
    part("承载板","block",[50,39.5,30,3,0,0],{pin:["吊杆甲",0,1,-1,-1]}),
  ],[],[[],[["吊杆甲",35,25,1,26,25,0],["吊杆乙",65,25,1,26,25,0]]]);
  const deck=checked(parallel,"演示两根平行吊杆共同悬挂承载板。").input;
  const transmission=checked(twin()).input;
  const pump=checked(componentLayout({title:"液体转移",opening:"观察进出液体。",driver:"活塞",
    link:"进水阀",follower:"出水阀",support:"工作腔",source:"水源",destination:"水槽"},"transfer","")).input;
  pump.conditions.assembly=pump.assembly="transfer";
  assert.ok(auditWorkshop(pump).ok);
  for(const [input,mutate,code,stage] of [
    [pair,p=>p.frames[1].poses[2][1]+=5,"rope-gap",2],[pair,p=>p.rope.left=42,"rope-gap"],
    [pair,p=>delete p.rope,"invalid-conditions"],[deck,p=>p.parallel.points[1][0]=.9,"parallel-gap"],
    [deck,p=>delete p.parallel,"invalid-conditions"],[deck,p=>p.frames[1].poses[2][4]+=360,"parallel-gap",2],
    [transmission,p=>p.frames[1].poses[1][4]+=5,"relation-gap",2],
    [transmission,p=>delete p.frames[0].relations,"invalid-conditions"],
    [transmission,p=>p.frames[0].relations[0].kind="unknown","invalid-relation"],
    [transmission,p=>p.frames[0].relations[0].from=9,"invalid-relation"],
    [pump,p=>p.frames[1].poses[5][5]+=2,"transfer-gap",2],[pump,p=>p.frames[1].poses[4][5]=100,"transfer-gap",2],
    [pump,p=>delete p.assembly,"invalid-conditions"],[pump,p=>p.links.pop(),"transfer-gap"],
    [pump,p=>p.frames[2].poses[1][0]++,"transfer-gap",3],
  ]){
    const raw=structuredClone(input);
    mutate(raw);
    const report=auditWorkshop(raw);
    assert.ok(!report.ok&&report.issues.some(i=>i.code===code),JSON.stringify(report));
    assert.ok(workshopAuditFeedback(report).length>0);
    if(stage)assert.equal(report.issues[0].step,stage);
  }
});

test("组件回放使用实际开度，液体容积、垂直悬挂及支承拓扑分别复核",()=>{
  function assembly(family){
    const raw=componentLayout({title:"组件回放",opening:"观察主动件和从动件。",driver:"主动件",
      link:"连接件",follower:"从动件",support:"支座",source:"水源",destination:"水槽"},family,"");
    const {input}=checked(raw);
    input.assembly=input.conditions.assembly=family;
    const review=auditWorkshop(input);
    assert.ok(review.ok,JSON.stringify(review));
    return input;
  }
  const pump=assembly("transfer");
  const initial=structuredClone(pump);
  let total;
  for(let n=0;n<=1000;n++){
    const {index,poses:p}=frameAt(pump.frames,n*.1,pump.assembly);
    assert.equal(index,n%500===0?n/250:n<500?1:3);
    assert.equal(p[1][5],n>0&&n<500?100:0);
    assert.equal(p[4][5],n>500&&n<1000?100:0);
    const sum=[0,2,5].reduce((sum,id)=>sum+p[id][2]*p[id][3]*p[id][5]/100,0);
    total??=sum;
    near(sum,total,.01);
  }
  assert.deepEqual(pump,initial);
  const hanging=assembly("hanging");
  hanging.frames[1].poses[2][4]=16;
  const issue=auditWorkshop(hanging).issues[0];
  assert.equal(issue.code,"suspension-gap");
  assert.equal(issue.step,2);
});
