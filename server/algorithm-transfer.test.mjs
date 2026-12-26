import assert from "node:assert/strict";
import test from "node:test";
import { mergeTrace } from "../labs/merge-model.mjs";
import { checkMerge } from "./merge-audit.mjs";
import { conceptLab, buildConceptArtifact } from "./concept-lab.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { liveConcept, verifyConcept } from "./experiment-probes.mjs";
import { algorithmLesson } from "./algorithm-lesson.mjs";
import { binaryInputs } from "./discrete-inputs.mjs";
import { neutralizationLesson } from "./neutralization.mjs";

function checked(query, kind, previous) {
  const lab = conceptLab(query, previous);
  assert.equal(lab?.kind, kind, query);
  assert.equal(verifyConcept(lab)?.ok, true, query);
  return lab;
}

test("归并逐帧校验重复键、比较次数和写入次数，拒绝伪读数", () => {
  for (const descending of [true, false]) {
    for (let size = 2; size <= 12; size++) {
      const values = Array.from({ length: size }, (_, i) => ((i * 7 + size) % 4) - 2);
      const input = { values, descending };
      const { root, frames } = mergeTrace(input);
      assert.deepEqual(
        root.sorted,
        values.map((_, i) => i).sort((i, j) => (descending ? -1 : 1) * (values[i] - values[j]) || i - j),
      );
      for (const [step, f] of frames.entries()) {
        assert.equal(checkMerge(input, { step }, f.read).checked, true);
      }
      const step = frames.length - 1;
      assert.throws(() => checkMerge(input, { step }, { ...frames[step].read, writes: 0 }), /写入/);
    }
  }
});

test("归并保留符号、重复身份和排序方向，残缺题设不截取部分输入", () => {
  const lab = checked("归并排序把 [4,−1,4,5,2.5] 降序排列，两个4谁先到？", "mergeSort");
  assert.deepEqual(lab.input, { values: [4, -1, 4, 5, 2.5], descending: true });
  assert.match(lab.steps.at(-1)[2], /4A、4B/);
  for (const data of ["[1,2,x]", "[x,1,2]", "[4,3,1.2.4]", "[2,3] [0,4]", "4,5米", "[1,2,3] 第4项改为7"])
    assert.equal(algorithmLesson("演示归并排序 " + data), null, data);
  assert.equal(algorithmLesson("只回答时间复杂度，不用画归并排序 [4,2,1]"), null);
});

test("页面置换保留末项和 01 标签，不猜非空缓存的初始状态", () => {
  const a = checked("LRU缓存容量 2，访问序列 A,B,A,C 的命中率是多少？", "traceScene");
  assert.deepEqual(a.input.source.items, ["A", "B", "A", "C"]);
  assert.match(a.opening, /LRU 命中 1 次，未命中 3 次/);
  const b = checked("容量 2 的 FIFO，按 01、1、01、2 顺序来。回看淘汰过程。", "traceScene");
  assert.deepEqual(b.input.source.items, ["01", "1", "01", "2"]);
  for (const tail of ["A,A,B，已缓存B", "[1,2,3", "A,B,-2", "A B C，另有 3 个请求"])
    assert.equal(algorithmLesson("容量为3，LRU，访问 " + tail), null, tail);
});

test("范围扫描沿用保存过的树和叶链，每张经过的叶页都进入讲解", () => {
  const a = checked(
    "B+ 树根键 10、35，叶页[2,4]→[7,8]→[10,12]→[20,30]→[35,36]→[48]，范围扫描 [5,35]",
    "discreteScene",
  );
  const stored = readConceptScene(buildConceptArtifact(a).html);
  const b = checked("沿用刚才的 B+ 树，范围扫描 8 至 36，含左端不含右端", "discreteScene", stored);
  assert.deepEqual(b.input.source.pages, a.input.source.pages);
  assert.deepEqual(b.input.source.separators, [10, 35]);
  assert.deepEqual(b.input.source.range, [8, 36]);
  assert.equal(b.input.source.bounds, "[)");
  assert.match(b.steps.map((s) => s[2]).join(""), /叶页 2.*叶页 3.*叶页 4.*叶页 5/);
  const c = checked("B+树，查找 [8,35] 内所有键", "discreteScene");
  assert.deepEqual(c.input.source.range, [8, 35]);
  assert.equal(algorithmLesson("沿用上次的 B+ 树，范围扫描 [3,8]"), null);
});

