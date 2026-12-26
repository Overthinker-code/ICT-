import assert from "node:assert/strict";
import test from "node:test";
import { scenePatch } from "./scene-patch.mjs";
import { stageTool, composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { constructionMenu } from "./construction-menu.mjs";
import { runTurn } from "./turn.mjs";

const open = constructionMenu(
  { construct: true, interactive: true },
  [{ type: "function", function: { name: "scene", parameters: stageTool.inputSchema } }],
  new Map([["scene", stageTool]]),
  true,
);
const obs = { callId: "original", tool: "compose_scene", server: "visual", error: true };
function graph() {
  return {
    title: "测量斜边",
    driver: "h",
    unit: "cm",
    controls: [{ key: "h", label: "高度", unit: "cm", min: 1, max: 5, value: 3 }],
    values: [{ key: "s", expr: "h+1" }],
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 4, y: "s", drag: "h" },
      { id: "C", x: 4, y: 0 },
    ],
    objects: [
      { type: "line", from: "A", to: "C", label: "基线" },
      { type: "line", from: "B", to: "C" },
      { type: "line", from: "A", to: "B", tone: "jade" },
      { type: "point", at: "B" },
    ],
    readings: [{ key: "dist", label: "长度", unit: "cm", expr: "sqrt(16+s^2)" }],
    checks: [{ label: "实测高度", left: "B_y", op: "eq", right: "h" }],
    queries: [{ read: "dist", op: "at", value: 3 }],
  };
}
const messages = (base) => [
  {
    role: "assistant",
    tool_calls: [{ id: obs.callId, function: { name: "scene", arguments: JSON.stringify(base) } }],
  },
  { role: "tool", tool_call_id: obs.callId },
];
const retry = (base) => scenePatch(open, messages(base), [obs]);
const call = (args) => ({ id: "repair", server: "visual", name: "compose_scene", arguments: args });

test("只在当前唯一失败的自由构造上启用局部重建", () => {
  const base = graph();
  const tools = retry(base).tools;
  assert.deepEqual(Object.keys(tools[0].function.parameters.properties), [
    "values",
    "points",
    "objects",
    "readings",
  ]);
  assert.ok(open[0].function.parameters.properties.controls);
  for (const invalid of [
    [],
    [obs, obs],
    [{ ...obs, callId: "other" }],
    [{ ...obs, error: false }],
    [{ ...obs, server: "foreign" }],
  ])
    assert.equal(scenePatch(open, messages(base), invalid), undefined);
  for (const wrong of [
    {},
    { ...base, motion: {} },
    { ...base, readings: null },
    { ...base, points: [base.points[0], base.points[0]] },
    { ...base, controls: [] },
  ])
    assert.equal(retry(wrong), undefined);
  const batch = messages(base);
  batch[0].tool_calls.push(batch[0].tool_calls[0]);
  assert.equal(scenePatch(open, batch, [obs]), undefined);
});

test("修正上游关系后全区间重算，不删除失败的约束，保留拖动、查询和未改动的对象", () => {
  const raw = graph();
  assert.ok(composeStage(raw).error);
  const patch = retry(raw);
  const payload = call({
    values: [{ key: "s", expr: "h" }],
    readings: [{ key: "dist", distance: ["A", "B"] }],
  });
  const expanded = patch.expand(payload);
  assert.equal(expanded.patchCount, 2);
  const expected = graph();
  expected.values[0].expr = "h";
  delete expected.readings[0].expr;
  expected.readings[0].distance = ["A", "B"];
  assert.deepEqual(expanded.arguments, expected);
  const lab = stageLab(expanded.arguments);
  assert.equal(lab.initial.dist, 5);
  const model = stageCompiler(lab.input);
  for (const h of [1, 2, 3, 4, 5]) {
    assert.equal(model.frame({ h }).measurements.dist, Math.hypot(4, h));
  }
  expanded.arguments.controls[0].value = 1;
  assert.deepEqual(patch.expand(payload).arguments, expected);
  assert.deepEqual(raw, graph());
  assert.ok(composeStage(patch.expand(call({ values: [{ key: "s", expr: "2*h" }] })).arguments).error);
});

