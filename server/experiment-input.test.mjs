import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab, buildConceptArtifact, readConceptScene, diagramCandidate } from "./concept-lab.mjs";
import { braking, marketCeiling, period, waveProbe } from "../labs/models.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { compareReadings } from "../shared/lab-comparison.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,[a,b].join(" ≠ "));

test("unambiguous units survive generation, restore, and follow-ups",()=>{
  for(const [text,a,b,g] of [
    ["摆长为45 cm 和180cm",.45,1.8,9.81],
    ["左摆长九十厘米，右摆长一百二十一厘米",.9,1.21,9.81],
    ["摆长分别为 64 和 144 厘米",.64,1.44,9.81],
    ["月球上，取 g=1.62 m/s²，摆长1m和 2.25m",1,2.25,1.62],
  ]){
    const lab=conceptLab("单摆，"+text+"，比较周期。");
    assert.deepEqual(lab.defaults,{left:a,right:b,gravity:g,time:0});
    const saved=readConceptScene(buildConceptArtifact(lab).html);
    assert.deepEqual(saved.defaults,lab.defaults);
    const follow=conceptLab("还是这两个摆，换成 80 厘米和 180 厘米，周期比变吗？请更新图。",saved);
    assert.deepEqual(follow.defaults,{left:.8,right:1.8,gravity:g,time:0});
    near(period(b,g)/period(a,g),Math.sqrt(b/a));
  }
  assert.equal(conceptLab("单摆周期，摆长二分之一米和一米"),null);
  assert.equal(conceptLab("单摆周期，摆长 3 m 和 300 m"),null);
  assert.equal(conceptLab("单摆周期，摆长1m，大角度"),null);
});

test("braking and beat use actual SI inputs",()=>{
  const lab=conceptLab("公交车以14 m/s 刹车，减速度为 2m/s²，为什么往前倾？画出最初 1 秒。");
  near(braking({...lab.defaults,time:1}).offset,1);
  near(braking({...lab.defaults,time:1}).busSpeed,12);
  assert.deepEqual(braking({initialSpeed:3,deceleration:6,time:1}),{distance:.75,busSpeed:0,offset:2.25});
  assert.deepEqual(conceptLab("问拍频，0.32 kHz 和 0.323 kHz 的两个音叉").defaults,{f1:320,f2:323,detail:0});
  assert.equal(conceptLab("两个音叉频率相同，都是330 Hz，叠加时还有拍频吗？").defaults.f2,330);
  assert.equal(conceptLab("比较 400 Hz 和未知频率的拍频"),null);
});

test("equal-frequency forks do not claim a finite peak interval or alternating cancellation",()=>{
  const forks=conceptLab("两个音叉频率相同，都是 330 Hz，叠加时还会有拍频吗？演示给我看。");
  assert.match(forks.opening,/0 Hz/);
  assert.match(forks.steps[1][2],/合波仍以 330 Hz 振动/);
  assert.doesNotMatch(JSON.stringify(forks.steps),/倒数|反向抵消|1\/0|Infinity/);
  const different=conceptLab("拍频演示：两个音叉分别为 440 Hz 和 448 Hz。");
  assert.match(different.steps[0][2],/1\/8/);
});

test("the first price cue is always the given price, even above a fractional equilibrium",()=>{
  for(const [label,cap,price,shortage,next] of [
    ["供给 Qs=2P，需求 Qd=18−P",2,2,12,"free"],
    ["供给 Qs=3P，需求 Qd=20−P",8,5,0,"binding"],
    ["供给 Qs=2P，需求 Qd=2−P",8,2/3,0,"binding"]
  ]){
    const lab=conceptLab(label+"，最高限价为"+cap+"，供需缺口是多少？");
    assert.equal(lab.steps[0][0],"given");
    assert.equal(lab.steps[1][0],next);
    const {supply,intercept,demand}=lab.input;
    const actual=marketCeiling(lab.defaults.cap,supply,intercept,demand);
    assert.equal(actual.price,price);
    assert.equal(actual.shortage,shortage);
    assert.ok(lab.opening.includes("短缺量为 **"+shortage+"**"));
  }
});

test("out-of-scope prompts and explicit text requests never use a demonstration",()=>{
  for(const q of ["将“白天的天空是蓝色的”翻译成西班牙语，给一句答案。","写一句有拍频和音叉的文案","把“Transformer 架构有自注意力机制”翻译成英文"]){
    assert.equal(conceptLab(q),null);
    assert.equal(diagramCandidate(q,"canvas"),false);
  }
  for(const q of ["我不想看图，只要直接回答为什么天空是蓝的。","Explain the moon, no diagram.","不想看可视化，简单讲月球"])
    assert.equal(presentationMode(q,"canvas"),"text");
  const lab=conceptLab("最高限价设为2。供给 Qs=2P，需求 Qd=18−P。当前短缺量是多少？");
  assert.equal(lab.defaults.cap,2);
  assert.match(lab.opening,/\*\*12\*\*/);
});

test("wave probe respects phase, unequal amplitudes and comparison field names",()=>{
  const lab=conceptLab("两列水波相位差设成九十度，求中垂线振幅，演示一下");
  near(waveProbe(lab.defaults).amplitude,Math.SQRT2);
  const follow=conceptLab("两波源相位差改成60度，更新图",lab);
  near(waveProbe(follow.defaults).amplitude,Math.sqrt(3));
  const unequal=conceptLab("两列水波发生干涉，振幅比为2:1，相位差为180度。");
  near(waveProbe(unequal.defaults).amplitude,.5);
  const art=buildConceptArtifact(lab);
  const rows=compareReadings({values:lab.defaults},{values:follow.defaults},art.quantities);
  assert.equal(rows.find(r=>r.label==="初相差").delta,-30);
  assert.ok(!art.measurementKeys.includes("phase"));
});

test("the water probe preserves the given path and unequal amplitudes, including different units",()=>{
  for(const [q,left,right,unit,result] of [
    ["同相的两列水波振幅分别是2厘米和5厘米，路程差半个波长能完全抵消吗？",2,5,"cm",3],
    ["两列水波干涉，振幅分别为25 mm 与 1.5 cm，波程差为一个波长。",25,15,"mm",40],
    ["水面同频同相的两个波源，振幅为4和4cm，路径差0.5λ。",4,4,"cm",0],
    ["两列波的振幅比为1:2，路程差为半波长，会相消吗？",.5,1,"A",.5],
  ]) {
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"interference",q);
    assert.deepEqual([lab.defaults.ampLeft,lab.defaults.ampRight,lab.quantities.amplitude.unit],[left,right,unit]);
    near(waveProbe(lab.defaults).amplitude,result);
    assert.ok(lab.opening.replaceAll("$","").includes(result===0?"恰好抵消":result+" "+unit));
    const next=conceptLab("沿用刚才的波源，把相位差调到 180°。",lab);
    assert.equal(next.defaults.ampRight,right);
    assert.equal(next.defaults.probeX,lab.defaults.probeX);
  }
  assert.equal(conceptLab("两列水波振幅分别是 1cm 和 4cm，路程差3米，波长0.3米。"),null);
});
