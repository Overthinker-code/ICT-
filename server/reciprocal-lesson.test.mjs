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