test("约束定位、补全轮廓和重连端点按原始表操作，不能遗留过期的坐标或向量", () => {
  const raw = graph();
  raw.values[0].expr = "h";
  raw.points.push({ id: "D", x: 1, y: 1 });
  raw.objects.push({ type: "arrow", from: "A", dx: 1, dy: 1 });
  const result = retry(raw).expand(
    call({
      points: [{ id: "D", foot: ["C", "A", "B"] }],
      objects: [
        { index: 4, to: "D" },
        { append: true, type: "area", vertices: ["A", "B", "C"] },
      ],
    }),
  );
  assert.equal(result.patchCount, 3);
  assert.deepEqual(result.arguments.points[3], { id: "D", foot: ["C", "A", "B"] });
  assert.deepEqual(result.arguments.objects[4], { type: "arrow", from: "A", to: "D" });
  assert.deepEqual(result.arguments.objects[5], { type: "area", vertices: ["A", "B", "C"] });
  assert.ok(composeStage(result.arguments).html);
});

test("拒绝改控件、删除约束、隐去物体、降级测量、歧义目标和过大的修改，整批回滚", () => {
  const base = graph();
  base.readings[0] = { key: "dist", distance: ["A", "B"] };
  const patch = retry(base);
  const delta = { values: [{ key: "s", expr: "h" }] };
  for (const invalid of [
    { title: "另一道题" },
    { controls: [] },
    { checks: [] },
    { queries: [] },
    { driver: "s" },
    { readings: [{ key: "dist", expr: "h" }] },
    { readings: [{ key: "dist", unit: "m" }] },
    { points: [{ id: "B", drag: "s" }] },
    { points: [{ id: "X", x: 2 }] },
    {
      points: [
        { id: "A", x: 2 },
        { id: "A", y: 2 },
      ],
    },
    { objects: [{ index: 0, show: -1 }] },
    { objects: [{ index: 0, type: "point" }] },
    { objects: [{ index: 4, to: "B" }] },
    { objects: [{ index: 0, remove: true }] },
    { objects: [{ append: true, type: "line", index: 0 }] },
    { objects: Array(3).fill({ append: true, type: "line", from: "A", to: "B" }) },
    { values: [{ key: "s", expr: "h+1" }] },
    { values: [{ key: "s", expr: { code: "evil" } }] },
    { values: [{ key: "s", expr: "x".repeat(221) }] },
    { values: Array(7).fill({ key: "s", expr: 1 }) },
    JSON.parse('{"__proto__":{"injected":true}}'),
  ]) {
    const failed = patch.expand(call({ ...delta, ...invalid }));
    assert.ok(failed.patchFailure, JSON.stringify(invalid));
    assert.deepEqual(failed.arguments, {});
  }
  assert.equal({}.injected, undefined);
  assert.equal(patch.expand(call(delta)).patchCount, 1);
});

test("模型适配层收到失败证据后只请求差量，局部修正和独立重建互不污染", async () => {
  const { maasTurn } = await import("./model.mjs");
  const bodies = [];
  const send = async (_, init) => {
    const body = JSON.parse(init.body),
      i = bodies.push(body);
    const fn = {
      name: body.tools[0].function.name,
      arguments: JSON.stringify(i === 2 ? { values: [{ key: "s", expr: "h" }] } : graph()),
    };
    return Response.json({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            role: "assistant",
            tool_calls: [{ id: "r" + i, type: "function", function: fn }],
          },
        },
      ],
    });
  };
  const next = maasTurn(
    {
      query: "纵向拖动观察长度",
      history: [],
      memory: [],
      tools: [stageTool],
      sceneFocus: { construct: true, interactive: true, method: "compose_scene" },
    },
    send,
  );
  const rejected = [];
  const step = () => next(rejected, { planCanvas: true });
  const first = (await step()).calls[0];
  const error = composeStage(first.arguments);
  assert.ok(error.error);
  rejected.push({ ...obs, callId: first.id, summary: error.summary });
  const second = (await step()).calls[0];
  assert.equal(second.patchCount, 1);
  assert.equal(stageLab(second.arguments).initial.dist, 5);
  assert.ok(!bodies[1].tools[0].function.parameters.properties.controls);
  rejected.push({ ...obs, callId: second.id, summary: "另一独立校验未通过" });
  const third = (await step()).calls[0];
  assert.equal(third.patchCount, undefined);
  assert.ok(bodies[2].tools[0].function.parameters.properties.controls);
  assert.deepEqual(
    bodies[2].messages.map((m) => m.role),
    ["system", "user"],
  );
});

