import assert from "node:assert/strict";
import test from "node:test";
import { statisticsMath, sampleExtent, displayNumber } from "./statistics-core.mjs";
import { statisticsChart } from "./statistics-plot.mjs";
import { probabilityDomains } from "./probability.mjs";
import { domainUtilities } from "./shared.mjs";
import { evaluateDomain, renderDomain, reviseDomain } from "./index.mjs";
import { evaluateMath } from "../service.mjs";
const tools = statisticsMath();
const { summarize, frame } = tools;
const solve = (parameters, inputs) => evaluateDomain("sample_statistics", parameters, inputs);

test("分半取中位数，奇数、偶数、单项和零四分位距的约定一致", () => {
  const five = [5, 3, 2, 1, 4];
  for (const [values, mode, expected] of [
    [five, undefined, [1.5, 3, 4.5]],
    [five, "includeMedian", [2, 3, 4]],
    [five, "linear", [2, 3, 4]],
    [[0, 1, 2, 3, 4, 5, 6, 7], undefined, [1.5, 3.5, 5.5]],
    [[0, 1, 2, 3, 4, 5, 6, 7], "linear", [1.75, 3.5, 5.25]],
    [[-4, 0], undefined, [-4, -2, 0]],
    [[7], undefined, [7, 7, 7]],
    [[1, 1, 1, 1, 1, 1, 1, 1, 45], undefined, [1, 1, 1]],
  ]) {
    const { q1, median, q3 } = summarize(values, 6, mode);
    assert.deepEqual([q1, median, q3], expected);
  }
  const a = summarize([1, 1, 1, 1, 1, 1, 1, 1, 45]);
  assert.deepEqual([a.lowerWhisker, a.upperWhisker, a.outlierCount], [1, 1, 1]);
  assert.equal(summarize([7]).sampleVariance, undefined);
  assert.equal(summarize([2, 2, 2]).histogram.count, 1);
  assert.deepEqual(summarize([2, 2, 2]).histogram.counts, [3]);
});

test("小数边界取等号的实测值是须端，严格越界才列异常，重复异常逐项计数", () => {
  const values = [-0.25, -0.1, -0.1, -0.1, -0.1, 0, 0, 0, 0, 0.15];
  const on = summarize(values);
  assert.deepEqual(
    [on.lowerFence, on.upperFence, on.lowerWhisker, on.upperWhisker],
    [-0.25, 0.15, -0.25, 0.15],
  );
  assert.equal(on.outlierCount, 0);
  const off = summarize(values.with(0, -0.2501).with(-1, 0.1501));
  assert.deepEqual([off.lowerWhisker, off.upperWhisker], [-0.1, 0]);
  assert.deepEqual(off.outlierIndices, [0, 9]);
  const dup = summarize([23, ...Array(10).fill(-4), 23]);
  assert.deepEqual(dup.outlierIndices, [0, 11]);
  assert.deepEqual(dup.middleIndices, [6, 7]);
});

