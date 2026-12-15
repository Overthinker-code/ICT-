import test from "node:test";
import assert from "node:assert/strict";
import { eclipseReading, lunarContactNode, lunarInclination } from "../labs/eclipses.mjs";
import { eclipsesLesson } from "./eclipses.mjs";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";

test("common eclipse questions reach the correct alignment or a genuine near miss",()=>{
  for(const [question,phase,event] of [
    ["为什么不是每个月满月时都会有月食？我想看轨道夹角的影响","满月",null],
    ["教我分辨日食和月食，能把三个天体真的摆出来转一下吗？","新月","日食"],
    ["新月的时候为什么不一定会有日食？","新月",null],
    ["初2，做个月偏食的模型","满月","月偏食"],
    ["半影月食与月全食有什么区别？","满月","半影月食"],
    ["月全食跟月偏食都是怎么来的？","满月","月偏食"],
    ["为什么月食发生在满月而不是新月","满月","月全食"],
    ["月相与月食的区别","满月","月全食"],
    ["上弦月为什么不能出现日食？","上弦月",null],
    ["假如黄白交角变为0°，每个月都有月食吗？","满月","月全食"],
    ["If Earth, Sun and Moon align, why isn't there a lunar eclipse every month?","满月",null],
  ]){
    const lab=conceptLab(question);
    assert.equal(lab?.kind,"eclipses",question);
    const reading=eclipseReading(lab.defaults);
    assert.equal(reading.phase,phase,question);
    assert.equal(reading.event,event,question);
    const steps=conceptLesson(lab,"eclipses").steps;
    assert.deepEqual(steps[0].actions,[{kind:"plot",key:"initial"}]);
    assert.equal(steps.at(-1).actions[0].key,"flat");
  }
});

test("changing the orbital tilt retains the chosen phase and controls without swallowing pre-existing lessons",()=>{
  const lab=conceptLab("为什么不是每个满月都出现月食？");
  assert.deepEqual(lab.defaults,{elongation:180,inclination:5.145,node:90});
  const flat=conceptLab("那把轨道夹角改成0度呢？",lab);
  assert.deepEqual(flat.defaults,{elongation:180,inclination:0,node:90});
  assert.equal(eclipseReading(flat.defaults).event,"月全食");
  assert.equal(conceptLab("月相为什么会变化？").kind,"lunar");
  assert.equal(conceptLab("月球为什么总是同一面朝向地球？").kind,"moon");
  for(const q of ["月全食为什么是红色？","下次日食什么时候？","月环食和日环食的区别","日偏食和日全食有什么区别？",
    "2027年的日食在哪看？","日食如何安全观测？","日食一年能有几次","调到轨道倾角16°再看月食","月球轨道倾角-5度，月食会怎样？",
    "看日食时要戴哪些眼镜","每日食谱","只用文字解释日食。不用图。","给日食写一首诗","月相盈亏","月球同步自转","日出为什么晚了？",
    "日食月食同时发生吗？","月食对潮汐的影响","月球什么时候经过远地点"]){
    assert.equal(eclipsesLesson(q),null,q);
  }
});

test("mean-distance finite-Sun projection distinguishes shadow contact from phase",()=>{
  const opposition=eclipseReading({elongation:180});
  assert.ok(opposition.umbra>4500 && opposition.umbra<4700);
  assert.ok(opposition.penumbra>8100 && opposition.penumbra<8300);
  assert.ok(opposition.offset<1e-6);
  for(const [angle,event] of [[0,"日食"],[1.2,"日食"],[2,null],[90,null],[178,null],[179,"半影月食"],[179.3,"月偏食"],[180,"月全食"],[270,null],[358,null],[360,"日食"]]){
    assert.equal(eclipseReading({elongation:angle}).event,event);
    assert.equal(eclipseReading({elongation:360-angle}).event,event);
  }
  for(const [boundary,event] of [["umbra","月偏食"],["penumbra","半影月食"]]){
    const node=lunarContactNode(lunarInclination,boundary);
    const read=eclipseReading({elongation:180,node});
    assert.equal(read.event,event);
    assert.ok(Math.abs(read.offset-read[boundary])<2);
    assert.equal(lunarContactNode(0,boundary),null);
  }
  for(let node=0;node<360;node+=5){
    const full=eclipseReading({elongation:180,node});
    const fresh=eclipseReading({elongation:0,node});
    assert.ok(Math.abs(full.latitude+fresh.latitude)<1e-6);
    assert.ok(Math.abs(full.illuminated+fresh.illuminated-100)<1e-6);
    assert.equal(eclipseReading({elongation:0,node,inclination:0}).event,"日食");
    assert.equal(eclipseReading({elongation:180,node,inclination:0}).event,"月全食");
    for(let angle=5;angle<360;angle+=5){
      if(angle===180)continue;
      assert.equal(eclipseReading({elongation:angle,node}).event,null);
    }
  }
});

test("未提月食但询问月圆为何没有进入地影时，先展现轨道错位", () => {
  for(const question of ["月亮圆了为啥不每月都钻进地球影子？画轨道看看。","每次满月月球都会进入地球的阴影吗？"]) {
    const lab = conceptLab(question);
    assert.equal(lab?.kind,"eclipses");
    const reading = eclipseReading(lab.defaults);
    assert.equal(reading.phase,"满月");
    assert.equal(reading.event,null);
    assert.match(lab.opening,/轨道面/);
  }
  assert.equal(conceptLab("月亮每月的圆缺是地球的影子挡住了吗？")?.kind,"lunar");
});
