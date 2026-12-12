import assert from "node:assert/strict";
import test from "node:test";
import { Script } from "node:vm";
import { apparentModel,apparentPoint,rayThrough,renderApparent } from "./apparent.mjs";

const base={depth:30,index:4/3,angle:15,stick:1,tilt:35};
const rad=Math.PI/180;
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+" != "+b);

test("同折射率时虚实重合，近法线时才得到 d/n，斜视时不能套用固定倍率",()=>{
  for(const angle of [0,5,15,35,65]){
    const same=apparentPoint({...base,angle,index:1});
    assert.equal(same.apparent,base.depth);assert.equal(same.lateral,0);
  }
  const normal=apparentModel.solve({...base,angle:0}).at(0);
  near(normal.apparent,22.5);
  const slanted=apparentPoint({...base,angle:45});
  near(slanted.paraxial,22.5);assert.ok(slanted.apparent<normal.apparent);
  new Script(renderApparent({parameters:base}).match(/<script>([\s\S]*)<\/script>/)[1]);
});

test("用相邻出射光反向延长求真实交点的数值极限，核对局部视深和横向位移",()=>{
  for(const depth of [1,30,200,10000])for(const index of [1,1.15,4/3,1.8,2])for(const angle of [0,1,15,37,58,65]){
    const m=apparentPoint({depth,index,angle});
    near(Math.sin(m.incidence*rad)*index,Math.sin(angle*rad));
    const [a,b]=[-1e-5,1e-5].map(step=>{
      const t=angle*rad+step;
      const surface=depth*Math.tan(Math.asin(Math.sin(t)/index));
      return {surface,slope:Math.tan(t)};
    });
    const intersection=(b.surface-a.surface)/(b.slope-a.slope);
    near(m.apparent,intersection);
    near(m.lateral,a.surface-a.slope*intersection,2e-7);
  }
});

test("筷子水下各点的光都能射到同一个观察位置",()=>{
  for(const index of [1,4/3,2])for(const depth of [1,10,30,200])
    for(const offset of [-35,-10,0,5])for(const eyeX of [0,12,60]){
      const height=40;
      const {x,angle}=rayThrough(depth,index,offset,eyeX,height);
      near(x+height*Math.tan(angle*rad),eyeX);
      near(index*Math.sin(Math.atan((x-offset)/depth)),Math.sin(angle*rad));
    }
});
