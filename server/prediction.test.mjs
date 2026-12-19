import test from "node:test";
import assert from "node:assert/strict";
import {conceptLab} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";
import {prediction} from "../labs/prediction.mjs";
import {orbitLesson} from "./orbit-lesson.mjs";
import {models} from "../physics-mcp/models.mjs";

test("预测在学生调参后重算，并且能通过实际测量验证",()=>{
  const lab=conceptLab("U型管左侧加油，如何演示两边水位变化？");
  for(const rho of [500,710,810,905,990]){
    const s={...lab.defaults,oilDensity:rho,oilDepth:19,areaRatio:.7};
    const a=deriveObservation(lab,s);
    const q=prediction(lab,s),b=deriveObservation(lab,{...s,...q.patch});
    assert.equal(q.answer,1+Math.sign(b.freeGap-a.freeGap));
    assert.ok(Math.abs(b.pLeft-b.pRight)<1e-8);
    assert.equal(s.oilDensity,rho);
  }
  const tank=conceptLab("小车上放着半杯水，为什么向右加速后水面会倾斜？");
  for(const tankAccel of [-24,-4,0,3,28]){
    const s={...tank.defaults,tankAccel};
    const p=prediction(tank,s),r=deriveObservation(tank,{...s,...p.patch});
    assert.equal(p.answer,r.leftDepth>r.rightDepth?0:2);
  }
  const pair=conceptLab("两片凸透镜让平行光依次通过，能演示调整间距吗？");
  for(const gap of [6,10,14,18,27]){
    const s={...pair.defaults,gap};
    const p=prediction(pair,s),m=deriveObservation(pair,{...s,...p.patch});
    assert.equal(p.answer,m.imageDistance>0?0:2);
  }
});

test("磁力初始方向、轨迹和讲解同号，速度模和半径都守恒",()=>{
  for(const sign of ["正","负"])for(const direction of ["里","外"]){
    const lesson=orbitLesson("带"+sign+"电粒子水平向右进入匀强磁场，磁场垂直纸面向"+direction+"，轨迹往哪边弯？");
    const p=lesson.args.parameters;
    const model=models.magnetic.solve(p);
    const up=direction==="里"?sign==="正":sign==="负";
    assert.ok(lesson.body.includes(up?"上方":"下方"));
    for(let i=0;i<=120;i++){
      const v=model.at(i*model.end/120);
      assert.ok(Math.abs(Math.hypot(v.x,v.y-(up?1:-1))-1)<1e-9);
      assert.ok(Math.abs(Math.hypot(v.vx,v.vy)-2)<1e-9);
      const t=i*model.end/120,dt=1e-5;
      const a=model.at(t-dt),b=model.at(t+dt);
      const ax=(b.vx-a.vx)/(2*dt),ay=(b.vy-a.vy)/(2*dt);
      assert.ok(Math.abs(ax*v.vx+ay*v.vy)<1e-8);
      assert.ok(Math.abs(ay*p.mass+p.charge*v.vx*p.field)<1e-8);
    }
    assert.ok(Math.abs(model.at(model.initial).y-(up?1:-1))<1e-9);
  }
  for(const q of ["电子向右进入纸面向外的磁场，轨迹怎样？","带负电粒子水平向右进入垂直纸面向里的有界磁场，求方向","正电荷沿水平方向飞入电场和磁场，垂直纸面向外","带负电粒子水平向右进入垂直纸面向里的磁场，只用文字说方向","一个带正电粒子水平向右运动，进入垂直纸面向里3T的磁场，求偏转情况"])assert.equal(orbitLesson(q),undefined,q);
});

test("暗纹位置不把浮点残差传给讲解，邻近非零强度仍保留",()=>{
  const scene=models.double_slit.solve({wavelength:550,distance:1,separation:.2,slitWidth:.05,probe:11,blocked:1});
  assert.equal(scene.intensityAt(11),0);
  assert.equal(scene.intensityAt(-11),0);
  assert.ok(scene.intensityAt(11.000001)>0);
});

