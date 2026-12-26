import test from "node:test";
import assert from "node:assert/strict";
import { maasTurn } from "./model.mjs";
import { observeLesson } from "./execution-log.mjs";

const proof = [
  {
    tool: "math_build",
    has_view: true,
    verified: { type: "constructed_plot", verification: { checked: true } },
  },
];
const failure = [
  {
    server: "visual",
    tool: "compose_scene",
    error: true,
    summary: "discarded-private-draft",
    callId: "graph",
  },
];
const question = {
  query: "根据初始条件说明推导。",
  project: null,
  history: [],
  memory: [],
  tools: [],
  effort: "max",
};
const reply = () => Response.json({ choices: [{ message: { content: "已完成。" }, finish_reason: "stop" }] });
const frame = (delta, finish_reason) =>
  new TextEncoder().encode("data: " + JSON.stringify({ choices: [{ delta, finish_reason }] }) + "\n\n");

test("已构建和构建失败的最高档解答保留足够预算，失败草稿不能进入回答或重试", async () => {
  for (const observations of [proof, failure]) {
    const packets = [];
    const next = maasTurn(question, async (_, req) => {
      packets.push(JSON.parse(req.body));
      return reply();
    });
    const result = await next(observations, {
      final: true,
      canvasAnswer: observations === proof,
      note: "完成证明",
    });
    assert.equal(result.timing.tokenLimit, 12288);
    await next(observations, { final: true, synthesize: true, note: "仅恢复一次" });
    assert.deepEqual(
      packets.map((p) => [p.thinking.type, p.max_tokens]),
      [
        ["enabled", 12288],
        ["disabled", 4096],
      ],
    );
    assert.ok(!JSON.stringify(packets).includes("discarded-private-draft"));
  }
  const standard = maasTurn(question, async (_, req) => {
    assert.equal(JSON.parse(req.body).max_tokens, 8192);
    return reply();
  });
  await standard([]);
});

function setWindow(t) {
  const previous = process.env.MAAS_PLOT_FIRST_TEXT_MS;
  process.env.MAAS_PLOT_FIRST_TEXT_MS = "130";
  t.after(() => {
    if (previous === undefined) delete process.env.MAAS_PLOT_FIRST_TEXT_MS;
    else process.env.MAAS_PLOT_FIRST_TEXT_MS = previous;
  });
}
test("持续有有效推理片段时，经过原静默窗口仍可输出，日志不携带推理内容", async (t) => {
  setWindow(t);
  const events = [],
    timings = observeLesson(0);
  const next = maasTurn(
    { ...question, emit: (e) => events.push(e) },
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            let count = 0;
            const timer = setInterval(() => {
              controller.enqueue(frame({ reasoning_content: "private" }));
              if (++count === 7) {
                clearInterval(timer);
                controller.enqueue(frame({ content: "收到正文。" }, "stop"));
                controller.close();
              }
            }, 35);
            t.after(() => clearInterval(timer));
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
  );
  const r = await next(proof, { final: true, canvasAnswer: true });
  assert.equal(r.text, "收到正文。");
  assert.equal(r.finish, "stop");
  assert.ok(!JSON.stringify(events).includes("private"));
  timings.observe({ type: "turn-timing", stage: "model", duration: 300, finish: r.finish, ...r.timing });
  timings.observe({ type: "turn-timing", stage: "scene_review", duration: 3 });
  const step = timings.finish(320).steps[0];
  assert.equal(step.tokenLimit, 12288);
  assert.equal(step.effort, "max");
});

test("空帧或心跳不延长推理等待，外部取消不会被报告成可重试超时", async (t) => {
  setWindow(t);
  const signal = new AbortController();
  for (const cancel of [false, true]) {
    const next = maasTurn(
      { ...question, signal: signal.signal, emit() {} },
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(frame({ reasoning_content: "x" }));
              for (let i = 0; i < 4; i++) controller.enqueue(frame({}));
              if (cancel) signal.abort(new Error("user cancelled"));
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        ),
    );
    const response = next(proof, { final: true, canvasAnswer: true });
    if (cancel) await assert.rejects(response, /user cancelled/);
    else {
      const r = await response;
      assert.equal(r.finish, "reasoning-deadline");
      assert.equal(r.timing.endCause, "reasoning-silence");
    }
  }
});
