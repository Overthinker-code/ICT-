import test from "node:test";
import assert from "node:assert/strict";
import { impactLesson } from "./impact-lesson.mjs";
import { evaluate } from "../physics-mcp/service.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { diagramCandidate } from "./concept-lab.mjs";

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
