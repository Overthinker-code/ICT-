import assert from "node:assert/strict";
import test from "node:test";
import { machinesLesson } from "./machines.mjs";
import { machineReading, pulleyGeometry, pumpPhase, hydraulicFrame } from "../labs/machines.mjs";

function read(q,progress=100){
  const scene=machinesLesson(q);
  assert.equal(scene?.kind,"machines",q);
  assert.deepEqual(scene.steps.map(([key])=>key),["setup","move","work"]);
  return machineReading(scene.input,{...scene.defaults,progress});
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(a),Math.abs(b)),a+" ≠ "+b);

test("a pair of pliers is two levers; report forces, arc lengths and work per side",()=>{
  const r=read("家里的钳子为什么夹东西很省劲？我想移动支点看看。");
  near(r.effort,24);near(r.outputForce,120);
  near(r.inputTravel,2.7);near(r.outputTravel,.54);near(r.outputWork,.648);
  near(read("钳子手柄长20厘米，钳口长4厘米，施加握力15牛，夹力多大？").outputForce,75);
  near(read("杠杆的动力臂60cm，阻力臂20cm，重物180N，求动力。").effort,60);
  near(read("杠杆动力臂10cm，阻力臂20cm，阻力50N，求动力。").effort,100);
});

test("hold a material point at the ceiling, conserve rope length and check travel over a complete lift",()=>{
  const q=read("帮我搭一个动滑轮，为什么省一半力，却不能省功？看看绳子和重物怎么动。");
  near(q.inputTravel,2*q.outputTravel);near(q.inputWork,50);
  const r=read("用动滑轮把240N重物提高1.5m，求拉力和做功。");
  near(r.effort,120);near(r.outputTravel,150);near(r.outputWork,360);
  near(read("定滑轮提升200N物体2m，求功。").inputWork,400);
  for(const supports of [1,2])for(const width of [260,319,620])for(const height of [329,432]){
    const initial=pulleyGeometry(width,height,supports,0);
    for(let progress=0;progress<=100;progress++){
      const g=pulleyGeometry(width,height,supports,progress);
      assert.ok(g.s1>0&&g.s2>0);
      near(g.length,initial.length);
      near(Math.abs(g.hand-initial.hand),supports*(initial.loadY-g.loadY));
      near(g.locate(g.length)[1],g.hand);
      near(g.locate(0)[1],g.tied);
      if(supports===2){
        near(g.locate(10)[1],initial.locate(10)[1]);
        near(g.rotation*g.radius,g.cy-initial.cy);
      }
    }
  }
});

test("hydraulic check valves hold the useful work during an unloaded return",()=>{
  const q="理发椅踩几下就能把人抬起来，液压是怎么放大力的？想直观看一下。";
  const result=read(q);
  near(result.effort,100);near(result.pressure,250);near(result.inputTravel,32);
  near(result.outputTravel,4);near(result.outputWork,32);near(result.fluid,128);
  const chair=machinesLesson(q);
  const after=read(q,100*.72/3.72),refill=read(q,100*.9/3.72);
  near(after.outputTravel,1);near(refill.outputTravel,1);
  near(after.outputWork,refill.inputWork);
  const peak=hydraulicFrame(610,340,{...chair.defaults,progress:100*.72/3.72});
  const returnStroke=hydraulicFrame(610,340,{...chair.defaults,progress:100*.9/3.72});
  near(peak.yOut,returnStroke.yOut);assert.ok(returnStroke.yIn<peak.yIn);
  assert.equal(returnStroke.cycle.down,false);
  const r=read("液压机小活塞和大活塞面积分别为5cm²和50cm²，小活塞用力20N，向下压10cm，大活塞输出力是多少？");
  near(r.outputForce,200);near(r.outputTravel,1);near(r.outputWork,2);
  near(read("液压机大小活塞面积分别为100平方厘米和5平方厘米，输入力50N，求输出力").outputForce,1000);
});

test("work matches in both directions across all positions and pump counts",()=>{
  for(const machine of ["lever","pulley","hydraulic"])for(const force of [{loadForce:875},{appliedForce:62}])
    for(const strokes of [1,2,4,12,20])for(const supports of [1,2]){
      let previous=0;
      for(let j=0;j<=250;j++){
        const progress=j*.4;
        const s={...force,armIn:21,armOut:8,lift:150,areaIn:4,areaOut:50,stroke:7.5,strokes,supports,progress};
        const r=machineReading({machine,turn:.18},s);
        near(r.inputWork,r.outputWork);
        near(r.effort*r.advantage,r.outputForce);
        assert.ok(r.outputTravel>=previous-1e-10);previous=r.outputTravel;
        if(machine==="hydraulic"){
          near(r.fluid,r.outputTravel*s.areaOut);
          near(r.inputTravel,pumpPhase(strokes,progress).delivered*s.stroke);
        }
      }
    }
});

test("follow-up revisions reuse measurements; mixed or underdetermined requests are left to the solver",()=>{
  const base=machinesLesson("用动滑轮把重为140N的物体提升1.2m");
  const next=machinesLesson("再换成定滑轮呢？",base);
  assert.equal(next.defaults.supports,1);near(next.defaults.loadForce,140);near(next.defaults.lift,120);
  for(const q of ["液压机小活塞面积5cm²，求输出力","定滑轮重10N，求拉力","动滑轮机械效率80%，问省多少力",
    "给我看两个动滑轮组成的滑轮组","只用文字说说动滑轮为什么不省功","杠杆动力臂20cm，阻力100N，求输入力",
    "水平斜拉杠杆为什么省力","钳子夹东西，别画图","液压机压强是-3kPa，怎么回事","动滑轮重物两边不同，求加速度"])
    assert.equal(machinesLesson(q),null,q);
});
