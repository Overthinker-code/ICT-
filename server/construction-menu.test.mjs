import assert from "node:assert/strict";
import test from "node:test";
import { maasTurn } from "./model.mjs";
import { stageTool } from "./stage-tool.mjs";
import { runTurn } from "./turn.mjs";

test("规划草稿不进入正文，未调用工具时单独生成文字答案", async () => {
  const seen = [], events = [];
  const query = "能让我拖动点，观察它的高度变化吗？";
  const emit = (e) => events.push(e);
  const next = maasTurn({
    query, history: [], memory: [], tools: [stageTool], emit,
    sceneFocus: { construct: true, interactive: true, method: "compose_scene", spatial: true },
  }, async (_, req) => {
    const body = JSON.parse(req.body);
    seen.push(body);
    const content = body.tools ? "draft: compose_scene request" : "高是顶点到对边所在直线的垂直距离。";
    const frame = (delta, finish_reason) => "data: " + JSON.stringify({ choices: [{delta, finish_reason}] }) + "\n\n";
    return new Response(frame({content}) + frame({}, "stop") + "data: [DONE]\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  const result = await runTurn({
    next, emit, requestCanvas: true, signal: new AbortController().signal,
    execute() { assert.fail("no tool call was issued"); },
  });
  assert.match(result.text, /垂直距离/);
  assert.doesNotMatch(JSON.stringify(events), /draft:/);
  assert.equal(seen.length, 3);
  assert.equal(seen.at(-1).tools, undefined);
});
