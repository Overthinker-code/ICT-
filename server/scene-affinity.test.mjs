import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneAffinity, sheetAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";
import { stageTool } from "./stage-tool.mjs";
import { editStageTool } from "./stage-revision.mjs";
import { maasTurn } from "./model.mjs";
import { narrationGuide, planningGuide } from "./scene-narration.mjs";

const roles = [
  ["levels","一条折线函数中有空心点和孤立点，怎么求方程 f(x)=k 的根的个数？"],
  ["intersections", "怎么拖动参数，让方程 x²=2x+b 从没有实根变为两个？"],
  ["projections", "占满方格的立方体堆从正面看各列最高是 3、2，从右面看 3、1，共有几块？"],
  ["field", "光滑数轴上两个静止点电荷 +3q 和 -q，x 分别 0 和 8。哪里场强为零？", "charges"],
  ["field", "无限长直导线电流垂直纸面向里，各个位置磁场方向怎么判断？", "wires"],
  ["transmission", "两只带轮半径 3 和 6，皮带不打滑，主动轮转一周，求从动轮转角。"],
  ["motion", "On the interval [1,5] plot the velocity for x(t)=sin(t) and y(t)=exp(t)"],
  ["transmission", "皮带传动中，主动和从动轮的直径是 9 和 15 厘米。传动方向怎样看？"],
  ["transmission", "右旋单头螺杆螺距 1.25mm，转半圈前进多少？"],
  ["profile", "移动物体时推力随位移分段线性变化，从 2 N 降到零，怎么演示累积功？"],
  ["flight", "水位离地 4m，开一小孔后水平喷出，想调水头观察。"],
  ["balance", "A 30L tank is filling at 3 litres per minute, with a drain at 1 litre per minute."],
  ["linkage", "四连杆各杆长 8、8、6、3，旋转过程中怎么会卡住？"],
  ["chain", "两段杆长度 8 和 6，端点任意移动，可达位置呢？"],
  ["trace", "访问序列 9,7,9,1,2，缓存用 FIFO，容量 2", "cache"],
  ["trace", "举例演示 5x5 矩阵，平均池化窗口边长为 2", "scan"],
  ["trace", "屏幕 4 行 7 列，按 0 到 27 逐列编号", "grid"],
  ["trace", "数组相邻位置可交换，2、5、1怎样变成 1、2、5？", "arrange"],
  ["trace", "从星期一开始每天循环计时，观察第 19 天", "cycle"],
  ["trace", "在 6 个位置上的 causal attention，mask 之前 logit 一样", "normalize"],
  ["trace", "连续观测三个月，读数依次为 8、21、18，逐月增量有多大？", "series"],
];
for (const [protocol, question, kind] of roles) {
  test("输入结构匹配 " + (kind || protocol) + "，不注入模型参数", () => {
    const focus = sceneAffinity(question);
    assert.equal(focus?.protocol, protocol);
    if (kind) assert.equal(focus.kind, kind);
    assert.match(stagePrompt(focus), new RegExp(protocol));
    assert.ok(!stagePrompt(focus).includes(question));
  });
}
test("文字、缺项、程序实现和明显不适用的物理条件不做专用规划", () => {
  for (const q of [
    "只要答案，容量 4 的 LRU 缓存缺页率是多少？",
    "3×3矩阵与卷积核的输入缺哪些数据？",
    "用伪代码解释四杆长度为 1 的运动",
    "4行3列编号，别画图",
    "水位下降时从高度为 1m 的孔水平流出",
    "打滑的传动带两轮直径 3 和 5，转速呢？",
    "为什么数组的第 3 行是一个序列？",
    "给出 LRU 缓存访问顺序的复杂度，容量 9",
    "3 个固定轴的合力与切向速度",
  ])
    assert.ok(!sceneAffinity(q)?.method, q);
  assert.equal(sceneAffinity("保持左边不变，改成 4 列", { editing: true }).method, "revise_scene");
  assert.equal(sceneAffinity("保持左边不变，改成 4 列")?.method, undefined);
});
test("只为本轮选择协议；错误后可重选工具；不信任同名外部函数", () => {
  const focus = { method: "compose_scene", protocol: "motion" };
  const definitions = [{ function: { name: "x", parameters: stageTool.inputSchema } }];
  const saved = structuredClone(definitions);
  assert.equal(
    focusedDefinitions(focus, definitions, new Map([["x", { ...stageTool, server: "custom" }]])),
    definitions,
  );
  const active = focusedDefinitions(focus, definitions, new Map([["x", stageTool]]));
  assert.deepEqual(Object.keys(active[0].function.parameters.properties), ["title", "unit", "motion"]);
  assert.deepEqual(saved, definitions);
  assert.equal(narrationGuide({ type: "dynamicScene" }), "");
  assert.match(
    narrationGuide({
      type: "traceScene",
      verification: { checked: true },
      stage: { source: { kind: "cache" } },
    }),
    /旧到新/,
  );
});
const packet = (tool_calls) =>
  Response.json({
    choices: [{ message: { tool_calls }, finish_reason: "tool_calls" }],
    usage: { prompt_tokens: 32, completion_tokens: 12 },
  });
