import test from "node:test";
import assert from "node:assert/strict";
import {conceptLab} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";
import {accumulationAt} from "../labs/accumulation.mjs";

test("Discrete increments show the actual plateaus, jumps and endpoints",()=>{
  for(const [q,value] of [
    ["一个月每周存入同样多的钱，为什么余额像楼梯而不是一条直线？图解一下。",100],
    ["每天签到奖励5分，为什么积分像阶梯一样？画图演示。",5],
    ["仓库每小时入库42件，画一张库存随时间变化的图。",42],
    ["向下取整函数为什么看起来像楼梯？",1]
  ]){
    const lab=conceptLab(q);assert.equal(lab?.kind,"accumulation",q);
    assert.equal(lab.defaults.increment,value);
    for(let n=1;n<=6;n++){
      assert.equal(deriveObservation(lab,{elapsed:n-1e-5}).total,value*(n-1));
      assert.equal(deriveObservation(lab,{elapsed:n}).total,value*n);
      assert.equal(deriveObservation(lab,{elapsed:n}).difference,0);
    }
  }
  for(const n of [1,10,1000])for(let i=0;i<=600;i++){
    const r=accumulationAt({increment:n,elapsed:i/100});
    assert.ok(Math.abs(r.total+r.difference-n*i/100)<1e-8);
  }
});
test("Compound interest, inverse problems, source tasks and nonuniform quantities are not staircase demonstrations",()=>{
  for(const q of ["每周初存入30元，为什么余额不一样？","每周存入50元，考虑复利，画出余额","每天存入不同金额，画出余额","用文字讲清楚定积分是什么","画出向上取整和向下取整函数的区别","画出每周取出100元后剩余余额","求出每周存钱的金额，为什么余额为零？"])
    assert.notEqual(conceptLab(q)?.kind,"accumulation",q);
});
