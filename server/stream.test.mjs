import test from "node:test";
import assert from "node:assert/strict";
import { readCompletion } from "./stream.mjs";
import { maasTurn } from "./model.mjs";
function response(chunks) {
  const bytes = Buffer.from(
    chunks.map((c) => "data: " + JSON.stringify(c) + "\r\n\r\n").join("") +
      "data: [DONE]\r\n\r\n",
  );
  let i = 0;
  return new Response(
    new ReadableStream({
      pull(ctrl) {
        if (i === bytes.length) return ctrl.close();
        ctrl.enqueue(bytes.subarray(i, Math.min(i + 3, bytes.length)));
        i = Math.min(i + 3, bytes.length);
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}
const choice = (delta, finish_reason = null) => ({
  choices: [{ delta, finish_reason }],
});
test("流式解码可跨越多字节字符与工具参数边界，并拒绝未完成的推理", async () => {
  const events = [];
  const result = await readCompletion(
    response([
      choice({ reasoning_content: "内部" }),
      choice({ content: "好" }),
      choice({
        tool_calls: [
          { index: 0, id: "u", function: { name: "view", arguments: '{"n":' } },
        ],
      }),
      choice(
        { tool_calls: [{ index: 0, function: { arguments: "3}" } }] },
        "tool_calls",
      ),
      { choices: [], usage: { prompt_tokens: 19 } },
    ]),
    (e) => events.push(e),
  );
  assert.deepEqual(events, [
    { type: "reasoning" },
    { type: "text", text: "好" },
  ]);
  assert.equal(
    result.choices[0].message.tool_calls[0].function.arguments,
    '{"n":3}',
  );
  assert.equal(result.usage.prompt_tokens, 19);
  await assert.rejects(
    readCompletion(response([choice({ content: "半截" })]), () => {}),
    /提前结束/,
  );
});
test("模型夹带开场白时，自测答案仍只送给评分器", async () => {
  const shown = [];
  const d = await maasTurn(
    {
      query: "出一道自测题",
      project: null,
      memory: [],
      history: [],
      tools: [],
      effort: "low",
      emit: (e) => shown.push(e),
    },
    async (_, req) => {
      const body = JSON.parse(req.body);
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.response_format.type, "json_object");
      const text =
        '先按你的习惯出题。\n```json\n{"reply":"请作答","exercise":{"prompt":"求和","answer":12}}\n```';
      return response([
        choice({ content: text.slice(0, 10) }),
        choice({ content: text.slice(10) }, "stop"),
      ]);
    },
  )([]);
  assert.deepEqual(shown, []);
  assert.equal(d.exercise.answer, 12);
  assert.equal(d.text, "请作答");
});

import { explicitGuidance, contextFor } from "./memory.mjs";
test("明确的长期要求可覆盖同类偏好，单道题的请求不会写入", () => {
  const a = explicitGuidance("请记住，先给我一个提示");
  const b = explicitGuidance("以后请直接给我答案");
  assert.equal(a.key, b.key);
  assert.equal(explicitGuidance("这次先给我一个提示"), null);
  assert.equal(
    contextFor([{ ...a, updated: 1 }], "新的问题", true, null)[0].value,
    a.value,
  );
});