test("直方图逐组左闭右开且末端封闭，频率总和与密度积分均为一", () => {
  const data = [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
  const result = summarize(data, 10);
  assert.deepEqual(result.histogram.counts, [1, 1, 1, 1, 1, 1, 1, 1, 1, 2]);
  assert.deepEqual(result.histogram.edges, data);
  assert.deepEqual(result.histogram.members.at(-1), [9, 10]);
  for (const scale of ["count", "relative", "density"]) {
    const { kind, heights, upper } = tools.histogramScale(result, scale);
    assert.equal(kind, scale);
    assert.ok(upper >= Math.max(...heights));
    const total = heights.reduce((a, b) => a + b);
    assert.ok(
      Math.abs(
        total * (kind === "density" ? result.histogram.width : 1) - (kind === "count" ? data.length : 1),
      ) < 1e-12,
    );
  }
  assert.equal(tools.histogramScale(summarize([8, 8, 8]), "density").kind, "count");
  const tiny = summarize([1e6, 999999.9999, 999999.9998]);
  assert.equal(tiny.sampleVariance, 1e-8);
});

test("样本号上限跟随观测项数，切换数据或选择项时不挪用旧调整值", () => {
  const type = "sample_statistics",
    inputs = { values: Array.from({ length: 20 }, (_, i) => i - 3) };
  const h = domainUtilities();
  assert.equal(probabilityDomains(h, inputs).sample_statistics.fields.item.max, 20);
  assert.throws(() => solve({ item: 21 }, inputs), /20/);
  const a = solve({ item: 20, value: -5, bins: 4 }, inputs);
  assert.equal(a.measurements.selected, -5);
  const base = { inputs, parameters: a.defaults };
  const next = reviseDomain(type, base, { item: 2 });
  assert.equal(solve(next.parameters, next.inputs).measurements.selected, -2);
  assert.equal(reviseDomain(type, base, { bins: 9 }).parameters.value, -5);
  const replaced = reviseDomain(type, base, {}, { values: [10, 11] });
  assert.equal(solve(replaced.parameters, replaced.inputs).measurements.selected, 10);
  const scatter = reviseDomain(
    type,
    base,
    {},
    {
      points: [
        [0.1, 2],
        [0.1, 3],
        [0.1, 4],
      ],
    },
  );
  const b = solve(scatter.parameters, scatter.inputs);
  assert.equal(b.measurements.slope, undefined);
  assert.equal(b.measurements.correlation, undefined);
  assert.equal(b.defaults.value, undefined);
  assert.equal(probabilityDomains(h, scatter.inputs).sample_statistics.fields.item.max, 3);
  const old = renderDomain(type, {}, inputs, { defaults: { item: 20, bins: 4 } });
  assert.match(old, /"item":20,"value":16/);
  assert.equal(inputs.values[19], 16);
});

test("数学服务修订在原编号切换时丢弃前次改值，分组变更与恢复题设仍保留原条件", () => {
  const original = evaluateMath({
    type: "sample_statistics",
    inputs: { values: [4, 10, 12] },
    parameters: { item: 1, value: 18 },
    output: "compute",
  });
  assert.equal(original.status, "ok");
  const revise = (scene, patch) => evaluateMath({ scene, output: "compute", ...patch });
  const same = revise(original.scene, { changes: { item: 1, bins: 3 } });
  assert.equal(same.measurements.selected, 18);
  const selected = revise(same.scene, { changes: { item: 2 } });
  assert.equal(selected.measurements.selected, 10);
  assert.equal(selected.measurements.median, 10);
  assert.equal(selected.scene.parameters.value, undefined);
  const explicit = revise(selected.scene, { changes: { item: 3, value: -17 } });
  assert.equal(explicit.measurements.selected, -17);
  const replacement = revise(explicit.scene, { inputs: { values: [20] } });
  assert.equal(replacement.defaults.item, 1);
  assert.equal(replacement.measurements.selected, 20);
  const reset = revise(replacement.scene, { reset: true });
  assert.equal(reset.measurements.selected, 18);
  assert.equal(reset.scene.version, original.scene.version);
  assert.deepEqual(original.scene.inputs.values, [4, 10, 12]);
});

test("各样本独立拖动跨越排序位置，线性缩放与镜像变换不改变异常项身份", () => {
  let seed = 14251;
  const rnd = (n) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 2 ** 32);
  };
  for (let k = 0; k < 300; k++) {
    const n = rnd(256) + 1,
      index = rnd(n),
      data = Array.from({ length: n }, () => rnd(19) - 12);
    const value = rnd(181) - 90,
      bins = rnd(20) + 1;
    const mode = ["includeMedian", "excludeMedian", "linear"][k % 3];
    const changed = data.with(index, value),
      current = frame(data, index, value, bins, mode);
    const a = current.stats,
      b = summarize(
        changed.map((x) => -4 * x + 7),
        bins,
        mode,
      );
    assert.deepEqual(current.changed, changed);
    assert.deepEqual(
      a.sorted,
      [...changed].sort((a, b) => a - b),
    );
    assert.equal(a.median, (a.sorted[(n - 1) >> 1] + a.sorted[n >> 1]) / 2);
    assert.equal(a.mean, changed.reduce((a, b) => a + b) / n);
    for (const [lo, hi] of [
      ["q1", "q3"],
      ["lowerWhisker", "upperWhisker"],
      ["lowerFence", "upperFence"],
    ]) {
      assert.equal(b[lo], -4 * a[hi] + 7);
      assert.equal(b[hi], -4 * a[lo] + 7);
    }
    assert.equal(a.iqr * 4, b.iqr);
    assert.deepEqual([...a.outlierIndices].sort(), [...b.outlierIndices].sort());
    assert.equal(
      a.histogram.counts.reduce((s, v) => s + v),
      n,
    );
    for (const [j, indices] of a.histogram.members.entries())
      for (const i of indices) {
        assert.ok(changed[i] >= a.histogram.edges[j]);
        assert.ok(
          j === a.histogram.count - 1
            ? changed[i] <= a.histogram.edges[j + 1]
            : changed[i] < a.histogram.edges[j + 1],
        );
      }
  }
});

test("放大点列只提供独立的局部坐标，主图端点、点位、重复项和柱宽均保持真实比例", () => {
  const values = [1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 2000];
  const chart = statisticsChart({ ...tools, extent: sampleExtent, number: displayNumber }, values, 3);
  const f = tools.frame(values, 3, 3, 5);
  const ctx = new Proxy(
    {
      measureText(s) {
        return { width: 6 * String(s).length };
      },
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  for (const w of [320, 390, 640, 800]) {
    const h = chart.minHeight(f, w);
    const v = chart.paint(ctx, w, h, f);
    assert.ok(v.detail.lo < 1 && v.detail.hi > 10 && v.detail.hi < 2000);
    assert.deepEqual(v.hits.find((t) => t.role === "detail" && t.indices.includes(3)).indices, [2, 3]);
    const {
      left,
      right,
      axis: { lo, hi },
    } = v;
    const px = (x) => left + ((x - lo) * (right - left)) / (hi - lo);
    for (const hit of v.hits.filter((t) => t.role !== "detail"))
      for (const i of hit.indices) assert.ok(Math.abs(hit.x - px(values[i])) < 1e-8);
    const expectedWidth = (px(2000) - px(1)) / 5;
    assert.ok(v.bars.every((b) => Math.abs(b.width - expectedWidth) < 1e-7));
  }
});