test("二分不混淆首次命中和多目标比较，数值约束完整保留", () => {
  const a = checked("升序数组 -11 -4 -4 0 7，二分查找最左边的 -4，下标从1开始", "binary");
  assert.equal(a.input.mode, "first");
  assert.equal(a.input.base, 1);
  assert.equal(a.defaults.target, -4);
  assert.equal(binaryInputs("在 [2,3.5,5] 里二分查找 3.5"), null);
  const b = checked("同一个有序表 [2,6,9,14,21,27,36]，二分搜索 14 与 13 走几步？", "traceScene");
  assert.deepEqual(b.input.source.targets, [14, 13]);
  assert.match(b.steps.at(-1)[2], /13/);
});

test("手写路径和重复字符子序列走可复核的运算过程", () => {
  const route = checked(
    "有向图 S→P:7，S→Q:2，Q→P:2，P→T:3，Q→T:9。用 Dijkstra 从 S 到 T，逐步展示。",
    "traceScene",
  );
  assert.equal(route.input.source.directed, true);
  assert.equal(route.input.source.edges.length, 5);
  const lcs = checked("ACGTA 和 AGCTA 的最长公共子序列有几个不同的解？", "traceScene");
  const m = liveConcept(lcs.kind, lcs.input, lcs.defaults).measurements;
  assert.equal(m.length, 4);
  assert.equal(m.distinct, 2);
});

test("口语插排和校对任务分流", () => {
  const a = checked(
    "插排时暂存的数去哪了？拿这五个数 8、5、8、2、1 逐格移动，尤其是两个 8 别弄混。",
    "sorting",
  );
  assert.equal(a.input.algorithm, "insertion");
  assert.equal(conceptLab("帮我判断这个题名有没有错别字：「冒泡排序算法的可视化实验」，只答有或没有。"), null);
});

test("双声源使用一致的频率单位，滴定体积和浓度可独立改动", () => {
  const a = checked("两只喇叭发 0.61 kHz 和 603 Hz，能看到忽强忽弱的包络吗？", "beat");
  assert.equal(liveConcept(a.kind, a.input, a.defaults).measurements.frequency, 7);
  const b = checked("用 0.05 mol/L 盐酸滴定 40 mL 等浓度的 NaOH，观察等量点两侧的 pH 跳跃。", "neutralization");
  assert.deepEqual(b.input, { acid: true, volume: 40, concentration: 0.05 });
  const ph = (addedVolume) => liveConcept(b.kind, b.input, { addedVolume }).measurements.pH;
  assert.ok(ph(39) > 7 && ph(40) === 7 && ph(41) < 7);
  assert.ok(!neutralizationLesson("用0.05 mol/L盐酸滴定 40 mL 0.1 mol/L NaOH，画滴定曲线。"));
});

test("堆排序从原数组建堆而非直接交换，完成帧与持久化回放一致", () => {
  const heap = checked("给 [12,3,7,0,2,5,11,5] 做堆排序，我卡在为什么交换完堆顶还要往下沉。", "heapSort");
  assert.match(heap.steps[1][2], /12, 5B, 11, 3, 2, 5A, 7, 0/);
  assert.match(heap.steps[2][2], /0, 5B, 11, 3, 2, 5A, 7, 12/);
  const saved = readConceptScene(buildConceptArtifact(heap).html);
  assert.deepEqual(saved.input, heap.input);
  assert.equal(liveConcept(saved.kind, saved.input, { step: 0 }).measurements.sorted, 0);
  assert.equal(algorithmLesson("用小顶堆堆排序 [9,2,7] 升序排列"), null);
  assert.equal(algorithmLesson("比较归并排序和堆排序 [2,1,3]"), null);
});
