import assert from "node:assert/strict";
import test from "node:test";
import {conceptLab} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";
import {liquidLesson} from "./liquid.mjs";
import {columnReadings} from "../labs/liquid.mjs";
import {surfaceTrial} from "../labs/free-surface.mjs";
import {freeSurfaceLesson} from "./free-surface.mjs";

const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,[a,b].join(" ≠ "));
const oil="在装水的U型管左侧注入密度为 0.85 g/cm³、厚度为 16 cm 的油，g=10m/s²。能动手验证油面比右管的水面高多少吗？";
const gas="液柱压差计右端通大气，左端表压 -980 Pa，能把液面高低和两侧等高点的压强都标出来吗？";
test("两种液面差各有参照物，等高探针使用同一个表压基准",()=>{
  const column=conceptLab(oil);
  assert.equal(column.kind,"liquid");
  const v=deriveObservation(column,column.defaults);
  close(v.delta,13.6);close(v.freeGap,2.4);close(v.head,1360);
  const next=liquidLesson("那如果把油层厚度改成 80 mm 呢？",column);
  close(deriveObservation(next,next.defaults).delta,6.8);
  const air=conceptLab(gas);
  close(deriveObservation(air,air.defaults).delta,-10);
  assert.match(air.opening,/右管液面下降/);
  assert.match(liquidLesson("装水的U形管，左管油层厚0cm，拖动看看").opening,/齐平/);
  close(liquidLesson("U 形管压强计，左端气囊减压 -0.98 kPa").defaults.applied,-980);
});
test("不等截面水量守恒，正负表压的左右读数以及深度方向一致",()=>{
  for(const areaRatio of [.5,.73,1,1.23,2])for(const gravity of [9,9.81,10])
  for(const input of [
    ...[-1800,-7,0,630,1800].map(applied=>({applied})),
    ...[0,.1,12,24].flatMap(oilDepth=>[400,826,990].map(oilDensity=>({oilDepth,oilDensity})))
  ]){
    let old=Infinity;
    for(const probe of [0,12,50,97,100]){
      const m=columnReadings({...input,areaRatio,gravity,probe});
      close(m.left+areaRatio*m.right,21*(1+areaRatio));
      close(m.right-m.left,m.delta);
      assert.ok(Math.min(m.left,m.right)>0);
      close(m.pLeft,m.pRight);
      assert.ok(m.pRight<old);
      old=m.pRight;
      if(input.oilDensity)close(m.freeGap,input.oilDepth*(1-input.oilDensity/1000));
    }
  }
});
test("水银、反向装油、未知量反算和非水平加速不能误套水柱或水平开口槽",()=>{
  for(const q of ["U形管右侧倒油左边是水","U形管里装水，右管油柱高12cm","水银液柱压强计，左边接气球","U 型管油柱高度 25 cm，右侧是水","水和油的U形管，求密度","U 型管先有 3cm 水再倒油","U型管左侧加压 300 Pa，右侧加压 120 Pa"])
    assert.equal(liquidLesson(q),undefined,q);
  for(const q of ["小车转弯时水面会怎样","斜面上加速的水槽","水箱向上加速画出水面","杯子装满水，随车向右加速","水箱水平加速，水深8cm","水槽车向右加速-3m/s²","求加速度，车上液面成30度"])
    assert.equal(freeSurfaceLesson(q),undefined,q);
});

