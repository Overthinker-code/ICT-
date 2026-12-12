import test from "node:test";
import assert from "node:assert/strict";
import {conceptLab, conceptLesson} from "./concept-lab.mjs";
import {samplingLesson} from "./sampling.mjs";
import {samplingLaw, samplingBins, createSamplingRun, normalMass} from "../labs/sampling.mjs";

const prompt="多次扔骰子的平均值为什么越来越像钟形？能调样本量，观察分布吗？";
const near=(x,y,eps=1e-10)=>assert.ok(Math.abs(x-y)<eps,x+" ≠ "+y);

test("each group adds exactly one observation and its description agrees with the current seed",()=>{
  const lab=conceptLab(prompt);
  assert.equal(lab.kind,"sampling");
  assert.deepEqual(lab.defaults,{sampleSize:10,trials:1200,seed:2027,population:0});
  const {steps}=conceptLesson(lab,"sample");
  assert.deepEqual(steps.map(s=>s.actions[0].key),Object.keys(lab.input.cases));
  assert.match(lab.opening,/每组.*10.*1200/);
  assert.match(steps[3].text,/标准化.*标准正态/);
  const sample=createSamplingRun();
  const a=sample(lab.defaults),b=sample({...lab.defaults,trials:1201});
  assert.ok(steps[0].text.includes("总和为 "+a.total));
  assert.equal(a.faces.reduce((x,y)=>x+y,0),a.total);
  assert.deepEqual([...b.counts].map((v,i)=>v-a.counts[i]).filter(Boolean),[1]);
  assert.equal(b.counts[b.total-b.sampleSize],a.counts[b.total-b.sampleSize]+1);
  near(b.standardError,a.standardError);
  assert.deepEqual(sample(lab.defaults),a);
  const c=sample({...lab.defaults,sampleSize:30});
  assert.deepEqual(c.faces.slice(0,10),a.faces);
  assert.notDeepEqual(sample({...lab.defaults,seed:2028}).counts,a.counts);
  assert.deepEqual(sample(lab.defaults),a);
  assert.deepEqual(createSamplingRun()(lab.defaults),a);
});

test("dice, coin, skewed Bernoulli and follow-ups distinguish sample size from number of groups",()=>{
  for(const [q,sampleSize,trials,population,probability] of [
    ["中心极限定理怎么理解",10,1200,0,.1],
    ["每组掷六次骰子，重复五百组，为什么平均值近似正态",6,500,0,.1],
    ["掷一枚均匀六面骰子，每组掷12次，500组，观察平均值分布",12,500,0,.1],
    ["每次扔两个骰子，做50轮，平均数呈现钟形吗",2,50,0,.1],
    ["抛10枚硬币，重复1000次，画均值分布",10,1000,1,.1],
    ["抛硬币正面概率20%，每组抽10次，做1000组，给出均值分布",10,1000,2,.2],
    ["演示 CLT，n=25，R=1000",25,1000,0,.1],
    ["抛有偏硬币，每枚硬币有30%概率为正面，均值满足中心极限定理吗",10,1200,2,.3],
    ["给一个明显右偏的例子，解释中心极限定理",10,1200,2,.1],
    ["抛硬币，正面记为1，反面记为0，画样本均值分布",10,1200,1,.1],
  ]){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"sampling",q);
    assert.deepEqual(lab.defaults,{sampleSize,trials,seed:2027,population},q);
    assert.equal(lab.input.probability,probability,q);
  }
  const prior=conceptLab("每组掷20次骰子，重复3000次，种子42，画均值分布");
  assert.deepEqual(conceptLab("那样本量改成30，别的不变",prior)?.defaults,{sampleSize:30,trials:3000,seed:42,population:0});
  assert.deepEqual(conceptLab("换成硬币呢？",prior)?.defaults,{sampleSize:20,trials:3000,seed:42,population:1});
  assert.deepEqual(conceptLab("那重复组数改成10000",prior)?.defaults,{sampleSize:20,trials:10000,seed:42,population:0});
});

test("the discrete law and merged bars conserve mass and the variance shrinks as 1/n",()=>{
  const two=samplingLaw(2);
  assert.deepEqual([...two.mass].map(p=>Math.round(36*p)),[1,2,3,4,5,6,5,4,3,2,1]);
  near(normalMass(0,1,0,2),.682689492,2e-7);
  near(normalMass(0,1,0,4),.954499736,2e-7);
  for(const population of [0,1,2]){
    const sample=createSamplingRun(.1);
    for(const n of [1,2,3,6,10,20,36,50,75,100]){
      const run=sample({sampleSize:n,trials:10000,population,seed:1001});
      const mean=run.mass.reduce((s,p,i)=>s+p*(run.min+i/n),0);
      const variance=run.mass.reduce((s,p,i)=>s+p*(run.min+i/n-mean)**2,0);
      near(mean,run.mean);near(variance,run.variance/n);
      near(run.standardError,Math.sqrt(variance));
      near(run.empiricalMean,run.mean,run.standardError*.05);
      near(run.empiricalSD,run.standardError,run.standardError*.05);
      const {bins,width,span}=samplingBins(run);
      assert.equal(bins.reduce((s,b)=>s+b.count,0),10000);
      near(bins.reduce((s,b)=>s+b.exact,0),1);
      near(bins.reduce((s,b)=>s+b.observed,0),1);
      assert.ok(bins.reduce((s,b)=>s+b.normal,0)<=1+1e-8);
      near(span/n,width);
    }
  }
});

test("requested sample sizes stay paired with the same population, trial count and seed",()=>{
  const q="掷骰子时，比较每组掷1、3、9、27次的平均值分布，重复800组，种子42。";
  const scene=conceptLab(q);
  assert.deepEqual(scene.input.comparison,[1,3,9,27]);
  const sequence=scene.steps.slice(0,-1).map(([key])=>scene.input.cases[key]);
  assert.deepEqual(sequence,[1,3,9,27].map(sampleSize=>({sampleSize,trials:800,seed:42,population:0})));
  assert.equal(samplingLesson("掷骰子均值分布，每组10次，1000组").defaults.trials,1000);
  assert.equal(samplingLesson("中心极限定理，比较样本量1、5、101"),null);
});

test("invalid or unsupported requests remain available for other solvers",()=>{
  for(const q of [
    "两枚骰子的点数和为7的概率是多少？","样本均值的分布，n=0","演示中心极限定理 n=101",
    "中心极限定理，重复10001次","中心极限定理，-5 组","掷100面骰子，平均值的分布是什么？",
    "抛一枚不公平硬币，观察样本均值分布","硬币正面概率为120%，中心极限定理",
    "画出指数分布下样本均值的直方图","帮我推导中心极限定理","用代码模拟骰子样本均值的分布",
    "总体服从柯西分布，中心极限定理适用吗","样本均值的置信区间怎么求","平均数和中位数谁对极端值更敏感",
    "给我做个100次扔硬币，正面超过60次的概率图","有偏骰子的样本平均数分布","1,2,3,4,5数据的平均值",
  ])assert.equal(samplingLesson(q),null,q);
  assert.equal(conceptLab("两枚骰子的点数和为7的概率是多少？")?.kind,"diceLesson");
  assert.equal(conceptLab("1、2、3、4、5 的平均值和中位数分别多少？")?.kind,"statistics");
  const sample=createSamplingRun();
  assert.equal(sample({trials:1,sampleSize:2,population:0,seed:0}).empiricalSD,null);
  assert.equal(sample({trials:10001,sampleSize:1,population:0,seed:0}),null);
  assert.equal(samplingLaw(1.5),null);
});
