import test from "node:test";
import assert from "node:assert/strict";
import { discreteModel } from "../labs/discrete-model.mjs";
import { composeStage, stageTool } from "./stage-tool.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { auditDiscrete, checkDiscreteFrame } from "./discrete-audit.mjs";
import { reviseStage, editGuide } from "./stage-revision.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { sceneAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";

const index = { kind: "index", separators: [2, 19], queries: [19, 17] };
const merge = { kind: "merge", weights: [2, 5, 5, 9, 12] };
const portion = {
  kind: "portion",
  groups: [
    { label: "上期", count: 8, total: 10 },
    { label: "下期", count: 20, total: 80 },
  ],
};
const dial = { kind: "dial", divisions: 15, advance: -3, until: 27, start: 7 };
function replay(source) {
  const artifact = composeStage({ title: "操作证据", discrete: source });
  assert.equal(artifact.verification?.ok, true, artifact.summary);
  const scene = readConceptScene(artifact.html);
  assert.equal(scene.kind, "discreteScene");
  assert.deepEqual(scene.input.source, source);
  return { ...scene, state: scene.defaults, version: artifact.scene.version };
}
test("三级搜索在等号、负键、缺失键和页间空隙均遵守左右约定", () => {
  for (const rule of ["left", "right"]) {
    for (const n of [1, 2])
      for (let k = -11; k <= 19; k += 2) {
        const source = { ...index, separators: [k, k + 3].slice(0, n), queries: [k, k - 1], rule };
        const model = discreteModel(source);
        assert.equal(model.initial.read.route, rule === "right" ? 2 : 1);
        assert.equal(model.initial.read.hits, 1);
        for (let query = model.controls[0].min; query <= model.controls[0].max; query++) {
          const { read } = model.frame({ query });
          checkDiscreteFrame({ source }, { query }, read);
        }
      }
  }
  const exact = {
    kind: "index",
    separators: [22],
    queries: [22, 13],
    pages: [
      [[4], [12]],
      [[22, 44], [45], [50]],
    ],
  };
  const { input, defaults } = replay(exact);
  assert.equal(discreteModel(exact).example, false);
  const f = discreteModel(exact).frame({ query: 13 });
  assert.deepEqual(f.read, { route: 1, leaf: 2, hits: 0, pages: 3 });
  assert.equal(auditDiscrete({ ...input, landmarks: [] }, defaults).ok, false);
  assert.throws(() => checkDiscreteFrame(input, { query: 13 }, { ...f.read, hits: 1 }));
});
test("每一步二叉合并与双队列一致，全树带权路径与前缀码正确", () => {
  for (let n = 2; n < 10; n++)
    for (let k = 1; k <= 24; k++) {
      const source = {
        ...merge,
        weights: Array.from({ length: n }, (_, i) => 1 + (((5 * i + 1) * k) % 13) / 7),
      };
      const plan = discreteModel(source);
      for (let cursor = 0; cursor < n; cursor++) {
        checkDiscreteFrame({ source }, { cursor }, plan.frame({ cursor }).read);
      }
    }
  const a = replay(merge);
  const read = discreteModel(merge).frame({ cursor: 4 }).read;
  assert.equal(read.cost, 73);
  assert.throws(() => checkDiscreteFrame(a.input, { cursor: 4 }, { ...read, cost: read.cost + 1 }));
});
test("数量和百分点分开比较，对照数可以在零与分母之间移动", () => {
  const scene = replay(portion);
  const model = discreteModel(portion);
  assert.deepEqual(model.initial.read, { first: 80, current: 25, difference: 12, points: -55 });
  for (let count = 0; count <= 80; count++) {
    const { read } = model.frame({ count });
    checkDiscreteFrame(scene.input, { count }, read);
    const observed = deriveObservation(scene, { count });
    for (const [key, value] of Object.entries(read)) assert.ok(Math.abs(observed[key] - value) < 1e-10);
  }
});
test("整步角位移保留方向与周数，循环只在可达刻度取值", () => {
  const plan = discreteModel(dial);
  assert.equal(plan.period, 5);
  assert.deepEqual(plan.frame({ cursor: 7 }).read, { total: -504, phase: 216, position: 1, rounds: 1 });
  for (let divisions = 2; divisions <= 60; divisions++)
    for (const advance of [-1000, -8, -1, 1, 7, 211]) {
      const source = { ...dial, divisions, start: 1, advance, until: 1000 };
      const model = discreteModel(source);
      for (const cursor of [0, 1, 11, model.period, 999, 1000]) {
        checkDiscreteFrame({ source }, { cursor }, model.frame({ cursor }).read);
      }
    }
});
test("修订沿用实际操作，禁止版本串用、伪造量值和无效端点", () => {
  const prior = { ...replay(dial), state: { cursor: 15 } };
  assert.match(editGuide(prior), /discrete/);
  const patch = (discrete) => reviseStage(prior, { version: prior.version, discrete });
  assert.equal(patch({ advance: 2 }).defaults.cursor, 15);
  assert.equal(patch({ until: 5 }).defaults.cursor, 5);
  for (const bad of [merge, { answer: 5 }, { advance: 0 }, { start: 15 }, { until: 0 }, { initial: 1.3 }]) {
    assert.ok(patch(bad).error, JSON.stringify(bad));
  }
  const invalid = [
    { ...merge, weights: [0, 5] },
    {
      ...index,
      pages: [
        [[5], [5]],
        [[9], [12]],
      ],
    },
    { ...index, separators: [3, 2] },
    { ...portion, groups: [{ ...portion.groups[0], count: 80 }, portion.groups[1]] },
    { ...merge, labels: ["<i>", "B", "C", "D", "E"] },
  ];
  for (const discrete of invalid) assert.ok(composeStage({ title: "无效题设", discrete }).error);
});
test("一次建模只给相关结构的输入约束，冲突问题交给完整计划", () => {
  const full = [{ function: { name: "x", parameters: stageTool.inputSchema } }];
  for (const [note, kind] of [
    ["B+ tree root 8, show lookup 9", "index"],
    ["从 3、2、1、5 的频率生成 Huffman 编码", "merge"],
    ["甲50人有25个，乙120人有40个，人数和比例变化有何区别", "portion"],
    ["转盘每一步前进 9 个格中的 2 格，推进5次后是什么角度", "dial"],
  ]) {
    const focus = sceneAffinity(note);
    assert.equal(focus?.kind, kind, note);
    assert.match(stagePrompt(focus), new RegExp(kind));
    const [item] = focusedDefinitions(focus, full, new Map([["x", stageTool]]));
    assert.deepEqual(item.function.parameters.properties.discrete.properties.kind.enum, [kind]);
    assert.equal(item.function.parameters.properties.trace, undefined);
  }
  for (const text of [
    "B+ 树插入 5，什么情况下会分裂？",
    "哈夫曼权重1 2 3，给出三叉最优编码",
    "只给结论，转盘每步走 4 个格，角度多少",
  ]) {
    assert.notEqual(sceneAffinity(text)?.protocol, "discrete");
  }
});
