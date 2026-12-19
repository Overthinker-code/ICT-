import test from "node:test";
import assert from "node:assert/strict";
import { traceModel } from "../labs/trace-model.mjs";
import { auditTrace, checkTraceFrame, traceLandmarks } from "./trace-audit.mjs";
import { verifyRouteFrame } from "./trace-route-audit.mjs";
import { activeRouteSource, resolveRoute, reviseRoute, routeSource } from "./trace-route.mjs";
import { composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

// The direct label is initially worse than either detour. A local change
// makes both detours tie after the earlier one already got a predecessor.
const graph = {
  kind: "dijkstra",
  source: "P",
  target: "Z",
  edges: [
    ["P", "Z", 12],
    ["P", "Q", 1],
    ["P", "R", 7],
    ["Q", "Z", 8],
    ["Q", "R", 2],
    ["R", "Z", 3],
  ],
};
function board(raw = graph) {
  const model = traceModel(raw),
    { source, controls, total } = model;
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  const input = { source, controls, landmarks: traceLandmarks(model) };
  const frame = (patch) => model.frame({ ...defaults, ...patch });
  return { model, defaults, input, state: defaults, total, frame };
}
const ready = (raw) => {
  const x = board(raw);
  const audit = auditTrace(x.input, x.defaults);
  assert.ok(audit.ok && audit.checked, JSON.stringify(audit.issues));
  return x;
};
test("Dijkstra recomputes every strict improvement and distinguishes target discovery from removal", () => {
  const { frame, total } = ready();
  assert.equal(total, 5);
  assert.deepEqual(frame({ cursor: 1 }).read, { taken: 0, improved: 0, fixed: 0 });
  assert.deepEqual(frame({}).read, { taken: 1, improved: 3, fixed: 0, distance: 12 });
  assert.deepEqual(frame({ cursor: 3 }).route, ["P", "Q", "Z"]);
  const f = frame({ cursor: total });
  assert.deepEqual(f.route, ["P", "Q", "R", "Z"]);
  assert.deepEqual(f.final.history, [12, 9, 6]);
  assert.equal(f.final.count, 1);
  assert.equal(f.final.settledAt, total);
  const ties = frame({ weight4: 5, cursor: 4 });
  assert.deepEqual(ties.final.history, [12, 6]);
  assert.deepEqual(ties.final.selected, ["P", "Q", "Z"]);
  assert.deepEqual(ties.final.alternatives, [["P", "Q", "R", "Z"]]);
  assert.equal(ties.events[0].result, "equal");
  assert.equal(ties.events[0].via, "Q");
  assert.equal(ties.read.fixed, 0);
  assert.equal(frame({ cursor: total }).final.count, 1);
});

test("source lexemes, directedness, all named edges and strict comparison are checked against the question", () => {
  const question =
    "有向图只有这些边 P→Z 为12，P→Q 为1，P→R 为7，Q→Z 权重8，Q→R 为2，R→Z 为3。从 P 出发，Dijkstra 求 Z 的暂定距离和最终路径。";
  const s = routeSource(question);
  assert.deepEqual(s.edges, graph.edges);
  assert.deepEqual(resolveRoute({ kind: "series", items: [99] }, question), s);
  assert.deepEqual(resolveRoute(graph, question), s);
  for (const patch of [
    { source: "R" },
    { target: "R" },
    { directed: false },
    { edges: graph.edges.slice(0, 5) },
    { edges: [...graph.edges, ["R", "X", 1]] },
    { edges: [...graph.edges.slice(0, 5), ["R", "Z", 2]] },
    { edges: [...graph.edges.slice(0, 5), ["Z", "R", 3]] },
    {
      edges: [
        ["P", "Z", 12],
        ["P", "Q", 1],
        ["Q", "Z", 8],
        ["P", "Y", 3],
        ["Q", "Y", 1],
        ["Y", "Z", 2],
      ],
    },
  ])
    assert.throws(() => resolveRoute({ ...graph, ...patch }, question));
  assert.throws(() => resolveRoute(graph, question + "相等时也改前驱。"));
  assert.throws(() => resolveRoute({ kind: "series", items: [1, 2] }, "请用 Dijkstra 更新暂定距离"));
  assert.equal(resolveRoute({ kind: "series", items: [1, 2] }, "请画连续两天的销量"), null);
  const untied = routeSource("无向图中，从 X 到 Y 的最短路，边是 (Y, X, 0.25)。");
  assert.equal(untied.directed, false);
  assert.equal(board(untied).frame({}).final.distance, 0.25);
});

test("stage edit uses the active graph even if a model resends the old distance sequence or edge list", () => {
  const result = composeStage({ title: "逐步松弛", trace: graph });
  assert.equal(result.error, undefined, result.displaySummary);
  const original = readConceptScene(result.html);
  const version = "g4";
  const prior = { ...original, version, state: { ...original.defaults, cursor: 5, weight1: 10.25 } };
  const question = "把 Q 到 Z 的权重由 8 改为 5，其他边照旧，最终路径是什么？";
  const expected = [10.25, 6];
  for (const trace of [{ kind: "series", items: [12, 9, 6] }, graph, { weights: [["P", "Z", 99]] }]) {
    const revised = reviseStage(prior, { version, trace }, question);
    assert.equal(revised.error, undefined, revised.displaySummary);
    const { evidence } = revised.verified;
    assert.deepEqual(evidence.final.history, expected);
    assert.deepEqual(evidence.final.selected, ["P", "Q", "Z"]);
    assert.deepEqual(evidence.final.alternatives, [["P", "Q", "R", "Z"]]);
    assert.match(evidence.answer, /程序选中 P → Q → Z/);
    assert.match(evidence.answer, /P → Q → R → Z 也长 6/);
    const lab = readConceptScene(revised.html);
    assert.equal(lab.defaults.weight1, 10.25);
    assert.equal(lab.defaults.weight4, 5);
    assert.equal(lab.defaults.cursor, 5);
  }
  assert.equal(activeRouteSource(prior).edges[0][2], 10.25);
  assert.equal(prior.input.source.edges[0][2], 12);
  const next = reviseRoute(prior, {
    weights: [
      ["Q", "Z", 0],
      ["Q", "R", 0.0001],
    ],
  });
  assert.deepEqual(
    next.edges.map((e) => e[2]),
    [10.25, 1, 7, 0, 0.0001, 3],
  );
  assert.equal(next.at, 5);
  for (const bad of [
    "把 X 到 Z 的权重改为3",
    "把 Q 到 Z 的权重改为 -1",
    "把 Q 到 Z 的权重从9改为1",
    "把 Z 到 Q 的权重改为3",
  ])
    assert.ok(reviseStage(prior, { version, trace: { weights: [["Q", "Z", 1]] } }, bad).error, bad);
});

test("equal labels use declared vertex priority, not edge input order or floating-point noise", () => {
  const s = {
    kind: "dijkstra",
    source: "x",
    target: "t",
    nodes: ["x", "b", "a", "t"],
    edges: [
      ["x", "a", 0.1],
      ["x", "b", 0.1],
      ["a", "t", 0.2],
      ["b", "t", 0.2],
    ],
  };
  const { frame } = ready(s);
  assert.deepEqual(frame({ cursor: 3 }).tie, ["b", "a"]);
  assert.deepEqual(frame({}).final.selected, ["x", "b", "t"]);
  assert.deepEqual(ready({ ...s, edges: s.edges.toReversed() }).frame({}).final, frame({}).final);
  assert.deepEqual(ready({ ...s, nodes: ["x", "a", "b", "t"] }).frame({}).final.selected, ["x", "a", "t"]);
  const decimal = ready({ ...s, edges: [...s.edges, ["x", "t", 0.3]] }).frame({}).final;
  assert.deepEqual(decimal.selected, ["x", "t"]);
  assert.equal(decimal.count, 3);
  assert.equal(decimal.distance, 0.3);
  assert.equal(ready({ ...s, edges: [...s.edges, ["x", "t", 0.2999]] }).frame({}).final.count, 1);
});

test("zero-weight cycles count distinct simple paths separately from walks, including late ties", () => {
  const s = {
    kind: "dijkstra",
    source: "q",
    target: "r",
    nodes: ["q", "r", "s", "t"],
    edges: [
      ["q", "r", 1],
      ["q", "s", 1],
      ["s", "r", 0],
      ["s", "t", 0],
      ["t", "s", 0],
      ["t", "r", 0],
    ],
  };
  const { frame } = ready(s);
  const final = frame({ cursor: 3 }).final;
  assert.equal(final.settledAt, 3);
  assert.deepEqual(final.selected, ["q", "r"]);
  assert.equal(final.count, 3);
  assert.equal(final.zeroCycle, true);
  const loop = ready({ ...s, source: "s", target: "s", edges: [["s", "s", 0]] }).frame({}).final;
  assert.deepEqual(loop.history, [0]);
  assert.deepEqual(loop.selected, ["s"]);
  assert.equal(loop.zeroCycle, true);
  assert.equal(loop.count, 1);
  assert.equal(
    ready({
      ...s,
      edges: [
        ["q", "r", 1],
        ["q", "s", 0],
        ["s", "s", 0],
      ],
    }).frame({}).final.zeroCycle,
    false,
  );
});

test("directed unreachable targets omit all current distance readings, undirected reverse edges work", () => {
  const s = { kind: "dijkstra", source: 1, target: 2, edges: [[2, 1, 3]] };
  const { frame, defaults, input, total } = ready(s);
  assert.equal(total, 2);
  const f = frame({});
  assert.deepEqual(f.route, []);
  assert.equal(f.final.distance, null);
  assert.equal(f.final.count, 0);
  assert.equal(f.read.distance, undefined);
  assert.equal(f.read.fixed, 0);
  assert.throws(() => checkTraceFrame(input, defaults, { ...f.read, distance: 0 }));
  const u = ready({ ...s, directed: false });
  assert.deepEqual(u.frame({}).route, ["1", "2"]);
  const changed = reviseRoute(u, { weights: [[1, 2, 0]] });
  assert.deepEqual(changed.edges, [["2", "1", 0]]);
  assert.equal(ready(changed).frame({}).final.distance, 0);
});

test("invalid graphs, incompatible revisions and forged replay frames fail closed", () => {
  for (const edge of [
    ["P", "Q"],
    ["P", "Q", null],
    ["P", "Q", true],
    ["P", "Q", -1],
    ["P", "Q", NaN],
    ["P", "Q", 0.00001],
    ["P", "Q", 1e6 + 1],
  ])
    assert.throws(() => board({ ...graph, edges: [edge] }));
  for (const patch of [
    { nodes: ["P", "Z"] },
    { directed: "true" },
    { at: 0 },
    { at: 6 },
    { history: [12, 9, 6] },
    { edges: [...graph.edges, graph.edges[0]] },
    { edges: [...graph.edges, ["Z", "P", 1]], directed: false },
  ])
    assert.throws(() => board({ ...graph, ...patch }));
  const b = ready(),
    { input, defaults, frame } = b;
  const shot = frame({});
  assert.ok(checkTraceFrame(input, defaults, shot.read).checked);
  assert.throws(() => checkTraceFrame(input, { cursor: 2 }, shot.read));
  assert.throws(() => checkTraceFrame(input, { ...defaults, weight1: -1 }, shot.read));
  assert.throws(() => checkTraceFrame(input, defaults, { ...shot.read, fixed: 1 }));
  assert.throws(() => checkTraceFrame(input, defaults, { ...shot.read, other: 0 }));
  assert.equal(auditTrace(input, { ...defaults, weight1: 9 }).ok, false);
  const state = { ...defaults, cursor: 5, weight4: 5 };
  const good = frame(state);
  for (const fake of [
    { ...good, parents: [] },
    { ...good, history: [] },
    { ...good, final: { ...good.final, selected: good.final.alternatives[0] } },
    { ...good, final: { ...good.final, count: 1 } },
    { ...good, final: { ...good.final, alternatives: [good.route] } },
  ])
    assert.throws(() => verifyRouteFrame(input, state, fake));
  for (const patch of [
    {},
    { weights: null },
    {
      weights: [
        ["P", "Z", 0],
        ["P", "Z", 1],
      ],
    },
    { weights: [["Z", "Q", 1]] },
    { weights: [], edges: [] },
  ])
    assert.throws(() => reviseRoute(b, patch));
});

test("weighted graph metamorphisms agree with exhaustive simple path enumeration", () => {
  let seed = 471;
  const rand = (k) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % k;
  };
  for (let i = 0; i < 80; i++) {
    const n = 2 + rand(5),
      nodes = Array.from({ length: n }, (_, i) => "v" + i),
      directed = i % 2 === 0,
      edges = [];
    for (const a of nodes)
      for (const b of nodes) if ((directed || a <= b) && rand(10) < 4) edges.push([a, b, rand(4)]);
    if (!edges.length) edges.push([nodes[0], nodes[1], 1]);
    const s = { kind: "dijkstra", nodes, edges, directed, source: nodes[0], target: nodes.at(-1) };
    const b = board(s),
      state = { ...b.defaults, cursor: b.total },
      shot = b.frame(state);
    verifyRouteFrame(b.input, state, shot);
    let best = Infinity,
      count = 0;
    const walk = (a, path, cost) => {
      if (a === s.target) {
        if (cost < best) {
          best = cost;
          count = 0;
        }
        if (cost === best) count++;
        return;
      }
      for (const [u, v, w] of edges) {
        const next = u === a ? v : !directed && v === a ? u : null;
        if (next && !path.includes(next)) walk(next, [...path, next], cost + w);
      }
    };
    walk(s.source, [s.source], 0);
    assert.equal(shot.final.count, count);
    assert.equal(shot.final.distance, count ? best : null);
    const scaled = board({ ...s, edges: edges.map(([a, b, w]) => [a, b, w * 7]) }).frame({}).final;
    assert.deepEqual(scaled.selected, shot.final.selected);
    assert.deepEqual(
      scaled.history,
      shot.final.history.map((v) => v * 7),
    );
  }
});
