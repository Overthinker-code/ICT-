import assert from "node:assert/strict";
import test from "node:test";
import {once} from "node:events";
import katex from "katex";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {mathApp} from "../service.mjs";
import {domainUtilities} from "./shared.mjs";
import {cuboidPathDomain} from "./cuboid-path.mjs";
import {graphLesson} from "../../server/plot-lesson.mjs";
const h=domainUtilities(),dist=(p,q)=>Math.hypot(...p.map((n,i)=>n-q[i]));
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),a+" ≠ "+b);
const sample="正方体从一个顶点沿表面走到体对角的另一个顶点，最短路径怎么找？我想看展开过程。";
for(const [L,W,H,orders] of [[1,1,1,6],[3,4,5,2],[5,3,4,2],[3,5,4,2],[2,2,5,2],[2,5,5,4],[.1,17,2,2],[.001,.003,.002,2],[20000,50000,30000,2]]){
 test("三类展开与任意正边长的最短路线 "+[L,W,H].join("/"),()=>{
  const model=cuboidPathDomain(h),dims=[L,W,H];
  const expected=Math.min(Math.hypot(L+W,H),Math.hypot(W+H,L),Math.hypot(H+L,W));
  const s=model.solve({length:L,width:W,height:H,route:0,order:0,unfold:0});near(s.exact.minimum,expected);assert.equal(s.exact.distinctShortestPaths,orders);
  for(const route of [1,2,3])for(const order of [0,1]){
    let first,unfolded;
    for(const unfold of [0,23,67,100]){
      const t=model.solve({length:L,width:W,height:H,route,order,unfold}),g=t.diagram.geometry;
      near(dist(g.origin,g.H)+dist(g.H,g.end),t.exact.candidates[route-1].length);
      near(dist(g.face[0],g.face[1]),g.hinge);near(dist(g.face[1],g.face[2]),g.second);
      near(dist(g.base[0],g.base[1]),g.first);near(dist(g.base[0],g.base[3]),g.hinge);
      near(dist(g.face[0],g.base[1]),0);near(dist(g.face[1],g.base[2]),0);
      near(t.exact.hitFraction,g.first/(g.first+g.second));
      if(unfold===0){first=g;near(dist(g.origin,g.end),Math.hypot(...dims));}
      if(unfold===100){unfolded=g;for(const v of g.face)near(v[2],0);near(dist(g.origin,g.end),t.exact.candidates[route-1].length);}
    }
    for(let i=0;i<=20;i++){const y=first.hinge*i/20;
      assert.ok(Math.hypot(first.first,y)+Math.hypot(first.second,first.hinge-y)+1e-9>=dist(unfolded.origin,unfolded.end));}
  }
 });
}
test("任意一对体对角顶点与两套命名，课题的符号条件和输入界限",()=>{
 for(const [start,end] of [["A","G"],["B","H"],["C","E"],["D","F"],["H","B"]]){const r=cuboidPathDomain(h,{endpoints:[start,end]}).solve({length:3,width:4,height:5,route:1,order:0,unfold:50});assert.equal(r.exact.start,start);assert.equal(r.exact.end,end);}
 const q=graphLesson(sample);assert.equal(q.args.inputs.cube,true);assert.match(q.body,/a\\sqrt\{5\}/);assert.match(q.body,/单位棱长/);
 const rectangle=graphLesson("长方体长3厘米，宽4厘米，高5厘米，从B到H沿表面走，最短路径多长？");
 assert.deepEqual(rectangle.args.inputs.endpoints,["B","H"]);assert.equal(rectangle.args.inputs.unit,"cm");
 const prime=graphLesson("边长为3的正方体 ABCD-A₁B₁C₁D₁ 中，由B走到D₁，沿表面的最短路径如何展开？");assert.deepEqual(prime.args.inputs.endpoints,["B","D₁"]);
 for(const t of [q,rectangle,prime])for(const [,tex] of t.body.matchAll(/\$([^$]+)\$/g))katex.renderToString(tex,{throwOnError:true});
 for(const bad of ["长方体长3，宽4，怎么从对顶点沿表面走最短？","正方体从 A 到 B 沿表面最短路程。","正方体从一个顶点沿表面走到体对角的另一个顶点，必须经过棱中点，最短？","正方体从A到G只走棱沿表面最短距离。","长方体长3cm宽4m高5cm，从A到G沿表面最短怎么走？","正方体求表面积和从A到G沿表面最短距离。"])assert.equal(graphLesson(bad),null,bad);
});
test("无匀减速字样的原问明确恒减速度演示假设，并拒绝变减速度",()=>{
 const q="为什么急刹车后车还要走一段？初速72km/h，反应时间1秒，刹车加速度大小5m/s²，分阶段演示。",p=graphLesson(q);
 assert.equal(p.args.type,"stopping_distance");assert.match(p.body,/假设制动期间减速度恒定/);assert.deepEqual(p.args.parameters,{v:20,reaction:1,decel:5,time:0});
 assert.equal(graphLesson(q+"其实减速度不恒定，怎么处理？"),null);
});
test("MCP 创建和修订体对角展开路径，复位不丢路线和单位",async t=>{
 const app=mathApp().listen(0,"127.0.0.1");await once(app,"listening");
 const c=new Client({name:"geodesic-test",version:"1"},{capabilities:{}});t.after(async()=>{await c.close();await new Promise(r=>app.close(r));});
 await c.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+app.address().port+"/mcp")));
 const call=async(name,args)=>(await c.callTool({name,arguments:args})).structuredContent;
 const a=await call("math_build",graphLesson(sample).args);assert.equal(a.status,"ok");near(a.measurements.shortest,Math.sqrt(5));assert.match(a.html,/拖动空白/);
 const b=await call("math_revise",{scene:a.scene,changes:{side:6,unfold:75,order:1},output:"compute"});near(b.measurements.turn,67.5);near(b.measurements.shortest,6*Math.sqrt(5));
 const back=await call("math_revise",{scene:b.scene,reset:true});assert.equal(back.scene.version,a.scene.version);
});
