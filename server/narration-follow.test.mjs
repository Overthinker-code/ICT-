import assert from "node:assert/strict";
import test from "node:test";
import { bandedTrackGuide, springRampGuide } from "./canvas-lesson.mjs";
import { eventCueTime, lessonTargets, narrationAnchors } from "../shared/canvas-lesson.mjs";
import { applySpringGraphReview, springGraphReview } from "../physics-mcp/spring-ramp-source.mjs";
import { evaluate } from "../physics-mcp/service.mjs";
import { bandedTrackType, solveBandedTrack } from "../physics-mcp/banded-track.mjs";

const banded = { massP:2, massQ:4, incoming:7, outgoingP:7, gap:3, width:2.4, friction:0.5, g:10 };

test("绑定已求解的过界事件，沿正文顺序定位，忽略无对应事件的段落", () => {
  const solution = solveBandedTrack(banded);
  const guide = bandedTrackGuide(lessonTargets({type:bandedTrackType}, solution.events));
  const blocks = ["从题意列出已知条件", "P 与 Q 正碰的时间极短", "无绑定的公式",
    "P 离开第 1 条防滑带时速率为 5 m/s", "P 离开第 2 条防滑带时速率为 1 m/s", "P 停止时距起点 10.9 m"];
  assert.deepEqual(narrationAnchors(guide, blocks), [
    {index:0,block:1},{index:1,block:3},{index:2,block:4},{index:3,block:5},
  ]);
  assert.equal(eventCueTime(solution.events,guide[2].actions[0]),1.8);
  assert.equal(eventCueTime(solveBandedTrack({...banded,friction:.8}).events,guide[2].actions[0]),null);
});

test("周期防滑带的解和画布用相同轨迹，调摩擦后重新计算过界与停止", () => {
  const solution = solveBandedTrack(banded);
  assert.deepEqual(solution.readings, {collisionLoss:24.5,stopTimeP:5,stopPositionP:10.9,outgoingQ:3.5});
  assert.deepEqual(solution.at(1.8).v,[1,0]);
  const altered = solveBandedTrack({...banded,friction:.55});
  assert.ok(altered.readings.stopTimeP<solution.readings.stopTimeP);
  assert.equal(altered.events.filter(event=>/^P 离开/.test(event.label)).length,1);
  const result = evaluate({type:bandedTrackType,parameters:banded,output:"canvas"});
  assert.match(result.html,/function solveBandedTrack/);
  assert.match(result.explanation,/24\.5 J/);
  assert.match(result.explanation,/5 s/);
});

test("读图数字冲突只修正待复核速度，保留题给时间、位移与坡角", () => {
  const parameters = {incoming:2,common:1,peakTime:1,travelA:.36,slopeSin:.6,symbolic:1,peakRatio:1};
  const args = {type:"spring_ramp_return",parameters,output:"canvas",source:{uncertainties:["B 入射速度读数模糊"]}};
  const fields = springGraphReview(parameters,"需要核对入射速度、共速速度和斜面倾角。该过程要求第一次分离后两物块仍向右。");
  assert.deepEqual(fields,["incoming","common"]);
  assert.deepEqual(springGraphReview(parameters,"请核对原图：第一次交点横坐标看不清。"),["peakTime"]);
  assert.deepEqual(springGraphReview(parameters,"请核对原图：斜面倾角与入射速度同时看不清。"),[]);
  const corrected = applySpringGraphReview(args,fields,{incoming:1.2,common:1,peakTime:2,slopeSin:.8,travelA:.99});
  assert.deepEqual(corrected.graphReadings,{incoming:1.2,common:1});
  assert.deepEqual(corrected.parameters,{...parameters,incoming:1.2});
  assert.deepEqual(corrected.source.uncertainties,[]);
  assert.ok(evaluate(corrected).html);
  assert.equal(applySpringGraphReview(args,fields,{incoming:"1.2"}),undefined);
});

test("弹簧正文结论和本轮高亮的时间顺序独立于右侧按钮", () => {
  const records = ["第一次最大压缩","A 第一次到达最高点","A 返回水平面","第二次接触","A 第二次到达最高点"];
  const guide = springRampGuide(lessonTargets({type:"spring_ramp_return"}, records.map((label,t)=>({label,t}))));
  const blocks = ["第一次最大压缩是本题所求的其中一问", "第一次压缩和分离", "A 第一次到达最高点时速度为零",
    "设 A 第一次上坡速率", "第二次接触时 A 向左", "比较 A 第二次到达最高点时的高度"];
  assert.deepEqual(narrationAnchors(guide, blocks).map(({block})=>block),[1,2,3,4,5]);
});


test("显式步骤绑定跨同义改写保留，摘要提及事件不抢占锚点", () => {
  const events = ["第一次最大压缩","A 第一次到达最高点","A 返回水平面","第二次接触","A 第二次到达最高点"];
  const guide = springRampGuide(lessonTargets({type:"spring_ramp_return"},events.map((label,t)=>({label,t}))));
  const rewritten = [
    "这一题会讨论第二次接触。",
    "第一次碰撞把弹簧挤到最短。",
    "A 首次抵达斜坡顶时静止。",
    "A 滑下坡并返回平轨。",
    "A 和迎面来的 B 再次相碰。",
    "比较 A 两次上冲的高度。",
  ];
  assert.deepEqual(narrationAnchors(guide, rewritten, [undefined, ...guide.map(step=>step.bindings[0])]),
    guide.map((_, index)=>({index,block:index+1})));
  assert.deepEqual(narrationAnchors(guide, rewritten), []);
  assert.deepEqual(narrationAnchors(guide, [rewritten[0],"第二次接触时 A 向左"]), [{index:3,block:1}]);
});

test("验证过的物理解答携带与步骤 ID 一致的段落标记", () => {
  const result = evaluate({type:bandedTrackType,parameters:banded,output:"canvas"});
  const guide = bandedTrackGuide(lessonTargets({type:bandedTrackType},result.events));
  for (const step of guide) assert.ok(result.explanation.includes("#canvas-"+step.bindings[0]));
});

test("模型将看图链接和标题一起加粗时仍然联动画布，正文和代码示例不绑定", async () => {
  const [{ default: Markdown }, {createElement}, {renderToStaticMarkup}, {bindCanvasCues,prepareMarkdown}]=await Promise.all([
    import("react-markdown"),import("react"),import("react-dom/server"),import("../src/markdown.js"),
  ]);
  const html=text=>renderToStaticMarkup(createElement(Markdown,{remarkPlugins:[bindCanvasCues]},prepareMarkdown(text)));
  const cue="[看图](#canvas-f6d-v1)";
  for(const str of [cue+" **转动检偏器**","**"+cue+" 转动检偏器**","## **"+cue+" 转动检偏器**","**"+cue+"** 转动检偏器"]){
    const out=html(str);
    assert.match(out,/data-narration-key="f6d-v1"/);
    assert.match(out,/转动检偏器/);assert.doesNotMatch(out,/<a /);
  }
  for(const str of ["正文中的 "+cue,"**示例 "+cue+"**","[另一页](#canvas-f6d-v1)","[看图](https://example.org)","\x60"+cue+"\x60"])
    assert.doesNotMatch(html(str),/data-narration-key/);
});
