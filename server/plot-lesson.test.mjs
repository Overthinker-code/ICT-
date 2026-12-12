import assert from "node:assert/strict";
import {once} from "node:events";
import test from "node:test";
import katex from "katex";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {mathApp} from "../math-mcp/service.mjs";
import {explorationDomains} from "../math-mcp/domains/explorations.mjs";
import {domainUtilities} from "../math-mcp/domains/shared.mjs";
import {plotLesson} from "./plot-lesson.mjs";

const models=explorationDomains(domainUtilities());
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),String(a)+" ≠ "+String(b));
const reads=s=>Object.fromEntries(s.readings.map(r=>[r.key,r.value]));
const brake="汽车以 72 km/h 匀速行驶，司机反应时间为 0.8 s，刹车后匀减速运动，加速度大小 5 m/s²。从发现障碍到停车多远？画一下速度时间图。";
const rotated="请用图解演示椭圆 x²/16+y²/100=1 的焦点与焦半径之和，拖动 P 看看会不会改变。";
const variable="直线 y=-4x+b 与抛物线 y=-2x² 什么时候相切？画图并让我调 b 看交点。";
const slope="画抛物线 y=x² 与直线 y=mx-4，斜率 m 在什么范围有两个交点？";
for (const [rx,ry,k] of [[5,3,0],[5,3,90],[5,3,244],[4,10,0],[4,10,90],[4,10,270],[3,3,180]]){
  test("椭圆的固定焦点与参数角 "+[rx,ry,k].join("/"),()=>{
    const state=models.ellipse_foci.solve({rx,ry,angle:k},{}),m=reads(state);
    const c=Math.sqrt(Math.abs(rx*rx-ry*ry));
    near(m.c,c);near(m.r1+m.r2,2*Math.max(rx,ry));
    near(m.r1,Math.max(rx,ry)+c*(rx>=ry?Math.cos(k*Math.PI/180):Math.sin(k*Math.PI/180)));
    const marker=state.diagram.markers.at(-1);
    near((marker.x/rx)**2+(marker.y/ry)**2,1);
  });
}
test("竖长轴证明采用画布实际采用的参数角，正圆说明两焦点重合",()=>{
  const v=plotLesson(rotated);assert.match(v.body,/u=y=a\\sin\\theta/);assert.match(v.body,/a\+c\\sin\\theta/);
  assert.equal(plotLesson("画椭圆 y²/100+x²/16=1 的焦点。").args.parameters.ry,10);
  assert.match(plotLesson("画椭圆 x²/9+y²/9=1 的两焦点和焦半径之和。").body,/焦点都在圆心/);
});
for(const [a,m,b,want,roots] of [[1,0,100,2,[-10,10]],[-2,-4,2,1,[1]],[1,1,-1,0,[]],[0,2,0,1,[0]],[0,-2,100,1,[50]],[0,0,1,0,[]],[0,0,0,Infinity,[]],[.01,1,0,2,[0,100]],[1,100,0.0000001,2,[-1e-9,100.000000001]]]){
  test("联立求交与视窗 "+[a,m,b].join("/"),()=>{
    const s=models.parabola_line.solve({a,m,b},{}),r=reads(s),[lo,hi,bot,top]=s.diagram.bounds;
    assert.equal(s.exact.coincident?Infinity:r.count,want);
    assert.equal(s.exact.roots.length,roots.length);
    s.exact.roots.forEach((x,i)=>{near(x,roots[i]);near(a*x*x,m*x+b);assert.ok(x>=lo&&x<=hi&&a*x*x>=bot&&a*x*x<=top);});
    assert.ok(b>=bot&&b<=top);assert.doesNotMatch(s.formula,/(?:^|[ =−-])1x|[ +−]0x/);
  });
}
test("可变斜率的两个相切阈值和区域；固定截距保留原题",()=>{
  const plan=plotLesson(slope);assert.equal(plan.args.inputs.variable,"m");assert.equal(plan.args.parameters.b,-4);
  assert.match(plan.body,/\|m\|.*4/);
  for(const [m,count] of [[-5,2],[-4,1],[0,0],[4,1],[5,2]]){
    const s=models.parabola_line.solve({...plan.args.parameters,m},plan.args.inputs,{focus:"tangency"});assert.equal(reads(s).count,count);
  }
  assert.equal(plotLesson(variable).args.parameters.b,2);
  assert.equal(plotLesson("直线 y=x-1 和抛物线 y=x² 的交点有几个？画图。").args.parameters.b,-1);
  assert.match(plotLesson("画抛物线 y=0x² 和直线 y=b，什么时候相交？").body,/无穷多个/);
});
for(const [time,speed,distance,phase] of [[0,20,0,"反应阶段"],[.4,20,8,"反应阶段"],[.8,20,16,"制动阶段"],[2.8,10,46,"制动阶段"],[4.8,0,56,"已经停稳"],[6,0,56,"已经停稳"]]){
  test("车、速度图与里程同一时刻 t="+time,()=>{
    const p={...plotLesson(brake).args.parameters,time},s=models.stopping_distance.solve(p,{}),m=reads(s),d=s.diagram.drive;
    near(m.reactionDistance,16);near(m.brakingDistance,40);near(m.total,56);
    near(m.speedNow,speed);near(m.traveled,distance);near(d.distance,distance);
    assert.equal(d.phase,phase);near(s.diagram.markers[0].x,time);near(s.diagram.markers[0].y,speed);
    near(models.stopping_distance.timeAtDistance(p,distance),Math.min(time,4.8));
  });
}
test("零初速、零反应时间与低减速度的路程反演",()=>{
  for(const p of [{v:0,reaction:3,decel:2,time:4},{v:20,reaction:0,decel:4,time:2},{v:5.55,reaction:1.3,decel:.12,time:12},{v:80,reaction:10,decel:.05,time:1610}]){
    const d=models.stopping_distance.solve(p,{}).diagram.drive;
    near(models.stopping_distance.timeAtDistance(p,d.distance),Math.min(p.time,d.end));
    near(models.stopping_distance.timeAtDistance(p,d.total),d.end);
    assert.ok(d.speed>=0&&d.distance<=d.total&&Number.isFinite(d.distance));
  }
});
test("只接完整且无额外要求的原题，保留单位换算和加速度方向",()=>{
  assert.equal(plotLesson(brake).args.parameters.v,20);
  assert.equal(plotLesson(brake.replace("加速度大小 5","加速度为 −5")).args.parameters.decel,5);
  for(const q of [brake.replace("加速度大小 5","加速度大小 -5"),brake.replace("加速度大小 5","加速度为 +5"),brake.replace("0.8 s","未知秒"),
    brake+"还要计算安全距离。",brake+"如果司机反应时间翻倍呢？",variable+"请只考虑第一象限。",variable+"再求弦长。",
    variable.replace("y=-4x+b","y=mx+b"),rotated+"另外求切线。",rotated.replace("x²/16","(x-1)²/16"),rotated+"要求 P 在第一象限。",
    "只要文字。"+brake])assert.equal(plotLesson(q),null,q);
  for(const q of [brake,variable,rotated,slope])for(const [,tex] of plotLesson(q).body.matchAll(/\$([^$]+)\$/g))katex.renderToString(tex,{throwOnError:true});
});
test("真实 HTTP MCP 的停车场景能修改和复原，图中位置与读数一致",async t=>{
  const server=mathApp().listen(0,"127.0.0.1");await once(server,"listening");
  const client=new Client({name:"car-road",version:"1"},{capabilities:{}});
  t.after(async()=>{await client.close();await new Promise(r=>server.close(r));});
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+server.address().port+"/mcp")));
  const call=async(name,args)=>(await client.callTool({name,arguments:args})).structuredContent;
  const response=await call("math_build",plotLesson(brake).args);assert.equal(response.status,"ok");assert.match(response.html,/driving-road/);
  const change=await call("math_revise",{scene:response.scene,changes:{time:2.8},output:"compute"});near(change.measurements.traveled,46);
  const reset=await call("math_revise",{scene:change.scene,reset:true,output:"compute"});near(reset.measurements.traveled,0);
});
test("相切附近但并不相切的截距，保留判别式的符号",()=>{
  const count=b=>reads(models.parabola_line.solve({a:1,m:2,b},{})).count;
  assert.deepEqual([count(-1-1e-15),count(-1),count(-1+1e-15)],[0,1,2]);
});
