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
  const paused = renderToStaticMarkup(createElement(LearningPath, {
    state: { user: { auto: false }, today: [experiment] }, openMemory() {}, openBook() {},
  }));
  assert.match(paused, /学习计划已暂停/);
  assert.match(paused, /管理学习记忆/);
  assert.match(paused, /打开错题本/);
  assert.doesNotMatch(paused, /双缝干涉/);
});

test("核对、分步巩固和到期提醒分别给出入口，不在摘要展示答案或请求正文", () => {
  const result = html({
    items: [
      { id: "verify", source: "exercise", topic: "运动", action: "confirm", unfinished: { id: "verify" }, minutes: 2 },
      { id: "units", source: "exercise", topic: "平抛", focus: "单位换算", repeated: 2, minutes: 2,
        practicePrompt: "不可直接展示的内部请求", suggestion: "列出单位后再计算。" },
    ],
    next: [{ id: "future", topic: "导数", at: Date.now() + 86400000 }],
  });
  assert.match(result, /核对作答/);
  assert.match(result, /分步巩固/);
  assert.match(result, /单位换算/);
  assert.match(result, /列出单位后再计算/);
  assert.match(result, /即将复习/);
  assert.doesNotMatch(result, /不可直接展示的内部请求/);
});

test("展示真实周报和预排，不推断学习时长或完成率", () => {
  const period = {checked:4, days:2, correct:3, independent:2, verified:1, pending:2};
  const output = html({
    report:{today:period,current:period,previous:period,daily:[{...period,at:Date.now()}]},
    schedule:[{at:Date.now(), minutes:3, tasks:["光的波粒二象性"]}],
  });
  assert.match(output,/今日核对 4 次/);
  assert.match(output,/此前 7 天/);
  assert.match(output,/最近十四天作答情况/);
  assert.match(output,/光的波粒二象性/);
  assert.doesNotMatch(output,/掌握率|已学习时长/);
});

test("错因复盘优先定位首错，排除连带误差、待确认和手动收录", async () => {
  const { diagnosis } = await import("./mistake-diagnosis.mjs");
  const wrong = {kind:"variant",status:"wrong",steps:[
    {skill:"速度",status:"wrong",reason:"量纲不同"},
    {skill:"距离",status:"carried"},
  ]};
  const result = diagnosis([{kind:"repeat",status:"correct"},wrong]);
  assert.match(result.base,/速度/);
  assert.match(result.extra,/1 步/);
  assert.match(result.suggestion,/单位/);
  assert.equal(diagnosis([{kind:"manual",status:"wrong"}]),null);
  assert.equal(diagnosis([{kind:"transfer",status:"check"},wrong]),null);
});
