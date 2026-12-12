import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import katex from "katex";
import { domainUtilities } from "./shared.mjs";
import { polynomialDomain,polynomialTools } from "./polynomial.mjs";
import { mathApp } from "../service.mjs";
import { polynomialLesson,plotLesson } from "../../server/plot-lesson.mjs";

const tools=polynomialTools(), h=domainUtilities(),near=(x,y,tol=1e-9)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=tol*Math.max(1,Math.abs(y)),x+" ≠ "+y);
function state(expr,D,probe=0,viewport){
  const fractions=tools.parse(expr),[a,b,c,d]=fractions.map(x=>tools.number(tools.read(x)));
  const inputs={fractions,...(D&&{domain:D})},p={a,b,c,d,probe};
  return polynomialDomain(h,inputs).solve(p,inputs,{viewport});
}
for(const [expr,fractions] of [["x^3-3x",["1","0","-3","0"]],["-(2x-1)^2+3",["0","-4","4","2"]],["(x-1/3)^3",["1","-1","1/3","-1/27"]],["x^3/3-x",["1/3","0","-1","0"]],["(x-2)(x+1)(x-3)",["1","-4","1","6"]],["-x^2",["0","-1","0","0"]]]){
 test("精确展开 "+expr,()=>assert.deepEqual(tools.parse(expr),fractions));
}
for(const [expr,kinds,signs] of [["x^3-3x",["max","min"],[1,-1,1]],["-x^3+3x",["min","max"],[-1,1,-1]],["(x-2)^3+7",["flat"],[1]],["-(x+1)^3",["flat"],[-1]],["x^3+x",[],[1]],["x^2-4x+1",["min"],[-1,1]],["-x^2+4x",["max"],[1,-1]],["-2x+4",[],[-1]],["5",[],[0]]]){
 test("驻点和最大单调区间 "+expr,()=>{const s=state(expr).exact;assert.deepEqual(s.stationary.map(r=>r.kind),kinds);assert.deepEqual(s.monotone.map(r=>r.sign),signs);});
}
test("多项式精确判别式区分极接近的两根、重根和无根",()=>{
  for(const [c,count] of [["2.9999999999999",2],["3",1],["3.0000000000001",0]]){
    const s=state("x^3-3x^2+"+c+"x");assert.equal(s.exact.stationary.length,count);
  }
  const flat=state("(x-.1)^3",undefined,.1);
  assert.equal(flat.exact.stationary[0].tex,"\\frac{1}{10}");near(flat.readings.find(k=>k.key==="derivative").value,0);
});
test("闭区间端点参与最值且不重复计作内部极值，同值的两处均保留",()=>{
 const a=state("x^3-3x",[-1,1]).exact;assert.deepEqual(a.stationary.map(v=>v.kind),["edge","edge"]);
 assert.deepEqual(a.extremes,{min:-2,max:2,minAt:[1],maxAt:[-1]});
 const b=state("x^3-3x",[-2,2]).exact.extremes;assert.deepEqual(b.minAt.sort((x,y)=>x-y),[-2,1]);assert.deepEqual(b.maxAt.sort((x,y)=>x-y),[-1,2]);
 const c=state("x^2+1",[2,4],3).exact;assert.deepEqual(c.stationary,[]);assert.deepEqual(c.monotone,[{lo:2,hi:4,sign:1}]);assert.equal(c.extremes.min,5);
});
test("观察范围移动后曲线继续按可见横坐标采样，两图相同横坐标且导数读数等于切线斜率",()=>{
 const s=state("x^3-3x",undefined,.5,{x:8,scale:2});
 assert.ok(s.diagram.series[0].points[0][0]>6);assert.equal(s.secondary.syncX,true);
 near(s.readings.find(r=>r.key==="derivative").value,-2.25);near(s.readings.find(r=>r.key==="tangentIntercept").value,-.25);
 const a=s.secondary.series[0].points;for(const [x,y] of a)near(y,3*x*x-3);
});
const home="函数 f(x)=x³-3x 在哪里递增和递减？让我拖动切点，观察导数的符号和极值。";
const flat="f(x)=x^3 在0点切线水平，为什么它不是极值点？让我自己试一下。";
for(const q of [home,flat,"分析二次函数 f(x)=−(x+1)²+4 在闭区间 [-3,2] 上的单调性和最值。","画 f(x)=x^3-3x 在 x=1/2 处的切线方程，并分析单调区间。","函数 y=x³−2x 的单调区间和极值？"]){
 test("入题和讲解排版 "+q,()=>{const s=polynomialLesson(q);assert.equal(s?.args.type,"polynomial_monotonicity");for(const [,tex] of s.body.matchAll(/\$([^$]+)\$/g))katex.renderToString(tex,{throwOnError:true});});
}
test("不抹掉原题额外条件，分数探针的切线、水平切线和未命名曲线均正确",()=>{
 for(const q of ["已知 f(x)=x³+ax 的单调性如何？","研究 f(x)=x³，在 x=2 与外点 (1,5) 作切线并求极值","用图画 y=sin(x) 的递增区间","求 f(x)=x⁴ 的极值","只要文字，研究 f(x)=x² 的单调区间","研究 f(x)=x³ 在 (0,2) 的最值","给出 f(x)=x² 在 [2,-1] 的极值","分析 f(x)=x² 和 g(x)=x³ 的单调性","求 f(x)=x² 的单调性，顺便求弦长"])assert.equal(polynomialLesson(q),null,q);
 const tangent=polynomialLesson("画 f(x)=x^3-3x 在 x=1/2 处的切线方程，并分析单调区间。").body;
 assert.match(tangent,/y=-\\frac\{9\}\{4\}x-\\frac\{1\}\{4\}/);
 assert.equal(polynomialLesson(flat).args.parameters.probe,0);
 assert.equal(plotLesson("改变 m，函数 y=x² 与 y=mx-1 可有几个交点？让我自己拖").args.type,"parabola_line");
});
test("真实 MCP 发现、未约束求解、改参、初始场景复原",async t=>{
 const s=mathApp().listen(0,"127.0.0.1");await once(s,"listening");const c=new Client({name:"polynomial-verification",version:"1"},{capabilities:{}});
 t.after(async()=>{await c.close();await new Promise(r=>s.close(r));});
 await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+s.address().port+"/mcp")));
 const call=async(name,args)=>(await c.callTool({name,arguments:args})).structuredContent;
 const initial=await call("math_build",polynomialLesson(home).args);assert.equal(initial.status,"ok");assert.equal(initial.measurements.extremumCount,2);assert.match(initial.html,/derivative-plot/);
 const revised=await call("math_revise",{scene:initial.scene,changes:{c:0,probe:0},output:"compute"});assert.equal(revised.measurements.extremumCount,0);assert.equal(revised.exact.stationary[0].kind,"flat");
 const reset=await call("math_revise",{scene:revised.scene,reset:true,output:"compute"});assert.equal(initial.scene.version,reset.scene.version);
});
