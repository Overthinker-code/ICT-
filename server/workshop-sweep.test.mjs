import assert from "node:assert/strict";
import test from "node:test";
import { auditWorkshop, workshopConditions } from "./scene-audit.mjs";
import { inspectWorkshop } from "./workshop.mjs";
import { gapOf, overlapOf, silhouette } from "../labs/scene-audit.mjs";
import { frameAt } from "../labs/workshop.mjs";

const body=(shape,pose)=>silhouette({shape},pose);
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,a+" ≠ "+b);

test("圆与转过任意角度的平面或顶角接触，极小面积也保留",()=>{
  for(const angle of [0,7.5,15,32,90,-17,211]){
    const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
    const wall=body("wall",[50,30,36,4,angle,0]);
    const ball=(x,y)=>body("ball",[50+x*c-y*s,30+x*s+y*c,6,6,136,0]);
    for(const [x,y] of [[0,-5],[10,5],[18+1.8,2+2.4]]){
      near(gapOf(wall,ball(x,y)),0);
      near(overlapOf(wall,ball(x,y)),0);
    }
    near(gapOf(wall,ball(11,-5.001)),.001);
    near(overlapOf(wall,ball(11,-2)),.5);
    near(overlapOf(wall,ball(18,-2)),.25);
    assert.ok(overlapOf(wall,ball(11,-4.99))>.0001);
    const adjacent=body("block",[50+4.99*s,30-4.99*c,6,6,angle,0]);
    near(overlapOf(wall,adjacent),.01/6);
  }
});

test("沿斜面移动的圆与方块能证明全程相切，存档不能悄悄丢失接触",()=>{
  for(const shape of ["ball","block"])for(const angle of [0,90,23,-71]){
    const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
    const setup=d=>({
      poses:[[50,30,36,4,angle,0],[50+d*c+5*s,30+d*s-5*c,6,6,angle,0]],
    });
    const input={actors:[{shape:"surface",label:"面"},{shape,label:"物体"}],
      frames:[setup(-12),setup(14)],links:[]};
    input.conditions=workshopConditions(input,"",[{kind:"contact",from:0,to:1}]);
    const result=auditWorkshop(input);
    assert.ok(result.ok&&result.checks.includes("连续接触与避让"),JSON.stringify(result));
    input.frames[1].poses[1][1]-=.03*c;
    input.frames[1].poses[1][0]+=.03*s;
    assert.ok(auditWorkshop(input).issues.some(i=>i.code==="missing-contact"));
  }
});

function counterRotation(space){
  const left=30,right=left+28+space;
  return {layout:"workshop",title:"相向转动",opening:"观察两个小球最近时的间距。",
    actors:[
      {label:"左盘",shape:"wheel",at:[left,30,28,28,-2.5,0]},
      {label:"右盘",shape:"wheel",at:[right,30,28,28,182.5,0]},
      {label:"左球",shape:"ball",at:[left+14,30,1,1,0,0],pin:["左盘",1,0,0,0]},
      {label:"右球",shape:"ball",at:[right-14,30,1,1,0,0],pin:["右盘",1,0,0,0]},
    ],links:[],relations:[{kind:"separate",from:"左球",to:"右球"}],steps:[
      {label:"初始",focus:"左盘",text:"观察两只球。",move:[]},
      {label:"经过",focus:"右盘",text:"两只球相向转动。",move:[
        ["左盘",left,30,28,28,57.5,0],["右盘",right,30,28,28,122.5,0]]},
    ]};
}
test("两圆盘上的小球短暂侵入 0.001，连弦扫描与每五度取样都错过时仍拒绝",()=>{
  const clear=inspectWorkshop(counterRotation(1));
  assert.ok(clear.lab,clear.error);
  assert.ok(clear.report.checks.includes("连续接触与避让"));
  const close=counterRotation(.999);
  const trial=inspectWorkshop({...close,relations:[]});
  const separation=p=>{
    const [,,a,b]=frameAt(trial.lab.input.frames,p).poses;
    return Math.hypot(a[0]-b[0],a[1]-b[1])-(a[2]+b[2])/2;
  };
  for(let n=0;n<=12;n++)assert.ok(separation(n*100/12)>0);
  assert.ok(separation(2.5*100/60)<0);
  const result=inspectWorkshop(close);
  assert.ok(!result.lab);
  const found=result.report.issues.find(i=>i.code==="penetration");
  assert.ok(found&&found.step===2&&found.progress>3&&found.progress<5,JSON.stringify(result.report));
  assert.ok(!inspectWorkshop({...close,relations:[]},"演示左球和右球不得穿透。").lab);
});
