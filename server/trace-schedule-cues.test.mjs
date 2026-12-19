import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import Markdown from "react-markdown";
import { renderToStaticMarkup } from "react-dom/server";
import { bindCanvasCues, prepareMarkdown } from "../src/markdown.js";
import { canvasCue } from "../shared/canvas-lesson.mjs";
import { composeSteps } from "./trace-steps.mjs";
import { scheduleNarration } from "./trace-step-evidence.mjs";
import { runTurn } from "./turn.mjs";

const schedule = {
  kind: "roundrobin", jobs: [["Q1", 5], ["Q10", 1], ["L", 4]], quantum: 2, unit: "ms",
};
const artifact = raw => ({ ...composeSteps("轮转", raw), artifactId: "runs" });
const response = () => artifact(schedule);
function narration(result) {
  return scheduleNarration({
    server: "visual", verified: result.verified,
    canvasCues: result.lessonTargets.map(({ id, label }) => ({ label, marker: canvasCue("runs-" + id) })),
  });
}

test("按执行区间绑定抽样帧，第一个与最后一个同名任务都能定位，正文列表与回放一致", async () => {
  const result = response();
  assert.deepEqual(result.verified.stage.landmarks, [1, 2, 3, 4, 7]);
  const body = [
    "1. Q1 运行 [0,2) ms。",
    "2. Q10 运行 [2,3) ms。",
    "3. L 运行 [3,5) ms。",
    "4. Q1 再次出队，执行 [5,7) ms。",
    "[看图](#canvas-runs-v5) Q1 · 10ms",
    "5. L 运行 [7,9) ms。",
    "6. Q1 最后运行 [9,10) ms。",
  ].join("\n\n");
  const turn = await runTurn({
    requestCanvas: true, finishCanvas: true, signal: new AbortController().signal,
    describe: () => "运行", execute: () => result,
    firstCall: { id: "one", server: "visual", name: "compose_scene", arguments: {} },
    next: (_, options) => {
      assert.doesNotMatch(options.note, /#canvas|Q1 · 10ms/);
      return { calls: [], text: body, finish: "stop" };
    },
  });
  assert.equal(turn.text, result.summary + "\n\n" + turn.closingText);
  assert.doesNotMatch(turn.text, /Q1 · 10ms/);
  assert.match(turn.text, /4\. Q1 再次/);
  assert.match(turn.text, /6\. \[看图\]\(#canvas-runs-v5\) Q1 最后运行/);
  const html = renderToStaticMarkup(React.createElement(Markdown, {
    remarkPlugins: [bindCanvasCues], children: prepareMarkdown(turn.closingText),
  }));
  const keys = [...html.matchAll(/<li([^>]*)>/g)].map(m => /data-narration-key="runs-v(\d)"/.exec(m[1])?.[1]);
  assert.deepEqual(keys, ["2", "3", "4", undefined, undefined, "5"]);
});

test("等待、假设、任务重名片段、单位冲突、未入选时段均不能抢占一个有效联动", () => {
  const schedule = narration(response());
  const other = [
    "Q1 等待 [9,10) ms，仍没有运行。",
    "假设 Q1 运行 [9,10) ms。",
    "Q10 运行 [9,10) ms。",
    "Q1 运行 [9,10) 秒。",
    "Q1 执行 [5,7) ms。",
    "Q1 运行 [9,10.01) ms。",
    "| Q1 运行 [9,10) ms |",
    "~~~", "Q1 运行 [9,10) ms", "~~~",
  ].join("\n");
  assert.equal(schedule.bind(other), other);
  const right = "Q1 运行 9–10 毫秒。";
  assert.equal(schedule.bind(other + "\n" + right + "\n" + right),
    other + "\n" + canvasCue("runs-v5") + right + "\n" + right);
});

test("长轨迹借相邻复算时间还原运行区间，空闲段不得绑定为任务运行", () => {
  const result = artifact({ kind: "roundrobin", jobs: [["M.1", 25, 0.5]], quantum: 1, unit: "秒" });
  const schedule = narration(result);
  const end = "M.1 最后执行 $[24.5，25.5]$ 秒。";
  assert.equal(schedule.bind(end), canvasCue("runs-v5") + end);
  const idle = "M.1 执行 [0,0.5) 秒。";
  assert.equal(schedule.bind(idle), idle);
  const search = artifact({ kind: "binary", items: [2, 8, 9], target: 8 });
  assert.equal(narration(search), undefined);
});
