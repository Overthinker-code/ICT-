import assert from "node:assert/strict";
import test from "node:test";
import { discreteModel } from "../labs/discrete-model.mjs";
import { checkDiscreteFrame, auditDiscrete } from "./discrete-audit.mjs";
import { updateDiscrete } from "./discrete-tool.mjs";
import { composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const queue = {
  kind: "deque",
  capacity: 3,
  start: 2,
  items: ["甲"],
  events: [["push", "乙"], ["shift"], ["push", "丙"], ["push", "丁"]],
};
const heap = { kind: "heap", items: [0, 2, 1, 6, 4, 3], events: [["remove"]] };
function open(source, cursor = 0) {
  const result = composeStage({ title: "交互式结构", discrete: source });
  assert.equal(result.error, undefined, result.displaySummary);
  return { ...readConceptScene(result.html), state: { cursor }, version: "r" };
}
function extend(prior, append) {
  const result = reviseStage(prior, { version: "r", discrete: { append } }, "沿用上轮结果继续");
  assert.equal(result.error, undefined, result.displaySummary);
  const lab = readConceptScene(result.html);
  const model = discreteModel(lab.input.source);
  const audit = auditDiscrete(lab.input, lab.defaults);
  assert.equal(audit.ok, true, JSON.stringify(audit.issues));
  for (const f of model.frames)
    assert.equal(checkDiscreteFrame(lab.input, { cursor: f.cursor }, f.read).checked, true);
  return { lab, model, evidence: result.verified.evidence };
}
test("队列追加从原末态开始，先前浏览位置不改变承接点，失败步骤没有副作用", () => {
  for (const old of [0, 2, 4]) {
    const p = open(queue, old);
    const { model, evidence, lab } = extend(p, [["push", "未写"], ["shift"], ["push", "戊"]]);
    assert.equal(model.resumeAt, 4);
    assert.equal(lab.defaults.cursor, 4);
    assert.deepEqual(
      lab.input.landmarks,
      [4, 5, 6, 7].map((cursor) => ({ cursor })),
    );
    assert.deepEqual(model.initial.order, ["乙", "丙", "丁"]);
    assert.deepEqual(model.initial.slots, ["乙", "丙", "丁"]);
    assert.deepEqual(model.frame({ cursor: 5 }).order, model.initial.order);
    assert.equal(model.frame({ cursor: 5 }).rejected, true);
    assert.deepEqual(evidence.initial.order, model.initial.order);
    assert.equal(evidence.history[0].step, 4);
    assert.equal(evidence.history[1].rejected, true);
    assert.deepEqual(evidence.final.order, ["丙", "丁", "戊"]);
    assert.deepEqual(model.frame({ cursor: 0 }).order, ["甲"]);
    assert.equal(p.input.source.events.length, 4);
  }
});
test("堆承接的是操作结束帧，并区分新增、全程和未开始三种读数", () => {
  const p = open(heap, 1);
  const { model, evidence, lab } = extend(p, [["insert", -3]]);
  assert.equal(model.resumeAt, 3);
  assert.equal(lab.defaults.cursor, 3);
  assert.deepEqual(evidence.start.items, [1, 2, 3, 6, 4]);
  assert.equal(evidence.initial.read.swaps, 1);
  assert.equal(evidence.initial.read.addedSwaps, 0);
  assert.equal(evidence.final.read.swaps, 3);
  assert.equal(evidence.final.read.addedSwaps, 2);
  assert.deepEqual(
    evidence.history.map((f) => f.read.addedSwaps),
    [0, 0, 1, 2, 2],
  );
  assert.match(evidence.answer, /本次追加交换 2 次/);
  assert.match(evidence.answer, /全程累计交换 3 次/);
  const final = model.frames.at(-1);
  assert.throws(() => checkDiscreteFrame(lab.input, { cursor: final.cursor }, { ...final.read, swaps: 2 }));
  assert.throws(() =>
    checkDiscreteFrame(lab.input, { cursor: final.cursor }, { ...final.read, addedSwaps: 3 }),
  );
  const { addedSwaps, ...without } = final.read;
  assert.throws(() => checkDiscreteFrame(lab.input, { cursor: final.cursor }, without));
  assert.throws(() =>
    checkDiscreteFrame(lab.input, { cursor: 1 }, { ...model.frames[1].read, addedSwaps: 0 }),
  );
});
test("再次追问以最近一次末态为边界，累计量不丢失，原操作仍可回看", () => {
  const a = extend(open(heap), [["insert", -3]]);
  const prior = { ...a.lab, state: { cursor: 1 }, version: "r" };
  const b = extend(prior, [["remove"], ["insert", 0]]);
  assert.equal(b.lab.defaults.cursor, a.model.frames.length - 1);
  assert.equal(b.evidence.initial.read.swaps, 3);
  assert.equal(b.evidence.initial.read.addedSwaps, 0);
  assert.equal(b.evidence.final.read.swaps - 3, b.evidence.final.read.addedSwaps);
  assert.deepEqual(b.evidence.initial.items, a.evidence.final.items);
  assert.equal(b.model.frame({ cursor: 0 }).read.swaps, 0);
  const c = extend(open({ kind: "heap", items: [], events: [["remove"]] }), [["insert", 7]]);
  assert.equal(c.evidence.initial.read.addedSwaps, 0);
  assert.equal(c.evidence.final.read.swaps, 0);
});
test("完整事件前缀等同追加，仅替换数据或改变初始条件时清除旧边界", () => {
  const p = open(queue);
  const changed = updateDiscrete(p, { discrete: { events: [...queue.events, ["shift"]] } });
  assert.equal(changed.initial, 4);
  assert.equal(changed.resume, 4);
  const active = open(changed);
  const replacement = updateDiscrete(active, { discrete: { events: [["shift"]] } });
  assert.equal(Object.hasOwn(replacement, "resume"), false);
  assert.equal(updateDiscrete(active, { discrete: { capacity: 5 } }).resume, undefined);
  const stated = updateDiscrete(active, { discrete: { append: [["pop"]], initial: 1 } });
  assert.equal(stated.initial, 1);
  assert.equal(stated.resume, 5);
  assert.throws(() => updateDiscrete(active, { discrete: { resume: 1 } }));
  for (const resume of [null, -1, 0, 1.25, 4, 5]) assert.throws(() => discreteModel({ ...queue, resume }));
});
test("旧堆和队列归档未声明追加，保留原始步骤与读数结构", () => {
  for (const s of [queue, heap]) {
    const model = discreteModel({ ...s, initial: 0 });
    assert.equal(model.initial.cursor, 0);
    assert.equal(model.resumeAt, undefined);
    assert.equal(model.steps[0].label, "初态");
    assert.equal(Object.hasOwn(model.quantities, "addedSwaps"), false);
  }
});
