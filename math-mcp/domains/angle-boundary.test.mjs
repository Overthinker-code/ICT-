import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import {domainUtilities} from "./shared.mjs";
import {planeDomains} from "./plane.mjs";
import {evaluateDomain} from "./index.mjs";
import {localMathLesson,circleRevision} from "../../local-math.mjs";
import {sineLesson} from "../../server/sine-lesson.mjs";

const model=planeDomains(domainUtilities()).unit_circle;
const near=(a,b,tol=1e-11)=>assert.ok(Math.abs(a-b)<=tol,a+" ≠ "+b);

for(const [angle,ref,same,turns,rem] of [[0,360,true,0,0],[360,0,true,1,0],[-360,0,true,-1,0],[720,-720,true,2,0],[-720,0,true,-2,0],[-450,270,true,-1,-90],[395,35,true,1,35],[360.00000001,0,false,1,.00000001],[359.99999995,0,false,0,359.99999995],[-.00000001,0,false,0,-.00000001],[.1,360.1,true,0,.1],[-359.5,.5,true,0,-359.5]]){
  test("单位圆 "+angle+"° 对照 "+ref+"°",()=>{
    const s=model.solve({angle},{referenceAngle:ref}),read=Object.fromEntries(s.readings.map(r=>[r.key,r.value]));
    assert.equal(s.diagram.markers[0].label==="P = Q",same);near(read.cosine,Math.cos(angle*Math.PI/180));near(read.sine,Math.sin(angle*Math.PI/180));
    near(read.completeTurns,turns);near(read.remainderDegrees,rem);
    const [lo,hi]=s.secondary.bounds;assert.ok(lo<=angle&&angle<=hi);
    const previous="用单位圆画出 "+ref+"° 的正弦与余弦。",scene={type:"unit_circle",parameters:{angle:ref}};
    const revision=circleRevision("把角度调到"+angle.toLocaleString("en-US",{useGrouping:false,maximumFractionDigits:12})+"°，终边重合吗？",previous,scene,"r");
    assert.ok(revision);assert.equal(revision.body.includes("**重合**"),same);
    const arc=s.diagram.series.filter(x=>x.role==="turn"||x.role==="remainder");
    if(angle===0)assert.equal(arc.length,0);
    else assert.equal(Math.sign(arc[0].points[1][1]),Math.sign(angle));
  });
}
for(const [input,angle] of [[".5",.5],["-.5",-.5],["1/2",.5],["−3/4",-.75],["½",.5],["3/0",null]]){
  test("半度、分数与角度输入 "+input,()=>{
    const lesson=localMathLesson("用单位圆解释 "+input+"° 的正弦和余弦");
    assert.equal(lesson?.value??null,angle);
  });
}
for(const [phase,omega,rad] of [["π/36","2",Math.PI/36],["-π/48","-2",-Math.PI/48],["π/2","1/3",Math.PI/2],[".000001/999999","2",.000001/999999]]){
  test("相位 "+phase+" 与角频率 "+omega,()=>{
    const q="比较 y=2sin("+omega+"x"+(phase.startsWith("-")?"":"+")+phase+") 与 y=sin(x) 的图像。";
    const lesson=sineLesson(q);assert.ok(lesson);
    const {parameters,inputs}=lesson.args;
    const s=evaluateDomain("sine_wave",parameters,inputs);near(s.measurements.phaseRadians,rad,1e-15);
    if(phase.includes("π/"))assert.ok(s.exact.targetPhase.includes("π"));
    else assert.ok(s.exact.targetPhase!=="0"&&s.measurements.phaseRadians>0);
    for(const [,tex] of lesson.body.matchAll(/\$([^$]+)\$/g)){assert.doesNotMatch(tex,/\\\\(?:sin|times)/);katex.renderToString(tex,{throwOnError:true});}
  });
}
test("振幅和角频率为普通分数时保留分数，负向同频比较无错误指令字符",()=>{
  const fraction=sineLesson("画 y=1/3sin(1/2x+π/3) 和 y=sin(x) 的图像，比较相位。");
  assert.match(fraction.body,/\\frac\{1\}\{3\}/);assert.match(fraction.body,/\\frac\{1\}\{2\}x/);
  const opposite=sineLesson("画 y=sin(-x) 和 y=sin(x) 的图像，比较相位。");assert.doesNotMatch(opposite.body,/\\\\sin/);
});

test("视窗只提示真实可见的相位标线，微小差、移出视窗与静止都保留实际读数",()=>{
  const inputs={reference:{amplitude:1,omega:1,phase:0,offset:0}};
  const model=planeDomains(domainUtilities(),inputs).sine_wave;
  for(const [phasePi,probe,visible] of [[1/3,0,true],[2,Math.PI,true],[6,0,false],[1e-11,0,false],[0,0,false]]){
    const s=model.solve({amplitude:2,omega:1,offset:0,phasePi,probe},inputs);
    assert.equal(s.legend.some(([k])=>k==="amber"),visible);
    assert.equal(s.diagram.markers.some(m=>m.label.startsWith("横移")),visible);
    near(s.readings.find(r=>r.key==="relativeShiftPi").value,-phasePi);
    if(phasePi===1e-11)assert.doesNotMatch(s.summary,/横坐标重合/);
  }
  const nearly=planeDomains(domainUtilities()).unit_circle.solve({angle:360.00000001},{referenceAngle:0});
  assert.match(nearly.summary,/360\.00000001°/);assert.match(nearly.summary,/仍相差/);
});
test("自然提问保留绿线参数与固定参照并直接运行数学工具",()=>{
  const lesson=sineLesson("用两条曲线比较 y=3sin(2x−π/2)+1 和 y=sin(2x)，我想拖动看相位。");
  assert.ok(lesson);assert.deepEqual(lesson.args.parameters,{amplitude:3,omega:2,phasePi:-.5,offset:1,probe:0});
  assert.deepEqual(lesson.args.inputs.reference,{amplitude:1,omega:2,phase:0,offset:0});
  const {measurements:r}=evaluateDomain(lesson.args.type,lesson.args.parameters,lesson.args.inputs);
  near(r.functionValue,-2);near(r.referenceValue,0);near(r.relativeShiftPi,1/4);near(r.period,Math.PI);
  assert.match(lesson.body,/向右平移/);
});
test("接近 0° 的追问用正常的科学计数法显示差角",()=>{
  const plan=circleRevision("把角度调到-0.00000001°，终边重合吗？","用单位圆看 0° 的正弦",{type:"unit_circle",parameters:{angle:0}},"ref");
  assert.match(plan.body,/-1\\times 10\^\{-8\}/);
  assert.doesNotMatch(plan.body,/\$-?1e-8/);
});
