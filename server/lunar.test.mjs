import test from "node:test";
import assert from "node:assert/strict";
import { lunarLesson } from "./lunar.mjs";
import { lunarReading } from "../labs/lunar.mjs";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";

test("an elementary shadow misconception leads to a lunar phase demonstration",()=>{
  const question="给小学同学做个图，月亮每晚形状不一样是因为地球挡住了太阳光吗？";
  const lab=conceptLab(question);
  assert.equal(lab.kind,"lunar");
  assert.match(lab.opening,/地球的影子无关/);
  assert.match(lab.steps[3][2],/倾斜/);
  assert.match(lab.steps[3][2],/月食/);
  assert.deepEqual(conceptLesson(lab,"example").steps.map(s=>s.actions[0].key),["start","new","first","full","last"]);
  for(const [q,angle] of [
    ["新月和满月有什么不同？",0],
    ["月相是怎么变化的？",45],
    ["月球在上弦月时看起来是怎样的？",90],
    ["下弦月是什么形状？",270],
    ["画出月相进度为 123.5° 时的样子。",123.5],
    ["Why does the moon change shape?",45],
    ["上弦和下弦怎么区分？",90],
  ]) assert.equal(lunarLesson(q)?.defaults.elongation,angle,q);
});

test("a distant Sun lights one hemisphere while the apparent disc follows projected geometry",()=>{
  for(const [angle,fraction] of [[0,0],[45,14.64],[60,25],[90,50],[120,75],[135,85.36],[180,100],[225,85.36],[270,50],[315,14.64],[360,0]]){
    const {lit,visibleLight}=lunarReading(angle);
    assert.equal(lit,50);
    assert.equal(visibleLight,fraction);
    assert.equal(visibleLight,lunarReading(360-angle).visibleLight);
  }
  assert.equal(lunarReading(90).name,"上弦月");
  assert.equal(lunarReading(270).name,"下弦月");
  assert.equal(lunarReading(90).waxing,true);
  assert.equal(lunarReading(270).waxing,false);
  for(let i=0;i<180;i++)
    assert.ok(lunarReading(i).visibleLight<=lunarReading(i+1).visibleLight);
});

test("leave rotation, eclipses, live date and unrecognised numeric constraints to their own paths",()=>{
  assert.equal(conceptLab("为什么月球总是同一面朝向地球？演示同步自转。").kind,"moon");
  for(const q of [
    "月亮的背面是否也有白天？", "今晚月相怎么样？", "月相跟月食是一回事吗？",
    "画月相进度为 400° 时的样子。","新月后 5 天月相是什么样？", "南半球的月相方向？",
    "Why do we see the same side of the Moon?", "云挡住月亮会影响月相吗？",
  ]) assert.equal(lunarLesson(q),null,q);
});

test("区分弦月的近似中天时刻和需要日期地点的精确预报", () => {
  for (const [question,angle,time] of [
    ["画出上弦月时太阳地球月球的位置，何时大致过中天？",90,/18 时/],
    ["上弦月为什么只亮一半，太阳和月球在地球看差几度？几点最高？",90,/18 时/],
    ["下弦月几点最高？",270,/6 时过中天/],
  ]) {
    const lab = conceptLab(question);
    assert.equal(lab?.defaults.elongation,angle,question);
    assert.match(lab.opening,/90°/);
    assert.match(lab.opening,time);
    assert.match(lab.opening,/当地太阳时/);
  }
  for(const q of ["上弦月在北京几点过中天？","明天上弦月几点最高？","下弦月几点升起？"])
    assert.equal(lunarLesson(q),null,q);
});