const wire = (id, args) => ({
  id,
  type: "function",
  function: { name: "compose_scene", arguments: JSON.stringify(args) },
});
const corrected = () => ({ ...graph(), values: [{ key: "s", expr: "h" }] });
const delta = () => wire("patch", { values: corrected().values });
const broken = () => ({ ...delta(), function: { name: "compose_scene", arguments: '{"values":[' } });

// Exercise the turn controller too. A protocol rejection must consume a
// slot without running a partial stage or leaking its text to the learner.
async function runRepair(edit, rebuild = { tool_calls: [wire("fresh", corrected())] }) {
  const { maasTurn } = await import("./model.mjs");
  const bodies = [],
    published = [],
    built = [],
    events = [];
  const signal = new AbortController().signal;
  const next = maasTurn(
    {
      query: "纵向拖动观察长度",
      history: [],
      memory: [],
      tools: [stageTool],
      signal,
      emit: (event) => events.push(event),
      sceneFocus: { construct: true, interactive: true, method: "compose_scene" },
    },
    async (_, init) => {
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (bodies.length === 2 && edit instanceof Error) throw edit;
      if (bodies.length === 3 && rebuild instanceof Error) throw rebuild;
      if (bodies.length === 2 && edit instanceof Response) return edit;
      const { finish = "stop", ...message } = !body.tools
        ? { content: "长度为 5 cm。" }
        : bodies.length === 1
          ? { tool_calls: [wire("original", graph())] }
          : bodies.length === 2
            ? edit
            : rebuild;
      return Response.json({
        choices: [{ message, finish_reason: finish }],
        usage: { prompt_tokens: 11, completion_tokens: 7 },
      });
    },
  );
  const result = await runTurn({
    next,
    signal,
    requestCanvas: true,
    finishCanvas: true,
    describe: (c) => c.name,
    onCanvas: (view) => published.push(view),
    execute: (c) => {
      if (c.patchFailure) {
        assert.deepEqual(c.arguments, {});
        return { error: true, repairCanvas: true, summary: c.patchFailure, status: "needs_clarification" };
      }
      built.push(c.id);
      const stage = composeStage(c.arguments);
      if (stage.html) stage.artifactId = c.id;
      return stage;
    },
  });
  assert.equal(bodies.length, 4);
  // Never estimate usage from a stream that ended without reporting it.
  const requests = 4 - Number(edit instanceof Response || edit instanceof Error) - Number(rebuild instanceof Error);
  assert.deepEqual(result.usage, { input: 11 * requests, output: 7 * requests, requests });
  assert.ok(!bodies[1].tools[0].function.parameters.properties.controls);
  assert.ok(bodies[2].tools[0].function.parameters.properties.controls);
  assert.deepEqual(
    bodies[2].messages.map((m) => m.role),
    ["system", "user"],
  );
  assert.equal(bodies[3].tools, undefined);
  assert.doesNotMatch(JSON.stringify(bodies.slice(2)), /PRIVATE_DRAFT|scene-edit-rejected-/);
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE_DRAFT/);
  assert.match(result.text, /长度为 5 cm/);
  return { result, built, published };
}

