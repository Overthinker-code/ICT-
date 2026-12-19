import test from "node:test";
import assert from "node:assert/strict";
import { selectMemories, activityTopic, memorySelection, contextFor, explicitGuidance, preferredStyle } from "./memory.mjs";
const refs = (items, q, p) => selectMemories(items, q, true, p).map((m) => m.key);
test("课题偏好只覆盖同类个人设置，暂停后恢复全局规则", () => {
  const global = { key: "style", value: "公式", pinned: 1 };
  const own = { key: "style:a", value: "分步", project: "a" };
  const other = { key: "guidance:hint", value: "先给提示" };
  assert.deepEqual(refs([global, own, other], "讲讲导数", "a"), [own.key, other.key]);
  assert.deepEqual(refs([global, own], "讲讲导数", "b"), [global.key]);
  assert.deepEqual(refs([global, { ...own, paused: 1 }], "讲讲导数", "a"), [global.key]);
});
test("明确的学科要求不跨学科套用，置顶足迹也要与当前问题相关", () => {
  const list = [
    { key: "note:1", value: "讲数学时先画图", pinned: 1 },
    { key: "recent:a", topic: "光电效应", value: "光电效应", project: "p", pinned: 1 },
    { key: "note:2", value: "讲物理题先画受力图" },
  ];
  assert.deepEqual(refs(list, "推导双缝干涉的条纹间距", "p"), ["note:2"]);
  assert.deepEqual(refs(list, "帮我画出导数的几何含义", "p"), ["note:1"]);
  assert.deepEqual(refs(list, "光电效应的阈值是什么？", "p"), ["recent:a", "note:2"]);
  assert.ok(refs(list, "我上次学了什么", "p").includes("recent:a"));
  assert.equal(activityTopic("physics", "实际调用 · 双缝干涉"), "双缝干涉");
  assert.equal(activityTopic("math", ""), "数学图解");
});

test("相反的作答顺序按课题、置顶、更新先后取舍，兼容的要求不被挤掉", () => {
  const ask = { key: "note:1", value: "先让我作答，不要直接给答案。", updated: 10, revision: 2 };
  const show = { key: "note:2", value: "先给出答案，再讲关键步骤。", updated: 20, revision: 3 };
  const neutral = { key: "note:3", value: "先标出受力方向。", updated: 30 };
  const chosen = (list, project) => memorySelection(list, "请讲解这道题", true, project);
  const selection = chosen([ask, show, neutral]);
  assert.deepEqual(selection.items.map((m) => m.key), [neutral.key, show.key]);
  assert.deepEqual(selection.conflicts, [{
    preferred: show.key, preferredRevision: 3, other: ask.key, otherRevision: 2,
    name: "作答顺序", reason: "最近更新的偏好优先",
  }]);
  const pin = { ...ask, pinned: 1 };
  assert.equal(chosen([pin, show]).conflicts[0].preferred, pin.key);
  const local = { ...show, project: "p" };
  assert.equal(chosen([pin, local], "p").conflicts[0].reason, "当前课题优先");
  assert.deepEqual(chosen([pin, local], "q").conflicts, []);
  assert.deepEqual(chosen([pin, { ...show, paused: true }]).conflicts, []);
  assert.deepEqual(chosen([pin, { ...show, expires_at: 1 }]).conflicts, []);
  const context = contextFor([pin, local], "继续讲", true, "p");
  assert.deepEqual(context.map((m) => m.key), [show.key]);
  assert.ok(!JSON.stringify(context).includes(ask.value));
  assert.ok(!JSON.stringify(context).includes(ask.key));
  assert.deepEqual(memorySelection([pin, local], "继续讲", false, "p"), { items: [], conflicts: [] });
});

test("本题临时要求不能写成长久偏好，已采用的教学建议不跨知识点召回", () => {
  assert.equal(preferredStyle("本题我希望用图示"), null);
  assert.equal(explicitGuidance("请记住本题只给提示"), null);
  const adopted = { key: "guidance:study:aa", value: "先检查单位", topic: "光程差" };
  assert.deepEqual(refs([adopted], "怎样算定积分？"), []);
  assert.deepEqual(refs([adopted], "光程差受什么影响？"), [adopted.key]);
});

test("明确学科要求分别更新，只有匹配的学科才能覆盖通用顺序，子领域不串用", () => {
  const physics = explicitGuidance("以后请讲物理时先让我独立思考。");
  const math = explicitGuidance("以后请讲数学时先给出答案。");
  const optics = explicitGuidance("请记住讲光学时直接告诉我答案。");
  assert.equal(physics.key, "guidance:hint:物理");
  assert.equal(math.key, "guidance:hint:数学");
  assert.equal(optics.key, "guidance:hint:光学");
  const general = { key: "note:1", value: "直接告诉我答案。", pinned: true };
  const list = [general, physics, math, optics];
  const result = memorySelection(list, "怎样分析平抛运动？", true);
  assert.deepEqual(result.items.map((m) => m.key), [physics.key]);
  assert.equal(result.conflicts[0].reason, "当前学科的具体要求优先");
  assert.deepEqual(refs([physics, math, optics], "二次函数怎样配方？"), [math.key]);
  assert.deepEqual(refs([physics, math, optics], "双缝干涉的原理是什么？"), [optics.key]);
  assert.deepEqual(refs([physics, math, optics], "化学平衡的影响因素是什么？"), []);
  assert.equal(preferredStyle("以后请讲物理时先画图。"), null);
  assert.equal(explicitGuidance("以后请讲物理时先画图。").key, "guidance:style:物理");
  assert.equal(explicitGuidance("以后请这次先画图并给提示。"), null);
});

test("相同文本优先显示课题来源，预览不会把暂时排除的偏好显示为已使用", () => {
  const global = { key: "style", value: "图示", pinned: true };
  const local = { key: "style:c", value: "图示", project: "c" };
  assert.deepEqual(refs([global, local], "请讲本题", "c"), [local.key]);
  assert.deepEqual(refs([global, local], "请讲本题", "d"), [global.key]);
  assert.deepEqual(refs([{ ...local, paused: true }, global], "请讲本题", "c"), [global.key]);
});

test("记忆预览以术语为依据，功能词、相同数字和英文子串不关联无关的实验",()=>{
 const list=["加速车厢中的单摆","单缝衍射与双缝干涉","AI","测量 120 毫升","函数的变化"].map((topic,i)=>({key:"recent:"+i,topic,value:topic}));
 assert.deepEqual(refs(list,"怎样看出双缝实验中的干涉条纹？"),["recent:1"]);
 assert.deepEqual(refs(list,"双缝为什么是亮的？"),["recent:1"]);
 assert.deepEqual(refs(list,"Explain a train moving 120 meters"),[]);
 assert.deepEqual(refs(list,"风速的变化怎样测算？"),[]);
 assert.deepEqual(refs(list,"什么是 AI？"),["recent:2"]);
 assert.ok(refs(list,"上次学到哪了？").length);
});
