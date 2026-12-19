import test from "node:test";
import assert from "node:assert/strict";
import { traceModel } from "../labs/trace-model.mjs";
import { auditTrace, checkTraceFrame, traceLandmarks } from "./trace-audit.mjs";
import { verifySparseFrame } from "./trace-sparse-audit.mjs";
import { resolveSparse } from "./trace-sparse.mjs";
import { composeStage } from "./stage-tool.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { reviseStage } from "./stage-revision.mjs";

const source = {
  kind: "sparse",
  u: [
    [1, -8],
    [4, -2],
    [10, 3],
  ],
  v: [
    [2, 5],
    [4, 3],
    [9, -1],
    [10, 2],
    [17, 5],
  ],
};
function prepare(raw = source) {
  const model = traceModel(raw);
  const input = { source: model.source, controls: model.controls, landmarks: traceLandmarks(model) };
  const defaults = { cursor: model.controls[0].value };
  const audit = auditTrace(input, defaults);
  assert.equal(audit.ok, true, JSON.stringify(audit.issues));
  assert.equal(audit.samples, model.total);
  return { input, model, defaults, at: (cursor) => model.frame({ cursor }) };
}

test("双指针逐次比较原下标，负贡献抵消仍有两次匹配，先耗尽的一端不继续读", () => {
  const { model, input, at } = prepare();
  assert.equal(model.total, 6);
  assert.deepEqual(
    model.events.map((e) => [e.left[0], e.right[0], e.move, e.product, e.sum]),
    [
      [1, 2, "u", 0, 0],
      [4, 2, "v", 0, 0],
      [4, 4, "both", -6, -6],
      [10, 9, "v", 0, -6],
      [10, 10, "both", 6, 0],
    ],
  );
  assert.deepEqual(model.final, { comparisons: 5, matches: 2, indices: [4, 10], remaining: [0, 1], dot: 0 });
  assert.deepEqual(at(1).read, {
    i: 0,
    j: 0,
    comparisons: 0,
    matches: 0,
    done: 0,
    indexU: 1,
    indexV: 2,
    dot: 0,
  });
  assert.deepEqual(at(6).read, { i: 3, j: 4, comparisons: 5, matches: 2, done: 1, indexV: 17, dot: 0 });
  for (let i = 1; i <= model.total; i++) assert.ok(checkTraceFrame(input, { cursor: i }, at(i).read).checked);
  assert.deepEqual(at(2).event.left, [1, -8]);
  assert.equal(at(4).read.dot, -6);
});

test("空向量、互不相交和末尾匹配只访问真实存储项", () => {
  for (const raw of [
    { ...source, u: [] },
    { ...source, v: [] },
    { ...source, u: [], v: [], size: 0 },
  ]) {
    const { model, at } = prepare(raw);
    assert.equal(model.total, 1);
    assert.equal(at(1).done, true);
    assert.equal(at(1).event, null);
    assert.equal(model.final.dot, 0);
    assert.equal(model.final.comparisons, 0);
  }
  const disjoint = prepare({
    ...source,
    u: [
      [2, 5],
      [8, 3],
    ],
    v: [
      [1, 3],
      [3, 4],
      [9, 5],
    ],
  }).model;
  assert.equal(disjoint.final.matches, 0);
  assert.equal(disjoint.final.comparisons, 4);
  const one = prepare({ ...source, u: [[8, 2.2]], v: [[8, -0.3]], base: 1, size: 8 });
  assert.equal(one.at(2).read.dot, -0.66);
  assert.equal(one.at(2).read.indexU, undefined);
  assert.equal(one.at(2).read.indexV, undefined);
});

test("稀疏归并按项数分配，10¹² 维输入仍只有不超过 m+n−1 次比较", () => {
  const pairs = Array.from({ length: 32 }, (_, i) => [1e12 - 64 + 2 * i, 10000]);
  const raw = { kind: "sparse", size: 1e12, u: pairs, v: pairs.map(([k]) => [k + 1, -10000]) };
  const { model } = prepare(raw);
  assert.equal(model.total, 64);
  assert.equal(model.final.dot, 0);
  assert.equal(traceLandmarks(model).length <= 5, true);
  const denseMatches = prepare({ ...raw, v: pairs }).model;
  assert.equal(denseMatches.final.dot, 3200000000);
  assert.equal(denseMatches.final.indices.length, 32);
  const tiny = prepare({
    ...source,
    u: [
      [0, -0.001],
      [1, 0.001],
    ],
    v: [
      [0, 0.001],
      [1, 0.002],
    ],
  }).model;
  assert.equal(tiny.events[0].sum, -0.000001);
  assert.equal(tiny.final.dot, 0.000001);
});

