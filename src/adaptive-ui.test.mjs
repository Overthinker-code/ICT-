import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Render the real component with the same React instance as the test runner.
// No file is generated, and the lazy Markdown renderer can stay unloaded.
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("./LearningPath.jsx", import.meta.url))],
  platform: "node", format: "cjs", bundle: true, write: false,
  packages: "external", loader: { ".css": "empty" },
});
const compiled = { exports: {} };
new Function("module", "require", outputFiles[0].text)(compiled, createRequire(import.meta.url));
const { Schedule, default: LearningPath } = compiled.exports;
const defaults = {
  minutes: 15, remaining: 15, used: 0, items: [], backlog: [], skills: [], changes: [],
  goal: "", targetDate: "", daysLeft: null, canUndo: false,
};
const html = overrides => renderToStaticMarkup(createElement(Schedule, { actions: { source() {} }, plan: { ...defaults, ...overrides } }));
const experiment = {
  id: "trial-a", source: "experiment", locked: true, topic: "双缝干涉",
  title: "换条件再验证", reason: "已到复习时间", minutes: 3,
};

test("学习安排区区分实验回放与练习入口，提供固定、撤销和诊断依据", () => {
  const result = html({
    items: [experiment, { id: "b", topic: "定积分", minutes: 2, source: "exercise", unfinished: { id: "variant" } }],
    skills: [{ id: "a", name: "干涉与路径", status: "待确认", prerequisites: ["振幅与光强"], verified: 0, tried: 0, independent: 0, wrong: 0 }],
    remaining: 10, used: 5, changes: ["已调整学习顺序"], canUndo: true,
  });
  assert.match(result, /已安排 5 \/ 15 分钟/);
  assert.match(result, /回到实验/);
  assert.match(result, /取消固定 · 双缝干涉/);
  assert.match(result, /继续作答/);
  assert.match(result, /查看原题与错因/);
  assert.doesNotMatch(result, /排版中/);
  assert.match(result, /明天再提醒/);
  assert.match(result, /撤销调整/);
  assert.match(result, /相关基础 · 振幅与光强/);
  assert.match(result, /已核对 0 次 · 答错 0 次/);
});

test("无任务、预算不足、关闭自动记忆时分别给出正确状态", () => {
  assert.match(html({}), /暂时没有到期任务/);
  assert.match(html({ minutes: 1, remaining: 1, backlog: [experiment] }), /时间不足以安排/);
  assert.equal(renderToStaticMarkup(createElement(LearningPath, { state: { user: { auto: false }, today: [experiment] } })), "");
});
