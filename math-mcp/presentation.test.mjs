import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { evaluateMath } from "./service.mjs";
import { sectionLesson } from "../server/section-lesson.mjs";
import { mathText, sourceHTML, solidStepMarkup } from "./math-markup.mjs";

const catalog=JSON.parse(readFileSync(new URL("./local-registry.json",import.meta.url)))[0];

test("两道真实棱锥题的关键公式输出分式与下标 MathML",()=>{
  const sphere=solidStepMarkup("right_pyramid_sphere")[1], angle=solidStepMarkup("pyramid_dihedral")[2];
  assert.match(sphere,/<msub>/);assert.match(sphere,/<mfrac>/);assert.match(angle,/<mfrac>/);
  for(const html of [sphere,angle])assert.doesNotMatch(html,/O_z|\\frac|<annotation>/);
  assert.match(evaluateMath({...catalog.samples[0].arguments,output:"canvas"}).html,/stepsHTML/);
});

test("原题文字及 OCR 公式在离线画布中安全排版",()=>{
  const text=String.raw`见 \(x_1\) 和 $$\frac{\sqrt{3}}{2}$$，数值 $5。`;
  const html=sourceHTML({reference:"<img src=x>",page:3,originalText:text});
  assert.match(html,/&lt;img src=x&gt;/);assert.match(html,/第 3 页/);
  assert.match(html,/<msub>/);assert.match(html,/<msqrt>/);assert.match(html,/<mfrac>/);
  assert.match(mathText("求长度 AD=\\\\frac{3\\\\sqrt{2}}{4}，并验证"), /<mfrac>/);
  assert.match(html,/数值 \$5。/);assert.doesNotMatch(html,/<img|<annotation/);
  assert.match(mathText(String.raw`$\invalid{<img>}$`), /&lt;img&gt;/);
  assert.doesNotMatch(mathText(String.raw`$\href{javascript:noop}{text}$`), /<a\b/i);
});

test("在反向、等端点和带符号区间上计算当前题设的积分",()=>{
  for(const [a,b] of [[-2,2],[-3,3],[1.21,-.37],[.875,.875],[2,-2],[-1.24,.44]]){
    const out=evaluateMath({type:"calculus",inputs:{expression:"x^2-1",domain:[-3.6,3.6],mode:"integral"},parameters:{a,b}});
    assert.equal(out.status,"ok");
    const exact=x=>x**3/3-x;
    assert.ok(Math.abs(out.measurements.integral-(exact(b)-exact(a)))<1e-8);
  }
});

test("正方体三棱中点截面在直接 MCP 结果中带齐真实的三个操作阶段",()=>{
  const q="一个边长为 3 的正方体 ABCD-A₁B₁C₁D₁，E、F、G 分别是 AB、BC、BB₁ 的中点。画出平面 EFG 的截面，求截面面积。想转动观察。";
  const scene=evaluateMath({...sectionLesson(q).args,question:q});
  assert.deepEqual(scene.lessonTargets.map(s=>s.action.key),["section","vertices","area"]);
  assert.ok(Math.abs(scene.measurements.sectionArea-9*Math.sqrt(3)/8)<1e-8);
});
