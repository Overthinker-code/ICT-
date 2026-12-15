import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab, buildConceptArtifact, conceptLesson, conceptSource, readConceptScene, refreshConceptView, diagramCandidate } from "./concept-lab.mjs";
import { compareReadings } from "../shared/lab-comparison.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { journeyLesson } from "./journey.mjs";
import { throwLesson } from "./throw-lesson.mjs";
import { inclineLesson } from "./incline-lesson.mjs";
import { electrostaticLesson } from "./electrostatic-lesson.mjs";
import { electricAt } from "../physics-mcp/studio/electrostatic.mjs";
import { graphLesson } from "./plot-lesson.mjs";
import { displacements,stringModes } from "../labs/strings.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
import { bounceAt } from "../labs/bounces.mjs";
import { sales } from "../labs/pricing.mjs";
import { crossing } from "../labs/river.mjs";
import { tideLevel } from "../labs/tides.mjs";
import { ions } from "../labs/neutralization.mjs";
import { parcelAt } from "../labs/journey.mjs";
import { junctionAt } from "../labs/crosswalk.mjs";

const near=(x,y,eps=1e-8)=>assert.ok(Math.abs(x-y)<eps,x+" ≠ "+y);

test("原生场景按机制选图、保留逐步定位，并可从旧文档和精简数据重建",()=>{
  for(const [text,kind] of [
    ["吉他弦上怎么会有不动的点？看驻波","strings"],
    ["小灯泡串联时，拧下一只会怎样？","lamps"],
    ["每次反弹到原高度的70%，看看球的多次弹跳","bounces"],
    ["画空气越过迎风坡形成地形雨的过程","journey"],
    ["画一画理发椅的液压装置如何放大力","machines"],
    ["两岸相距50m，船速5m/s，水速4m/s，演示渡河","river"],
    ["冰水杯外壁怎么会有小水珠？","condensation"],
    ["为什么每天有两次涨潮？能画潮汐吗？","tides"],
    ["奶茶店降价为什么可能提高收入？","pricing"],
    ["氢氧化钠逐滴加入盐酸，怎么理解中和？","neutralization"],
    ["演示行人和车辆通过红绿灯的循环","signal"],
    ["把前 n 个奇数的和拼成一个正方形，为什么是 n²？","dissection"],
  ]){
    const lab=conceptLab(text);
    assert.equal(lab?.kind,kind,text);
    const artifact=buildConceptArtifact(lab),stored=conceptSource(artifact.html);
    assert.ok(stored.length<artifact.html.length/10);
    assert.equal(refreshConceptView(stored),artifact.html);
    assert.deepEqual(readConceptScene(stored),readConceptScene(artifact.html));
    const {steps}=conceptLesson(lab,"test");
    assert.equal(new Set(steps.map(step=>step.actions[0].key)).size,steps.length);
    assert.ok(steps.length>=3);
    assert.equal(conceptLab("只用文字，不要图。"+text),null);
    assert.equal(conceptLab("把这段话翻译成英文："+text),null);
  }
  assert.equal(conceptSource("<html>other</html>"),"<html>other</html>");
});
test("不猜测量纲、不覆盖题目里未建模的要素",()=>{
  for(const q of [
    "三个电阻串联，再加一只灯泡，演示电路。","一个滑动变阻器和两个电阻并联，怎么控制电流？",
    "静水船速2m/s，河宽5km，怎样横渡河？","求两船最短时间渡河并且相遇的条件",
    "琴弦长20cm，线密度未知，求张力","驻波在吉他弦上的衰减，考虑阻尼",
    "球反复弹跳，每次损失64%动能，演示一下","一个球从负3米高落下，每次反弹到36%",
    "为什么月球会被潮汐锁定？","盐酸滴定氢氧化钠的真实操作步骤",
  ])assert.ok(!["lamps","strings","tides","river","bounces","neutralization"].includes(conceptLab(q)?.kind),q);
  assert.equal(diagramCandidate("怎么区分？","auto"),false);
});
test("接线保留木板斜坡、零场点、空间距离以及假设的起落高度",()=>{
  assert.equal(inclineLesson("木板上放一个木块，缓慢抬高木板，何时开始下滑？")?.args.type,"incline_forces");
  assert.equal(inclineLesson("木板上放一个木块，迅速抽出木板，物块相对速度如何？"),null);
  const p=electrostaticLesson("两个异号点电荷 +4nC 和 -1nC，相距2米，电场为零的位置在哪？")?.args.parameters;
  near(p.x,3);near(electricAt(p).field,0);
  assert.match(graphLesson("长方体对角线有多长，沿表面为什么和直线距离不同？").body,/穿过内部/);
  const flight=throwLesson("以20m/s的初速度斜向上抛，仰角30°，g=10m/s²，能拖动角度看看射程吗？");
  assert.match(flight.body,/假设起落点等高/);
  near(flight.args.parameters.vy,10);
});
test("相反行波的叠加、端点约束、频率和量纲",()=>{
  const p=conceptLab("两端固定的琴弦长80 cm，张力100 N，线密度5 g/m，画出第3阶驻波").defaults;
  near(stringModes(p).pitch,3*Math.sqrt(100/.005)/1.6);
  for(let n=1;n<=6;n++)for(let i=0;i<=96;i++){
    const t=2*Math.PI*i/96;
    for(let j=0;j<=n;j++)near(displacements(j/n,n,t)[2],0);
    const [a,b,sum]=displacements(.31,n,t);
    near(a+b,sum);near(sum,Math.sin(n*Math.PI*.31)*Math.cos(t));
  }
});
test("逐次碰撞及几何级数时间极限，包括无反弹及等高回弹",()=>{
  const p=conceptLab("球从1.8m高掉下，每次反弹到原来高度的64%，想看过程").defaults;
  const {first,totalTime,totalDistance}=bounceAt(p);
  near(first,Math.sqrt(3.6/9.8));near(totalTime,9*first);near(totalDistance,8.2);
  let t=first;
  for(let i=1;i<16;i++){
    const dt=first*.8**i;
    const at=seconds=>bounceAt({...p,progress:100*seconds/totalTime});
    near(at(t).heightNow,0);near(at(t+dt).heightNow,1.8*.64**i);
    near(at(t+dt).velocity,0);t+=2*dt;
  }
  near(bounceAt({...p,bounceRatio:0}).totalTime,first);
  assert.equal(bounceAt({...p,bounceRatio:100}).totalTime,null);
  for(let i=0;i<=100;i++)for(let j=0;j<=100;j++){
    const r=bounceAt({...p,bounceRatio:i,progress:j});
    assert.ok(r.heightNow>=0 && r.heightNow<=p.drop+1e-10);
  }
});
test("只断一只灯时并联独立，串联断路。功率守恒",()=>{
  for(const parallel of [0,1])for(const removedA of [0,1])for(const removedB of [0,1])for(let supply=1;supply<=12;supply++){
    const p={parallel,removedA,removedB,supply,ohmsA:6,ohmsB:24};
    const r=circuitReadings(p);
    near(r.powerA+r.powerB,supply*r.totalCurrent);
    if(removedA)near(r.b,parallel&&!removedB?supply/24:0);
    else if(!removedB)near(parallel?r.a*6:r.a,parallel?r.b*24:r.b);
  }
});
test("渡河的两种最优航向及船速等于水速的边界",()=>{
  for(const [u,v] of [[2,3],[4,3],[0,3],[3,3]]){
    const p={boatSpeed:v,currentSpeed:u,heading:0,riverWidth:120};
    const r=crossing(p);near(r.flight,120/v);
    if(v===u){assert.equal(r.best,null);continue;}
    const best=crossing({...p,heading:r.best});
    near(best.distance,120*Math.max(1,u/v));
    for(let a=-84;a<=84;a++)assert.ok(crossing({...p,heading:a}).distance>=best.distance-1e-8);
  }
});
test("强酸强碱模型的等量点、对称和单调性，供需示意的收支平衡",()=>{
  near(ions(25,true).pH,7);near(ions(24.99,true).pH,9.3011,.001);
  for(let i=0;i<5000;i++){
    const a=ions(i/100,true);
    near(a.pH+ions(i/100,false).pH,14);
    assert.ok(a.pH>ions((i+1)/100,true).pH);
  }
  near(sales({unitPrice:10,response:10}).gain,0);
  near(sales({unitPrice:10,response:15}).gain,100);
});
test("地形雨、半日潮、行人和车辆分相位",()=>{
  near(parcelAt({progress:50,cloudBase:1}).airTemp,5);
  near(parcelAt({progress:100,cloudBase:1}).airTemp,30);
  near(parcelAt({progress:100,cloudBase:3}).airTemp,24);
  near(tideLevel(0,0,1),1.46);near(tideLevel(0,90,1),.54);
  for(let a=0;a<7;a+=.01)near(tideLevel(a,39,1),tideLevel(a+Math.PI,39,1));
  for(let t=0;t<24;t+=.01){
    const a=junctionAt(t);
    if(a.pedestrian||a.clear)assert.equal(a.car,"红");
  }
});
test("模型生成的路径保留顺序，拒绝图标注入、冲突布局和混接不同支路",()=>{
  const valid={layout:"cycle",place:"cycle",title:"水汽",opening:"水循环",tracer:"水分子",
    stops:["大海","天空","陆地"].map(label=>({label,change:"变化",text:"观察水循环",icon:"water"}))};
  assert.equal(journeyLesson(valid,"水循环").steps.length,3);
  assert.equal(journeyLesson({...valid,place:"route"},"水循环"),null);
  assert.equal(journeyLesson({...valid,title:"<b>不允许</b>"},"水循环"),null);
  assert.equal(journeyLesson({...valid,stops:valid.stops.map(stop=>({...stop,icon:"script"}))},"水循环"),null);
  const wrong=valid.stops.map((stop,i)=>({...stop,label:["小肠","肝脏","大肠"][i]}));
  assert.equal(journeyLesson({...valid,stops:wrong},"小肠吸收"),null);
});