import {targetFor,checkTarget} from "../labs/target.mjs";
test("调参挑战按新读数判定，极端水槽、负表压、圆孔和接触角都有解",()=>{
  const solve=(lab,s,patch)=>{
    const target=targetFor(lab,s);
    const next={...s,...patch(target.goal)};
    const r=deriveObservation(lab,next);
    const result=checkTarget(target,next,r);
    assert.ok(result.reached,target.title+result.text);
  };
  const tank=conceptLab("加速的小车上水杯的液面怎样倾斜？");
  for(const tankWidth of [6,48])for(const tankHeight of [6,36])for(const liquidFill of [10,50,90]){
    const s={...tank.defaults,tankWidth,tankHeight,liquidFill};
    solve(tank,s,to=>({tankAccel:s.gravity*to/tankWidth}));
  }
  const oil=conceptLab("U型管左侧加油，如何演示两边水位变化？");
  solve(oil,oil.defaults,to=>({oilDepth:to*1000/oil.defaults.oilDensity}));
  const air=conceptLab("U型管压强计，左侧接气囊，右侧开口。");
  solve(air,air.defaults,to=>({applied:to*10*air.defaults.gravity}));
  const lens=conceptLab("凸透镜遮住上半部分，画一画蜡烛的像");
  solve(lens,lens.defaults,to=>({blocked:to>50?30:70}));
  const tube=conceptLab("水在玻璃毛细管中上升，演示液面变化");
  solve(tube,tube.defaults,()=>({bore:1.27,contact:30}));
});

test("磁场四分之一周速度分量精确归零，邻近位置和微小初速保留",()=>{
  for(const field of [-2,2]){
    const p={charge:-1,field,mass:1,speed:2,turnAngle:90};
    const orbit=models.magnetic.solve(p);
    assert.equal(orbit.at(orbit.initial).vx,0);
    assert.equal(orbit.at(orbit.end).x,0);
    assert.equal(orbit.at(orbit.end).y,0);
    assert.equal(orbit.at(orbit.end).vy,0);
    assert.ok(orbit.at(orbit.initial-1e-8).vx>0);
    assert.ok(orbit.at(orbit.initial+1e-8).vx<0);
    assert.equal(models.magnetic.solve({...p,speed:1e-18}).at(0).vx,1e-18);
    assert.equal(models.magnetic.solve({...p,field:0}).at(2).x,4);
  }
});

import {explainTrial} from "../labs/coach.mjs";
import {stageLab} from "./stage-tool.mjs";
import {statisticsLesson} from "./statistics.mjs";
import {stringsLesson} from "./strings.mjs";

test("原位比较振型、样本和横线后，后端重放依据同一帧，保留学生的预测",()=>{
  const group=[
    stringsLesson("两端固定的弦长1.2米，波速120米每秒，演示驻波振型。"),
    stringsLesson("一端固定另一端自由的弦长1.2米，波速为120米每秒，演示前两个允许的振型。"),
    statisticsLesson("把 3、6、9、11、12 中的 6 改为 24，平均数和中位数怎样变化？"),
    statisticsLesson("1、1、1、1 的平均数和中位数？"),
    stageLab({title:"端点",levels:{paths:[{vertices:[[0,3],[1,3],[2,4],[3,3]],include:[false,false]}],height:3.5}})
  ];
  for(const lab of group){
    assert.ok(lab);
    const before={...lab.defaults};
    if(lab.kind==="strings")before.probe=100*2/3;
    const q=prediction(lab,before),moved={...before,...q.patch};
    const measured=deriveObservation(lab,moved);
    const pick={kind:"prediction",before,choice:q.answer};
    assert.equal(explainTrial(lab,moved,measured,pick)?.verdict,"correct");
    const wrong=explainTrial(lab,moved,measured,{...pick,choice:(q.answer+1)%q.options.length});
    assert.equal(wrong?.verdict,"incorrect");
    assert.ok(wrong.next);
    assert.equal(explainTrial(lab,before,deriveObservation(lab,before),pick),null);
    assert.equal(explainTrial(lab,moved,measured,{...pick,choice:42}),null);
    if(lab.kind==="strings"){
      assert.equal(moved.probe,before.probe);
      if(lab.input.freeEnd)assert.equal(measured.relative,0);
      assert.equal(explainTrial(lab,moved,measured,{...pick,before:{...before,harmonic:19}}),null);
    }else if(lab.kind==="statistics"){
      assert.equal(typeof measured.mean,"number");
      assert.equal(explainTrial(lab,moved,measured,{...pick,before:{...before,value:1e9}}),null);
    }else{
      assert.equal(3, q.answer);
      assert.equal(measured.count,-1);
    }
  }
});
