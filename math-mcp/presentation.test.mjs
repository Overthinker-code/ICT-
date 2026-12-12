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

test("微积分构图先归位间隔与取样参数，再计算读数和场景版本",()=>{
  const inputs={expression:"x^2",mode:"derivative",domain:[-3,3]};
  const base={type:"calculus",inputs,parameters:{x0:1,h:.25}};
  const expected=evaluateMath(base);
  assert.equal(expected.status,"ok");
  const raw={type:"calculus",inputs:{...inputs,x0:1,h:.25}};
  const actual=evaluateMath(raw);
  assert.deepEqual(actual.scene,expected.scene);
  assert.deepEqual(actual.measurements,expected.measurements);
  assert.equal(raw.inputs.h,.25);
  assert.equal(Object.hasOwn(actual.scene.inputs,"h"),false);
  const revised=evaluateMath({scene:actual.scene,changes:{h:.125}});
  assert.equal(revised.status,"ok");
  assert.equal(revised.scene.parameters.h,.125);
  const area=evaluateMath({type:"calculus",inputs:{...inputs,mode:"integral",a:-1,b:1,sample:1,n:12}});
  assert.ok(Math.abs(area.measurements.integral-2/3)<1e-8);
  for(const extra of [{h:.5},{h:"1"},{h:Number.NaN},{h:.25,unknown:1},{n:12}])
    assert.notEqual(evaluateMath({...base,inputs:{...inputs,...extra}}).status,"ok");
});
