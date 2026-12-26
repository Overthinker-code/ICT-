import assert from "node:assert/strict";
import test from "node:test";
import { canSolveApart, solveApart } from "./scene-solution.mjs";
import { maasTurn } from "./model.mjs";

const q = "量程为 20 厘米，分成 10 格。" + "展示实际装置和读数，求刻度大小。".repeat(3);
const observations = [
  {
    server: "visual",
    tool: "compose_scene",
    has_view: true,
    verified: { type: "dynamicScene", verification: { checked: true } },
  },
];
const final = { final: true, canvasAnswer: true };

test("独立求解只适用于最高档自包含的开放数值构造", () => {
  const options = { question: q, effort: "max", freeGraph: true };
  assert.ok(canSolveApart(options));
  for (const extra of [
    { effort: "high" },
    { freeGraph: false },
    { focus: { protocol: "trace" } },
    { question: "随便画一下" },
    { question: q.repeat(100) },
  ])
    assert.ok(!canSolveApart({ ...options, ...extra }));
});

test("独立解题只收原题，未通过的草稿不能进入工具或讲解，调用与等待分开记录", async () => {
  for (const finish of ["length", "stop", "fail"]) {
    const events = [],
      controller = new AbortController();
    let request;
    const makeTurn = (ctx) => {
      request = ctx;
      return async (obs, opt) => {
        assert.deepEqual(obs, []);
        assert.equal(opt.final, true);
        ctx.emit({ type: "text", text: "不展示的候选内容" });
        if (finish === "fail") throw Error("中断");
        return { finish, text: "候选 2 cm", calls: [], usage: { completion_tokens: 55 } };
      };
    };
    const work = solveApart({
      question: q,
      makeTurn,
      signal: controller.signal,
      emit: (e) => events.push(e),
    });
    assert.equal(await work.forAnswer([], { planCanvas: true }), undefined);
    assert.equal(await work.forAnswer([{ server: "other" }], final), undefined);
    const derived = await work.forAnswer(observations, final);
    assert.equal(derived?.answer, finish === "stop" ? "候选 2 cm" : undefined);
    assert.equal(!!derived, finish !== "fail");
    assert.equal(await work.forAnswer(observations, final), undefined);
    assert.equal((await work.usage)?.completion_tokens, finish === "fail" ? undefined : 55);
    assert.deepEqual(request.tools, []);
    assert.equal(request.query, q);
    assert.equal(request.effort, "max");
    assert.deepEqual(
      events.map((e) => e.stage),
      ["scene_solution"],
    );
    assert.ok(!JSON.stringify(events).includes("候选"));
    work.close();
  }
});

test("题设和推导候选进入用户数据区，模型工具和故障历史被隔离", async () => {
  for (const success of [true, false]) {
    let request;
    const next = maasTurn({ effort: "max", tools: [], query: q, history: [], memory: [] }, async (_, req) => {
      request = JSON.parse(req.body);
      return Response.json({ choices: [{ message: { content: "讲解" }, finish_reason: "stop" }] });
    });
    const state = success
      ? observations
      : [{ server: "visual", tool: "compose_scene", error: true, summary: "损坏的图形" }];
    const r = await next(state, {
      final: true,
      canvasAnswer: success,
      derived: { answer: "未核对资料", waited: 104 },
    });
    assert.equal(r.timing.solutionWait, 104);
    assert.equal(request.max_tokens, 4096);
    assert.equal(request.tools, undefined);
    assert.ok(!JSON.stringify(request.messages).includes("损坏的图形"));
    assert.ok(!request.messages[0].content.includes("未核对资料"));
    assert.ok(request.messages.some((m) => m.role === "user" && m.content.includes("未核对资料")));
  }
});

test("主调用取消必定停止并行推导且不产生补答或晚到事件", async () => {
  const controller = new AbortController(),
    events = [];
  let aborted = false;
  const work = solveApart({
    question: q,
    signal: controller.signal,
    emit: (e) => events.push(e),
    makeTurn: (ctx) => () =>
      new Promise((_, reject) =>
        ctx.signal.addEventListener(
          "abort",
          () => {
            aborted = true;
            reject(ctx.signal.reason);
          },
          { once: true },
        ),
      ),
  });
  const answer = work.forAnswer(observations, final);
  controller.abort(Error("已停止"));
  await assert.rejects(answer, /已停止/);
  assert.ok(aborted);
  assert.deepEqual(events, []);
});

test("两次失败后只能复用已经完成且未出现数值矛盾的独立解，不等待、不污染首图和编辑", async () => {
  const failed = { server: "visual", tool: "compose_scene", error: true };
  for (const text of ["x=8/4=2", "x=8/4=5"]) {
    const work = solveApart({
      question: q,
      makeTurn: () => async () => ({ finish: "stop", text, usage: { completion_tokens: 12 } }),
      signal: new AbortController().signal,
      emit() {},
    });
    assert.equal(work.reconstructionHint([failed, failed]), undefined);
    assert.equal((await work.usage).completion_tokens, 12);
    assert.equal(work.reconstructionHint([failed]), undefined);
    assert.equal(work.reconstructionHint([failed, { ...failed, error: false }]), undefined);
    assert.equal(work.reconstructionHint([failed, failed]), text.endsWith("2") ? text : undefined);
    work.close();
    assert.equal(work.reconstructionHint([failed, failed]), undefined);
  }
});
