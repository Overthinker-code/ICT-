import test from "node:test";
import assert from "node:assert/strict";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { growthLesson } from "./growth.mjs";

test("a discrete ratio uses the original quantity at zero and one multiplication per step",()=>{
  const lab=growthLesson("把一个数从 240 开始，每步乘 0.8，画出前 5 步离散变化，能调比例最好。");
  assert.equal(lab.kind,"curve");
  assert.equal(lab.input.discrete,true);
  assert.deepEqual(lab.input.stops,[0,1,5]);
  assert.equal(lab.input.x.step,1);
  assert.equal(lab.defaults.k,.8);
  const at=scalarCompiler({k:0})(lab.input.formula,true);
  assert.equal(at(lab.defaults,0),240);
  assert.equal(at(lab.defaults,1),192);
  assert.ok(Math.abs(at(lab.defaults,5)-78.6432)<1e-10);
  assert.equal(at({k:.5},5),7.5);
  assert.match(lab.opening,/78\.6432/);
});

test("growth periods preserve compounding frequency, horizon, quantity and units",()=>{
  const cases=[
    ["100 元在复利下的年末金额，年利率 4%，持续 8 年。",100,4,8,"年","元",1.04],
    ["1000 元本金每年增长 5%，每年复利一次，想看 10 年里本息的增长曲线。",1000,5,10,"年","元",1.05],
    ["一台机器的产量每月增长 8%，初始产量 350 件，用曲线演示连续 1 年的增长趋势，可以调增长率吗？",350,8,12,"个月","件",1.08],
    ["从 5.6 千克开始，每天减少 12.5%，观察 7 日的变化。",5.6,12.5,7,"天","千克",.875],
    ["从 １２ 开始，每步乘以 ７５％，画前 ４ 步。",12,.75,4,"步","",.75],
    ["初始值是 720，每季度衰减 5%，画出连续 18 个月的变化。",720,5,6,"个季度","",.95],
    ["从 10 开始，每次乘以 1.25，观察 1 次。",10,1.25,1,"次","",1.25],
  ];
  for(const [q,initial,rate,count,timeUnit,amountUnit,factor] of cases){
    const lab=growthLesson(q);
    assert.ok(lab,q);
    assert.equal(lab.input.x.max,count);
    assert.equal(lab.input.x.unit,timeUnit);
    assert.equal(lab.input.y.unit,amountUnit);
    assert.equal(lab.defaults.k,rate);
    assert.ok(lab.input.stops.every(Number.isInteger));
    assert.equal(new Set(lab.input.stops).size,lab.input.stops.length);
    const at=scalarCompiler({k:0})(lab.input.formula,true);
    assert.ok(Math.abs(at(lab.defaults,count)-initial*factor**count)<1e-8);
  }
});

test("ambiguous rates, units, missing starting amounts and unsupported cash flows defer to the model",()=>{
  const cases=[
    "本金 100 元，年利率 4%，按月复利持续 8 年。",
    "本金 100 元，年利率 4%，每半年复利一次，持续 8 年。",
    "年利率 4%，复利 8 年后本息合计 100 元，求本金。",
    "从 10 米/秒开始，每次增长 5%，观察 3 次。",
    "从 15 开始，每步乘以 2 倍，测前 4 步。",
    "100 元，年利率 4%，单利和复利相差多少？持续 8 年。",
    "本金 100 元，连续复利年利率 4%，持续 8 年。",
    "本金 100 元，年利率 4%，按年复利持续 8 年，每年追加 80 元。",
    "每步乘以 0.8，五步后为 300，反推初始值。",
    "从 2 开始，每步乘以 -0.5，展示前 4 步。",
    "从 2 开始，每步乘以 0.5，展示前 4.5 步。",
    "初始值为 20，每月增加 10，展示 2 年。",
    "初始值为 20，每月增加 4%，再减少 3%，展示 2 年。",
    "从 120 件开始，每天减少 120%，持续 5 天。",
    "从 200 米开始，每月减少 15%，持续 5 天。",
    "从 340 开始，每步乘 2，演示 400 步。",
    "原有 300 人，每月减少 3%，持续 0 月。",
  ];
  for (const q of cases) assert.equal(growthLesson(q),null,q);
});
