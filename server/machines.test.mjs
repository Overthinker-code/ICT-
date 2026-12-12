import assert from "node:assert/strict";
import test from "node:test";
import { machinesLesson } from "./machines.mjs";
import { machineReading, pulleyGeometry, tackleGeometry, pumpPhase, hydraulicFrame } from "../labs/machines.mjs";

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

test("a pair of pulleys needs a dead-end position, not just a wheel count",()=>{
  const scene=machinesLesson("一个动滑轮和一个定滑轮组成的滑轮组，为什么省力但费距离？请让我拖动绳子，能看见绳长怎样变。");
  assert.ok(scene.input.compound && scene.input.compare);
  assert.equal(scene.defaults.progress,0);
  assert.match(scene.opening,/横梁.*一半.*动轮.*三分之一/);
  assert.match(scene.steps[1][2],/缩短.*增加.*手下降.*手就得上升/);
  for(const supports of [2,3]){
    const r=machineReading(scene.input,{...scene.defaults,supports,progress:60});
    near(r.outputTravel,30);near(r.inputTravel,30*supports);
    near(r.effort,120/supports);near(r.outputForce,120);
    near(r.inputWork,36);near(r.outputWork,36);
    near(r.ropeChange,0);near(r.firstChange,-30);near(r.secondChange,-30);
    near(r.lastChange,60);
  }
  const cases=machinesLesson("一动一定组成的滑轮组，物体重300N，匀速提升2m，拉力多少？");
  assert.equal(cases.input.compare,true);
  assert.match(cases.steps.at(-1)[2],/150 N.*400 cm.*600 J.*100 N.*600 cm.*600 J/);
});

test("use the given anchor, pull direction or effective support count and preserve a revised load",()=>{
  for(const [text,n] of [
    ["绳子的一端固定在定滑轮的挂钩上",2],["绳头拴在天花板上",2],["手往下拉",2],
    ["绳头系在动滑轮上",3],["3段绳承重",3],["自由端向上拉",3]
  ]){
    const scene=machinesLesson("1 个定滑轮和 1 个动滑轮组成的滑轮组，"+text+"，重物重 180N，提升1.2米，求拉力。");
    assert.ok(scene?.input.compound&&!scene.input.compare,text);
    assert.equal(scene.defaults.supports,n);
    const r=machineReading(scene.input,scene.defaults);
    near(r.effort,180/n);near(r.inputTravel,120*n);near(r.inputWork,216);
  }
  const base=machinesLesson("一个动滑轮与一个定滑轮组成的滑轮组，绳头系在横梁，载重180N，提升1米，求功。");
  const next=machinesLesson("再把绳头改系在动滑轮上呢？",base);
  assert.equal(next.defaults.supports,3);
  near(next.defaults.loadForce,180);near(next.defaults.lift,100);
  assert.equal(machinesLesson("再换成定滑轮呢？",next).defaults.supports,1);
  const travel=machinesLesson("一动一定的滑轮组，提升1m，绳端要移动多少米？");
  assert.match(travel.steps.at(-1)[2],/200 cm.*300 cm/);
  const pull=read("一动一定，绳头固定在动滑轮。提升重为240N的物体，绳端向上拉1.2米。求拉力和重物升高的距离。");
  near(pull.outputTravel,40);near(pull.inputTravel,120);near(pull.inputWork,96);
});

test("unsupported layouts, conflicting clues and missing conditions do not generate a fabricated apparatus",()=>{
  for(const q of [
    "画个滑轮组，绳头固定在动滑轮上","一个定滑轮和两个动滑轮组成的滑轮组为什么省力？",
    "用两个定滑轮和一个动滑轮组成滑轮组，演示两种穿法",
    "一动一定滑轮组，绳头固定在横梁上，手向上拉，画出受力",
    "一动一定的滑轮组，绳子一端系在桌面，演示一下",
    "一动一定滑轮组，动滑轮质量2kg，用多大的力拉？",
    "一动一定滑轮组，加入摩擦以后还省力吗？",
    "一动一定，绳端移动了60厘米，重物上升多少？",
    "一动一定的滑轮组，求拉力",
    "一动一定的滑轮组，重物重200N，手要移动多远",
    "一动一定，拉力是多少牛，别假设参数",
    "一动一定，请用文字解释省力，不要画图",
    "一动一定，研究水平拉动物体时的做功",
    "一动一定滑轮组，求天花板承受的拉力",
  ])assert.equal(machinesLesson(q),null,q);
});

test("both continuous rope paths are tangent, inextensible and roll without slip",()=>{
  for(const width of [260,414,591,845])for(const height of [342,350,435]){
    for(const supports of [2,3]){
      const initial=tackleGeometry(width,height,supports,0);
      const sign=supports===2?1:-1;
      for(let progress=0;progress<=100;progress++){
        const g=tackleGeometry(width,height,supports,progress);
        near(g.length,initial.length);near(g.hand-initial.hand,sign*supports*g.dy);
        near(g.loadY,initial.loadY-g.dy);
        near(g.tied,initial.tied-(supports===3?g.dy:0));
        near(g.mobile.rotation*g.mobile.r,-(supports-1)*g.dy);
        near(g.fixed.rotation*g.fixed.r,(supports===2?2:-1)*g.dy);
        assert.ok(g.straight.every(len=>len>0));
        for(let i=0;i<3;i++)near(g.straight[i]-initial.straight[i],(i===2?2:-1)*g.dy);
        let offset=0;
        for(const [i,[x,a,b]] of g.legs.entries()){
          near(g.locate(offset)[0],x);near(g.locate(offset)[1],a);
          offset+=g.straight[i];
          near(g.locate(offset)[0],x);near(g.locate(offset)[1],b);
          if(i<2){
            const [wheel,start,sweep]=g.arcs[i];
            near(wheel.x+wheel.r*Math.cos(start),x);near(wheel.y,b);
            near(wheel.x+wheel.r*Math.cos(start+sweep),g.legs[i+1][0]);
            near(wheel.y,g.legs[i+1][1]);
            offset+=Math.abs(sweep)*wheel.r;
          }
        }
        near(offset,g.length);near(g.locate(offset)[1],g.hand);
        near(g.locate(5)[1]-initial.locate(5)[1],supports===3?-g.dy:0);
        near(g.locate(g.length-5)[1]-initial.locate(initial.length-5)[1],sign*supports*g.dy);
      }
    }
  }
});
