import { test } from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { editGuide, reviseStage } from "./stage-revision.mjs";
import { traceModel } from "../labs/trace-model.mjs";
import { liveConcept, verifyConcept } from "./experiment-probes.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";
import { currentObservation, canVerify } from "./lab-replay.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { deriveObservation } from "./scene-observation.mjs";
const cache = { kind: "cache", items: [4, 5, 2, 4, 6, 4], capacity: 3, at: 4 };
const order = {
  kind: "arrange",
  items: [2, 8, 2],
  operations: [
    ["reverse", 1, 3],
    ["pop"],
    ["shift"],
    ["push", 5],
    ["unshift", 3],
    ["move", 1, 3],
    ["swap", 2, 3],
  ],
};
const cases = [
  [{ kind: "grid", shape: [4, 7], base: 0, order: "column", at: 10 }, 56, { row: 2, column: 3, number: 9 }],
  [
    {
      kind: "scan",
      cells: [
        [1, -2, 3, 4],
        [-4, 5, -6, 8],
      ],
      kernel: [
        [1, -1],
        [0, 2],
      ],
      stride: 2,
      at: 2,
    },
    4,
    { row: 1, column: 3, output: 15 },
  ],
  [
    {
      kind: "scan",
      cells: [
        [-1, -2, -3],
        [-4, -5, -6],
      ],
      shape: [2, 3],
      op: "max",
    },
    2,
    { row: 1, column: 1, output: -1 },
  ],
  [
    { kind: "window", items: ["甲", "甲", "丙", "甲", "乙"], width: 3, at: 2 },
    3,
    { left: 2, right: 4, output: 2 },
  ],
  [
    { kind: "window", items: [-2, 7, -1, 0, 6, 1], width: 3, at: 2, stride: 2, op: "mean" },
    2,
    { left: 3, right: 5, output: 5 / 3 },
  ],
  [cache, 12, { hit: 1, hits: 1, misses: 3, slots: 3 }],
  [order, 14, { count: 3, size: 3, swaps: 0 }],
  [
    {
      kind: "cycle",
      items: ["春", "夏", "秋", "冬"],
      start: 7,
      until: 16,
      at: 7,
      changes: [
        [9, -2],
        [12, 1],
      ],
    },
    10,
    { tick: 13, position: 2, stride: 1 },
  ],
];
for (const [trace, samples, expected] of cases) {
  test(
    "离散模型 " + trace.kind + " " + (trace.op ?? "") + " 保存、重新生成、复算、回放与错误读数拦截",
    () => {
      const a = composeStage({ title: "观察过程", trace });
      assert.equal(a.scene?.type, "traceScene", a.summary);
      const item = readConceptScene(a.html);
      assert.equal(verifyConcept(item).samples, samples);
      assert.ok(a.html.includes("data-interactive-timeline"));
      const data = conceptSource(a.html);
      assert.deepEqual(readConceptScene(refreshConceptView(data)), item);
      const { kind, input, defaults: parameters } = item;
      const { measurements } = liveConcept(kind, input, parameters);
      assert.deepEqual(measurements, expected);
      const observation = deriveObservation(item, parameters);
      for (const [key, value] of Object.entries(expected))
        assert.ok(Math.abs(observation[key] - value) < 1e-10);
      assert.ok(verifyExperiment({ kind, input, parameters, measurements }).ok);
      const falseValue = { ...measurements, [Object.keys(measurements)[0]]: 100 };
      assert.equal(verifyExperiment({ kind, input, parameters, measurements: falseValue }).ok, false);
      const row = {
        server: a.server,
        tool: a.tool,
        html: data,
        defaults: JSON.stringify(a.defaults),
        parameter_keys: JSON.stringify(a.parameterKeys),
        measurement_keys: JSON.stringify(a.measurementKeys),
        scene: JSON.stringify(a.scene),
      };
      assert.ok(canVerify(row));
      assert.deepEqual(
        currentObservation(row, { values: parameters, measurements: falseValue }).measurements,
        expected,
      );
      assert.equal(verifyConcept({ ...item, input: { ...input, landmarks: [1000] } }).ok, false);
    },
  );
}
test("缓存命中后的两种次序和同值元素身份有别", () => {
  const model = traceModel(cache);
  assert.deepEqual(model.frame({ cursor: 5, view: 0 }).after, [2, 4, 6]);
  assert.deepEqual(model.frame({ cursor: 5, view: 1 }).after, [5, 2, 6]);
  assert.equal(model.frame({ cursor: 6, view: 0 }).read.hits, 2);
  assert.equal(model.frame({ cursor: 6, view: 1 }).read.hits, 1);
  const seq = traceModel(order);
  assert.deepEqual(
    seq.frame({ cursor: 1, view: 1 }).after.map((x) => x.id),
    [3, 2, 1],
  );
  assert.deepEqual(
    seq.frame({ cursor: 7, view: 0 }).after.map((x) => x.value),
    [8, 3, 5],
  );
  assert.throws(() => model.frame({ cursor: 2.5, view: 0 }));
});
test("保持已选择的策略与当前步，缩短序列按末步重算，不能降级为旧结果", () => {
  const a = composeStage({ title: "比较", trace: cache }, null, "请逐式证明");
  assert.equal(a.verified.solvedByConstraint, false);
  const prior = { ...readConceptScene(a.html), version: a.scene.version, state: { cursor: 5, view: 1 } };
  assert.match(editGuide(prior), /capacity/);
  const change = { version: prior.version, trace: { items: [7, 2, 7, 4], capacity: 2 } };
  const next = reviseStage(prior, change, "缩短序列");
  assert.equal(next.scene?.type, "traceScene", next.summary);
  const revised = readConceptScene(next.html);
  assert.equal(revised.input.source.policy, "fifo");
  assert.deepEqual(revised.defaults, { cursor: 4, view: 1 });
  assert.equal(next.verified.evidence.initial.evicted, 7);
  assert.equal(reviseStage(prior, { ...change, version: "wrong" }).error, true);
  assert.equal(reviseStage(prior, { ...change, trace: { kind: "scan" } }).error, true);
  assert.equal(reviseStage(prior, { ...change, motion: {} }).error, true);
  assert.deepEqual(prior.input.source, cache);
});
test("未识别的字段、形状、越界状态和多余参数不会被静默忽略", () => {
  for (const trace of [
    { kind: "__proto__" },
    { kind: ["grid"], shape: [3, 3] },
    { ...cache, capacity: 0 },
    { ...cache, at: 7 },
    { ...cache, items: [1, "1"] },
    { ...cache, answers: [2, 1] },
    { ...order, operations: [["pop", null]] },
    { ...order, operations: [["swap", 2, 2]] },
    { kind: "arrange", items: [], operations: [["pop"]] },
    { kind: "window", items: [1, 2], width: 1, op: "unknown" },
    { kind: "scan", cells: [[1, 2], [2]], shape: [1, 1] },
    { kind: "scan", cells: [[1, 2]], kernel: [[2]], shape: [1, 1, 1] },
    { kind: "scan", cells: [[1, 2]], shape: [1, 3] },
    { kind: "scan", cells: [[1]], kernel: [[2]], op: "max" },
    { kind: "cycle", items: ["秋", "冬"], until: 101 },
    {
      kind: "cycle",
      items: ["秋", "冬"],
      until: 9,
      changes: [
        [5, 1],
        [2, 1],
      ],
    },
  ])
    assert.equal(composeStage({ trace }).error, true, JSON.stringify(trace));
});
