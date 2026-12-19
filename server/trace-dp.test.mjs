import assert from "node:assert/strict";
import { test } from "node:test";
import { traceModel } from "../labs/trace-model.mjs";
import { activeTraceSource } from "./trace-tool.mjs";
import { composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { tableCheck } from "./trace-dp-audit.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { verifyConcept } from "./experiment-probes.mjs";
import { currentObservation } from "./lab-replay.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";

function compile(trace) {
  const artifact = composeStage({ title: "递推表", trace });
  assert.equal(artifact.scene?.type, "traceScene", artifact.summary);
  assert.ok(artifact.verification?.checked);
  const input = readConceptScene(artifact.html);
  assert.deepEqual(input, readConceptScene(refreshConceptView(conceptSource(artifact.html))));
  return { artifact, prior: { ...input, version: artifact.scene.version } };
}

const pointGrid = { kind: "paths", shape: [4, 6] };

test("只收原始输入，拒绝越界坐标、错行列、重复障碍和预填答案", () => {
  for (const bad of [
    { ...pointGrid, shape: [2.5, 1] },
    { ...pointGrid, shape: [0, 1] },
    { ...pointGrid, shape: [11, 1] },
    { ...pointGrid, shape: [3] },
    { ...pointGrid, blocked: [[1, 0]] },
    { ...pointGrid, blocked: [[5, 4]] },
    { ...pointGrid, blocked: [[3, 4], [3, 4]] },
    { ...pointGrid, blocked: [3, 4] },
    { ...pointGrid, blocked: null },
    { ...pointGrid, moves: ["right", "up"] },
    { ...pointGrid, table: [[1, 1]] },
    { ...pointGrid, at: 25 },
    { kind: "lcs", a: "", b: "abc" },
    { kind: "lcs", a: "0123456789abc", b: "123" },
    { kind: "lcs", a: [1, "1"], b: [2, 3] },
    { kind: "lcs", a: "abc", b: ["b"] },
    { kind: "lcs", a: "abc", b: "c", solution: "c" },
    { kind: "lcs", a: "abc", b: "c", at: 1.5 },
  ]) assert.equal(composeStage({ trace: bad }).error, true, JSON.stringify(bad));
});

test("路径逐行填表，首行首列、回退、全部路线和手动封点可复算", () => {
  const model = traceModel(pointGrid);
  const frame = (cursor, controls) => model.frame({ cursor, ...controls });
  assert.equal(frame(1).read.ways, 1);
  assert.deepEqual(frame(6).predecessors, [[1, 5]]);
  assert.deepEqual(frame(7).predecessors, [[1, 1]]);
  assert.deepEqual(frame(9).predecessors, [[1, 3], [2, 2]]);
  const before = frame(19);
  const { count, route } = frame(24);
  assert.equal(count, 56);
  assert.deepEqual(route.at(-1), [4, 6]);
  assert.deepEqual(frame(19), before);
  const routes = new Set();
  for (let sample = 1; sample <= count; sample++) {
    const f = frame(24, { sample });
    routes.add(JSON.stringify(f.route));
    assert.equal(tableCheck(pointGrid)({ cursor: 24, sample }, f).ways, count);
  }
  assert.equal(routes.size, count);
  const changed = frame(9, { wall2: 4 });
  assert.deepEqual(changed.read, { row: 2, column: 3, ways: 0, obstacles: 1, totalWays: 26 });
  assert.deepEqual(changed.predecessors, []);
  assert.equal(changed.table[3][3], 3);
  assert.equal(changed.table[2][4], 1);
  assert.equal(frame(24).count, 56);
  assert.throws(() => frame(24, { sample: 27, wall2: 4 }));
  assert.throws(() => frame(24, { wall2: 64 }));
  assert.throws(() => frame(24, { wall2: 1.5 }));
});

test("矩形与退化点阵、多障碍、道路切断和边界极值", () => {
  for (const [shape, blocked, answer] of [
    [[1, 1], [], 1],
    [[1, 1], [[1, 1]], 0],
    [[1, 5], [[1, 2]], 0],
    [[7, 1], [], 1],
    [[3, 2], [[2, 1]], 1],
    [[5, 8], [[5, 8]], 0],
    [[3, 3], [[1, 2], [2, 1]], 0],
    [[10, 10], [], 48620],
  ]) {
    const { artifact } = compile({ kind: "paths", shape, blocked });
    const { final } = artifact.verified.evidence;
    assert.equal(final.read.totalWays, answer);
    assert.equal(final.shortestSteps, answer ? shape[0] + shape[1] - 2 : null);
    assert.equal(final.route.length, answer ? shape[0] + shape[1] - 1 : 0);
  }
});

test("穷举小点阵全部封闭组合，以实际走法检查多障碍去重和路线序号", () => {
  const s = { kind: "paths", shape: [3, 4] }, m = traceModel(s);
  const reference = tableCheck(s);
  for (let mask = 0; mask < 4096; mask++) {
    const p = { cursor: 12, wall1: mask & 15, wall2: (mask >> 4) & 15, wall3: mask >> 8 };
    const paths = [];
    function walk(r, c, path) {
      if (r > 3 || c > 4 || mask & (1 << ((r - 1) * 4 + c - 1))) return;
      const line = [...path, [r, c]];
      if (r === 3 && c === 4) paths.push(line);
      else { walk(r + 1, c, line); walk(r, c + 1, line); }
    }
    walk(1, 1, []);
    const f = m.frame(p);
    assert.equal(f.count, paths.length);
    assert.deepEqual(reference(p, f), f.read);
    const seen = new Set(paths.map((line) => JSON.stringify(line)));
    for (let sample = 1; sample <= f.count; sample++)
      assert(seen.delete(JSON.stringify(m.frame({ ...p, sample }).route)));
    assert.equal(seen.size, 0);
  }
});

test("障碍编辑按当前棋盘继续，版本冲突或改坏输入时保留原件", () => {
  const { prior } = compile(pointGrid);
  prior.state = { ...prior.defaults, cursor: 10, wall2: 4, wall3: 8 };
  const saved = structuredClone(prior);
  assert.deepEqual(activeTraceSource(prior).blocked, [[2, 3], [3, 4]]);
  const revise = (trace) => reviseStage(prior, { version: prior.version, trace });
  const next = revise({ at: 21 });
  assert.deepEqual(next.verified.stage.source.blocked, [[2, 3], [3, 4]]);
  assert.equal(next.defaults.cursor, 21);
  assert.equal(revise({ shape: [2, 3] }).error, true);
  assert.equal(revise({ kind: "lcs" }).error, true);
  assert.equal(reviseStage(prior, { version: "stale", trace: { blocked: [] } }).error, true);
  const clear = revise({ blocked: [] });
  assert.equal(clear.verified.evidence.final.read.totalWays, 56);
  assert.equal(clear.defaults.cursor, 24);
  assert.deepEqual(prior, saved);
});

test("最长公共子序列按内容去重，重复字符、空解、中文和短标签可用", () => {
  for (const [a, b, length, values] of [
    ["ABACA", "AABCA", 4, ["AACA", "ABCA"]],
    ["AAAA", "AA", 2, ["AA"]],
    ["AA", "CC", 0, [""]],
    ["春风雨", "风春雨", 2, ["春雨", "风雨"]],
    ["🔷🌙", "🌙🔷", 1, ["🌙", "🔷"]],
    [[2, 1, 3], [1, 2, 3], 2, [[2, 3], [1, 3]]],
    [["ab", "a", "bc"], ["a", "bc", "ab"], 2, [["a", "bc"]]],
  ]) {
    const { artifact } = compile({ kind: "lcs", a, b });
    const { final } = artifact.verified.evidence;
    assert.equal(final.read.totalLength, length);
    assert.equal(final.read.totalDistinct, values.length);
    assert.deepEqual(new Set(final.examples), new Set(values));
    assert(final.table[0].every((v) => v === 0) && final.table.every((r) => r[0] === 0));
  }
});

test("二元字母表穷举短串，逐解检查回溯顺序、去重与长度", () => {
  const strings = Array.from({ length: 30 }, (_, i) => (i + 2).toString(2).slice(1));
  for (const a of strings) for (const b of strings) {
    const source = { kind: "lcs", a, b };
    const m = traceModel(source), ref = tableCheck(source);
    for (let sample = 1; sample <= m.frame({}).count; sample++) {
      const p = { sample, cursor: m.total }, f = m.frame(p);
      assert.deepEqual(ref(p, f), f.read);
      assert.equal(f.solution.length, f.read.length);
      assert.deepEqual(f.matches.map(([i]) => a[i - 1]), f.solution);
      assert.deepEqual(f.matches.map(([, j]) => b[j - 1]), f.solution);
    }
  }
});

test("篡改表格、前驱、匹配位置或离散读数均无法通过复核", () => {
  const s = { kind: "lcs", a: "BAC", b: "ABC" };
  const { prior: { kind, input, defaults } } = compile(s);
  const m = traceModel(s), f = m.frame(defaults);
  const independent = tableCheck(s);
  assert.throws(() => independent(defaults, { ...f, matches: [] }));
  assert.throws(() => independent(defaults, { ...f, predecessors: [] }));
  assert.throws(() => independent(defaults, { ...f, table: [[]] }));
  const verify = (parameters, measurements) => verifyExperiment({ kind, input, parameters, measurements });
  assert(verify(defaults, f.read).ok);
  assert(!verify(defaults, { ...f.read, length: f.read.length + 1e-9 }).ok);
  assert(!verify({ ...defaults, sample: 0 }, f.read).ok);
  assert(!verifyConcept({ kind, input, defaults: { ...defaults, extra: 2 } }).ok);
  assert(!verifyConcept({ kind, input: { ...input, controls: [] }, defaults }).ok);
});

test("保存、重放和独立读数都采用手动障碍状态", () => {
  const { artifact } = compile(pointGrid);
  const row = {
    server: artifact.server, tool: artifact.tool, html: conceptSource(artifact.html),
    defaults: JSON.stringify(artifact.defaults), parameter_keys: JSON.stringify(artifact.parameterKeys),
    measurement_keys: JSON.stringify(artifact.measurementKeys), scene: JSON.stringify(artifact.scene),
  };
  const values = { ...artifact.defaults, cursor: 9, wall2: 4 };
  const measurements = currentObservation(row, { values, measurements: { ways: 100, totalWays: 100 } }).measurements;
  assert.equal(measurements.ways, 0);
  assert.equal(measurements.totalWays, 26);
  assert.equal(measurements.obstacles, 1);
});
