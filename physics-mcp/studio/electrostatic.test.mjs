import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { electricAt,fieldZero,electrostaticModel,renderElectrostatic } from "./electrostatic.mjs";
const p={q1:2,q2:-2,x1:-1,y1:0,x2:1,y2:0,x:0,y:0};
const near=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<epsilon, a+" != "+b);

test("等量同号在中点场强抵消，等量异号在中垂线电势抵消",()=>{
  for(const sign of [1,-1]){
    const q1=2*sign;
    const like=electricAt({...p,q1,q2:q1});
    assert.equal(like.field,0);assert.equal(like.potential,36*sign);
    for(const y of [0,.3,1,7,-4]){
      const opposite=electrostaticModel.solve({...p,q1,q2:-q1,y}).at(0);
      assert.equal(opposite.potential,0);
      near(opposite.ex,36*sign/(1+y*y)**1.5);
      assert.equal(opposite.ey,0);
    }
  }
});
test("场强等于电势负梯度，零场点与正负及电荷量之比相符",()=>{
  for(const q2 of [-7,-1,1,2,4.25]){
    const scene={...p,x1:.2,y1:1,x2:2.7,y2:-.5,q2};
    const zero=fieldZero(scene);
    near(electricAt({...scene,...zero}).field,0);
    for(const [x,y] of [[1,2],[0,-1],[-3,.8],[.7,.6]]){
      const at=(u,v)=>electricAt(scene,u,v).potential,d=1e-5;
      const m=electricAt(scene,x,y);
      near(m.ex,(at(x-d,y)-at(x+d,y))/(2*d),1e-6);
      near(m.ey,(at(x,y-d)-at(x,y+d))/(2*d),1e-6);
    }
  }
  assert.equal(fieldZero(p),null);
});
test("点电荷重合处不伪造有限值，零电荷不产生奇点，离线脚本可运行",()=>{
  const at=electricAt(p,1,0);
  for(const key of ["field","potential","ex","ey","v2"])assert.equal(at[key],null);
  assert.equal(electricAt({...p,q2:0},1,0).potential,9);
  assert.equal(electricAt({...p,x2:-1},2,3).field,0);
  const html=renderElectrostatic({parameters:p});
  new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
});