test("引用或保存时用同一时刻的参数重新计算，只返回当前场景的量",()=>{
  const graph=q=>readConceptScene(buildConceptArtifact(conceptLab(q)).html);
  const b=graph("球不断反弹，每次反弹到原来高度的64%，如何计算总时间？");
  assert.equal(deriveObservation(b,{bounceRatio:100}).totalTime,undefined);
  near(deriveObservation(b,{progress:100,drop:5,accelG:10,bounceRatio:64}).totalTime,9);
  const lamp=graph("两只灯泡串联能拧掉一只吗？");
  const recon=deriveObservation(lamp,{parallel:1,removedB:1,ohmsA:50,supply:5});
  assert.deepEqual(recon,{totalCurrent:.1,powerA:.5,powerB:0});
  assert.equal(deriveObservation(graph("氢原子由n=3跃迁到n=2，画出光谱"),{nFrom:2,nTo:2}).wavelength,undefined);
  for(const q of ["为什么有四季？想拖动地球看看南北半球的昼夜长短怎么变。","为什么不是每个月满月时都会有月食？我想看轨道夹角的影响。","理发椅的液压装置为什么能放大力？","氢原子由n=3跃迁到n=2，画出光谱"]){
    const lab=graph(q);
    const out=deriveObservation(lab,lab.defaults);
    assert.deepEqual(Object.keys(out),Object.keys(lab.quantities),q);
  }
});

