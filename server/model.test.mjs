import { test } from "node:test";
import assert from "node:assert/strict";
import { maasTurn } from "./model.mjs";

const context = {
  query: "新问题",
  project: null,
  history: [],
  memory: [],
  tools: [],
};
const tool = {
  name: "绘图",
  description: "按参数绘图",
  inputSchema: { type: "object", properties: { n: { type: "number" } } },
};
const packet = (message, finish_reason = "stop") =>
  Response.json({
    choices: [{ message, finish_reason }],
    usage: { prompt_tokens: 42, completion_tokens: 12 },
  });
test("原生函数调用区分不同服务上的同名工具，按调用 ID 回传结果", async () => {
  let requests = 0;
  const next = maasTurn(
    {
      ...context,
      memory: [{ value: "图示" }],
      history: [{ role: "user", body: "前问" }],
      tools: [
        { ...tool, server: "math" },
        { ...tool, server: "physics" },
      ],
    },
    async (url, req) => {
      const body = JSON.parse(req.body);
      assert.equal(new URL(url).pathname.endsWith("/chat/completions"), true);
      assert.equal(req.redirect, "error");
      assert.equal(body.tools.length, 2);
      const names = body.tools.map((t) => t.function.name);
      assert.equal(new Set(names).size, 2);
      assert.ok(names.every((n) => /^[A-Za-z0-9_-]{1,64}$/.test(n)));
      if (++requests === 1) {
        assert.deepEqual(
          JSON.parse(body.messages.at(-1).content).learner_context,
          [{ value: "图示" }],
        );
        assert.equal(body.messages.at(-2).content, "前问");
        const calls = body.tools.map(({ function: f }, i) => ({
          id: "r" + i,
          type: "function",
          function: { name: f.name, arguments: '{"n":2}' },
        }));
        return packet({ content: null, tool_calls: calls }, "tool_calls");
      }
      assert.equal(body.messages.at(-3).role, "assistant");
      assert.deepEqual(
        body.messages
          .slice(-2)
          .map((m) => [m.role, m.tool_call_id, JSON.parse(m.content).summary]),
        [
          ["tool", "r0", "第一个"],
          ["tool", "r1", "第二个"],
        ],
      );
      return packet({
        content:
          '{"reply":"作答后再看结果","exercise":{"prompt":"1+1","answer":2},"topic":"加法"}',
      });
    },
  );
  const first = await next([]);
  assert.deepEqual(first.calls.map((x) => x.server).sort(), [
    "math",
    "physics",
  ]);
  assert.deepEqual(first.calls[0].arguments, { n: 2 });
  const result = await next(
    first.calls.map((c, i) => ({
      callId: c.id,
      summary: i ? "第二个" : "第一个",
      has_view: true,
    })),
  );
  assert.equal(result.text, "作答后再看结果");
  assert.equal(result.exercise.answer, 2);
});
test("普通对话不传工具，拒绝未登记函数、非法参数、截断输出与失败状态", async () => {
  const turn = (handler) =>
    maasTurn(context, async (url, req) => {
      const body = JSON.parse(req.body);
      assert.ok(!Object.hasOwn(body, "tools"));
      assert.equal(body.messages.at(-1).content, context.query);
      return handler();
    });
  const plain = await turn(() => packet({ content: "普通文字" }))([]);
  assert.equal(plain.text, "普通文字");
  assert.deepEqual(plain.usage, { prompt_tokens: 42, completion_tokens: 12 });
  await assert.rejects(
    turn(() =>
      packet({
        tool_calls: [
          {
            id: "a",
            type: "function",
            function: { name: "unknown", arguments: "{}" },
          },
        ],
      }),
    )([]),
    /无效的工具/,
  );
  await assert.rejects(
    turn(() => packet({ content: "未完" }, "length"))([]),
    /长度/,
  );
  await assert.rejects(
    turn(() => new Response(null, { status: 429 }))([]),
    /429/,
  );
  const malformed = maasTurn(
    { ...context, tools: [{ ...tool, server: "math" }] },
    async (_, req) =>
      packet({
        tool_calls: [
          {
            id: "one",
            type: "function",
            function: {
              name: JSON.parse(req.body).tools[0].function.name,
              arguments: "bad",
            },
          },
        ],
      }),
  );
  await assert.rejects(malformed([]), /有效 JSON/);
});
