import { compareReadings } from "../shared/lab-comparison.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { eventCueTime, lessonTargets, plainLessonTitle } from "../shared/canvas-lesson.mjs";
import { canvasGuideFromTargets, validateLesson } from "./canvas-lesson.mjs";
import { prepareMarkdown, streamingTail } from "../src/markdown.js";

test("模型只能绑定当前画布存在的线、面、读数和事件", () => {
  const catalog = lessonTargets({
    type: "spatial_construction",
    inputs: { edges: [["D", "E"]], faces: [["A", "B", "C"]], measures: [
      { key: "distance", label: "B 到 DEF 的距离", kind: "pointPlaneDistance", points: ["B","D","E","F"] },
    ] },
  });
  const steps = validateLesson(JSON.stringify({ steps: [
    { title: "证明线面平行", text: "同时看图中线和面。", targets: ["v1", "v2", "别的画布"] },
    { title: "找垂足", text: "点到面的距离。", targets: ["v3"] },
    { title: "跳转网址", text: "无效步骤。", targets: ["https://invalid"] },
  ] }), catalog);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].actions, [{ kind: "edge", index: 0 }, { kind: "face", index: 0 }]);
  assert.deepEqual(steps[1].actions, [{ kind: "measure", key: "distance" }]);
});

test("重复碰撞的序号与调参后的事件时刻一致", () => {
  const original = [{label:"碰撞",t:0}, {label:"到挡板",t:3}, {label:"碰撞",t:8}];
  const catalog=lessonTargets({type:"mechanics_track"},original);
  const action=catalog[2].action;
  assert.equal(eventCueTime(original,action),8);
  assert.equal(eventCueTime([{label:"碰撞",t:0}, {label:"碰撞",t:5}],action),5);
  assert.equal(eventCueTime([{label:"碰撞",t:2}],action),null);
  assert.equal(eventCueTime([{label:"碰撞",t:0}],catalog[0].action),0);
  const arc = lessonTargets({type:"spring_vertical_track"},[{label:"支持力为零，脱轨",t:2},{label:"脱轨后到达最高处",t:3}]);
  const plan = validateLesson(JSON.stringify({ steps: [
    {title:"临界到顶",text:"物体到达轨道最高处。",targets:["v1"]},
    {title:"脱轨后的最高处",text:"观察竖直速度降至零。",targets:["v2"]},
  ] }),arc);
  assert.deepEqual(plan.map(step=>step.title),["脱轨后的最高处"]);
});

test("讲解超时后的导览仅使用真实读数或事件，并保留终点", () => {
  const timeline = [{ label:"入场", t:0 }, ...Array.from({length:8}, (_, i) => ({ label:"碰壁",t:i+1 })),
    {label:"离开装置",t:9}];
  const fallback = canvasGuideFromTargets(lessonTargets({type:"magnetic_channel"},timeline));
  assert.equal(fallback.at(-1).title,"离开装置");
  assert.deepEqual(fallback.map(step => eventCueTime(timeline,step.actions[0])),[0,1,2,9]);
  const geometry = canvasGuideFromTargets(lessonTargets({type:"spatial_construction",inputs:{measures:[
    {key:"distance",label:"垂距",kind:"pointPlaneDistance",points:["B","D","E","F"]},
  ]}}));
  assert.match(geometry[0].text,/垂足/);
  assert.deepEqual(geometry[0].actions,[{kind:"measure",key:"distance"}]);
});