const tank="开口矩形水箱内宽24 cm，高18 cm，初始水深6 cm，g=10 m/s²，随车向左加速12 m/s²，低侧会露底吗？";
test("半满以下会先露底，不能继续用两壁水位之差计算临界加速度",()=>{
  const lab=conceptLab(tank),s=lab.defaults;
  assert.equal(lab.kind,"freeSurface");
  close(s.tankAccel,-12);
  const r=deriveObservation(lab,s);
  close(r.spillAt,11.25);
  close(r.leftDepth,0);
  close(r.rightDepth,18);
  close(r.overflow,6.25);
  const slow=freeSurfaceLesson("开口水槽随小车向右加速，槽长 30cm，高 16cm，水量75%，加速度 6m/s²，g=10m/s²");
  const v=surfaceTrial(slow.defaults).readings;
  close(v.spillAt,8/3);
  close(v.overflow,100*(1-16**2/(2*18*12)));
  const cup=freeSurfaceLesson("地铁启动往前冲，为什么杯里的水往后洒，刹车呢？");
  assert.ok(cup.defaults.tankAccel>0);
  assert.match(cup.opening,/车头朝右/);
});
test("离散积分独立核对每个槽的截面面积、镜像、临界溢出和等效重力",()=>{
  const lab=freeSurfaceLesson(tank);
  for(const tankWidth of [6,25,48])for(const tankHeight of [6,21,36])for(const liquidFill of [10,37,50,68,90])
  for(const tankAccel of [0,.1,2,6,15,30]){
    const s={...lab.defaults,tankWidth,tankHeight,liquidFill,tankAccel};
    const a=surfaceTrial(s),b=surfaceTrial({...s,tankAccel:-tankAccel});
    const {readings:r,level}=a;
    const n=4096;
    let sum=0;
    for(let i=0;i<n;i++)sum+=level((i+.5)*tankWidth/n)/n;
    close(sum,a.depth*(1-r.overflow/100),2e-6);
    close(r.leftDepth,b.readings.rightDepth);
    close(r.rightDepth,b.readings.leftDepth);
    close(r.leftDepth-r.rightDepth,a.wet*tankAccel/s.gravity);
    assert.ok(r.leftDepth<=tankHeight+1e-9&&r.rightDepth>=0);
    assert.equal(r.overflow>0,tankAccel>r.spillAt+1e-10);
  }
});
test("晃动从水平开始，模态近似零净增水，幅度超出线性范围时不预测瞬态",()=>{
  const base={...freeSurfaceLesson(tank).defaults,slosh:1,tankAccel:1};
  const still=surfaceTrial(base);
  assert.equal(still.dynamic,true);close(still.readings.leftDepth,6);
  let overshoot=false;
  for(let progress=0;progress<=100;progress++){
    const m=surfaceTrial({...base,progress});
    let avg=0;
    for(let i=0;i<120;i++)avg+=m.level((i+.5)*base.tankWidth/120)/120;
    close(avg,m.depth);
    if(m.readings.leftDepth>m.draw(0))overshoot=true;
  }
  assert.ok(overshoot);
  assert.equal(surfaceTrial({...base,tankAccel:20}).dynamic,false);
  assert.throws(()=>surfaceTrial({...base,progress:NaN}));
});

test("探针能跨越油水界面，露在空气里的探针不能报告负水压",()=>{
  const lab=liquidLesson("演示U形管左管装油，右管装水");
  const state=lab.defaults;
  const {left,oilTop,right}=columnReadings(state);
  for(const [z,pa,pb] of [[left-5,1430.8,1430.8],[left,940.8,940.8],[left+6,470.4,352.8],[right+.1,180.32,0],[oilTop+2,0,0]]){
    const pair=deriveObservation(lab,{probeLevel:z});
    close(pair.pLeft,pa);close(pair.pRight,pb);close(pair.pressureGap,Math.abs(pa-pb));
  }
});
test("车的水平方向不提供液体条件，有真实水槽时仍允许水平驱动",()=>{
  for(const q of ["小车水平向左加速，摆球向哪儿偏？","让车做水平方向匀减速运动，重新画","沿水平轨道启动货车，标出惯性系","减速箱转轴保持水平"])
    assert.equal(freeSurfaceLesson(q),undefined,q);
  assert.equal(freeSurfaceLesson("水箱在水平轨道上随小车加速，液面怎样倾斜？").kind,"freeSurface");
});
