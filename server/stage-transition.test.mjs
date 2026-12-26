import test from "node:test";
import assert from "node:assert/strict";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { editGuide, reviseStage } from "./stage-revision.mjs";
import { scanStage, checkStageFrame } from "./stage-audit.mjs";
import { normalizeStage } from "./stage-recovery.mjs";
import { evaluateTransitionQueries } from "./stage-query.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { transferPick, transferStatus } from "../labs/stage-transition-view.mjs";
import { camera } from "../labs/stage-layout.mjs";

const close = (x, y) => assert.ok(Math.abs(x - y) <= 1e-10 * Math.max(1, Math.abs(y)), x + " != " + y);
const args = (t) => ({ title: "库存流向", system: { transition: t } });
const flow = {
  labels: ["库房", "在途", "签收", "退回"],
  initial: [80, 0, 0, 0],
  matrix: [
    ["25%", null, 0, 0],
    [0, 0, "2/3", "1/3"],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
  unit: "件",
  steps: 6,
};

test("多路流量从条件求解，残差补齐且严格区分首次超过和首次达到", () => {
  const raw = args(flow),
    before = structuredClone(raw);
  const model = normalizeStage(raw);
  assert.deepEqual(normalizeStage(model), model);
  assert.deepEqual(before, raw);
  assert.equal(model.system.transition.matrix[0][1], 0.75);
  const lab = stageLab(raw);
  assert.equal(lab.verification.samples, 7);
  const compiled = stageCompiler(lab.input);
  for (const turn of [4, 1, 5, 6, 0, 2]) {
    const read = compiled.frame({ turn }).measurements;
    close(read.p0, 80 * 0.25 ** turn);
    close(read.p1, turn ? 60 * 0.25 ** (turn - 1) : 0);
    close(read.absorbed, 80 - read.p0 - read.p1);
    close(read.p2, (read.absorbed * 2) / 3);
    assert.ok(checkStageFrame(lab.input, { turn }, read).checked);
  }
  const queries = [
    { read: "absorbed", op: "above", value: 60 },
    { read: "absorbed", op: "atLeast", value: 60 },
    { read: "p1", op: "at", value: 3 },
    { read: "p1", op: "at", value: 0.5 },
    { read: "p9", op: "max" },
  ];
  const answers = evaluateTransitionQueries(lab.input, queries);
  assert.equal(answers.length, 3);
  assert.equal(answers[0].runs[0].first.at, 3);
  assert.equal(answers[1].runs[0].first.at, 2);
  close(answers[2].value, 3.75);
  const tool = composeStage({ ...raw, queries });
  assert.ok(tool.html);
  assert.deepEqual(tool.verified.evidence.answers, answers);
  const evidence = tool.verified.evidence.transition;
  assert.equal(evidence.byStep.length, 7);
  close(evidence.eventual[0].amount, 160 / 3);
  close(evidence.eventual[1].amount, 80 / 3);
  assert.deepEqual(stageLab(tool.verified.stage).input, lab.input);
});

test("终态边界剔除永不吸收的闭类，列向量声明转成行向量但禁止通过猜测转置", () => {
  const source = {
    labels: ["入口", "缓存", "循环", "归档"],
    orientation: "columns",
    initial: [1, 0, 0, 0],
    matrix: [
      [0, 0, 0, 0],
      [0.6, 0, 1, 0],
      [0, 1, 0, 0],
      [0.4, 0, 0, 1],
    ],
    steps: 80,
  };
  const artifact = composeStage(args(source));
  assert.equal(artifact.verified.verification.samples, 81);
  assert.deepEqual(artifact.verified.evidence.transition.eventual, [
    { state: "归档", key: "p3", amount: 0.4 },
  ]);
  const r = evaluateTransitionQueries(stageLab(args(source)).input, [{ read: "p2", op: "at", value: 78 }]);
  assert.equal(r[0].value, 0.6);
  assert.throws(() => stageLab(args({ ...source, orientation: "rows" })), /比例之和/);
});

test("逐次验算能捕捉总量不变但流向、读数、前一帧和图中份额被篡改的状态", () => {
  const { input } = stageLab(args(flow));
  for (const corrupt of [
    (d) => {
      d.values.find((v) => v.key === "p2").expr = "massAt(3,turn)";
      d.values.find((v) => v.key === "p3").expr = "massAt(2,turn)";
    },
    (d) => (d.values.find((v) => v.key === "prev1").expr = "massAt(1,turn)"),
    (d) => (d.objects.find((o) => o.type === "guide").to = "R3"),
    (d) => (d.objects[2].fill = "0.5"),
    (d) => (d.points[1].x = -1),
    (d) => (d.readings.at(-1).expr = "p2"),
  ]) {
    const bad = structuredClone(input);
    corrupt(bad);
    assert.throws(() => scanStage(bad), /核对|流向/);
  }
});

test("不归一化相互矛盾的给定量，拒绝多解、非法数值、附加绘图和非法时间位置", () => {
  for (const change of [
    { matrix: [[0, 0, 0, 0], ...flow.matrix.slice(1)] },
    { matrix: [[0.5, null, null, 0], ...flow.matrix.slice(1)] },
    { matrix: [[-0.2, 0.2, 0.5, 0.5], ...flow.matrix.slice(1)] },
    { matrix: [[0.1, 0.2, 0.3, 0.5], ...flow.matrix.slice(1)] },
    { initial: [0, 0, 0, 0] },
    { initial: [0, 1, "1/0", 1] },
    { labels: ["a", "b", "b", "c"] },
    { steps: 81 },
    { steps: 1.1 },
    { start: 10 },
    { start: -0.5 },
    { orientation: "auto" },
  ])
    assert.throws(() => stageLab(args({ ...flow, ...change })));
  assert.throws(() => stageLab({ ...args(flow), values: [{ key: "p2", expr: 666 }] }), /重复/);
  assert.throws(() => stageLab({ ...args(flow), system: { transition: flow, unknowns: ["a"] } }), /不可/);
});

test("逐行局部修订保留操作步，修订失败不污染已保存场景", () => {
  const prior = { ...stageLab(args(flow)), version: "old", state: { turn: 4 } },
    before = structuredClone(prior);
  assert.match(editGuide(prior), /"transition"/);
  const revised = reviseStage(prior, {
    version: "old",
    transition: { row: { index: 1, shares: [0, 0, 0.25, null] } },
  });
  assert.ok(revised.html);
  assert.equal(revised.verified.controls[0].value, 4);
  close(revised.verified.values.p2.value, (80 - 80 / 64) * 0.25);
  const next = reviseStage(prior, { version: "old", transition: { steps: 2 } });
  assert.equal(next.verified.controls[0].value, 2);
  assert.ok(
    reviseStage(prior, { version: "old", transition: { row: { index: 1, shares: [1, 1, 1, 1] } } }).error,
  );
  assert.deepEqual(prior, before);
});

test("七态稠密网络、长时回放和标记定位保持一致", () => {
  const spec = {
    labels: Array.from("ABCDEFG"),
    initial: Array(7).fill(10),
    matrix: Array.from({ length: 7 }, () => Array(7).fill("1/7")),
    steps: 80,
  };
  const { input } = stageLab(args(spec));
  assert.equal(input.objects.length, 64);
  const shot = stageCompiler(input).frame({ turn: 76 });
  const view = camera(input.bounds, 665, 355);
  const at = view.screen(shot.points.cursor);
  assert.equal(transferPick(view, shot, input.transition, at).turn, 76);
  assert.equal(transferPick(view, shot, input.transition, { x: at.x, y: at.y - 500 }).key, undefined);
  assert.match(transferStatus(input.transition, shot, "R1"), /来源/);
  assert.match(transferStatus(input.transition, shot, "L2"), /去向/);
  assert.doesNotMatch(transferStatus(input.transition, shot, "R1"), /\.\d{3}/);
  close(shot.measurements.p5, 10);
});
