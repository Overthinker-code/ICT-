import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { hydrogenLesson } from "./hydrogen.mjs";
import { conceptLab,conceptLesson } from "./concept-lab.mjs";
import { hc, transition, spectrumRange, spectralNumber, levelEnergy, maxLevel } from "../labs/hydrogen.mjs";

const atom="原子发光的时候电子在干嘛？用氢原子的能级跃迁举个例子看一下。";
const star="把氢原子从 n=3 跃迁到 n=2 画出来，顺便算发光波长。";
test("emission, absorption, spectrum names and explicit integer energy levels route to an interactive lesson",()=>{
  for(const [q,nFrom,nTo] of [
    [atom,3,2],[star,3,2],["为什么原子会发光？",3,2],
    ["初中9年级，看一下氢原子从第四能级降到第二能级的发射谱线。",4,2],
    ["氢原子：n=2→3，发射还是吸收？",2,3],
    ["氢原子从第三级到第一级跃迁时光子能量",3,1],
    ["氢原子从基态跃迁至第二激发态，吸收多少能量？",1,3],
    ["氢原子从 n=6 的能级跃迁到 n=2，求光子频率",6,2],
    ["什么叫氢原子的吸收光谱？",2,3],
    ["计算氢原子由 n=8 降到 n=7 的光子波长",8,7],
    ["Hβ 这条线是怎么发出来的？",4,2],
    ["氢原子的帕邢系是怎么形成的？",4,3],
    ["氢原子莱曼系的吸收",1,2],
    ["氢原子 4->2",4,2],
    ["氢原子 5→2 的光谱",5,2],
    ["Hydrogen atom transition from n=4 to n=1",4,1],
  ]){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"hydrogen",q);
    assert.deepEqual(lab.defaults,{nFrom,nTo,progress:100},q);
    const r=transition(lab.defaults);
    assert.ok(lab.opening.includes(spectralNumber(r.wavelength)+" nm"),q);
    assert.ok(lab.opening.includes(r.direction+"的光子能量"),q);
    const lesson=conceptLesson(lab,"hydrogen");
    assert.deepEqual(lesson.steps.map(s=>s.actions[0].key),["initial","line","reverse","different"]);
    assert.ok(lesson.steps[1].text.includes(spectralNumber(r.frequency)+" THz"));
    const other=transition(lab.input.different);
    assert.equal(other.direction,r.direction);
    assert.notEqual(other.wavelength,r.wavelength);
    assert.ok(lesson.steps.at(-1).text.includes(spectralNumber(other.wavelength)+" nm"));
    for(const [,formula] of lesson.answer.matchAll(/\$([^$]+)\$/g))
      katex.renderToString(formula,{throwOnError:true,strict:"error"});
  }
});

test("energy conservation, vacuum units and the spectrum agree for all directed pairs",()=>{
  for(let nFrom=1;nFrom<=maxLevel;nFrom++)for(let nTo=1;nTo<=maxLevel;nTo++){
    const r=transition({nFrom,nTo});
    if(nFrom===nTo){
      assert.equal(r.wavelength,null);
      assert.equal(r.photon,null);
      assert.equal(spectrumRange(r),null);
      continue;
    }
    const back=transition({nFrom:nTo,nTo:nFrom});
    assert.equal(r.delta,-back.delta);
    assert.equal(r.wavelength,back.wavelength);
    assert.equal(r.frequency,back.frequency);
    assert.equal(r.direction,nFrom>nTo?"发射":"吸收");
    assert.equal(r.photon,Math.abs(levelEnergy(nTo)-levelEnergy(nFrom)));
    assert.ok(Math.abs(r.wavelength*r.photon-hc)<1e-9);
    assert.ok(Math.abs(r.wavelength*r.frequency-299792.458)<1e-7);
    const {min,max,lines}=spectrumRange(r);
    assert.ok(lines.some(mark=>mark.wave===r.wavelength && mark.upper===r.upper));
    for(const {wave} of lines)assert.ok(wave>=min&&wave<=max);
  }
  assert.equal(transition({nFrom:0,nTo:1}),null);
  assert.equal(transition({nFrom:2,nTo:1.5}),null);
  assert.equal(transition({nFrom:9,nTo:2}),null);
});

test("calculated lines agree with NIST vacuum and standard-air lines within the gross structure approximation",()=>{
  // https://physics.nist.gov/PhysRefData/Handbook/Tables/hydrogentable2.htm
  // Group unresolved multiplets. For visible light only, convert calculated
  // vacuum wavelengths to approximate standard-air wavelengths.
  for(const [nFrom,nTo,reference,medium] of [
    [2,1,121.567,"vacuum"],[3,1,102.572,"vacuum"],[4,1,97.2537,"vacuum"],
    [3,2,656.28,"air"],[4,2,486.13,"air"],[5,2,434.046,"air"],[6,2,410.174,"air"],
  ]){
    const {wavelength}=transition({nFrom,nTo});
    assert.ok(Math.abs(wavelength/(medium==="air"?1.00028:1)-reference)<.02);
  }
  assert.match(hydrogenLesson(star).opening,/1.8887 eV.*656.47 nm.*红光/);
  assert.match(hydrogenLesson(star).steps[1][2],/656.3 nm.*空气/);
  assert.match(hydrogenLesson("氢原子从 n=2 到 n=3 发射什么光？").opening,/需要吸收/);
});

test("only clear follow-ups carry previously selected levels",()=>{
  const p=hydrogenLesson("氢原子由n=6到n=2的跃迁");
  assert.deepEqual(conceptLab("那反过来呢？",p)?.defaults,{nFrom:2,nTo:6,progress:100});
  assert.deepEqual(hydrogenLesson("初态换成4呢？",p)?.defaults,{nFrom:4,nTo:2,progress:100});
  assert.deepEqual(hydrogenLesson("把末态改成n=3",p)?.defaults,{nFrom:6,nTo:3,progress:100});
  assert.equal(hydrogenLesson("那反过来呢？"),null);
  assert.equal(hydrogenLesson("再来解释数学里的正弦",p),null);
});
test("unsupported constraints fall through instead of reusing a red line",()=>{
  for(const q of [
    "氢原子从n=2跃迁到n=2", "氢原子从n=3跃迁到n=0","氢原子从n=9跃迁到n=1","氢原子从n=2.5跃迁到n=1",
    "氢原子 n=-2→1","氢原子从n=4能发出几种不同光子？","氢原子从n=4到n=2再到n=1的总能量",
    "氢原子吸收 670nm 的光子会怎样？","氦原子从n=3到2发射什么波长？",
    "氢原子的电子云怎么画？","氢原子 2s 到 1s 跃迁是否允许","不同能级之间的选择定则",
    "计算基态氢原子的电离能","请给我画氢原子的波函数","氢原子光谱与电子自旋有什么关系？",
    "莱曼和巴尔末两种光谱对比","氢原子的Hβ由n=3到n=2，对吗？","氢原子在塞曼效应下的谱线是什么",
    "日食和月食的区别","太阳光为什么会变红","氧原子能级跃迁","元素周期表有多少元素","氢气燃烧发光","氢原子跃迁最低频率","氢原子发射光谱，不要图",
    "莱曼兄弟公司为何倒闭","莱曼是谁","谁是巴尔末系的发现者？"
  ])assert.equal(hydrogenLesson(q),null,q);
});