test("学习答案中的裸 Markdown 围栏、LaTeX 公式块和表格绝对值正常排版", () => {
  assert.equal(plainLessonTitle("证明 $A_1B_1\\parallel m$"), "证明 A₁B₁∥ m");
  const fence = "`".repeat(3);
  assert.equal(prepareMarkdown(fence+"\n### 第一问\n证明平行。\n"+fence), "### 第一问\n证明平行。\n");
  const code=fence+"\nconst x = 1\n"+fence;
  assert.equal(prepareMarkdown(code),code);
  const math=fence+"latex\n\\frac{a}{b}\n"+fence;
  assert.match(prepareMarkdown(math),/\$\$\n\\frac/);
  assert.equal(prepareMarkdown(math,false,true),math);
  assert.match(prepareMarkdown("| 读数 | $|u|$ |"),/\| 读数 \| \$\\vert u\\vert \$ \|/);
  assert.deepEqual(streamingTail("读数 $x+"),["读数 ","$x+"]);
  assert.deepEqual(streamingTail("读数 $x+\n下一段"),["读数 $x+\n下一段",""]);
  assert.deepEqual(streamingTail("输出 \\[\\frac"),["输出 ","\\[\\frac"]);
  const writeup=prepareMarkdown("结果如下\n$$\n\\frac{8}{\\sqrt{65}}.$$ 下一段有 $x$");
  assert.match(writeup, /\\frac\{8\}\{\\sqrt\{65\}\}\.\n\$\$\n\n下一段有 \$x\$/);
});

test("贴行、漏写结束符和分片传输时，公式只占自己的块", () => {
  const derivation = String.raw`$$\cos\langle n_1,n_2\rangle=\frac{\sqrt3}{\sqrt{195}},\qquad
\sin=\frac{8}{\sqrt{65}}.$$`;
  const ending = String.raw`
（两种夹角的正弦相同。）
$$\boxed{\frac{8\sqrt{65}}{65}}$$
## 画布操作说明
- 拖动 $P$ 并观察 ` + "`PC`";
  const output = prepareMarkdown(derivation + ending);
  assert.match(output, /\n\$\$\n\n\n?（两种夹角的正弦相同。）/);
  assert.match(output, /## 画布操作说明\n- 拖动 \$P\$ 并观察 `PC`/);
  assert.equal((output.match(/^\$\$$/gm) ?? []).length, 4);
  const [complete, pending] = streamingTail(prepareMarkdown(derivation.slice(0, -1), true));
  assert.equal(complete.trim(), "");
  assert.match(pending, /^\$\$/);
  const missing = prepareMarkdown(derivation.slice(0,-2) + ending);
  assert.equal((missing.match(/^\$\$$/gm) ?? []).length, 4);
  assert.match(missing, /\n\$\$\n\n（两种夹角的正弦相同。）/);
  const mixed = prepareMarkdown(String.raw`\[ \frac{1}{2}

这一行是正文。
## 接着推导
$$- x + y$$`);
  assert.equal((mixed.match(/^\$\$$/gm) ?? []).length, 4);
  assert.match(mixed, /这一行是正文。\n## 接着推导/);
  const literal = "保留定界符 `$$x$$`\n\n```js\nconst marker = '$$'\n```";
  assert.equal(prepareMarkdown(literal), literal);
});

test("两组测量直接比较同单位的读数，保留缺失事件和有效的小数", () => {
  const quantities = {
    firstHeight: { label: "第一次", unit: "m" },
    secondHeight: { label: "第二次", unit: "m" },
    checkpoint: { label: "速度", unit: "m/s" },
  };
  const original = { measurements: { firstHeight: 1.2500000000000013, secondHeight: 1.2499999999999993, checkpoint: 1e-15 } };
  const adjusted = { measurements: { firstHeight: 1.3274336283185852, secondHeight: 1.4583303588514787, checkpoint: 2e-15 } };
  const [gap, ...rows] = compareReadings(original, adjusted, quantities);
  assert.equal(gap.before, 0);
  assert.equal(gap.delta.toFixed(4), "0.1309");
  assert.equal(rows.at(-1).delta, 1e-15);
  const [missing] = compareReadings(original, { measurements: { firstHeight: 1 } }, quantities);
  assert.equal(missing.after, null);
  assert.equal(missing.delta, null);
});