test("截断、缺失、重复或无效的局部修改整批拒绝，单次重建只发布一张复核过的画布", async () => {
  for (const message of [
    { content: "PRIVATE_DRAFT" },
    { tool_calls: [] },
    { tool_calls: {} },
    { tool_calls: [broken()] },
    { tool_calls: [delta()], finish: "length" },
    { tool_calls: [{ ...delta(), id: "" }] },
    { tool_calls: [wire("patch", { controls: [] })] },
    { tool_calls: [{ ...delta(), function: { ...delta().function, name: "unknown" } }] },
    { tool_calls: [delta(), wire("also", { readings: [{ key: "dist", distance: ["A", "B"] }] })] },
  ]) {
    const { result, built, published } = await runRepair(message);
    assert.deepEqual(built, ["original", "fresh"]);
    assert.deepEqual(
      published.map((v) => v.artifactId),
      ["fresh"],
    );
    assert.deepEqual(
      result.trace.map((t) => t.status),
      ["failed", "failed", "done"],
    );
    assert.equal(result.results.length, 1);
  }
});

test("中断的补丁流不会发布草稿，明确的拒绝响应仍上抛", async () => {
  const sse = (chunk) =>
    new Response("data: " + chunk + "\n\n", {
      headers: { "content-type": "text/event-stream" },
    });
  for (const bad of [sse('{"choices":['), sse('{"choices":[{"delta":{"content":"PRIVATE_DRAFT"}}]}')]) {
    const { built, published } = await runRepair(bad);
    assert.deepEqual(built, ["original", "fresh"]);
    assert.deepEqual(
      published.map((v) => v.artifactId),
      ["fresh"],
    );
  }
  await assert.rejects(runRepair(new Response("", { status: 403 })), /403/);
  await assert.rejects(runRepair(sse('{"error":{"code":"quota"}}')), /上游拒绝/);
  await assert.rejects(runRepair({ finish: "content_filter" }), /模型未能完成/);
});

test("差量和重建先后损坏时按原题收束，不再重试、展示临时草稿或中断正文", async () => {
  for (const malformed of [
    { tool_calls: [broken()] },
    { content: "PRIVATE_DRAFT" },
    { tool_calls: [wire("two", corrected()), wire("three", corrected())] },
    { tool_calls: [wire("truncated", corrected())], finish: "length" },
  ]) {
    const { result, built, published } = await runRepair({ tool_calls: [broken()] }, malformed);
    assert.deepEqual(built, ["original"]);
    assert.deepEqual(published, []);
    assert.match(result.text, /未生成互动画布/);
  }
});

test("连接丢失只消耗当前修复机会，重建再次断开时保留独立正文", async () => {
  const reset = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
  const repaired = await runRepair(reset);
  assert.deepEqual(repaired.built, ["original", "fresh"]);
  const lost = await runRepair(reset, new TypeError("fetch failed"));
  assert.deepEqual(lost.built, ["original"]);
  assert.deepEqual(lost.published, []);
  assert.match(lost.result.text, /未生成互动画布/);
  await assert.rejects(runRepair(new TypeError("fetch failed", { cause: { code: "ERR_INVALID_URL" } })), /fetch failed/);
  await assert.rejects(runRepair(new DOMException("已取消", "AbortError")), /已取消/);
});

test("局部补齐缺失锚点、连接和读数，原控件、测量和守恒检查一起复算", () => {
  const base = graph();
  base.values[0].expr = "h";
  const edit = retry(base);
  const delta = {
    points: [{append:true, id:"D", x:0, y:"s"}],
    objects: [{append:true, type:"line", from:"D", to:"B"}],
    readings: [{append:true, key:"height", unit:"cm", label:"高", distance:["A","D"]}],
  };
  const fixed = edit.expand(call(delta));
  assert.equal(fixed.patchCount, 3);
  assert.deepEqual(fixed.arguments.checks,base.checks);
  assert.deepEqual(fixed.arguments.queries,base.queries);
  const calc = stageCompiler(stageLab(fixed.arguments).input);
  for (const h of [1,3,5]) {
    const m = calc.frame({h}).measurements;
    assert.equal(m.height,h);
    assert.equal(m.dist,Math.hypot(4,h));
  }
  for (const id of ["h","s","D","B","dist","constructor","pi"]) {
    const bad = edit.expand(call({...delta, points:[...delta.points,{append:true,id,x:1,y:2}]}));
    assert.ok(bad.patchFailure,id);
    assert.deepEqual(bad.arguments,{});
  }
  assert.deepEqual(edit.expand(call(delta)),fixed);
});