test("交集只读共同下标，不能伪造点积、指针、中间乘积或终止位置", () => {
  const x = prepare({ ...source, op: "intersection" });
  assert.deepEqual(x.model.final.indices, [4, 10]);
  assert.equal(Object.hasOwn(x.model.final, "dot"), false);
  assert.equal(Object.hasOwn(x.at(3).read, "dot"), false);
  assert.throws(() => checkTraceFrame(x.input, { cursor: 3 }, { ...x.at(3).read, dot: 0 }));
  const { model, input, at, defaults } = prepare();
  const f = at(4);
  for (const event of [
    { ...f.event, move: "v" },
    { ...f.event, product: 6 },
    { ...f.event, left: [5, -2] },
    { ...f.event, i: 5 },
  ]) {
    assert.throws(() => verifySparseFrame(input, { cursor: 4 }, { ...f, event }));
  }
  assert.throws(() => checkTraceFrame(input, { cursor: 4 }, { ...f.read, i: 1 }));
  assert.throws(() => checkTraceFrame(input, { cursor: 6 }, { ...at(6).read, indexU: 0 }));
  assert.throws(() => checkTraceFrame(input, { cursor: 3, j: 2 }, at(3).read));
  assert.throws(() => model.frame({ cursor: 0 }));
  assert.equal(auditTrace({ ...input, landmarks: [2] }, defaults).ok, false);
  assert.equal(auditTrace(input, { cursor: 2 }).ok, false);
});

test("拒绝重复或乱序下标、显式零值、越界、非数和预填计算结果", () => {
  for (const u of [
    null,
    [[1]],
    [
      [0, 1],
      [0, 2],
    ],
    [
      [2, 1],
      [1, 2],
    ],
    [[1, 0]],
    [[1, -0]],
    [[1, 10001]],
    [[1, 0.0001]],
    [[1, Infinity]],
    [[1, "2"]],
    [[-1, 1]],
    [[0.5, 3]],
    Array.from({ length: 33 }, (_, i) => [i, 1]),
  ]) {
    assert.throws(() => traceModel({ ...source, u }));
  }
  for (const patch of [
    { base: 2 },
    { base: 1, u: [[0, -1]] },
    { size: 17 },
    { size: 1e12 + 1 },
    { at: 0 },
    { at: 99 },
    { labels: ["u", "u"] },
    { labels: ["A", "<b>"] },
    { op: "sum" },
    { dot: 0 },
    { i: 0 },
  ]) {
    assert.throws(() => traceModel({ ...source, ...patch }));
  }
});

test("来源复核保留下标、向量名、负号和次序，旧累计序列不能代替非零项", () => {
  const q = "有序稀疏向量点积，X 是 (1,−8)、(4,-2)、(10,3)，Y 是 (2,5)、(4,3)、(9,−1)、(10,2)、(17,5)。";
  const stale = { kind: "series", items: [2, 2, 2] };
  const s = resolveSparse(stale, q);
  assert.deepEqual(s.u, source.u);
  assert.deepEqual(s.v, source.v);
  assert.deepEqual(s.labels, ["X", "Y"]);
  assert.throws(() =>
    resolveSparse(
      {
        ...source,
        u: [
          [1, 8],
          [4, -2],
          [10, 3],
        ],
      },
      q,
    ),
  );
  assert.throws(() => resolveSparse({ ...source, v: source.v.slice(1) }, q));
  assert.throws(() => resolveSparse({ ...source, op: "intersection" }, q));
  assert.throws(() => resolveSparse(stale, "两个稀疏向量的点积如何算？"));
  assert.equal(resolveSparse(stale, "一般的时间序列。"), null);
  const r = composeStage({ title: "双指针", trace: stale }, null, q);
  assert.equal(r.error, undefined, r.displaySummary);
  const prior = { ...readConceptScene(r.html), state: { cursor: 4 }, version: "base" };
  const changed = reviseStage(
    prior,
    { version: "base", trace: { op: "intersection" } },
    "只看二者的非零下标交集",
  );
  assert.equal(changed.error, undefined, changed.displaySummary);
  assert.deepEqual(changed.verified.evidence.final.indices, [4, 10]);
  assert.equal(changed.verified.evidence.final.dot, undefined);
  const revised = reviseStage(prior, { version: "base", trace: { v: [[4, -3]] } }, "第二列改为一个非零项");
  assert.equal(revised.error, undefined, revised.displaySummary);
  assert.equal(revised.verified.evidence.final.dot, 6);
  assert.equal(revised.verified.evidence.initial.cursor, 1);
  assert.deepEqual(revised.verified.evidence.source.u, source.u);
  assert.equal(reviseStage(prior, { version: "base", trace: { v: [[4, 0]] } }, "").error, true);
});

test("穷举五维稀疏支集与稠密点积、对称性和下标平移逐一对照", () => {
  const make = (mask, n) =>
    Array.from({ length: 5 }, (_, i) => (mask & (1 << i) ? (i + 1) * (i % 2 ? -1 : n) : 0));
  const zip = (a) => a.flatMap((x, i) => (x ? [[i, x]] : []));
  for (let a = 0; a < 32; a++)
    for (let b = 0; b < 32; b++) {
      const left = make(a, 1),
        right = make(b, -2),
        u = zip(left),
        v = zip(right);
      const expected = left.reduce((sum, x, i) => sum + x * right[i], 0);
      const model = prepare({ ...source, u, v, size: 5 }).model;
      assert.equal(model.final.dot, expected);
      assert.deepEqual(
        model.final.indices,
        left.flatMap((x, i) => (x && right[i] ? [i] : [])),
      );
      const flip = traceModel({ ...source, u: v, v: u });
      assert.equal(flip.final.dot, expected);
      assert.equal(flip.final.comparisons, model.final.comparisons);
      const shift = (list) => list.map(([k, x]) => [k + 1000, x]);
      const translated = traceModel({ ...source, u: shift(u), v: shift(v) });
      assert.deepEqual(
        translated.events.map((e) => e.sum),
        model.events.map((e) => e.sum),
      );
    }
});
