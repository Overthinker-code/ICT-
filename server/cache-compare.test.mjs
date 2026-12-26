import test from "node:test";
import assert from "node:assert/strict";
import { traceModel } from "../labs/trace-model.mjs";
import { cacheSteps } from "../labs/cache-compare.mjs";

test("LRU 与 FIFO 的双列轨迹保留同一个请求下标和原有策略读数",()=>{
  const items=["A","C","B","A","D","C","A"];
  const model=traceModel({kind:"cache",capacity:3,items});
  const {steps,eviction,outcome}=cacheSteps(model);
  assert.deepEqual(steps[3].frames.map(f=>f.after.join("")),["CBA","ACB"]);
  assert.deepEqual(steps[4].frames.map(f=>f.evicted),["C","A"]);
  assert.equal(eviction,4);
  assert.equal(outcome,5);
  for(const [index,{value,frames}] of steps.entries()){
    assert.equal(value,items[index]);
    for(const [view,frame] of frames.entries()){
      assert.deepEqual(frame.read,model.frame({cursor:index+1,view}).read);
      if(index)assert.deepEqual(frame.before,steps[index-1].frames[view].after);
    }
  }
});

test("策略没有分歧时不显示虚假标记，补零标识保持独立，拒绝同字面异类型",()=>{
  assert.throws(()=>traceModel({kind:"cache",capacity:3,items:[0,"0","00"]}));
  const items=["1","0","00","1","00","0"];
  const model=traceModel({kind:"cache",capacity:3,items});
  const {steps,eviction,outcome}=cacheSteps(model);
  assert.equal(eviction,-1);
  assert.equal(outcome,-1);
  assert.deepEqual(steps[3].frames[0].after,["0","00","1"]);
  assert.deepEqual(steps[3].frames[1].after,["1","0","00"]);
});
