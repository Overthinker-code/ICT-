import test from "node:test";
import assert from "node:assert/strict";
import { observeLesson, recordInvocation } from "./execution-log.mjs";
import { applyTurnEvent, emptyTurn } from "../shared/turn-state.mjs";

test("服务显示只记录真实模型请求和实际 MCP 调用，重试、异常与并发会话分开", async () => {
  const a = observeLesson(100),
    b = observeLesson(100);
  await Promise.all([
    a.run(async () => {
      const pending = recordInvocation("hostedMcp", () => Promise.reject(Error("先前请求")));
      await assert.rejects(pending, /先前请求/);
      const v = await recordInvocation("hostedMcp", async () => ({ isError: false, content: "不能入日志" }));
      assert.equal(v.content, "不能入日志");
      await recordInvocation("workload", async () => ({
        ok: true,
        headers: new Headers({ Authorization: "test-sentinel" }),
      }));
    }),
    b.run(async () => {
      await recordInvocation("localMcp", async () => ({ isError: true }));
      await recordInvocation("direct", async () => ({ ok: false }));
      await recordInvocation("other", async () => ({ ok: true }));
    }),
  ]);
  assert.deepEqual(a.finish(150).invocations, {
    workload: { requested: 1, responded: 1 },
    hostedMcp: { requested: 2, responded: 1 },
  });
  assert.deepEqual(b.finish(500).invocations, {
    direct: { requested: 1, responded: 0 },
    localMcp: { requested: 1, responded: 0 },
  });
  assert.ok(!JSON.stringify(a.finish(150)).includes("不能入日志") && !JSON.stringify(a.finish(150)).includes("test-sentinel"));
});

test("服务记录保留首次画布和讲解交付时间，不用推理心跳替代，历史会话不补造", () => {
  const a = observeLesson(100);
  a.observe({ type: "turn-timing", stage: "__proto__", duration: 123 });
  a.observe({ type: "model-progress", at: 140 });
  a.observe({ type: "tool-end", view: true, at: 155, details: { summary: "没有视图" } });
  a.observe({ type: "turn-timing", stage: "stage_check", duration: -10 });
  assert.equal(a.finish(160), undefined);
  for (const duration of [20.2, 5]) {
    a.observe({ type: "turn-timing", stage: "stage_check", duration });
  }
  for (const at of [178, 210]) a.observe({ type: "tool-end", at, view: true, details: { artifact: "a" } });
  a.observe({ type: "text", at: 183, text: " " });
  a.observe({ type: "text", at: 184, text: "开头" });
  a.observe({ type: "answer", at: 290, text: "正文" });
  const receipt = a.finish(300);
  assert.deepEqual(receipt, {
    canvas: 78,
    text: 84,
    total: 200,
    phases: { stage_check: 25 },
    invocations: {},
  });
  const record = applyTurnEvent(emptyTurn(100), { type: "finished", status: "done", receipt, at: 300 });
  assert.deepEqual(JSON.parse(JSON.stringify(record)).receipt, receipt);
  assert.ok(!Object.hasOwn(applyTurnEvent(emptyTurn(), { type: "finished", status: "done" }), "receipt"));
});
