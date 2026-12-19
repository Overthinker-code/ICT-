import assert from "node:assert/strict";
import test from "node:test";
import { statisticsLesson, statisticsScene } from "./statistics.mjs";
import { checkStatisticsFrame } from "./statistics-audit.mjs";
import { statisticsReadings } from "../labs/statistics.mjs";
import { statisticsMath } from "../math-mcp/domains/statistics-core.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import {
  buildConceptArtifact,
  readConceptScene,
  conceptSource,
  refreshConceptView,
} from "./concept-artifact.mjs";
import { prediction } from "../labs/prediction.mjs";
import { explainTrial } from "../labs/coach.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { assetsFor } from "./scene-assets.mjs";

const tools = statisticsMath();

test("第 21 项按实际样本数检查，极值改变保留原编号以及重复值", () => {
  const data = Array.from({ length: 20 }, (_, j) => j - 10);
  const seq = data.join("、");
  assert.equal(statisticsLesson(seq + "，第 21 个样本改成 14 后，中位数会变吗？"), null);
  for (const phrase of ["第21个样本", "第二十一项", "倒数第一项", "最后一个观测值", "最大值"]) {
    const lab = statisticsLesson(
      "21 个观测值为 " + seq + "、24。把" + phrase + "改为 -28，观察箱线图和离群值。",
    );
    assert.ok(lab, phrase);
    assert.deepEqual(lab.input.values, [...data, 24]);
    assert.deepEqual(lab.defaults, { index: 20, value: -28, bins: 5 });
    assert.match(lab.steps.at(-1)[2], /第 21 项的原值 24.*向左.*-28/);
    const result = statisticsReadings(lab.defaults, lab.input);
    assert.equal(result.median, -1);
    assert.equal(result.mean, -38 / 21);
    assert.match(lab.opening, /24.*-28.*中位数从 0 变为 -1/);
  }
  const duplicate = statisticsLesson("观测值 8、1、8、2、2、8，把第三个观测值改成 13，求四分位数。");
  assert.deepEqual(duplicate.input.values, [8, 1, 8, 2, 2, 8]);
  assert.equal(duplicate.defaults.index, 2);
  assert.equal(duplicate.defaults.value, 13);
  assert.equal(statisticsLesson("1、3、8，把最大值 3 改为 5 看中位数。"), null);
  assert.equal(statisticsLesson("1、3、8、8，把最大值换成 5 看中位数。"), null);
  assert.equal(statisticsLesson("1、3、8、8，把一个最大值换成 5 看中位数。").defaults.index, 2);
});

test("样本长度 256 的首末项、负号与指定分组均能原样保留", () => {
  const raw = Array.from({ length: 256 }, (_, j) => Number((j / 10 - 14).toFixed(1)));
  const q = "256 个数据是 [" + raw.join(" ") + "]。把第 256 个数据改为 −31。请分成 20 组看频率分布直方图。";
  const lab = statisticsLesson(q);
  assert.equal(lab.input.scale, "density");
  assert.deepEqual(lab.input.values, raw);
  assert.deepEqual(lab.defaults, { index: 255, value: -31, bins: 20 });
  assert.equal(statisticsLesson(q.replace("第 256", "第 257")), null);
  assert.equal(statisticsLesson(q.replace("20 组", "21 组")), null);
  assert.equal(statisticsLesson("样本 1、2、3、4，画频数直方图，组数为 3。").defaults.bins, 3);
  assert.equal(statisticsLesson("样本 1、2、3、4，画频数直方图，组数为 3。").input.scale, "count");
  assert.throws(() => statisticsScene({ values: [...raw, 6] }));
  assert.throws(() => statisticsScene({ values: [1, 2, 3], index: 3 }));
  assert.throws(() => statisticsScene({ values: [1, 2, 3], value: 0.00001 }));
  assert.throws(() => statisticsScene({ values: [1, 2, 3], value: 1e6 + 1 }));
  assert.throws(() => statisticsScene({ values: [1, 2, 3], quartiles: "auto" }));
});

test("建议指向选中项和真实可达目标，最大、最小、全部相同与边界值皆可回放", () => {
  for (const [values, index] of [
    [[-6, -1, 7, 22], 3],
    [[-8, 5, 9], 0],
    [[2, 2, 2], 1],
    [[1e6, 1e6, 1e6], 1],
    [[-1e6, 6, 8], 0],
  ]) {
    const lesson = statisticsScene({ values, index });
    const note = lesson.steps.find(([k]) => k === "explore")[2];
    const m = note.match(/第 (\d+) 项的原值 ([-\d.]+).*向([左右])拖到 ([-\d.]+)/);
    assert.ok(m, note);
    assert.equal(+m[1], index + 1);
    assert.equal(+m[2], values[index]);
    assert.notEqual(+m[4], values[index]);
    assert.ok(Math.abs(+m[4]) <= 1e6);
    assert.equal(m[3], +m[4] < values[index] ? "左" : "右");
    const changed = tools.summarize(values.with(index, +m[4]));
    assert.equal(note.includes("中位数保持"), changed.median === tools.summarize(values).median);
    assert.equal(
      checkStatisticsFrame(lesson.input, lesson.defaults, statisticsReadings(lesson.defaults, lesson.input))
        .checked,
      true,
    );
  }
});

