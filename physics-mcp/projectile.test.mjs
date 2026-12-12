import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "node:vm";
import { models } from "./models.mjs";
import { flightMarks, flightPlot, renderProjectile } from "./studio/projectile.mjs";

const solve=p=>flightMarks(p,models.projectile.solve);
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8, x+" != "+y);

test("斜抛最高点与同速互余角对比，共用等比例坐标",()=>{
  const a=solve({height:0,vx:6*Math.sqrt(3),vy:6,g:10});
  const b=solve({height:0,vx:6,vy:6*Math.sqrt(3),g:10});
  close(a.top,.6);close(a.end,1.2);close(a.apex.x,3.6*Math.sqrt(3));close(a.apex.y,1.8);
  close(a.range,b.range);close(b.apex.y,5.4);close(b.apex.vy,0);
  const normal=flightPlot(562,240,[a]);
  assert.ok(normal.point(a.range,0)[0]-normal.zero>562*.8);
  for(const width of [260,350,570,840]){
    const plot=flightPlot(width,255,[a,b]);
    close(plot.point(1,0)[0]-plot.zero,plot.floor-plot.point(0,1)[1]);
    for(const f of [a,b]) {
      assert.ok(plot.point(f.range,0)[0]<=plot.right+1e-8);
      assert.ok(plot.point(0,f.apex.y)[1]>=56-1e-8);
    }
  }
});

test("平抛、下抛、竖直与反向均在实际飞行时段求峰值，动画脚本可解析",()=>{
  for(const [height,vx,vy] of [[4,-5,8],[7,0,-2],[5,8,0],[0,0,3],[0,2,-4],[0,0,0]]) {
    const parameters={height,vx,vy,g:9.8};
    const flight=solve(parameters);
    close(flight.top,Math.max(0,vy/9.8));
    close(flight.apex.y,height+Math.max(0,vy)**2/19.6);
    close(flight.landing.y,0);
    const plot=flightPlot(315,224,[flight]);
    assert.ok(Number.isFinite(plot.pixels));
    assert.ok(plot.point(flight.landing.x,0)[0]>=plot.left-1e-8);
    const html=renderProjectile({parameters});
    assert.match(html,/data-projectile="2"/);
    new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
  }
});