test("接线切换只描述状态变化，电流仍按 B − A 计算差值",()=>{
  const {quantities}=buildConceptArtifact(conceptLab("两个小灯泡串联，拧掉一只会怎样？"));
  const rows=compareReadings({values:{parallel:0,totalCurrent:.25}},{values:{parallel:1,totalCurrent:.5}},quantities);
  const circuit=rows.find(r=>r.key==="parallel");
  assert.deepEqual(circuit.states,["串联","并联"]);
  assert.equal(circuit.delta,null);
  near(rows.find(r=>r.key==="totalCurrent").delta,.25);
});

test("无参数滴定演示明确强酸强碱示例，区分滴定剂与被滴定液",()=>{
  for(const [q,acid] of [
    ["演示酸碱中和滴定",false],["能不能给我看看酸碱滴定的 pH 变化曲线？",false],
    ["模拟强酸滴定强碱的过程",true],["向盐酸中逐滴加入氢氧化钠，观察中和",false],
    ["往氢氧化钠溶液中滴入盐酸，观察中和",true],["用盐酸滴定氢氧化钠",true],
  ]){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"neutralization",q);
    assert.equal(lab.input.acid,acid,q);
    assert.match(lab.opening,/演示取 25 ℃.+0\.1 mol\/L.+25 mL/);
    assert.equal(deriveObservation(lab,{addedVolume:24.99}).pH>7,acid);
    near(deriveObservation(lab,{addedVolume:25}).pH,7);
    assert.equal(deriveObservation(lab,{addedVolume:25.01}).pH<7,acid);
  }
  for(const q of ["酸碱滴定，求未知浓度","盐酸滴定氢氧化钠，需要多少毫升？","演示弱酸强碱滴定",
    "盐酸滴定氢氧化钠，浓度为0.2mol/L","演示酸碱滴定指示剂的颜色变化","怎么操作酸碱滴定？"])
    assert.notEqual(conceptLab(q)?.kind,"neutralization",q);
});