test("原位预测既核对前后状态又保持原始样本顺序，存档可复原", () => {
  const raw = { values: [8, -5, 8, 0, 21, 8, 7, 12, 90], index: 2, value: -2, bins: 4 };
  const original = structuredClone(raw);
  const lesson = statisticsScene(raw);
  const result = buildConceptArtifact(lesson);
  const rebuilt = readConceptScene(refreshConceptView(conceptSource(result.html)));
  assert.deepEqual(rebuilt.input.values, raw.values);
  assert.deepEqual(rebuilt.defaults, lesson.defaults);
  const before = rebuilt.defaults,
    q = prediction(rebuilt, before),
    state = { ...before, ...q.patch };
  const m = deriveObservation(rebuilt, state);
  assert.deepEqual(Object.keys(m), Object.keys(lesson.quantities));
  const trial = { kind: "prediction", before, choice: q.answer };
  assert.equal(explainTrial(rebuilt, state, m, trial)?.verdict, "correct");
  assert.equal(explainTrial(rebuilt, state, m, { ...trial, before: { ...before, index: 99 } }), null);
  assert.equal(
    verifyExperiment({ kind: rebuilt.kind, input: rebuilt.input, parameters: state, measurements: m })
      .checked,
    true,
  );
  assert.deepEqual(raw, original);
  const legacy = structuredClone(lesson);
  delete legacy.defaults.bins;
  legacy.quantities = Object.fromEntries(["mean", "median"].map((k) => [k, legacy.quantities[k]]));
  const old = readConceptScene(refreshConceptView(conceptSource(buildConceptArtifact(legacy).html)));
  assert.deepEqual(old.defaults, legacy.defaults);
  const oldM = deriveObservation(old, old.defaults);
  assert.deepEqual(Object.keys(oldM), ["mean", "median"]);
  assert.equal(checkStatisticsFrame(old.input, old.defaults, oldM).checked, true);
});

test("独立复算拒绝被改动的上下须、围栏、四分位数、异常计数与非法索引", () => {
  const input = { values: [-19, -3, -2, -2, 0, 1, 2, 8, 48, 74] },
    p = { index: 2, value: -100 };
  const m = statisticsReadings(p, input);
  assert.equal(checkStatisticsFrame(input, p, m).checked, true);
  for (const [key, value] of Object.entries(m)) {
    const altered = { ...m, [key]: value + 0.01 };
    assert.throws(() => checkStatisticsFrame(input, p, altered), undefined, key);
    const missing = { ...m };
    delete missing[key];
    assert.throws(() => checkStatisticsFrame(input, p, missing), undefined, key);
  }
  assert.throws(() => checkStatisticsFrame(input, { ...p, bins: 4 }, { mean: m.mean, median: m.median }));
  for (const bad of [
    { index: -1 },
    { index: 1.5 },
    { index: 10 },
    { value: NaN },
    { value: 1e7 },
    { value: 0.12345 },
    { bins: 0 },
    { bins: 21 },
  ]) {
    const state = { ...p, ...bad };
    assert.equal(statisticsReadings(state, input), null);
    assert.throws(() => checkStatisticsFrame(input, state, m));
  }
});

test("单项和双项必须是明确列表，分半规则与读图说明保持一致", () => {
  const single = statisticsLesson("样本 [9]，画个箱线图。");
  assert.deepEqual(single.input.values, [9]);
  assert.match(single.opening, /只有一个观测值/);
  assert.deepEqual(statisticsLesson("样本 [-2,4]，求中位数。").input.values, [-2, 4]);
  assert.equal(statisticsLesson("平均数 9"), null);
  const a = statisticsLesson("用 [1,2,3,4,5] 画箱线图，分半时包含中位数。");
  const b = statisticsLesson("用 [1,2,3,4,5] 画箱线图，分半时不包含中位数。");
  assert.equal(statisticsReadings(a.defaults, a.input).q1, 2);
  assert.equal(statisticsReadings(b.defaults, b.input).q1, 1.5);
  assert.match(a.opening, /都含中间项/);
  assert.match(b.opening, /去掉中间项/);
});

test("共享预测只引入简要统计，不给其他独立实验打包统计画笔和样式", () => {
  const js = assetsFor("statistics").js;
  assert.match(js, /sample-key/);
  assert.match(js, /histogramScale/);
  for (const kind of ["balance", "slice"])
    assert.doesNotMatch(assetsFor(kind).js, /sample-key|histogramScale|outlierIndices/);
});
