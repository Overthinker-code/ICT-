import test from "node:test";
import assert from "node:assert/strict";
import { fluxLesson } from "./flux.mjs";
import { fluxReading } from "../labs/flux.mjs";
import { conceptLab, buildConceptArtifact, conceptLesson, readConceptScene } from "./concept-lab.mjs";

const examples={
  magnet:"拿一块磁铁靠近线圈再抽走，电流表指针怎么变？给我搭一个可以拖动的装置。",
  generator:"自行车上的小发电机怎么把转动变成交流电？我想看到线圈与电流表联动。"
};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" != "+y);

test("磁铁与交流发电使用不同装置、读数和讲解动作",()=>{
  for(const [mode,q] of Object.entries(examples)){
    const lesson=conceptLab(q);
    assert.equal(lesson.kind,"flux");
    assert.equal(lesson.input.mode,mode);
    const artifact=buildConceptArtifact(lesson);
    const scene=readConceptScene(artifact.html);
    assert.deepEqual(scene.defaults,lesson.defaults);
    assert.deepEqual(artifact.measurementKeys,["flux","current","velocity"]);
    const keys=mode==="magnet"?["approach","hold","withdraw","reverse"]:["field","quarter","cycle","speed"];
    assert.deepEqual(conceptLesson(lesson,"canvas").steps.map(step=>step.actions[0].key),keys);
  }
});

test("相同位置反向、停住、调换磁极和加速",()=>{
  const at=(velocity,polarity=1)=>fluxReading("magnet",{position:1,polarity},velocity);
  near(at(0).flux,Math.SQRT1_2/2);
  assert.equal(at(0).current,0);
  assert.ok(at(-1).current<0);
  near(at(-1).current,-at(1).current);
  near(at(1,-1).current,at(-1).current);
  near(at(2).current,2*at(1).current);
});

test("发电机半圈换向，法线沿磁场时无电流，停在侧面也无电流",()=>{
  for(const polarity of [-1,1]){
    const at=(angle,v=1)=>fluxReading("generator",{angle,polarity},v);
    assert.equal(at(0).current,0);assert.equal(at(180).current,0);
    assert.equal(at(90).current,polarity);assert.equal(at(270).current,-polarity);
    assert.equal(at(90).flux,0);assert.equal(at(90,0).current,0);
    assert.equal(at(90,2).current,2*polarity);
    near(at(90).current,at(270,-1).current);
  }
});

test("磁铁及旋转线圈的电流均符合磁通对演示时间的负导数",()=>{
  const h=1e-6;
  for(const mode of ["magnet","generator"])for(const polarity of [-1,1])for(const velocity of [-1.7,0,.3,1.9]){
    for(let n=0;n<29;n++){
      const point=dt=>fluxReading(mode,{polarity,position:.6+n*.11+velocity*dt,angle:n*12+velocity*dt*180/Math.PI},velocity);
      near(point(0).current,(point(-h).flux-point(h).flux)/(2*h));
    }
  }
});

test("同装置追问沿用磁极和速度，量化题与非对应装置退回",()=>{
  const s=fluxLesson("把磁铁 S 极朝向线圈并拉远，指针怎么动？");
  assert.equal(s.defaults.polarity,-1);
  const faster=fluxLesson("那速度翻倍呢？",s);
  assert.equal(faster.defaults.rate,2);
  assert.equal(faster.defaults.polarity,-1);
  assert.equal(fluxLesson("再把磁极调头",faster).defaults.polarity,1);
  assert.equal(fluxLesson("那转速减半呢？",fluxLesson(examples.generator)).defaults.rate,.5);
  for(const q of ["那把速度提高三倍呢","只用文字讲线圈靠近磁铁时的指针","磁铁自由落下穿过线圈",
    "让磁铁快速靠近断开的线圈","导轨上悬挂线框","感应电动机怎么转动？",
    "自行车发电机怎么接线整流","求转动线圈电动势的有效值","绕100匝的线圈靠近磁铁","电磁铁靠近线圈时怎样",
    "那如果汽车速度加倍会怎样","用电容器接发电机测电压","磁铁靠近线圈只讲一句话"]){
    assert.equal(fluxLesson(q,s),null,q);
  }
});
