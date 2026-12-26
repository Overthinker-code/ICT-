import assert from "node:assert/strict";
import test from "node:test";
import { scenePatch } from "./scene-patch.mjs";
import { stageLab, stageTool, composeStage } from "./stage-tool.mjs";
import { resolveSteps } from "./trace-steps.mjs";
import { sceneAffinity, focusedDefinitions } from "./scene-affinity.mjs";
import { constructionMenu } from "./construction-menu.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";

const menu = (messages, protocol = "balance") =>
  constructionMenu(
    { construct: true, method: "compose_scene", protocol, spatial: true },
    [{ function: { name: "create", parameters: stageTool.inputSchema } }],
    new Map([["create", stageTool]]),
    !!messages,
    messages,
  );
const wire = (input) => ({
  role: "assistant",
  tool_calls: [{ id: "origin", function: { name: "create", arguments: JSON.stringify(input) } }],
});
const observation = { callId: "origin", server: "visual", tool: "compose_scene", error: true };
function patch(raw) {
  const input = [wire(raw)];
  return scenePatch(menu(input), input, [observation]);
}
function trial() {
  return {
    title: "等高图元",
    controls: [{ key: "s", label: "距离", min: 1, max: 5, value: 2 }],
    points: [{ id: "M", x: "s", y: 0 }],
    objects: Array.from({ length: 9 }, (_, i) => ({ type: "line", from: [0, i], to: ["s", i] })),
    readings: [{ key: "d", expr: "M_x" }],
    checks: [{ label: "距离", left: "M_x", op: "eq", right: "s" }],
  };
}
const call = (args) => ({ server: "visual", name: "compose_scene", arguments: args });

test("候选求解器只在实际拒绝候选调用后退出，修复记录不替代原调用", () => {
  const properties = (m) => menu(m)[0].function.parameters.properties;
  const free = wire(trial());
  assert.equal(properties().readings.maxItems, 9);
  assert.deepEqual(properties().balance.properties.rates.items.required, ["at", "in", "out"]);
  assert.ok(properties([wire({ ...trial(), objects: undefined })]).balance);
  assert.equal(stageTool.inputSchema.properties.balance.properties, undefined);
  assert.ok(properties([free, wire({ objects: [{ index: 0, to: "M" }] })]).balance);
  assert.equal(properties([free, wire({ balance: {} })]).balance, undefined);
  assert.equal(properties([wire({ driver: "t" })]).balance, undefined);
  assert.equal(
    properties([{ role: "assistant", tool_calls: [{ function: { name: "other", arguments: "{" } }] }])
      .balance,
    undefined,
  );
  assert.equal(properties([wire({})]).motion, undefined);
  assert.equal(stageTool.inputSchema.properties.readings.maxItems, undefined);
});

test("序列表示和执行流程同时命中，保留能实际计算转移的算法", () => {
  const q = "单核任务 A、B 入队，分别耗时 7、3，时间片 2，能逐步演示出队与回到队尾的过程？";
  assert.equal(sceneAffinity(q).kind, "roundrobin");
  assert.notEqual(sceneAffinity("多核" + q)?.kind, "roundrobin");
  assert.equal(sceneAffinity("数组 1、2、4，演示相邻元素交换的顺序。").kind, "arrange");
});

test("忽略原样回传的对象表，完整回传的表只改动可唯一定位且可编辑的字段", () => {
  const initial = trial();
  const recovery = patch(initial);
  const changed = structuredClone(initial);
  changed.objects[4].to = ["2*s", 4];
  const result = recovery.expand(call(changed));
  assert.equal(result.patchCount, 1);
  assert.deepEqual(result.arguments, changed);
  assert.equal(stageCompiler(stageLab(result.arguments).input).frame({ s: 3 }).objects[4].nodes[1].x, 6);
  const reflow = structuredClone(initial);
  reflow.points[0].y = 1;
  assert.equal(recovery.expand(call(reflow)).patchCount, 1);
  changed.objects[0].to = [1, 0];
  assert.ok(recovery.expand(call(changed)).patchFailure);
  changed.objects[4] = initial.objects[4];
  changed.objects[0].type = "point";
  assert.ok(recovery.expand(call(changed)).patchFailure);
  assert.equal(
    patch({ ...initial, readings: Array.from({ length: 10 }, (_, i) => ({ key: "r" + i, expr: i })) }),
    undefined,
  );
  assert.equal(patch({ ...initial, objects: [{ type: "unknown" }] }), undefined);
});

