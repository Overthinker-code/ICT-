import assert from "node:assert/strict";
import test from "node:test";
import { composeStage } from "./stage-tool.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { checkDiscreteFrame, auditDiscrete } from "./discrete-audit.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { sceneAffinity, stagePrompt } from "./scene-affinity.mjs";
import { updateDiscrete } from "./discrete-tool.mjs";

function full(source) {
  const r = composeStage({ title: "相对数量", discrete: source });
  assert.ok(r.verification?.ok, r.summary);
  const scene = readConceptScene(r.html);
  assert.deepEqual(scene.input.source, source);
  const model = discreteModel(source);
  assert.ok(auditDiscrete(scene.input, scene.defaults).ok);
  for (let cursor = 0; cursor <= model.controls[0].max; cursor++) {
    const p = { cursor },
      m = model.frame(p).read;
    assert.equal(checkDiscreteFrame(scene.input, p, m).checked, true);
    for (const k of Object.keys(m)) {
      assert.throws(() => checkDiscreteFrame(scene.input, p, { ...m, [k]: m[k] + 0.001 }));
    }
  }
  return model;
}
test("等量分取保留共同单位、末尾余段和分母，修改后不重置已选份数", () => {
  const source = { kind: "parts", total: "17/6", unit: "米", piece: "5/12" };
  const m = full(source);
  assert.equal(m.ticks, 34);
  assert.equal(m.grid, "1/12");
  assert.equal(m.segments.length, 6);
  assert.equal(m.frame({ cursor: 6 }).read.left, 1 / 3);
  const updated = updateDiscrete(
    { state: { cursor: 4 }, input: { source } },
    { discrete: { piece: "7/12" } },
  );
  assert.equal(full(updated).initial.cursor, 4);
  assert.equal(full({ ...source, total: 1, piece: "1/48" }).frame({ cursor: 48 }).read.left, 0);
});

test("连续按余量分取不会偷换分母，可穿插定量与原量百分比", () => {
  const source = {
    kind: "parts",
    total: 90,
    cuts: [{ rest: "1/3" }, { amount: 6 }, { whole: "1/10" }, { rest: "1/5" }],
  };
  const m = full(source);
  assert.equal(m.frame({ cursor: 4 }).read.left, 36);
  assert.equal(m.segments.at(-1).remaining, "2/5");
  for (let k = 2; k <= 24; k++)
    for (let j = 1; j < k; j++) {
      const model = discreteModel({
        kind: "parts",
        total: 1,
        cuts: [{ whole: j + "/" + k }, { rest: "1/2" }],
      });
      assert.equal(model.frame({ cursor: 2 }).read.left, (k - j) / (2 * k));
    }
});
test("按权重配色，不能用标签长度代替实际长度", () => {
  const s = {
    kind: "parts",
    weights: [
      { name: "铝", weight: "2.5" },
      { name: "镁", weight: 5 },
      { name: "锰", weight: "1/2" },
    ],
  };
  const m = full(s);
  assert.equal(m.segments[2].left, 15 / 16);
  assert.equal(m.segments[2].right, 1);
  assert.equal(m.frame({ cursor: 1 }).read.percent, 31.25);
});
test("数轴合并小数和等值分数，负数顺序正确，密集数仍按数值作图", () => {
  const m = full({ kind: "marks", values: ["2/5", "-1.100", "0.4", "-0.051", "-1", "-0.05"] });
  const decimal = full({ kind: "marks", values: ["0.805", "0.800", "0.75"] });
  assert.equal(decimal.ordered[2].gap, "0.005");
  assert.equal(decimal.ordered[1].gap, "0.05");
  assert.equal(m.ordered.length, 5);
  assert.deepEqual(m.ordered[4].labels, ["2/5", "0.4"]);
  assert.equal(m.ordered[3].distance, 0.001);
  assert.ok(Math.abs(m.ordered[3].u - m.ordered[2].u - 1 / 1500) < 1e-14);
});
test("分取场景拒绝不可能的切分、冲突参照、恶意标记和非法精度", () => {
  for (const bad of [
    { piece: 0 },
    { piece: "2/0" },
    { piece: "1/500" },
    { piece: "1/4", cuts: [{ amount: 1 }] },
    { cuts: [{ rest: -1 }] },
    { cuts: [{ rest: 1 }, { amount: 1 }] },
    { cuts: [{ amount: 1, whole: 1 }] },
    { cuts: [{ whole: "2/3" }, { whole: "2/3" }] },
    { cuts: [{ rest: "1/2", name: "<img>" }] },
  ])
    assert.throws(() => discreteModel({ kind: "parts", total: 1, ...bad }));
  for (const values of [
    [1, 1],
    ["1/0", 5],
    [-2, Infinity],
    [1, "2.5e0"],
    [2, "  "],
    [1, "1.00001", 42],
  ])
    assert.throws(() => discreteModel({ kind: "marks", values }));
});
test("分取与标数只在明确的数量关系下收窄工具选择", () => {
  const asks = new Map([
    ["数轴上标出 9/8、1.12 和 1.2，谁小？", "marks"],
    ["先拿走原量的四分之一，余下又取走一半，给我画图。", "parts"],
    ["四又二分之一米的彩带，每 3/4 米一段，画给我看看。", "parts"],
  ]);
  for (const [q, kind] of asks) {
    const focus = sceneAffinity(q);
    assert.equal(focus?.kind, kind, q);
    assert.ok(stagePrompt(focus).includes(kind));
  }
  for (const q of [
    "请解一元一次不等式 2x>4 并用数轴标出解集",
    "不画图，吃掉一半再分掉三分之一。",
    "用图解释分段函数的一阶导数",
    "数轴上比较 1、3 两处的电场强度",
  ])
    assert.ok(!["marks", "parts"].includes(sceneAffinity(q)?.kind), q);
});
