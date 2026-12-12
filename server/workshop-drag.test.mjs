import test from "node:test";
import assert from "node:assert/strict";
import {anchor} from "../labs/joints.mjs";
import {frameAt,handlePoint,labelPlacement,projectHandle,workshopHandle} from "../labs/workshop.mjs";

const near=(a,b,eps=1e-6)=>assert.ok(typeof a==="number"&&Math.abs(a-b)<eps,a+" != "+b);
const track=(...poses)=>poses.map(p=>({poses:[p]}));
const pose=(frames,t,id=0)=>frameAt(frames,t).poses[id];

test("a wheel follows the actual pressed spoke across multiple turns",()=>{
  const frames=track([46,27,20,20,0,0],[46,27,20,20,720,0]);
  const grab=[43,34];
  const h=workshopHandle(frames,0,{shape:"wheel"},0,grab);
  assert.equal(h.kind,"turn");
  for(let t=0;t<=100;t+=.5){
    const a=t*4*Math.PI/100;
    const x=46-3*Math.cos(a)-7*Math.sin(a);
    const y=27-3*Math.sin(a)+7*Math.cos(a);
    near(projectHandle(frames,0,x,y,t-.5,h),t);
  }
  const pivot=workshopHandle(frames,0,{shape:"wheel"},0,[46,27]);
  near(projectHandle(frames,0,46,35,12,pivot),12.5);
  near(projectHandle(frames,0,46,37,12),12.5);
});
test("constrained hinges and child objects follow the actual arc rather than its chord",()=>{
  const frames=[-55,95,155].map(a=>({poses:[[50,30,4,4,0,0],[50,30,23,3,a,0],[50,30,5,5,0,0]]}));
  frames[0].joints=[{base:0,part:1,on:[0,0],at:[-1,0]},{base:1,part:2,on:[1,0],at:[0,0]}];
  const arm=workshopHandle(frames,1,{shape:"rod"},0,anchor(pose(frames,0,1),.55,.72));
  const child=workshopHandle(frames,2,{shape:"ball"});
  for(const t of [0,5,14.2,33.7,49.9,50,56,60,79,80.25,98,100]){
    const a=(-55+3*Math.min(50,t)+1.2*Math.max(0,t-50))*Math.PI/180;
    const x=50+23*Math.cos(a),y=30+23*Math.sin(a);
    near(projectHandle(frames,2,x,y,t-5,child),t);
    near(projectHandle(frames,2,x,y,t-5),t);
    near(projectHandle(frames,1,50+23*.775*Math.cos(a)-1.08*Math.sin(a),
      30+23*.775*Math.sin(a)+1.08*Math.cos(a),t-4,arm),t);
  }
});
test("dragging a waterline changes level without moving its tank, even on a return leg",()=>{
  const frames=track([40,32,28,40,0,10],[40,32,28,40,0,90],[40,32,28,40,0,10]);
  const h=workshopHandle(frames,0,{shape:"vessel"},0,[47,48]);
  assert.equal(h.kind,"level");
  assert.deepEqual(handlePoint(pose(frames,0),h),[47,48]);
  near(projectHandle(frames,0,47,24,29,h),37.5);
  near(projectHandle(frames,0,47,24,71,h),62.5);
  near(projectHandle(frames,0,47,24,50,h,1),62.5);
  near(projectHandle(frames,0,47,24,50,h,-1),37.5);
  near(projectHandle(frames,0,44,0,34,h),50);
});
test("resize follows the initial normalized material point, with a visible handle at a fixed centre",()=>{
  const frames=track([40,30,12,10,90,0],[40,30,36,20,90,0]);
  const h=workshopHandle(frames,0,{shape:"balloon"},0,[42,33]);
  assert.equal(h.kind,"resize");
  near(projectHandle(frames,0,43,36,0,h),50);
  const fallback=workshopHandle(frames,0,{shape:"balloon"},0,[40,30]);
  assert.ok(fallback.span>10);
  const fixed=track([40,30,12,10,90,0],[40,30,12,10,90,0]);
  assert.equal(workshopHandle(fixed,0,{shape:"wall"}),null);
  assert.equal(projectHandle(fixed,0,50,50,0),null);
});
test("the gauge, aperture, membrane and changing intensity use their painted geometry",()=>{
  for(const [shape,w,h,kind] of [["gauge",20,19,"needle"],["valve",6,20,"valve"],
    ["valve",20,6,"valve"],["lamp",20,20,"glow"],["cell",20,20,"core"],
    ["wave",30,17,"wave"],["membrane",8,22,"membrane"]]){
    const frames=track([50,24,w,h,0,0],[50,24,w,h,0,100]);
    const grip=workshopHandle(frames,0,{shape});
    assert.equal(grip.kind,kind);
    for(const t of [0,3.5,17,39.4,59,75,89.8,100]){
      const [x,y]=handlePoint(pose(frames,t),grip);
      near(projectHandle(frames,0,x,y,t-5,grip),t);
    }
  }
});

test("a diagonal crane's label touches the rotated arm, not its empty bounding rectangle",()=>{
  for(const angle of [-135,-80,-25,0,12,65,90,105,175]){
    const arm=[47,28,34,4,angle,0];
    const {start:[x,y],pos,py}=labelPlacement([arm],0,12,5,"rod");
    const a=angle*Math.PI/180;
    const along=(x-47)*Math.cos(a)+(y-28)*Math.sin(a);
    const across=(y-28)*Math.cos(a)-(x-47)*Math.sin(a);
    near(Math.max(Math.abs(along/17),Math.abs(across/2)),1);
    near((pos-47)*(y-28)-(py-28)*(x-47),0);
  }
});
