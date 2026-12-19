import { test } from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { checkDiscreteFrame } from "./discrete-audit.mjs";
import { updateDiscrete } from "./discrete-tool.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const a = { label: "单阈", start: 0, on: { op: "lt", at: 1 } };
const b = { label: "保温", start: 0, on: { op: "lt", at: 1 }, off: { op: "ge", at: 3 } };
const raw = { kind: "switches", rules: [a, b], samples: [1, 0, 2, 1, 0, 3, 0, 0] };
test("同一原始采样作用于多路回差比较，严格不等号、保持和连续触发分别计数", () => {
  const r = composeStage({ title: "比较热控", discrete: raw });
  assert.ok(r.verification?.checked, r.summary);
  const scene = readConceptScene(r.html);
  const model = discreteModel(raw);
  assert.deepEqual(
    r.verified.evidence.channels.map((x) => x.activated),
    [
      [2, 5, 7],
      [2, 7],
    ],
  );
  assert.deepEqual(
    r.verified.evidence.channels.map((x) => x.released),
    [[3, 6], [6]],
  );
  assert.deepEqual(r.verified.evidence.firstDifferentSample, {
    sample:3,reading:2,
    states:[{label:"单阈",before:1,after:0},{label:"保温",before:1,after:1}],
  });
  assert.deepEqual(r.verified.evidence.channels[1].states, [0, 0, 1, 1, 1, 1, 0, 1, 1]);
  for (let i = 0; i <= raw.samples.length; i++) {
    const p = { cursor: i };
    const { read } = model.frame(p);
    assert.ok(checkDiscreteFrame(scene.input, p, read).checked);
    for (const key in read) {
      assert.throws(() => checkDiscreteFrame(scene.input, p, { ...read, [key]: read[key] + 1 }));
    }
  }
  const after = updateDiscrete(
    { state: { cursor: 6 }, input: { source: raw } },
    { discrete: { append: [-2, 4] } },
  );
  assert.equal(after.initial, 6);
  assert.equal(after.samples.length, 10);
  assert.equal(discreteModel(after).frame({ cursor: 10 }).read.fall0, 3);
  assert.equal(raw.samples.length, 8);
});
test("同值双开区间是合法保持，闭区间重叠与无界或伪造输入必须拒绝", () => {
  const threshold = { ...a, start: 1, off: { op: "gt", at: 1 } };
  assert.equal(discreteModel({ ...raw, rules: [threshold] }).frame({ cursor: 1 }).read.state0, 1);
  for (const off of [
    { op: "ge", at: 0 },
    { op: "lt", at: 6 },
    { op: "le", at: 1 },
    { op: "eq", at: 1 },
  ])
    assert.throws(() => discreteModel({ ...raw, rules: [{ ...a, off }] }));
  for (const bad of [
    { samples: [2, NaN] },
    { samples: Array(50).fill(0) },
    { rows: [] },
    { rules: [a, a] },
    { initial: 9 },
  ])
    assert.throws(() => discreteModel({ ...raw, ...bad }));
});
test("识别二态启停序列，不套用在有额外延时、连续计数的控制器上", () => {
  const q = "温控继电器采样为 8, 9, 8, 8, 11, 13, 8。低于 9 接通，高于 11 断开，画一下过程";
  assert.equal(sceneAffinity(q)?.kind, "switches");
  assert.notEqual(sceneAffinity(q + "，但必须连续满足两次")?.kind, "switches");
});
