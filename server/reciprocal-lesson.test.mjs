import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { reciprocalLesson } from "./reciprocal-lesson.mjs";
import { evaluateMath, mathBuildSchema } from "../math-mcp/service.mjs";
import { domainUtilities } from "../math-mcp/domains/shared.mjs";
import { functionDomains } from "../math-mcp/domains/functions.mjs";

const sample="用图讲讲 y = 1/x，特别是 x=0 时，说明为什么这里不能连线。";

test("a reciprocal graph goes through math_build with a visible probe and a gap at zero",()=>{
  const {args,body}=reciprocalLesson(sample);
  assert.equal(args.type,"reciprocal");
  assert.deepEqual(args.parameters,{a:1,h:0,k:0,level:0,probe:2});
  const graph=evaluateMath(mathBuildSchema.parse({...args,question:sample}));
  assert.equal(graph.status,"ok");
  assert.match(graph.html,/<canvas id="plot"/);
  assert.equal(graph.measurements.functionValue,.5);
  assert.equal(graph.measurements.derivative,-.25);
  assert.equal(graph.measurements.rootCount,0);
  const atPole=evaluateMath({scene:graph.scene,changes:{probe:0}});
  assert.equal(atPole.status,"ok");
  assert.equal(atPole.measurements.functionValue,undefined);
  assert.equal(atPole.measurements.derivative,undefined);
  assert.match(atPole.details.join(""),/探针位于定义域外/);
  assert.match(body,/分母为零/);
  assert.match(body,/不能跨过 \$x=0\$ 连线/);
  assert.match(body,/x=-0\.1.*?y=-10.*?x=0\.1.*?y=10/);
  assert.ok(body.includes("从左侧趋近时，$y\\to -\\infty$"));
  assert.ok(body.includes("从右侧趋近时，$y\\to +\\infty$"));
});

test("numeric assignments, sign reversal, translations and LaTeX keep the requested parameters",()=>{
  for(const [q,a,h,k] of [
    ["画出 y = k/(x-b)，k=-2，b=0.2。",-2,.2,0],
    ["请画 f(x) = 2.5 / (x + 3) - 2 的图像，x=-3 时怎么回事？",2.5,-3,-2],
    ["画出 $y=\\frac{-3}{x-2}+4$ 的图像。",-3,2,4],
    ["画图 y=a/(x-h)+k，其中 a=4，h=-0.3，k=-3。",4,-.3,-3],
    ["画图 y=−.75÷x−.25。",-.75,0,-.25],
    ["画图 y=1000/(x-999)+1000。",1000,999,1000],
  ]) {
    const plan=reciprocalLesson(q);
    assert.ok(plan,q);
    const {args,body}=plan;
    assert.equal(args.parameters.a,a);
    assert.equal(args.parameters.h,h);
    assert.equal(args.parameters.k,k);
    assert.equal(args.parameters.level,k);
    assert.ok(Object.values(args.parameters).every(Number.isFinite));
    const graph=evaluateMath(mathBuildSchema.parse(args));
    assert.equal(graph.status,"ok",q);
    assert.ok(Object.values(graph.measurements).every(Number.isFinite));
    if(a<0)assert.ok(body.includes("从左侧趋近时，$y\\to +\\infty$"));
    for(const [,expression] of body.matchAll(/\$([^$]+)\$/g))katex.renderToString(expression,{throwOnError:true});
  }
});

test("finite samples on the two independent branches never cross a decimal pole",()=>{
  const model=functionDomains(domainUtilities()).reciprocal;
  for(const h of [0,.2,-.2,.125,-.3,3.00001,-18.3,998.9]){
    for(const pixels of [301,328,569,637,999]){
      const result=model.solve({a:-2,h,k:1,level:1,probe:h},{},{pixels});
      const {series,markers}=result.diagram;
      const branches=series.filter(path=>path.color==="mint");
      assert.equal(branches.length,2);
      assert.ok(branches[0].points.length>100 && branches[1].points.length>100);
      assert.ok(branches[0].points.every(([x,y])=>x<h&&y>1));
      assert.ok(branches[1].points.every(([x,y])=>x>h&&y<1));
      assert.ok(series.every(path=>path.points.every(pt=>pt.every(Number.isFinite))));
      assert.equal(markers.length,0);
    }
  }
});

