import test from "node:test";
import assert from "node:assert/strict";
import { inclineLesson } from "./incline-lesson.mjs";
import { evaluate } from "../physics-mcp/service.mjs";

test("illustrative slope is labelled and uses three linked paragraphs",()=>{
  const plan=inclineLesson("斜面上的物块会一直静止吗？让我拖动斜面角度，观察支持力、摩擦力和滑动过程。");
  assert.equal(plan.body.split("\n\n").length,3);
  assert.equal(plan.linkedPlot,true);assert.match(plan.body,/示例.*20°/);
  assert.match(plan.body,/24\.228°/);
  const response=evaluate(plan.args);assert.equal(response.status,"ok");
  assert.match(response.html,/data-incline/);
  assert.equal(response.measurements.acceleration,0);
});

test("preserves horizontal force, different coefficients and initial velocity",()=>{
  const q="质量2kg木块在30°斜面上，受到水平向右的10N推力，静摩擦因数0.4，动摩擦因数0.2，g=10m/s²。求支持力。";
  const plan=inclineLesson(q);
  const result=evaluate(plan.args);assert.equal(result.status,"ok");
  assert.equal(plan.args.parameters.horizontal,1);
  assert.ok(Math.abs(result.measurements.normal-10*Math.sqrt(3)-5)<1e-10);
  assert.equal(inclineLesson(q.replace("水平向右","沿斜面向上")).args.parameters.horizontal,0);
  const uphill=inclineLesson("1kg木块以5m/s的速度冲上30°斜面，μs=0.3，μk=0.2，g=10m/s²，求加速度和运动过程");
  assert.equal(uphill.args.parameters.velocity,5);assert.match(uphill.body,/反向运动/);
});

test("falls back for ambiguous, coupled, text-only, and underdetermined questions",()=>{
  for(const q of [
    "只用文字解释斜面受力","斜面受力情况，不要生成画布，简单说说","请勿画图，斜面受力分析",
    "木块在斜面上碰撞弹簧后，摩擦力怎么变化","带弹簧和滑轮的斜面受力","两个木块沿粗糙斜面向下滑动",
    "传送带上的物块，静摩擦会改变方向吗","斜面上的滑块没有任何数据，能判断下滑吗",
    "质量2kg物块在30度斜面上，求加速度","1kg物块放在30°斜面上，动摩擦因数0.2，能否静止",
    "1kg物块在30°斜面受5N外力，μs=0.4，μk=0.2，求加速度","斜面有多长，滑到坡底需要几秒"
  ])assert.equal(inclineLesson(q),null,q);
});

test("informal wording does not introduce a force on an unforced block",()=>{
  assert.equal(inclineLesson("木块静止在粗糙水平面上静摩擦力是零吗？").args.parameters.force,0);
  const sliding=inclineLesson("木块在粗糙水平面上向右运动，逐渐停止，摩擦力怎样变化？");
  assert.equal(sliding.args.parameters.force,0);
  assert.ok(sliding.args.parameters.velocity>0);
  assert.ok(inclineLesson("质量为0.5kg的物块沿着30°斜面下滑，动摩擦因数为0.2，取g=10m/s²，画图说明加速度是多少？").args.parameters.velocity<0);
  const support=inclineLesson("在30°斜面上，一个质量为2kg的木块，受到一个水平向右10N的推力，求支持力");
  assert.match(support.body,/摩擦因数只作演示/);
});
