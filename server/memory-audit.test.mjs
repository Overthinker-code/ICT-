import assert from "node:assert/strict";
import { test } from "node:test";
import { composeStage } from "./stage-tool.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { checkDiscreteFrame, auditDiscrete } from "./discrete-audit.mjs";
import { updateDiscrete } from "./discrete-tool.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

function frames(source) {
  const r = composeStage({ title: "观察结构", discrete: source });
  assert.ok(r.verification?.checked, r.summary);
  const scene = readConceptScene(r.html);
  const model = discreteModel(source);
  assert.equal(model.frames.length, r.verification.samples);
  for (const f of model.frames) {
    const p = { cursor: f.cursor };
    assert.ok(checkDiscreteFrame(scene.input, p, f.read).checked);
    for (const key in f.read) {
      const corrupted = { ...f.read, [key]: f.read[key] + 1 };
      assert.throws(() => checkDiscreteFrame(scene.input, p, corrupted));
    }
  }
  return model.frames;
}
test("环形存储按真实槽号回放，从已满的末态追加，保留拒绝和被占用的格", () => {
  const s = {
    kind: "deque",
    capacity: 3,
    base: 1,
    start: 2,
    events: [
      ["push", "甲"],
      ["push", "乙"],
      ["push", "丙"],
    ],
  };
  const a = frames(s);
  assert.deepEqual(a.at(-1).read, { head: 2, tail: 2, size: 3, free: 0 });
  assert.deepEqual(a.at(-1).slots, ["丙", "甲", "乙"]);
  const changed = updateDiscrete(
    { state: { cursor: 3 }, input: { source: s } },
    { discrete: { append: [["shift"], ["push", "丁"], ["push", "戊"]] } },
  );
  assert.equal(changed.initial, 3);
  assert.equal(s.events.length, 3);
  const b = frames(changed);
  assert.deepEqual(b.slice(0, 4), a);
  assert.ok(b[6].rejected);
  assert.deepEqual(b[6].slots, ["丙", "丁", "乙"]);
  assert.deepEqual(b[6].order, ["乙", "丙", "丁"]);
  assert.deepEqual(b[5].read, b[6].read);
});
test("双端读写跨过零下标，满、空及预留一格的边界分别核算", () => {
  for (let n = 2; n <= 12; n++)
    for (let reserve = 0; reserve <= 1; reserve++)
      for (let start = 0; start < n; start++) {
        const events = [
          ["pop"],
          ["unshift", 1],
          ["push", 2],
          ["unshift", "x"],
          ["shift"],
          ["push", 0],
          ["pop"],
          ["unshift", "y"],
        ];
        const source = { kind: "deque", capacity: n, reserve, start, events };
        const model = discreteModel(source),
          input = { source, controls: model.controls, landmarks: model.steps.map((t) => t.set) };
        assert.ok(auditDiscrete(input, model.defaults).ok);
      }
});
test("并查集只压缩访问路径，按秩和按规模及平局时的两种方向", () => {
  const source = {
    kind: "forest",
    count: 8,
    events: [
      ["union", 1, 2],
      ["union", 3, 4],
      ["union", 5, 6],
      ["union", 7, 8],
      ["union", 6, 7],
      ["union", 2, 4],
      ["union", 1, 5],
      ["find", 8],
      ["compress", 8],
    ],
  };
  const a = frames(source);
  assert.deepEqual(a[8].direct, [1, 1, 1, 3, 1, 5, 5, 7]);
  assert.deepEqual(a[9].direct, [1, 1, 1, 3, 1, 5, 1, 1]);
  assert.deepEqual(a[9].read, { groups: 1, height: 2, changed: 2 });
  for (const rule of ["size", "rank", "first", "second"])
    for (const tie of ["smaller", "larger", "first", "second"]) {
      frames({ ...source, rule, tie, compress: true });
    }
});
test("堆的每次父子交换可见，移除和插入后同独立有序表相同", () => {
  const source = {
    kind: "heap",
    items: [9, 8, 8, 5, 4, 5, 2],
    order: "max",
    tie: "right",
    events: [["remove"], ["insert", 10]],
  };
  const a = frames(source);
  assert.deepEqual(a[1].items, [2, 8, 8, 5, 4, 5]);
  assert.equal(a[1].read.valid, 0);
  assert.deepEqual(a[2].items, [8, 8, 2, 5, 4, 5]);
  assert.deepEqual(a.at(-1).items, [10, 8, 8, 5, 4, 2, 5]);
  frames({ kind: "heap", items: [], events: [["remove"], ["insert", -1], ["remove"]] });
});
test("状态描述不允许命令、越界、异常分支和无关规则", () => {
  for (const bad of [
    { kind: "forest", count: 4, events: [["union", 0, 2]] },
    { kind: "forest", count: 4, events: [["union", 2, 4]], tie: "none" },
    { kind: "deque", capacity: 2, events: [["push", "<img>"]] },
    { kind: "deque", capacity: 4, events: [["pop", 1]] },
    { kind: "heap", items: [4, 3], events: [["remove"]] },
    { kind: "heap", items: [1, 2], events: [["sort"]] },
    { kind: "deque", capacity: 2, events: [["push", 1]], answer: [1] },
  ])
    assert.throws(() => discreteModel(bad));
});
test("操作的目标优先于相似术语，不把圆环、并查集、堆或有缺口的商函数错当作普通序列、合并树和二次式", () => {
  for (const [query, kind] of [
    ["循环队列容量 5，先入队 a 和 b，出队一个，下标怎么移动？", "deque"],
    ["给并查集 7 个节点，合并之后能看看路径压缩吗？", "forest"],
    ["大顶堆 8,5,4,3，弹出根后观察调整。", "heap"],
  ])
    assert.equal(sceneAffinity(query)?.kind, kind);
  for (const query of [
    "写一个支持强制覆盖最早元素的环形缓冲区，容量 8，观察指针。",
    "用一个并查集演示可撤销操作，合并 4 和 7。",
    "最小堆如何从 1 到 6 建堆后取出？",
  ])
    assert.ok(!["deque", "forest", "heap"].includes(sceneAffinity(query)?.kind));
  for (const query of [
    "能把 y=(x²+2x−8)/(x−2) 和两轴交点画清楚吗？",
    "分式约分后有缺口，分子 x²−x 和直线有什么交点？",
  ])
    assert.notEqual(sceneAffinity(query)?.protocol, "intersections");
});
