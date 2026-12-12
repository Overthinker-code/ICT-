import test from "node:test";
import assert from "node:assert/strict";
import {conceptLab} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";
import {soundReading,particle} from "../labs/sound.mjs";

test("Air, ear, microphone and loudspeaker route by the transformation a learner asks to see",()=>{
  const cases=[
    ["声音钻进耳朵以后，是怎么让我们听见的？请按声波、鼓膜、听小骨、内耳依次演示。","ear","air membrane bones cochlea"],
    ["动圈麦克风如何把声音变成电信号？","mic","air membrane coil spacing"],
    ["扬声器是怎么发声的？","speaker","coil source air spacing"],
    ["画一下空气中的声波，声速340 m/s，频率850Hz。","air","source air spacing"]
  ];
  for(const [q,mode,order] of cases){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"sound");
    assert.equal(lab.input.mode,mode);
    assert.equal(lab.steps.map(([key])=>key).join(" "),order);
    assert.equal(lab.input.stages.map(s=>s.key).join(" "),order);
    assert.equal(deriveObservation(lab,{}).wavelength,mode==="air"?.4:.68);
    const revised=conceptLab("把频率调到400 Hz。",lab);
    assert.equal(revised.input.mode,mode);
    assert.equal(deriveObservation(revised,{}).wavelength,.85);
  }
});
test("Do not turn pressure, hearing disorders, alternative transducers or numeric tasks into a generic ear",()=>{
  for(const q of ["飞机升空耳朵为什么闷，吞咽能缓解吗？","敲鼓时鼓膜上的米粒为什么跳？","为什么会耳鸣？",
    "动圈麦克风与电容麦克风比较","扬声器在真空中为什么听不到声音？","为什么声波在空气中传播，声速为440 m/s？",
    "只用文字讲讲听小骨","5000Hz的声波如何在空气中传播？","空气中的声波发生干涉，怎样画？"])
    assert.notEqual(conceptLab(q)?.kind,"sound",q);
});
test("Sound particles return each period without travelling or overtaking, while density travels a wavelength",()=>{
  for(const frequency of [200,503,1000])for(const soundSpeed of [300,340,380]){
    const s={frequency,soundSpeed,drive:100,phase:0};
    const {wavelength,period}=soundReading(s);
    assert.ok(Math.abs(wavelength/(period/1000)-soundSpeed)<1e-9);
    for(let i=0;i<=100;i++){
      const p={...s,phase:i};
      const u=.317;
      assert.ok(particle(u+.001,p)>particle(u,p));
      assert.ok(Math.abs(particle(u,p)-particle(u,{...p,phase:i+100}))<1e-10);
      const dx=wavelength*i/100;
      assert.ok(Math.abs(particle(u+dx,p)-particle(u,s)-dx)<1e-10);
    }
  }
});
