import test from "node:test";
import assert from "node:assert/strict";
import { acidityLesson } from "./acidity.mjs";
import { ionicReadings } from "../labs/acidity.mjs";

test("the pH range, exponent, and changing one unit stay linked",()=>{
  const lesson=acidityLesson("pH 每增加 1，氢离子浓度变成原来的几倍？用曲线画出 pH 在 2 到 7 之间的变化。");
  assert.equal(lesson.kind,"acidity");
  assert.deepEqual(lesson.input,{min:2,max:7,stops:[2,3,7]});
  assert.match(lesson.opening,/十分之一/);
  assert.match(lesson.steps[0][2],/活度没有单位/);
  assert.match(lesson.steps[0][2],/稀水溶液近似/);
  assert.equal(ionicReadings(2).hydronium,.01);
  assert.equal(ionicReadings(7).hydronium,1e-7);
  assert.deepEqual(acidityLesson("pH从10降到5，氢离子浓度如何？").input.stops,[10,9,5]);
  assert.equal(acidityLesson("在 pH 3.25 时有多少氢离子浓度？").defaults.ph,3.25);
});

test("25 degrees is explicit and neutrality is not fixed for all temperatures",()=>{
  const water=acidityLesson("在 25℃ 下水的 pH 是 7。为什么？想用图来理解。");
  assert.equal(water.defaults.ph,7);
  assert.match(water.opening,/自电离/);
  assert.match(water.opening,/不一定是 7/);
  const neutral=ionicReadings(7);
  assert.equal(neutral.hydronium,neutral.hydroxide);
  assert.equal(neutral.poh,7);
  for(let i=100;i<=1300;i++){
    const ph=i/100;
    const state=ionicReadings(ph);
    assert.ok(Math.abs(state.hydroxide*state.hydronium-1e-14)<1e-26);
    assert.ok(Math.abs(ph+state.poh-14)<1e-10);
    assert.ok(Math.abs(-Math.log10(state.hydronium)-ph)<1e-10);
  }
});

test("avoid replacing unknown conditions or unsupported values with defaults",()=>{
  for(const q of ["100°C 纯水的 pH 是多少？", "pH=5 的盐酸与碱混合后怎么计算？", "pH 3时缓冲溶液的电离度",
    "pH从4升到2的变化", "pH从-2到7的浓度曲线", "pH从0到14的浓度曲线", "pH 6.127 的浓度是多少？",
    "pH 为 3 时再增加 5，浓度如何？", "pH 每增加 2，浓度如何？","纯水 pH 为 3 的浓度？",
    "请画 HCl 的滴定 pH 曲线", "pH 2.3，水温 55℃", "pH 和离子强度、活度系数的关系", "字母 pH 的来源？"]) {
    assert.equal(acidityLesson(q),null,q);
  }
});
