import { test } from "node:test";
import assert from "node:assert/strict";
import { traceModel } from "../labs/trace-model.mjs";
import { auditTrace, checkTraceFrame, traceLandmarks } from "./trace-audit.mjs";
import { activeTraceSource, updateTrace } from "./trace-tool.mjs";
import { topoDefaults, verifyTopoFrame } from "./trace-topo-audit.mjs";
import { resolveTopo } from "./trace-topo.mjs";
import { composeStage, stageTool } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { sceneAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";
import { narrationGuide } from "./scene-narration.mjs";

const graph = { kind: "topo", nodes: [..."PQRST"], edges: ["PQ", "PR", "QS", "RS", "QT"].map((s) => [...s]) };
const q =
  "任务 P 是 Q 和 R 的前置任务，S 需要 Q、R 都完成，T 只依赖 Q。没有其他依赖。画依赖图，最少几轮？逐项完成有几种合法顺序？";
const compose = (trace, question = "") => composeStage({ title: "任务先后约束", trace }, null, question);
function setup(source = graph) {
  const model = traceModel(source),
    defaults = topoDefaults(model);
  const input = { source: model.source, controls: model.controls, landmarks: traceLandmarks(model) };
  const report = auditTrace(input, defaults);
  assert.ok(report.ok && report.checked, JSON.stringify(report.issues));
  return { model, defaults, input };
}

test("分层与串行计数独立，跨层交错不被错排或漏排", () => {
  const { model, defaults, input } = setup();
  assert.deepEqual(model.layers, [["P"], ["Q", "R"], ["S", "T"]]);
  assert.deepEqual(defaults, { cursor: 2, rank: 1 });
  assert.equal(model.orders, 5);
  assert.deepEqual(model.frame(defaults).branches, [
    { node: "Q", from: 1, to: 3, count: 3 },
    { node: "R", from: 4, to: 5, count: 2 },
  ]);
  const examples = ["PQRST", "PQRTS", "PQTRS", "PRQST", "PRQTS"];
  for (const [i, example] of examples.entries())
    for (let k = 0; k <= 5; k++) {
      const p = { cursor: k + 1, rank: i + 1 },
        f = model.frame(p);
      assert.equal(f.order.join(""), example);
      assert.equal(f.read.remaining, examples.filter((x) => x.startsWith(example.slice(0, k))).length);
      assert(checkTraceFrame(input, p, f.read).checked);
    }
  assert.deepEqual(model.frame({ rank: 4, cursor: 3 }).branches, [{ node: "Q", from: 4, to: 5, count: 2 }]);
  assert.deepEqual(
    model.frame({ rank: 1, cursor: 3 }).branches.map((x) => x.node),
    ["R", "T"],
  );
});

test("首轮聚焦保留原始条件，讲解证据给出全部小规模解及按前缀拆分", () => {
  const focus = sceneAffinity(q);
  assert.deepEqual(focus, { method: "compose_scene", protocol: "trace", kind: "topo" });
  assert.match(stagePrompt(focus), /先修项,后续项/);
  const defs = [{ function: { name: "visual", parameters: stageTool.inputSchema } }],
    before = structuredClone(defs);
  const schema = focusedDefinitions(focus, defs, new Map([["visual", stageTool]]))[0].function.parameters
    .properties.trace;
  assert.deepEqual(schema.required, ["kind", "nodes", "edges"]);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(defs, before);
  const out = compose(graph, q);
  assert.equal(out.verification.ok, true, out.displaySummary);
  assert.match(narrationGuide(out.verified), /orderCount/);
  const e = out.verified.evidence;
  assert.equal(e.minTerms, 3);
  assert.equal(e.orderCount, 5);
  assert.equal(e.allListed, true);
  assert.deepEqual(e.partition.prefix, ["P"]);
  assert.deepEqual(
    e.partition.branches.map((b) => b.count),
    [3, 2],
  );
  assert.deepEqual(
    e.orders.map((v) => v.join("")),
    ["PQRST", "PQRTS", "PQTRS", "PRQST", "PRQTS"],
  );
  for (const order of e.orders) assert(e.answer.includes(order.join(" → ")));
  const restored = readConceptScene(out.html);
  assert.deepEqual(restored.input.source, setup().model.source);
  assert.equal(restored.input.landmarks.length, out.lessonTargets.length);
});

test("题设明示的先后关系逐边核对，允许重述，不把候选当作先修条件", () => {
  const s = resolveTopo(graph, q);
  for (let i = 0; i < graph.edges.length; i++)
    assert.throws(() => resolveTopo({ ...graph, edges: graph.edges.filter((_, j) => i !== j) }, q), /缺少/);
  assert.throws(() => resolveTopo({ ...graph, edges: [...graph.edges, ["R", "T"]] }, q), /额外依赖/);
  assert.throws(() => resolveTopo({ ...graph, edges: [...graph.edges, ["Q", "R"]] }, q), /额外依赖/);
  assert.deepEqual(resolveTopo(graph, "先修关系 P→Q→T，P→R，Q→S，S←R。最少几轮？"), s);
  assert.deepEqual(resolveTopo(graph, "P 是 Q,R 的先修课；S 依赖 Q,R，T 依赖 Q。最少几轮？"), s);
  assert.throws(() => resolveTopo(graph, "任务 Q 依赖 T，S 依赖 R，问合法顺序。"), /T → Q/);
  assert.throws(() => resolveTopo(graph, "先修关系 P→R→T"), /R → T/);
  assert.equal(resolveTopo(graph, "先修课最少几学期能完成？").unit, "学期");
  assert.throws(() => resolveTopo({ ...graph, unit: "轮" }, "最少几学期能完成？"), /单位/);
  for (const text of [
    "每学期最多选两门先修课，几学期能完成？",
    "依赖图中各任务的工期分别为两天、三天，最少几天？",
  ]) {
    assert.notEqual(sceneAffinity(text)?.kind, "topo");
    assert.throws(() => resolveTopo(graph, text), /等时长/);
  }
  for (const text of ["检查 PRTQS 是否合法？", "核验顺序 P → R → T → Q → S。"]) {
    const proposed = resolveTopo(graph, text);
    assert.deepEqual(proposed.candidate, [..."PRTQS"]);
    assert.throws(() => resolveTopo({ ...graph, candidate: [..."PRQTS"] }, text), /原样/);
  }
});

test("候选核对缺项、误写、重复、违背的每条边与准确编号", () => {
  for (const order of ["PRTQS", "PTRQS"]) {
    const { model } = setup({ ...graph, candidate: [...order] });
    assert.equal(model.candidate.valid, false);
    assert.deepEqual(model.candidate.violations, [["Q", "T"]]);
  }
  const bad = setup({ ...graph, candidate: [..."PRZRPP"] }).model.candidate;
  assert.deepEqual(bad.missing, ["Q", "S", "T"]);
  assert.deepEqual(bad.unknown, ["Z"]);
  assert.deepEqual(bad.repeated, ["R", "P"]);
  const { model, defaults } = setup({ ...graph, candidate: [..."PRQTS"] });
  assert.equal(model.candidate.valid, true);
  assert.equal(defaults.rank, 5);
  assert.equal(model.frame(defaults).read.valid, 1);
  assert.equal(setup({ ...graph, candidate: [] }).model.candidate.missing.length, 5);
});

test("有向环、自环和环外阻塞都不能给出完整分层，证据中的环由原始边闭合", () => {
  for (const pair of [
    ["S", "P"],
    ["T", "T"],
    ["S", "Q"],
  ]) {
    const { model, input, defaults } = setup({ ...graph, edges: [...graph.edges, pair] });
    assert.equal(model.orders, 0);
    assert.deepEqual(model.layers, []);
    assert.equal(defaults.rank, 0);
    assert.equal(model.cycle[0], model.cycle.at(-1));
    assert(
      model.cycle
        .slice(1)
        .every((v, i) => model.source.edges.some(([a, b]) => a === model.cycle[i] && b === v)),
    );
    const f = model.frame(defaults);
    assert.deepEqual(f.order, []);
    assert(!Object.hasOwn(f.read, "minTerms"));
    assert.throws(() => checkTraceFrame(input, defaults, { ...f.read, minTerms: 0 }));
    assert.throws(() => model.frame({ ...defaults, rank: 1 }));
  }
});

test("同一依赖只计一次，孤立任务参与每个位置，反转所有边不改变计数和深度", () => {
  const source = {
    kind: "topo",
    nodes: [9, 6, 5, 1],
    edges: [
      [9, 6],
      [6, 5],
      [9, 5],
      [9, 6],
    ],
  };
  const { model } = setup(source),
    back = setup({ ...source, edges: source.edges.map(([a, b]) => [b, a]) }).model;
  assert.equal(model.orders, 4);
  assert.equal(model.source.edges.length, 3);
  assert.deepEqual(model.layers, [["9", "1"], ["6"], ["5"]]);
  assert.equal(back.orders, model.orders);
  assert.equal(back.layers.length, model.layers.length);
  assert.equal(setup({ kind: "topo", nodes: ["任务"], edges: [] }).model.orders, 1);
});

test("回放后只修订变更项，重算加入或删除先修边的影响，不复用旧编号", () => {
  const out = compose(graph),
    prior = { ...readConceptScene(out.html), state: { rank: 5, cursor: 4 }, version: "r1" };
  const source = activeTraceSource(prior);
  assert.equal(source.rank, 5);
  assert.equal(source.at, 4);
  const add = [...graph.edges, ["R", "T"]];
  const modified = reviseStage(prior, { version: "r1", trace: { edges: add } }, "增加 R→T，重新看。");
  assert.equal(modified.verified.evidence.orderCount, 4);
  assert.equal(modified.defaults.rank, 1);
  assert.deepEqual(
    modified.verified.evidence.orders.map((xs) => xs.join("")),
    ["PQRST", "PQRTS", "PRQST", "PRQTS"],
  );
  assert.throws(() => updateTrace(prior, { trace: { edges: add.slice(1) } }, "加入 R→T。"), /保留/);
  assert.throws(() => updateTrace(prior, { trace: { edges: graph.edges } }, "去掉 Q→T。"), /保留/);
  const next = updateTrace(prior, { trace: { edges: graph.edges.slice(0, -1) } }, "去掉 Q→T。");
  assert.equal(setup(next).model.orders, 10);
  assert.equal(updateTrace(prior, { trace: { unit: "天" } }).rank, 5);
  assert.throws(() => updateTrace(prior, { trace: { kind: "sparse" } }));
});

test("18 个独立任务精确定位最后两个编号，示例数量受限，大数相差一也拒绝", () => {
  const source = {
    kind: "topo",
    nodes: Array.from({ length: 18 }, (_, i) => "X" + i),
    edges: [],
    rank: 6402373705728000,
  };
  const { model, input, defaults } = setup(source);
  const f = model.frame(defaults);
  assert.equal(model.orders, source.rank);
  assert.equal(model.layers.length, 1);
  assert.deepEqual(f.order, [...source.nodes].reverse());
  assert.equal(f.branches.length, 18);
  assert.equal(f.branches[0].count, 355687428096000);
  assert.notDeepEqual(f.order, model.frame({ cursor: 1, rank: source.rank - 1 }).order);
  assert.throws(() => checkTraceFrame(input, defaults, { ...f.read, orders: f.read.orders - 1 }));
  const e = compose(source).verified.evidence;
  assert.equal(e.orders.length, 12);
  assert.equal(e.allListed, false);
  assert.deepEqual(e.orders.at(-1), f.order);
  assert.equal(e.ranks.at(-1), source.rank);
});

test("拒绝伪造的结论、位置、控制范围、候选分支和视觉层篡改", () => {
  const { model, input, defaults } = setup();
  for (const patch of [
    { nodes: [] },
    { nodes: new Array(19).fill("Q") },
    { nodes: ["Q", "Q"] },
    { nodes: ["<script>"] },
    { edges: [["P", "Z"]] },
    { edges: [["P", "T", 1]] },
    { candidate: "PQRTS" },
    { rank: null },
    { at: 0 },
    { unit: "年" },
    { rank: 6 },
    { at: 1.2 },
    { orders: 3 },
    { layers: [["Q"]] },
    { verified: true },
  ])
    assert.throws(() => traceModel({ ...graph, ...patch }));
  assert.throws(() => model.frame({ cursor: 1 }));
  assert.throws(() => model.frame({ ...defaults, noise: 1 }));
  const f = model.frame(defaults);
  verifyTopoFrame(input, defaults, f);
  for (const edit of [
    (f) => f.order.splice(1, 3, "T", "Q", "R"),
    (f) => f.branches[0].count++,
    (f) => f.branches[1].from--,
    (f) => f.prefix.push("Q"),
    (f) => f.rank++,
    (f) => f.read.ready++,
  ]) {
    const changed = structuredClone(f);
    edit(changed);
    assert.throws(() => verifyTopoFrame(input, defaults, changed));
  }
  const run = (measurements) =>
    verifyExperiment({ kind: "traceScene", input, parameters: defaults, measurements });
  assert.equal(run(f.read).checked, true);
  for (const key of Object.keys(f.read)) {
    assert.equal(run({ ...f.read, [key]: f.read[key] + 1 }).ok, false);
    const reduced = { ...f.read };
    delete reduced[key];
    assert.equal(run(reduced).ok, false);
  }
  assert.equal(run({ ...f.read, unknown: 0 }).ok, false);
  for (const edit of [
    (s) => s.controls[0].max++,
    (s) => s.landmarks.pop(),
    (s) => s.source.edges.push(["T", "P"]),
  ]) {
    const copy = structuredClone(input);
    edit(copy);
    assert.equal(auditTrace(copy, defaults).ok, false);
  }
  assert.equal(auditTrace(input, { ...defaults, rank: 2 }).ok, false);
});

function permutations(xs) {
  if (!xs.length) return [[]];
  return xs.flatMap((v, i) => permutations(xs.filter((_, j) => j !== i)).map((t) => [v, ...t]));
}
test("四节点 64 种前向边集，独立穷举排列和全部时间分配，逐一比对计数、层数、分支及编号", () => {
  const nodes = ["丙", "甲", "丁", "乙"],
    all = permutations(nodes);
  const pairs = nodes.flatMap((v, i) => nodes.slice(i + 1).map((w) => [v, w]));
  for (let k = 0; k < 64; k++) {
    const edges = pairs.filter((_, i) => k & (1 << i));
    const { model } = setup({ kind: "topo", nodes, edges });
    const legal = all.filter((order) => edges.every(([u, v]) => order.indexOf(u) < order.indexOf(v)));
    assert.equal(model.orders, legal.length);
    let terms = 5;
    for (let t = 0; t < 256; t++) {
      const date = (v) => 1 + ((t >> (2 * nodes.indexOf(v))) & 3);
      if (edges.every(([u, v]) => date(u) < date(v))) terms = Math.min(terms, Math.max(...nodes.map(date)));
    }
    assert.equal(model.layers.length, terms);
    for (let i = 0; i < legal.length; i++)
      for (let cursor = 1; cursor <= 5; cursor++) {
        const f = model.frame({ cursor, rank: i + 1 });
        assert.deepEqual(f.order, legal[i]);
        const extensions = legal.filter((row) => f.prefix.every((v, j) => v === row[j]));
        assert.equal(f.read.remaining, extensions.length);
        for (const b of f.branches)
          assert.equal(b.count, extensions.filter((row) => row[cursor - 1] === b.node).length);
      }
  }
});
