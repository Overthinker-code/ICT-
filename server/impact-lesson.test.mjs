import test from "node:test";
import assert from "node:assert/strict";
import { impactLesson } from "./impact-lesson.mjs";
import { evaluate } from "../physics-mcp/service.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { diagramCandidate } from "./concept-lab.mjs";

test("质量不同时核对反弹方向、相对速度和碰后的动能",()=>{
  for(const [ma,mb] of [[2,1],[1,3],[.5,4],[6,2.5]]){
    const q="在光滑水平轨道上，"+ma+" kg 的 A 以 6 m/s 向右与静止的 "+mb+" kg 小球 B 发生完全弹性正碰。画出速度方向。";
    const plan=impactLesson(q);
    const [sample]=evaluate({...plan.args,time:1.2}).samples;
    assert.ok(Math.abs(sample.v1-6*(ma-mb)/(ma+mb))<1e-7);
    assert.ok(Math.abs(sample.v2-sample.v1-6)<1e-7);
    assert.ok(Math.abs(sample.v1**2*ma+sample.v2**2*mb-36*ma)<1e-7);
    assert.equal(plan.body.includes("向左反弹"),ma<mb);
    assert.equal(impactLesson(q.replace(mb+" kg 小球","小球")),null);
  }
});

test("等质量正碰按条件出速度和运动图，不交给通用对照表",()=>{
  const question="在光滑水平面上两个质量相等的小车 A、B，A 以 4 m/s 撞向静止的 B，正碰完全弹性，画一下碰前碰后速度怎么交换的。";
  assert.equal(diagramCandidate(question,presentationMode(question)),false);
  for(const [mode,speeds] of [["完全弹性",[0,4]],["完全非弹性",[2,2]]]){
    const {args}=impactLesson(question.replace("完全弹性",mode));
    const result=evaluate({...args,time:1.1});
    assert.equal(result.status,"ok");
    assert.deepEqual([result.measurements.v1,result.measurements.v2],[4,0]);
    const [after]=result.samples;
    assert.deepEqual([after.t,after.v1,after.v2],[1.1,...speeds]);
    assert.deepEqual(lessonTargets(result.scene,result.events).map(t=>t.detail.time),[0,1,2]);
  }
  for(const term of ["","非弹性","不完全弹性","完全弹性，求接触时间","完全弹性，求冲量"])
    assert.equal(impactLesson(question.replace("完全弹性",term)),null,term);
});
