import test from "node:test";
import assert from "node:assert/strict";
import {inspectWorkshop,workshopSnapshot,workshopIntent} from "./workshop.mjs";
import {frameAt} from "../labs/workshop.mjs";
import {anchor} from "../labs/joints.mjs";

function arm(){
  return {layout:"workshop",title:"抬起横杆",opening:"左端固定，右端升高。",actors:[
    {label:"标志",shape:"block",at:[80,42,4,6,0,0],pin:["横杆",1,0,0,0]},
    {label:"横杆",shape:"rod",at:[48,42,64,4,0,0],pin:["机箱",1,0,-1,0]},
    {label:"机箱",shape:"box",at:[15,42,12,24,0,0]}
  ],links:[{from:"机箱",to:"横杆",kind:"rod"}],steps:[
    {label:"停住",focus:"机箱",text:"横杆水平。",move:[]},
    {label:"抬起",focus:"横杆",text:"绕轴顺时针转动。",move:[["横杆",48,42,64,4,-90,0]]},
    {label:"放下",focus:"标志",text:"横杆回到原位。",move:[["横杆",48,42,64,4,0,0]]}
  ]};
}

test("先解析铰接依赖再取景，运动中每帧保持端点重合且部件不缩短",()=>{
  const result=inspectWorkshop(arm(),"一个带红色标志的抬杆，看看如何升起？");
  assert.ok(result.lab,result.error);
  const {input,steps}=result.lab;
  assert.equal(input.links.length,0);
  assert.equal(input.actors[0].color,"#c0373f");
  assert.equal(input.frames[1].text,"绕轴逆时针转动。");
  assert.equal(input.frames[1].text,steps[1][2]);
  const copy=structuredClone(input.frames);
  for(let i=0;i<=800;i++){
    const [marker,rod,base]=frameAt(input.frames,i/8).poses;
    const [u,v]=anchor(base,1,0),[x,y]=anchor(rod,-1,0),[a,b]=anchor(rod,1,0);
    assert.ok(Math.hypot(u-x,v-y)<1e-9);
    assert.ok(Math.hypot(marker[0]-a,marker[1]-b)<1e-9);
    assert.ok(Math.abs(Math.hypot(a-x,b-y)-rod[2])<1e-9);
    for(const obj of [marker,rod,base])for(const k of [-1,1])for(const l of [-1,1]){
      const [cx,cy]=anchor(obj,k,l);
      assert.ok(cx>=0&&cx<=100&&cy>=0&&cy<=60);
    }
  }
  assert.deepEqual(input.frames,copy);
  assert.deepEqual(workshopSnapshot(result.lab,{progress:25}).pinned,[["机箱","横杆"],["横杆","标志"]]);
});
test("铰接拒绝断链、循环和非法锚点，不吞掉未连接的老图解",()=>{
  for(const pin of [["横杆",0,0,0,0],["标志",0,0,1,0],["未出现",1,0,0,0],["机箱",2,0,0,0]]){
    const v=arm();v.actors[1].pin=pin;
    assert.ok(inspectWorkshop(v).error,JSON.stringify(pin));
  }
  const v=arm();v.actors.forEach(a=>delete a.pin);
  v.actors[1].at[2]=24;v.steps[1].move[0][3]=24;v.steps[2].move[0][3]=24;
  const {lab}=inspectWorkshop(v);
  assert.equal(lab.input.frames[0].joints,undefined);
  assert.equal(frameAt(lab.input.frames,25).poses[1][4],-45);
  assert.ok(workshopIntent("做个演示，横杆绕轴转动，不用计算。"));
  assert.equal(workshopIntent("请计算杆转到另一侧的时间，画出运动轨迹。"),false);
});