const mock = (payload) => ({
  id: "call-0",
  type: "function",
  function: { name: "compose_scene", arguments: JSON.stringify({ title: "运动" }), ...payload },
});
const config = {
  query: "比较轨迹",
  memory: [],
  history: [],
  tools: [stageTool, editStageTool],
  sceneFocus: { method: "compose_scene", protocol: "motion" },
};
test("一次未执行的无效请求仅触发重新规划，完整菜单按可用函数恢复", async () => {
  let count = 0;
  const next = maasTurn(config, async (_, req) => {
    const body = JSON.parse(req.body);
    if (!count++) {
      assert.equal(body.tools.length, 1);
      assert.equal(body.messages[0].content, planningGuide);
      return packet([mock({ name: "revise_scene" })]);
    }
    assert.equal(body.tools.length, 2);
    return packet([mock()]);
  });
  const plan = await next([], { planCanvas: true });
  assert.equal(plan.finish, "invalid-tool");
  assert.equal(plan.timing.invalidPlan, "name");
  assert.equal(plan.usage.prompt_tokens, 32);
  assert.deepEqual(plan.calls, []);
  const retry = await next([], { planCanvas: true, note: "重试" });
  assert.equal(retry.calls[0].server, "visual");
  assert.equal(retry.calls[0].name, "compose_scene");
  assert.equal(count, 2);
});
test("格式损坏时整组作废，已有观察时不重复调用", async () => {
  for (const calls of [
    [mock(), mock()],
    [mock({ arguments: "{" })],
    [mock({ arguments: "null" })],
    [mock(), mock({ name: "unknown" })],
  ]) {
    const next = maasTurn(config, async () => packet(calls));
    const result = await next([], { planCanvas: true });
    assert.equal(result.finish, "invalid-tool");
    assert.equal(result.calls.length, 0);
    await assert.rejects(next([{ callId: "previous", error: true }], { planCanvas: true }), /工具/);
  }
});

test("静态场的取样不能替代动力学、电势或有限长度的磁场", () => {
  for (const q of [
    "数轴原点点电荷+3q在各处的电场方向和电势",
    "两个点电荷的电场沿连线怎样影响第3个带电粒子的加速度",
    "有限长直导线电流垂直纸面向外，磁场如何计算",
    "Calculate force on a parallel wire. Show the magnetic field of a straight wire out of the page.",
  ])
    assert.notEqual(sceneAffinity(q)?.protocol, "field", q);
});
test("单张转写仅在题意和输出方式均允许时聚焦纯计算场景", () => {
  const source={sourceType:"diagram_transcript",excerpt:"分段折线函数 f(x) 与 y=b 有几个交点？",observations:["空心端点 (1,1)，实心点 (1,3)"]};
  assert.equal(sheetAffinity("解这道题",source).protocol,"levels");
  assert.equal(sheetAffinity("不要画图",source),null);
  assert.equal(sheetAffinity("解这道题",{...source,sourceType:"text"}),null);
  assert.equal(sheetAffinity("解这道题",{...source,excerpt:"三阶 B+ 树的查询路径",observations:["查询 42"]}),null);
  assert.equal(sheetAffinity("解这道题",{...source,excerpt:"小正方体按以下三视图堆叠，最少要多少个？",observations:["主视图高度 1、2，右视图高度 2、2"]}).protocol,"projections");
});

test("区分画面里的事件提醒和只要解题提示", () => {
  const q="用滑块拖动观测点从 0 到 10，看距离的变化，越界时给提示";
  assert.equal(sceneAffinity(q)?.interactive,true);
  assert.equal(sceneAffinity(q+"。只给提示，不要直接作答"),null);
  assert.equal(sceneAffinity("只给提示，画布不用了"),null);
  assert.equal(sceneAffinity(q+"，不要画图"),null);
});
