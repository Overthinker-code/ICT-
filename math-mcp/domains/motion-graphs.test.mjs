import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { graphLesson } from "../../server/plot-lesson.mjs";
import { evaluateMath } from "../service.mjs";
import { velocityDomain } from "./velocity.mjs";
import { domainUtilities } from "./shared.mjs";
import { explorationDomains } from "./explorations.mjs";
const near=(x,y)=>assert.ok(Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y)),x+" ≠ "+y);
const qs={
  vel:"速度是 v(t)=t²-4，在0到3秒位移和路程分别是多少？给图看。",parabola:"改变 m，函数 y=x² 与 y=mx-1 可有几个交点？",
  curve:"画出函数 f(x)=1/(x-2) 并展示在2附近到底发生了什么。",trig:"图解 y=2sin(2x+π/3)-1 相对 y=sin x 是如何变换的？"};
for(const [kind,type] of Object.entries({vel:"velocity_integral",parabola:"parabola_line",curve:"reciprocal",trig:"sine_wave"})){
 test("学生原问直达正确的可操作工具 "+kind,()=>{
  const p=graphLesson(qs[kind]);assert.equal(p.args.type,type);
  const r=evaluateMath(p.args);assert.equal(r.status,"ok");assert.match(r.html,/<canvas/);
  for(const [,t] of p.body.matchAll(/\$([^$]+)\$/g)){assert.doesNotMatch(t,/\\\\(?:times|frac|approx)/);katex.renderToString(t,{throwOnError:true});}
 });
}
for(const [abc,expected,turns] of [[[1,0,-4],[-3,23/3],1],[[0,0,-2],[-6,6],0],[[0,0,0],[0,0],0],[[1,-2,1],[3,3],0],[[0,1,-1],[1.5,2.5],1],[[1,-3,2],[1.5,11/6],2]]){
 test("运动方向、累计位移和路程 "+abc.join("/"),()=>{
  const inputs={interval:[0,3]},model=velocityDomain(domainUtilities(),inputs),[a,b,c]=abc;
  const s=model.solve({a,b,c,time:3},inputs),r=Object.fromEntries(s.readings.map(m=>[m.key,m.value]));
  near(r.finalDisplacement,expected[0]);near(r.totalDistance,expected[1]);assert.equal(s.exact.events.filter(x=>x.turn).length,turns);
  let previous=0;
  for(const t of [0,.25,.75,1,1.5,2,2.4,3]){const v=model.solve({a,b,c,time:t},inputs),p=Object.fromEntries(v.readings.map(m=>[m.key,m.value]));
    assert.ok(p.distance>=previous-1e-11);near(p.displacement,a*t**3/3+b*t*t/2+c*t);previous=p.distance;assert.ok(p.distance>=Math.abs(p.displacement)-1e-11);}
 });
}
test("原题分段面积、分数端点、单位与真实 MCP 修订",()=>{
 const p=graphLesson(qs.vel),g=evaluateMath(p.args);
 assert.equal(g.exact.displacementTex,"-3");assert.equal(g.exact.distanceTex,"\\frac{23}{3}");
 assert.deepEqual(g.exact.segments.map(s=>s.exact),["-\\frac{16}{3}","\\frac{7}{3}"]);
 const t=evaluateMath({scene:g.scene,changes:{time:2},output:"compute"});near(t.measurements.displacement,-16/3);near(t.measurements.distance,16/3);
 const partial=graphLesson("速度 v(t)=t m/s，在 0 到 1/3 秒，位移和路程是多少？画图。");
 assert.equal(partial.args.inputs.unit,"m");assert.equal(evaluateMath(partial.args).exact.displacementTex,"\\frac{1}{18}");
});
test("固定截距的曲线比较能独立调斜率，正负阈值与画布可操作点一致",()=>{
 const plan=graphLesson(qs.parabola);assert.equal(plan.args.inputs.variable,"m");
 for(const [m,count] of [[-3,2],[-2,1],[0,0],[2,1],[3,2]]){
  const s=explorationDomains(domainUtilities()).parabola_line.solve({...plan.args.parameters,m},plan.args.inputs),k=s.diagram.markers.find(p=>p.dragY==="m");
  near((k.y-k.originY)/k.scaleY,m);assert.ok(!s.controls.includes("b"));assert.equal(s.readings.find(r=>r.key==="count").value,count);
 }
});
test("间断点的等距双探针及趋近左右方向，不把有限值填给极点",()=>{
 const p=graphLesson(qs.curve),g=evaluateMath(p.args),nearer=evaluateMath({scene:g.scene,changes:{probe:2.01}});
 near(nearer.measurements.leftValue,-100);near(nearer.measurements.rightValue,100);
 const hole=evaluateMath({scene:g.scene,changes:{probe:2}});assert.equal(hole.measurements.leftValue,undefined);assert.equal(hole.measurements.functionValue,undefined);
 assert.equal(graphLesson(qs.curve.replace("在2附近","在3附近")),null);
});
test("变换点满足原图坐标映射，负参数反向和退化同样可计算",()=>{
 const p=graphLesson(qs.trig),g=evaluateMath(p.args),v=g.measurements;
 near(v.horizontalScale,.5);near(v.horizontalShiftPi,-1/6);near(v.verticalScale,2);near(v.verticalShift,-1);
 for(const u of [-1,0,Math.PI/2,Math.PI]){const x=v.horizontalScale*u+v.horizontalShiftPi*Math.PI;near(2*Math.sin(2*x+Math.PI/3)-1,2*Math.sin(u)-1);}
 assert.match(p.body,/向左移 \$\\frac\{\\pi\}\{6\}\$/);
 const neg=evaluateMath({scene:g.scene,changes:{omega:-2,amplitude:-2},output:"compute"});
 near(neg.measurements.horizontalScale,-.5);near(neg.measurements.horizontalShiftPi,1/6);near(neg.measurements.verticalScale,-2);
 const flat=evaluateMath({scene:g.scene,changes:{omega:0},output:"compute"});assert.equal(flat.measurements.horizontalScale,undefined);
});
test("额外物理量、缺初末时刻、时间反向和非目标运算留给通用流程",()=>{
 for(const q of ["速度 v(t)=t²-4，求路程。","速度 v(t)=sin(t)，在0到3秒位移与路程是多少？给图看。","速度 v(t)=t²-4，在3到0秒求路程。","速度 v(t)=t²-4，在0到3秒求位移和加速度。",qs.trig+"另外求交点。","速度 v(t)=t³-4，在0到3秒位移和路程分别是多少？给图看。"])assert.equal(graphLesson(q),null,q);
});
test("比较两侧时左右探针均在实际图框内",async()=>{
 const {functionDomains}=await import("./functions.mjs");
 const plan=graphLesson(qs.curve),s=functionDomains(domainUtilities()).reciprocal.solve(plan.args.parameters,plan.args.inputs);
 const points=s.diagram.markers.filter(m=>m.label==="右 T"||m.label==="左");assert.equal(points.length,2);
 for(const p of points){assert.ok(p.x>s.diagram.bounds[0]&&p.x<s.diagram.bounds[1]&&p.y>s.diagram.bounds[2]&&p.y<s.diagram.bounds[3]);}
});