test("extra goals, unknown variables, conflicting locations, and malformed fractions fall through",()=>{
  for(const text of [
    "只要文字，别画图，y=1/x","用图求 y=1/x 和 y=x 的交点","画 y=k/(x-b)","图解 y=k/(x-b), k=2",
    "图解 y=k/(x-b), k=2, b=3, k=4","画图 y=-3/(x+2)，x=2 时为什么无定义？",
    "画图 y=1/x²","画图 y=1/(x^2-1)","画图 y=0/x","画图 y=1001/x","画图 y=1/(x-1001)",
    "画图 y=1/2x","画图 y=1/(x-1)+sin(x)","画图 y=1/x 在 [1,3] 上的积分",
    "画图 y=2/x，另求导数","画图 y=1/x，分析奇偶性","数学 y=1/x","画图 y=1/x+2.3456789",
    "画图 y=1/x 并计算围成的面积","画出 y=1 2/x 的图","翻译成英语，画图 y=1/x",
  ]) assert.equal(reciprocalLesson(text),null,text);
});

test("普通学习者描述两支、靠近零和 y 的变化时，直接保留原式并开启等距探针",()=>{
  const q="画出函数 y=1/x 在两个分支的形状，我希望能观察 x 非常接近零时 y 怎么变。";
  const {args,body}=reciprocalLesson(q);assert.equal(args.type,"reciprocal");assert.deepEqual(args.inputs,{focus:"asymptotes",compareSides:true});
  assert.equal(args.parameters.probe,.1);const r=evaluateMath(args);assert.equal(r.measurements.leftValue,-10);assert.equal(r.measurements.rightValue,10);
  for(const m of body.matchAll(/\$([^$]+)\$/g)){assert.doesNotMatch(m[1],/\\\\[a-z]/i);katex.renderToString(m[1]);}
  const shifted=reciprocalLesson("我想画出 y=−2/(x+1)+3，当 x 从左边无限趋近于−1，y 会怎样。");
  assert.equal(shifted.args.parameters.probe,-1.1);const readings=evaluateMath(shifted.args).measurements;
  assert.ok(Math.abs(readings.leftValue-23)<1e-10&&Math.abs(readings.rightValue+17)<1e-10);
  assert.equal(reciprocalLesson("画 y=1/x；当 x 趋近2时，y 会变成什么？"),null);
  assert.equal(reciprocalLesson("画 y=1/x，在 x=0.01 和 x=0.3，y 各是多少？"),null);
});

test("近极点采样覆盖探针，细节图保留实际坐标；定义域外清空读数后仍可移开横坐标",()=>{
  const direct=reciprocalLesson("画 y=1/x，x=1e-6时 y 怎么变？");assert.ok(direct);
  const {args}=direct,model=functionDomains(domainUtilities()).reciprocal;
  for(const gap of [.000001,.00003,.01,.1]){
    const x={...args.parameters,probe:-gap},s=model.solve(x,args.inputs);
    assert.equal(s.readings.find(r=>r.key==="leftValue").value,-1/gap);
    for(const [i,branch] of s.diagram.series.entries()){
      if(branch.color!=="mint")continue;
      assert.ok(branch.points.every(p=>i?p[0]>0:p[0]<0));
      assert.ok(branch.points.some(([x,y])=>x===(i?gap:-gap)&&y===(i?1:-1)/gap));
    }
    if(gap<.06){assert.ok(s.secondary.bounds[1]<.2);assert.equal(s.secondary.markers.length,2);}
  }
  const pole=model.solve({...args.parameters,probe:0},args.inputs);
  assert.equal(pole.readings.some(r=>r.key==="functionValue"||r.key==="leftValue"),false);
  assert.ok(pole.diagram.markers.some(m=>m.role==="probe-axis"&&m.dragX==="probe"));
});
