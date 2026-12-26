import test from "node:test";
import assert from "node:assert/strict";
import { heapTrace } from "../labs/heap-model.mjs";
import { checkHeap } from "./heap-audit.mjs";

test("从最后一个非叶节点建堆，先比较兄弟，再比较父子", () => {
  const input = { values: [4, 10, 3, 5, 1] };
  const { frames } = heapTrace(input);
  const first = frames.findIndex((f) => f.phase === "extract");
  const row = (f) => f.order.map((id) => input.values[id]);
  assert.equal(frames[0].phase, "start");
  assert.deepEqual(frames[1].active, [3, 4]);
  assert.deepEqual(frames[2].active, [1, 3]);
  assert.equal(frames[first - 1].phase, "build");
  assert.deepEqual(row(frames[first - 1]), [10, 5, 3, 4, 1]);
  assert.deepEqual(row(frames[first]), [1, 5, 3, 4, 10]);
  assert.equal(frames[first].size, 4);
  assert.equal(frames[first + 1].phase, "sift");
  assert.deepEqual(frames.at(-1).read, { comparisons: 12, swaps: 9, sorted: 5 });
});

test("同值不按标签比较。一次首尾交换可以改变重复键的原顺序", () => {
  const { frames, tag } = heapTrace({ values: [3, 3, 2] });
  assert.deepEqual(frames[0].order.map(tag), ["3A", "3B", "2"]);
  assert.deepEqual(frames.at(-1).order.map(tag), ["2", "3B", "3A"]);
  const equal = heapTrace({ values: [4, 4, 4, 4] });
  assert.equal(equal.frames.findLast((f) => f.phase === "build").read.swaps, 0);
  assert.deepEqual(equal.frames.at(-1).order.map(equal.tag), ["4B", "4C", "4D", "4A"]);
});

test("两种方向、奇偶堆长、负数、小数、重复键和极值逐帧回放", () => {
  const samples = Array.from({ length: 11 }, (_, j) =>
    Array.from({ length: j + 2 }, (_, i) => (((i * 17 + j) % 7) - 3) / 2),
  );
  samples.push([Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE, -0, 0]);
  for (const descending of [true, false])
    for (const values of samples) {
      const input = { values, descending };
      const { frames } = heapTrace(input);
      const expected = values.slice().sort((a, b) => (descending ? b - a : a - b));
      assert.equal(frames.filter((f) => f.phase === "extract").length, values.length - 1);
      for (const [step, f] of frames.entries()) {
        assert.ok(checkHeap(input, { step }, f.read).checked);
        assert.equal(f.read.sorted, values.length - f.size);
        assert.ok(f.order.slice(f.size).every((id, i) => values[id] === expected[i + f.size]));
      }
    }
});

test("拒绝越界步骤、非法输入及伪造的测量值", () => {
  for (const values of [[], [0], Array(13).fill(1), Array(2), [0, Infinity], [NaN, 1], ["3", 1], null])
    assert.throws(() => heapTrace({ values }), RangeError);
  const input = { values: [0, -1, 0] };
  assert.throws(() => heapTrace({ ...input, descending: "false" }), RangeError);
  const { frames } = heapTrace(input);
  const step = frames.length - 1,
    { read } = frames[step];
  for (const metric of Object.keys(read))
    assert.throws(() => checkHeap(input, { step }, { ...read, [metric]: read[metric] + 1 }));
  for (const cursor of [-1, 0.5, frames.length]) assert.throws(() => checkHeap(input, { step: cursor }, read));
});