test("混合点名与内嵌坐标可复用，保留科学计数法、控制量别名和初始输入", () => {
  const src = {
    title: "缩放",
    controls: [{ key: "e", label: "系数", min: 1, max: 5, value: 2 }],
    points: [{ id: "A", x: 0, y: 0 }],
    objects: [
      { type: "area", points: [{ id: "A" }, { x: "e", y: 0 }, [0, 1]], shape: "tri" },
      { type: "arrow", from: "A", to: ["e", 1] },
      { type: "point", at: { x: "e", y: "1e-3" } },
    ],
    readings: [
      { key: "e", expr: "e" },
      { key: "S", region: "tri" },
    ],
  };
  const original = structuredClone(src);
  const lab = stageLab(src);
  assert.deepEqual(src, original);
  const model = stageCompiler(lab.input);
  const frame = model.frame({ [lab.input.driver]: 4 });
  assert.equal(frame.measurements[lab.readingAliases.e], 4);
  assert.equal(frame.measurements.S, 2);
  assert.equal(frame.objects[1].nodes[1].x, 4);
  assert.equal(frame.objects[2].nodes[0].y, 0.001);
  for (const bad of [
    { id: "A", x: 2, y: 3 },
    { x: "0", y: "1", drag: "e" },
    { x: "e" },
    { x: "0", y: "unknown" },
  ]) {
    src.objects[0].points[1] = bad;
    assert.throws(() => stageLab(src));
  }
});

test("读数仅复述控件时拦截明确要求的异量纲输出，允许相关同量和正常提问", () => {
  const raw = trial();
  raw.controls[0].unit = "m";
  raw.readings = [{ key: "x", expr: "s", unit: "m" }];
  const missing = composeStage(raw, null, "请演示，瞬时速度是多少？");
  assert.equal(missing.rebuildCanvas, true);
  assert.match(missing.summary, /速度/);
  for (const q of ["现在长度是多少？", "演示位移，不用管速度是多少。", "拖动标出位置。"]) {
    assert.ok(composeStage(raw, null, q).html, q);
  }
  raw.values = [{ key: "a", expr: "(1*s)" }];
  raw.readings[0].expr = "a";
  assert.equal(composeStage(raw, null, "这里面积多大？").rebuildCanvas, true);
  raw.readings.push({ key: "area", expr: "s*s", unit: "m²" });
  assert.ok(composeStage(raw, null, "这里面积多大？").html);
});
test("轮转路径以命名字段隔离列序歧义，与已存元组共用同一核验和计算", () => {
  const focus = { method: "compose_scene", protocol: "trace", kind: "roundrobin" };
  const schema = focusedDefinitions(
    focus,
    [{ function: { name: "create", parameters: stageTool.inputSchema } }],
    new Map([["create", stageTool]]),
  )[0].function.parameters;
  assert.deepEqual(schema.properties.trace.properties.jobs.items.required, ["name", "duration"]);
  const jobs = [
    { name: "M", duration: 2.5 },
    { name: "N", arrival: 1, duration: 3 },
  ];
  const initial = structuredClone(jobs);
  const src = { kind: "roundrobin", jobs, quantum: 1, unit: "s" };
  const tuples = [
    ["M", 2.5, 0],
    ["N", 3, 1],
  ];
  assert.deepEqual(resolveSteps(src), resolveSteps({ ...src, jobs: tuples }));
  assert.ok(composeStage({ title: "轮转", trace: src }, null, "演示时间片为1秒的单核运行过程").html);
  assert.deepEqual(jobs, initial);
  for (const extra of [{ arrival: -1 }, { duration: 0 }, { extra: true }, { duration: "3" }]) {
    assert.throws(() => resolveSteps({ ...src, jobs: [jobs[0], { ...jobs[1], ...extra }] }));
  }
});
