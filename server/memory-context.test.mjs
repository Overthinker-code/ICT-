import test from "node:test";
import assert from "node:assert/strict";
import { selectMemories, activityTopic } from "./memory.mjs";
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
