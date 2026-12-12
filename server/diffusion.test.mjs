import assert from "node:assert/strict";
import test from "node:test";
import { diffusionWalks, diffusionFactor, particles } from "../labs/diffusion.mjs";
import { diffusionLesson } from "./diffusion.mjs";

const question="向一杯清水滴入墨水，为什么不搅拌也能散开？我想看粒子的变化。";
const defaults={progress:0,temperature:25,diffusivity:1,trace:1};
const sample=diffusionWalks();

test("同一微粒在相同温度下可回放，进度回退后读数不漂移",()=>{
  const result=diffusionLesson(question);
  assert.equal(result.kind,"diffusion");
  assert.deepEqual(result.defaults,defaults);
  assert.match(result.opening,/无规则热运动/);
  assert.match(result.opening,/不对应实际秒数/);
  assert.deepEqual(result.steps.map(s=>s[0]),["walk","spread","cool","warm"]);
  const initial=sample(defaults);
  assert.equal(initial.readings.center,particles);
  assert.equal(initial.readings.outer,0);
  const earlier=sample({...defaults,progress:27.36});
  sample({...defaults,progress:100});
  assert.deepEqual(sample({...defaults,progress:27.36}),earlier);
  assert.deepEqual(sample(defaults),initial);
  const noTrail=sample({...defaults,progress:27.36,trace:0});
  assert.equal(noTrail.trail.length,0);
  assert.deepEqual(noTrail.positions,earlier.positions);
  const other=sample({...defaults,progress:27.36,trace:214});
  assert.deepEqual(other.trail.at(-1),Array.from(other.positions.slice(426,428)));
  assert.deepEqual(other.counts,earlier.counts);
});

test("封闭容器内粒子数守恒，含边界和任意温度、倍率、进度组合",()=>{
  for(const temperature of [10,25,36,60,80])for(const diffusivity of [.25,1,2])for(const progress of [0,1.25,18,51.33,99.9,100]){
    const s=sample({temperature,diffusivity,progress,trace:560});
    assert.equal(s.counts.reduce((a,b)=>a+b),particles);
    assert.equal(s.readings.center+s.readings.outer,particles);
    assert.equal(s.readings.center,s.counts[3]);
    assert.ok(s.positions.every((n,i)=>n>=0 && n<=(i%2?.44:1)));
    assert.ok(s.trail.every(([x,y])=>x>=0 && x<=1 && y>=0 && y<=.44));
  }
  assert.ok(sample({...defaults,progress:90}).readings.center<particles/4);
});

test("随机游走每轴方差近似 2 D Δt，相邻时间步不发生系统性同向漂移",()=>{
  const at=n=>sample({...defaults,progress:100*n/480}).positions;
  const a=at(0),b=at(1),c=at(2);
  const expected=2*.064/480;
  let variance=0,covariance=0,mean=0;
  for(let i=0;i<a.length;i++){
    const dx=b[i]-a[i];
    mean+=dx;variance+=dx*dx;covariance+=dx*(c[i]-b[i]);
  }
  assert.ok(Math.abs(mean/a.length)<.002);
  assert.ok(Math.abs(variance/a.length/expected-1)<.12);
  assert.ok(Math.abs(covariance/variance)<.10);
});

test("水温和扩散倍率作用于方差，保持相同随机序列可比较冷热条件",()=>{
  assert.equal(diffusionFactor(25),1);
  assert.equal(diffusionFactor(25,2),2);
  assert.ok(Math.abs(diffusionFactor(60)-2.134)<.001);
  assert.ok(diffusionFactor(10)<diffusionFactor(20));
  assert.throws(()=>diffusionFactor(100));
  const warm=sample({...defaults,progress:18,temperature:60}),cool=sample({...defaults,progress:18});
  assert.ok(warm.readings.center<cool.readings.center);
  const pair=diffusionLesson("比较墨水在 20℃ 和 60℃ 的水中扩散的快慢。");
  assert.deepEqual(pair.input,{cool:20,warm:60});
  assert.equal(diffusionLesson("水温改成 35 摄氏度呢？",pair).defaults.temperature,35);
  assert.equal(diffusionLesson("那调到 45℃ 呢？",pair).defaults.temperature,45);
  for(const other of ["继续讲三角函数","水温计怎样读取？","上一道题讲完了，继续讲热传导。","热量对水温影响多大？","温度改成 60 摄氏度，气压如何变化？"])
    assert.equal(diffusionLesson(other,pair),null,other);
  assert.match(diffusionLesson("墨水在水中扩散均匀后就停止运动了吗？").opening,/仍在运动/);
});

test("不接管数值求解、搅拌对流、其他领域或明确纯文字的问题",()=>{
  for(const q of [
    "请用文字解释扩散，不要画图。","为什么墨水在水中会扩散？不用图。","把水温调到 40℃。","墨水在水中扩散需要多少秒？",
    "用墨水设计实验验证分子扩散。","画出墨水在宣纸上的扩散。","搅拌会怎样改变墨水在水中的扩散？",
    "墨水在 105℃ 的水中怎么扩散？","墨水在水中扩散，求扩散系数。","用扩散模型画一幅水墨画。",
    "向一杯水中滴入墨水为什么能扩散？不用画图，只给文字。",
  ])assert.equal(diffusionLesson(q),null,q);
});
