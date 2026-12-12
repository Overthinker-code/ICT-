import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import {projectionReadings} from "../labs/projection.mjs";
import {projectionLesson} from "./projection.mjs";

const street="路灯下的人向前走，影子为什么有时候越来越长？我能自己拖动人和灯来验证吗？";
const hole="蜡烛通过小孔成像为什么是倒立的？让我拖动光屏，看看像怎么变。";
test("两种光路按原问落到同一个点投影原理，讲解公式可排版",()=>{
 for(const [q,mode] of [[street,"shadow"],[hole,"pinhole"]]){
  const scene=projectionLesson(q);assert.equal(scene.kind,"projection");assert.equal(scene.input.mode,mode);
  assert.deepEqual(scene.steps.map(s=>s[0]),["rays","triangles","measure"]);
  for(const step of scene.steps)for(const m of step[2].matchAll(/\$([^$]+)\$/g))katex.renderToString(m[1]);
 }
});
test("左右站位、灯下、等高和低灯时的有向位置与有限影长",()=>{
 for(const [H,h,d,length,tip] of [[6,2,4,2,6],[6,2,-4,2,-6],[4,2,0,0,0],[2,2,4,null,null],[2,3,-4,null,null],[1,2,0,null,null]]){
   const m=projectionReadings("shadow",{lampHeight:H,personHeight:h,distance:d});
   assert.equal(m.shadowLength,length);assert.equal(m.tip,tip);
 }
 assert.throws(()=>projectionReadings("shadow",{lampHeight:0,personHeight:1,distance:3}));
 const near=projectionReadings("shadow",{lampHeight:1.800001,personHeight:1.8,distance:2});
 assert.ok(near.tip>3000000);
});
test("移动屏幕或烛体，倒像等大、放大、缩小均满足相似关系",()=>{
 for(const [u,v,h,magnification,size] of [[5,5,2,1,2],[12,30,3,2.5,7.5],[60,15,8,.25,2]]){
  const result=projectionReadings("pinhole",{objectDistance:u,screenDistance:v,objectHeight:h});
  assert.equal(result.magnification,magnification);assert.equal(result.imageHeight,size);
  assert.equal(result.signedScale,-magnification);assert.equal(h/u,size/v);
 }
 assert.throws(()=>projectionReadings("pinhole",{objectDistance:0,screenDistance:2,objectHeight:1}));
});
test("保留学生的物理单位、条件与追问，只承接支持的光路",()=>{
 const shadow=projectionLesson("路灯高6米，身高150厘米，人距灯4米，影长多少？");
 assert.deepEqual(shadow.defaults,{lampHeight:6,personHeight:1.5,distance:4,stage:0});
 assert.equal(projectionLesson("路灯高六米，身高一米，人距灯两米，影子多长？").defaults.lampHeight,6);
 assert.equal(projectionLesson("把灯高改为 210 cm",shadow).defaults.lampHeight,2.1);
 const pinhole=projectionLesson("画小孔成像。物距 0.2 m，屏到小孔 300 mm，蜡烛高 5 cm。");
 assert.deepEqual(pinhole.defaults,{objectDistance:20,screenDistance:30,objectHeight:5,stage:0});
 assert.deepEqual(projectionLesson("把物距改成50厘米",pinhole).defaults,{...pinhole.defaults,objectDistance:50});
 for(const q of ["两盏路灯的影子如何叠加？","路灯下斜坡上的影长怎么算？","小孔成像为什么会衍射？","路灯高一米半，为什么我的影子变长？","小孔成像：物距0厘米，屏距13厘米","路灯下人走了2秒，影子走多快？","只用文字讲小孔成像","把积分下限改为2米","小孔成像，已知影高6cm求物距。"])assert.equal(projectionLesson(q,shadow),null,q);
});
