import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { Script } from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { evaluateDomain as solve, domainTypes, renderDomain } from "./index.mjs";

function near(x,y,tol=1e-9){assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=tol,`${x} ≈ ${y}`);}
const decks={cardsA:[1,3,5,7],cardsB:[2,4,6,8]};
const quadratic=(a,b,c,inputs)=>solve("quadratic",{a,b,c},inputs);
test("黎曼矩形与有向积分随取样数、取样方式和区间方向变化",()=>{
  const inputs={expression:"x^2-1",domain:[-2,2],mode:"integral"};
  const read=(a,b,n,sample)=>solve("calculus",{a,b,n,sample},inputs).measurements;
  const coarse=read(-2,2,8,2),fine=read(-2,2,40,2);
  near(coarse.riemann,1.5);
  near(fine.riemann,1.34);
  near(fine.integral,4/3);
  near(fine.positive,8/3);
  near(fine.negative,4/3);
  const regions=solve("calculus",{a:-2,b:2,n:8},inputs).signedRegions;
  assert.equal(regions.length,3);
  [-2,-1,1,2].forEach((x,i)=>near(i<3 ? regions[i].from : regions.at(-1).to,x));
  [4/3,-4/3,4/3].forEach((value,i)=>near(regions[i].area,value));
  near(read(2,-2,40,0).riemann,-fine.riemann);
  near(read(2,-2,40,0).integral,-fine.integral);
  near(read(0,0,40,1).integral,0);
  assert.ok(fine.error < coarse.error);
  assert.equal(solve("calculus",{a:-1,b:1},{expression:"1/x",mode:"integral"}).measurements.integral,undefined);
});
test("尖点、重合点和累积速率显示数学上有定义的量",()=>{
  const cusp=solve("calculus",{x0:0,h:0},{expression:"abs(x)",mode:"derivative"}).measurements;
  assert.equal(cusp.derivative,undefined);
  assert.equal(cusp.secant,undefined);
  const slope=solve("calculus",{x0:1,h:.0005},{expression:"abs(x)",mode:"derivative"}).measurements;
  near(slope.derivative,1);
  near(slope.secant,1);
  const calc=solve("calculus",{a:0,x0:1.2,h:.01},{expression:"x^2",mode:"relationship"});
  near(calc.measurements.accumulated,.576);
  near(calc.measurements.height,1.44);
  near(calc.measurements.areaRate,(1.21**3-1.2**3)/.03);
  assert.deepEqual(calc.lessonTargets.map(target=>target.action.key),["secant","tangent","rectangles","signed","strip"]);
});
test("二次、重根、线性及常函数，端点与空集逐项匹配",()=>{
  assert.deepEqual(quadratic(1,-2,0).roots,[0,2]);
  assert.deepEqual(quadratic(1,-2,1).roots,[1]);
  assert.equal(quadratic(1,-2,2).measurements.rootCount,0);
  assert.deepEqual(quadratic(0,2,-4).roots,[2]);
  assert.equal(quadratic(0,0,0).measurements.rootCount,undefined);
  assert.deepEqual(quadratic(0,0,0,{domain:{min:2,max:2}}).roots,[2]);
  const restricted=quadratic(1,-2,0,{domain:{min:0,max:2,includeMin:false},relation:"le"});
  assert.deepEqual(restricted.roots,[2]);assert.deepEqual(restricted.solution,[{lo:0,hi:2,lClosed:false,rClosed:true}]);
  assert.deepEqual(quadratic(1,0,1,{relation:"lt"}).solution,[]);
  assert.throws(()=>quadratic(1,0,1,{domain:{min:0,max:0,includeMin:false}}),/区间/);
});
test("倒数函数两支及原式可去间断不被填平，分段重合须澄清",()=>{
  const q=(a,inputs={})=>solve("reciprocal",{a,h:1,k:2,level:2,probe:1},inputs);
  assert.deepEqual(q(2,{relation:"gt"}).solution,[{lo:1,hi:null,lClosed:false,rClosed:false}]);assert.equal(q(2).measurements.derivative,undefined);
  assert.deepEqual(q(0).solution,[{lo:null,hi:1,lClosed:false,rClosed:false},{lo:1,hi:null,lClosed:false,rClosed:false}]);
  const p=[{max:1,includeMax:false,slope:-1,intercept:1},{min:1,slope:0,intercept:0}];
  const piece=solve("piecewise_linear",{probe:1},{pieces:p});
  assert.equal(piece.measurements.derivative,undefined);assert.deepEqual(piece.solution,[{lo:1,hi:null,lClosed:true,rClosed:false}]);
  assert.throws(()=>solve("piecewise_linear",{},{pieces:[{...p[0],includeMax:true},p[1]]}),/重叠/);
});
test("新课标 I 第18题对称、开放定义域、导数下界及临界系数两侧",()=>{
  const base={width:2,a:-2,b:0,level:-2};
  near(solve("log_ratio",base).measurements.minDerivative,0);
  const left=solve("log_ratio",{...base,probe:.7}),right=solve("log_ratio",{...base,probe:1.3});
  near(left.measurements.functionValue+right.measurements.functionValue,-4);
  for(const b of [-2/3,-.5,1]){
    const cut=solve("log_ratio",{...base,b},{relation:"gt"});near(cut.roots[0],1);assert.equal(cut.roots.length,1);
    assert.deepEqual(cut.solution,[{lo:1,hi:2,lClosed:false,rClosed:false}]);
  }
  assert.equal(solve("log_ratio",{...base,b:-1}).roots.length,3);
  assert.equal(solve("log_ratio",{...base,probe:0}).measurements.functionValue,undefined);
  const moved=solve("log_ratio",{width:4,a:-1,b:0,probe:2});
  near(moved.measurements.minDerivative,0);near(moved.measurements.symmetryY,-2);
});
test("新课标 I 第14题按实体牌精确穷举，固定种子可重放，重复卡面不合并",()=>{
  const p={threshold:2,seed:711,trials:1200},r=solve("card_match",p,decks);
  assert.equal(r.numerator,"12");assert.equal(r.denominator,"24");assert.equal(r.exactFraction,"1/2");
  assert.deepEqual(r.observed,solve("card_match",p,decks).observed);assert.notDeepEqual(r.observed,solve("card_match",{...p,seed:712},decks).observed);
  assert.equal(r.observed.reduce((a,b)=>a+b),1200);
  const equal=solve("card_match",{threshold:1},{cardsA:[2,2],cardsB:[2,2]});
  assert.deepEqual(equal.distribution,["2","0","0"]);assert.equal(equal.measurements.probability,0);
  assert.throws(()=>solve("card_match",p,{cardsA:[1],cardsB:[2,3]}),/同样/);
});
test("条件抽样区分放回、零概率条件及已完成所有抽取",()=>{
  const p={red:3,blue:2,draws:2,threshold:2,replace:0};
  assert.equal(solve("urn_sample",p).exactFraction,"3/10");
  assert.equal(solve("urn_sample",{...p,replace:1}).exactFraction,"9/25");
  assert.equal(solve("urn_sample",{...p,seenRed:1}).exactFraction,"1/2");
  assert.equal(solve("urn_sample",{...p,seenBlue:1}).measurements.probability,0);
  assert.equal(solve("urn_sample",{...p,seenRed:2}).measurements.probability,1);
  assert.throws(()=>solve("urn_sample",{...p,red:0,seenRed:1}),/不足|概率为零/);
});
test("新课标 I 第19题逐位置核验分组证据，负公差保留结构",()=>{
  const r=solve("ap_partition",{groups:1,removeI:1,removeJ:2});
  assert.deepEqual(r.allPairs,[[1,2],[1,6],[5,6]]);assert.equal(r.exactFraction,"1/5");
  for(let groups=3;groups<=5;groups++){
    const n=4*groups+2,q=solve("ap_partition",{groups,removeI:2,removeJ:13,difference:-3});
    assert.equal(q.witness.length,groups);
    assert.deepEqual(q.witness.flat().sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i+1).filter(x=>x!==2&&x!==13));
    for(const row of q.witness){assert.equal(row.length,4);assert.equal(row[2]-row[1],row[1]-row[0]);assert.equal(row[3]-row[2],row[2]-row[1]);}
    assert.ok(q.measurements.probability>1/8);
  }
  assert.throws(()=>solve("ap_partition",{groups:1,removeI:1,removeJ:7}),/下标/);
  assert.throws(()=>solve("ap_partition",{groups:1,removeI:1,removeJ:2,difference:0}),/非零/);
});
test("单位圆象限值严格归零；负角、零向量、主辐角与投影",()=>{
  const u=solve("unit_circle",{angle:-450});assert.equal(u.measurements.sine,-1);assert.equal(u.measurements.cosine,0);
  const p={ux:1,uy:0,vx:0,vy:3,angle:90},m=solve("vector_complex",p).measurements;
  assert.equal(m.rotatedX,0);assert.equal(m.dot,3);near(m.projection,1);near(m.between,0);
  const z=solve("vector_complex",{...p,ux:0}).measurements;assert.equal(z.argument,undefined);assert.equal(z.between,undefined);
  near(solve("vector_complex",{...p,angle:180}).measurements.argument,180);
});
test("垂足的线段／延长线、角平分线比例与退化",()=>{
  const p={ax:0,ay:3,bx:0,by:0,cx:4,cy:0,stage:2},q=solve("triangle_construction",p);
  near(q.measurements.area,6);near(q.measurements.bisectorBD,1.5);near(q.measurements.altitude,3);
  const outside=solve("triangle_construction",{...p,ax:-2});near(outside.measurements.footFraction,-.5);assert.match(outside.summary,/延长线/);
  const flat=solve("triangle_construction",{...p,ay:0,ax:2});near(flat.measurements.area,0);assert.equal(flat.measurements.bisectorBD,undefined);
  assert.throws(()=>solve("triangle_construction",{...p,cx:0}),/重合/);
});
test("真实 HTTP MCP 发现、无图计算、带来源生成、改参及重置",async t=>{
  const {mathApp}=await import("../service.mjs");
  const server=mathApp().listen(0,"127.0.0.1");await once(server,"listening");
  const c=new Client({name:"domain-verification",version:"1"},{capabilities:{}});
  t.after(async()=>{await c.close();await new Promise(r=>server.close(r));});
  await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`)));
  const list=(await c.listTools()).tools;const build=list.find(t=>t.name==="math_build");for(const k of domainTypes)assert.ok(build.description.includes(k));
  const call=async(name,args)=>(await c.callTool({name,arguments:args})).structuredContent;
  const source={page:3,reference:"2024 新课标 I 数学",question:"14"};
  const plain=await call("math_build",{type:"card_match",parameters:{threshold:2},inputs:decks,source,output:"compute"});assert.equal(plain.html,undefined);assert.equal(plain.exactFraction,"1/2");
  const canvas=await call("math_build",{type:"card_match",parameters:{threshold:2},inputs:decks,source,output:"canvas"});
  assert.equal(canvas.status,"ok");assert.deepEqual(canvas.scene.source,source);assert.ok(canvas.html.length<100000);new Script(canvas.html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const changed=await call("math_revise",{scene:canvas.scene,changes:{threshold:4}});
  assert.equal(changed.measurements.probability,0);assert.notEqual(changed.scene.version,canvas.scene.version);
  const reset=await call("math_revise",{scene:changed.scene,reset:true});assert.equal(reset.scene.version,canvas.scene.version);
  const unclear=await call("math_build",{type:"card_match",parameters:{threshold:2},inputs:decks,source:{uncertainties:["牌是否放回？"]},output:"canvas"});assert.equal(unclear.status,"needs_clarification");assert.equal(unclear.html,undefined);
});
test("直方图末组包含最大值，单样本方差与重复值正确",()=>{
  const q=solve("sample_statistics",{bins:2,item:4},{values:[2,2,4,6]});near(q.measurements.mean,3.5);near(q.measurements.median,3);
  near(q.measurements.populationVariance,2.75);near(q.measurements.sampleVariance,11/3);assert.equal(q.measurements.selectedCount,2);
  const one=solve("sample_statistics",{},{values:[9]}).measurements;near(one.populationVariance,0);assert.equal(one.sampleVariance,undefined);
  const points=solve("sample_statistics",{item:2},{points:[[0,1],[1,3],[2,5]]}).measurements;near(points.slope,2);near(points.intercept,1);near(points.correlation,1);near(points.residual,0);
  assert.equal(solve("sample_statistics",{},{points:[[0,1],[0,3]]}).measurements.slope,undefined);
});
test("两圆相交、两种切点与同心退化",()=>{
  const p={x1:0,y1:0,r1:3,x2:4,y2:0,r2:3},run=(v={})=>solve("circle_intersections",{...p,...v});
  near(run().measurements.commonChord,2*Math.sqrt(5));assert.equal(run({x2:6}).measurements.intersections,1);
  assert.match(run({x2:1,r2:2}).summary,/内切/);assert.equal(run({x2:7}).measurements.intersections,0);
  assert.equal(run({x2:0}).measurements.intersections,undefined);
  assert.equal(run({x2:0,r2:1}).measurements.intersections,0);
});
test("点、原圆与原直线直接构造，垂足、根式、校验与退化",()=>{
  const q=solve("circle_line_distance",{a:1,b:-1,c:2},{circleEquation:[-2,6,0]});
  assert.equal(q.exact.distanceExpression,"3√2");near(q.measurements.distance,3*Math.SQRT2);
  assert.deepEqual([q.measurements.footX,q.measurements.footY],[-2,0]);assert.equal(q.measurements.intersections,0);
  const p={cx:2,cy:3,a:1,b:0,c:-4,radius:2},t=solve("circle_line_distance",p);
  assert.equal(t.measurements.intersections,1);assert.equal(t.exact.distanceExpression,"2");
  const inside=solve("circle_line_distance",{...p,c:-2});assert.equal(inside.measurements.intersections,2);near(inside.measurements.distance,0);
  assert.throws(()=>solve("circle_line_distance",{a:1,b:-1,c:2}),/请给出/);
  assert.throws(()=>solve("circle_line_distance",{...p,a:0,b:0}),/不能同时/);
  assert.throws(()=>solve("circle_line_distance",{a:1,b:0,c:0},{circleEquation:[0,0,1]}),/半径平方/);
});
test("正弦峰谷间距反解、频率正负、曲线读数与无法恢复的情况",()=>{
  const inputs={extrema:"opposite_extrema",gapPi:[1,2],omegaSign:1};
  const q=solve("sine_wave",{probe:Math.PI/4},inputs);near(q.measurements.frequencyFactor,2);near(q.measurements.functionValue,1);near(q.measurements.period,Math.PI);near(q.measurements.oppositeGap,Math.PI/2);
  near(solve("sine_wave",{},{...inputs,omegaSign:-1}).measurements.frequencyFactor,-2);
  near(solve("sine_wave",{},{extrema:"same_extrema",gap:Math.PI,omegaSign:1}).defaults.omega,2);
  assert.equal(solve("sine_wave",{omega:0}).measurements.period,undefined);
  assert.throws(()=>solve("sine_wave",{},{extrema:"opposite_extrema",gap:1}),/正负/);
  assert.throws(()=>solve("sine_wave",{omega:3},inputs),/不一致/);
  assert.throws(()=>solve("sine_wave",{offset:1},{extrema:"consecutive_zeros",gap:1,omegaSign:1}),/平移/);
});
test("对数参数反求给出闭端点、有内点切触的开端点和空集",()=>{
  const base=solve("log_criteria",{target:-2});near(base.measurements.requiredA,-2);near(base.measurements.thresholdB,-2/3);assert.equal(base.exact.closed,true);
  const changed=solve("log_criteria",{width:4,target:-2});near(changed.measurements.thresholdB,-1/12);near(changed.measurements.requiredA,-1);
  const strict=solve("log_criteria",{target:0});assert.equal(strict.exact.closed,false);
  let floor=Infinity;for(let i=1;i<10000;i++){const u=i/10000;floor=Math.min(floor,(Math.log1p(u)-Math.log1p(-u))/u**3);}
  near(strict.measurements.thresholdB,-floor,1e-6);
  assert.equal(solve("log_criteria",{target:-3}).exact.empty,true);
});
test("显式改频率或圆心时解除旧推导约束；保留其余已确认量",async()=>{
  const {reviseDomain}=await import("./index.mjs");
  const base={parameters:{amplitude:2},inputs:{extrema:"opposite_extrema",gapPi:[1,2],omegaSign:1}};
  const f=reviseDomain("sine_wave",base,{omega:3});assert.deepEqual(f.inputs,{});near(solve("sine_wave",f.parameters,f.inputs).defaults.omega,3);
  const g=reviseDomain("sine_wave",base,{}, {gap:Math.PI});assert.deepEqual(g.inputs,{extrema:"opposite_extrema",gap:Math.PI,omegaSign:1});near(solve("sine_wave",g.parameters,g.inputs).defaults.omega,1);
  const circle={parameters:{a:1,b:-1,c:2},inputs:{circleEquation:[-2,6,0]}};
  const next=reviseDomain("circle_line_distance",circle,{cy:-4});assert.deepEqual(next.inputs,{});near(next.parameters.cx,1);near(next.parameters.radius,Math.sqrt(10));
  assert.deepEqual(base.inputs.gapPi,[1,2]);assert.deepEqual(circle.inputs.circleEquation,[-2,6,0]);
});
