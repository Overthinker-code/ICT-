import { test } from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { auditDiscrete, checkDiscreteFrame } from "./discrete-audit.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { sceneAffinity, sheetAffinity } from "./scene-affinity.mjs";
const names = ["白", "蓝"];
function sample(bins, options = {}) {
  const source = { kind: "draws", names, bins, ...options };
  const item = composeStage({ title: "条件与分支", discrete: source });
  assert.ok(item.verification?.checked, item.summary);
  const lab = readConceptScene(item.html);
  const model = discreteModel(source);
  assert.equal(item.verification.samples, 16 * bins.length);
  for (let choice = 0; choice < 16 * bins.length; choice++) {
    const f = model.frame({ choice });
    assert.ok(checkDiscreteFrame(lab.input, { choice }, f.read).checked);
    for (const key in f.read)
      assert.throws(() =>
        checkDiscreteFrame(lab.input, { choice }, { ...f.read, [key]: f.read[key] - 0.01 }),
      );
  }
  return model;
}
test("路径顺序可分可合，第二次的分母随抽取规则变化", () => {
  const m = sample([{ label: "袋子", counts: [3, 4] }]);
  assert.equal(m.initial.rate, "4/7");
  const f = m.frame({ choice: m.select(0, true, 4) });
  assert.equal(f.rate, "24/49");
  assert.equal(f.paths[1].rate, "12/49");
  assert.equal(f.paths[2].rate, "12/49");
  assert.equal(f.paths[1].nextRate, "4/7");
  assert.equal(m.initial.paths[1].nextRate, "2/3");
});
test("切换来源时同步核对联合概率、事件总概率与条件下来源", () => {
  const model = sample(
    [
      { label: "西", counts: [1, 2], weight: 3 },
      { label: "东", counts: [3, 1], weight: 2 },
    ],
    { target: "someA" },
  );
  assert.equal(model.initial.rate, "2/3");
  assert.ok(Math.abs(model.initial.total - 0.8) < 1e-9);
  assert.ok(Math.abs(model.initial.posterior - 0.5) < 1e-9);
  const f = sample(
    [
      { label: "左", counts: [0, 4] },
      { label: "右", counts: [0, 6] },
    ],
    { target: "AA" },
  );
  assert.equal(f.initial.posterior, null);
  assert.equal(f.initial.paths[1].nextRate, "—");
});
test("条数守恒，任一来源的抽取数可由其余数组成的组合数独立复核", () => {
  for (let a = 0; a <= 12; a++)
    for (let b = 0; b <= 12; b++) {
      if (a + b < 2) continue;
      const source = { kind: "draws", names, bins: [{ label: "货架", counts: [a, b] }] };
      const { controls, steps, defaults } = discreteModel(source);
      assert.ok(auditDiscrete({ source, controls, landmarks: steps.map((t) => t.set) }, defaults).ok);
    }
});
test("抽取次数、未知类别或混用权重不能回退为二类等概率", () => {
  for (const bins of [
    [{ label: "圆球", counts: [1, 0] }],
    [{ label: "甲", counts: [2, 2, 2] }],
    [
      { label: "甲", counts: [5, 8], weight: 1 },
      { label: "乙", counts: [1, 2] },
    ],
    [
      { label: "甲", counts: [3, 1] },
      { label: "甲", counts: [1, 2] },
    ],
  ])
    assert.throws(() => discreteModel({ names, kind: "draws", bins }));
  const q = "袋里有八颗白球和五颗蓝球，连续抽两颗，比较放回和不放回下的混色概率。";
  assert.equal(sceneAffinity(q).kind, "draws");
  assert.equal(
    sheetAffinity("解答题中所有问题", { sourceType: "diagram_transcript", excerpt: q, observations: [] })
      .kind,
    "draws",
  );
  assert.notEqual(sceneAffinity("三种颜色的球，不放回取两次的概率怎么计算？")?.kind, "draws");
});
