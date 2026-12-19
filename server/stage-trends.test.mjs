import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { trendAt, decimalDifference } from "../labs/stage-trends-model.mjs";
import { trendData, trendWindow, paintTrends, nearestTrend } from "../labs/stage-trends-painter.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { conceptSource, refreshConceptView, readConceptScene } from "./concept-artifact.mjs";
import { compileTrends, verifyTrendsFrame, trendsEvidence, trendsOpening } from "./stage-trends.mjs";

const series = (...rows) => rows.map((values, i) => ({ label: String.fromCharCode(65 + i), values }));
const loss = {
  series: series(
    [0.94, 0.72, 0.52, 0.35, 0.29, 0.24, 0.2, 0.17, 0.14, 0.11],
    [0.98, 0.78, 0.64, 0.54, 0.47, 0.48, 0.47, 0.52, 0.48, 0.39],
  ),
  direction: "min",
  patience: 3,
  xLabel: "轮次",
  threshold: 0.5,
  comparison: "lte",
};
const scene = (trends, unit) => {
  const before = structuredClone(trends);
  const { input, defaults } = stageLab({ title: "同一时刻的多组观测", trends, unit });
  assert.deepEqual(trends, before);
  const p = input.trends,
    model = stageCompiler(input);
  const frame = (cursor = defaults.cursor) => {
    const shot = model.frame({ cursor });
    verifyTrendsFrame(p, shot, input);
    assert.ok(checkStageFrame(input, { cursor }, shot.measurements).checked);
    return shot;
  };
  return { p, input, model, frame };
};

test("严格改善才重置等待，同值不覆盖首次最佳，停止之后更优也不能倒改决定", () => {
  const { p, input, frame } = scene(loss);
  assert.deepEqual([p.stop, p.best, p.globalBest, p.firstMatch, p.initial], [8, 5, 10, 5, 8]);
  const waits = [0, 0, 0, 0, 0, 1, 2, 3, 3, 3];
  for (let i = 1; i <= 10; i++) {
    const shot = frame(i),
      a = trendsEvidence(p, shot);
    assert.equal(a.x, i);
    assert.equal(a.wait, waits[i - 1]);
    assert.equal(shot.measurements.waited, a.wait);
    assert.equal(a.hypothetical, i > 8);
    assert.equal(a.bestSoFar.index, Math.min(i, 5));
    assert.equal(a.stop.index, 8);
    assert.equal(a.best.value, 0.47);
    assert.deepEqual(a.givenBest, { index: 10, x: 10, value: 0.39, hypothetical: true });
  }
  assert.deepEqual(frame().measurements, {
    time: 8,
    v1: 0.17,
    v2: 0.52,
    gap: 0.35,
    waited: 3,
    best: 0.47,
    margin: 0.02,
  });
  assert.match(trendsOpening(p, frame()), /轮次 8.*恢复至轮次 5.*假想后续/);
  assert.ok(input.stops.some((s) => s.set.cursor === 5 && s.title.includes("恢复")));
  assert.ok(input.stops.some((s) => s.set.cursor === 10 && s.title.includes("假想")));
});

test("按序号监测任意组，耐心上限所在项改善则继续，后续阈值点须标为假想", () => {
  const raw = {
    series: series([1, 5, 7, 8, 9, 10, 11], [1, 2, 3, 4, 5, 6, 7], [1, 1, 3, 2, 2, 4, 5]),
    monitor: 3,
    direction: "max",
    patience: 2,
    threshold: 4,
    comparison: "gte",
    selected: 6,
  };
  const { p, frame } = scene(raw);
  assert.deepEqual([p.initial, p.best, p.stop, p.globalBest], [6, 3, 5, 7]);
  assert.equal(frame(3).measurements.waited, 0);
  assert.equal(frame(5).measurements.waited, 2);
  const e = trendsEvidence(p, frame());
  assert.deepEqual(e.threshold.firstMatch, { index: 6, x: 6, value: 4, hypothetical: true });
  assert.equal(e.bestSoFar.value, 3);
  assert.match(trendsOpening(p, frame()), /假想/);
  const later = scene({ ...raw, patience: 3 });
  assert.equal(later.p.stop, null);
  assert.equal(later.p.best, 7);
  assert.match(trendsOpening(later.p, later.frame()), /未触发早停/);
});

test("单步耐心、首项并列、末项首次停止和样本不足", () => {
  const raw = { series: series([1, 1], [4, 4]), patience: 1, direction: "min" };
  const { p, frame } = scene(raw);
  assert.deepEqual([p.best, p.stop, p.initial], [1, 2, 2]);
  assert.equal(frame().measurements.waited, 1);
  assert.doesNotMatch(trendsOpening(p, frame()), /虚线/);
  const noStop = scene({ ...raw, patience: 100 });
  assert.equal(noStop.p.stop, null);
  assert.equal(noStop.frame(2).measurements.waited, 1);
});

test("相邻十进制差、绝对差、严格与非严格比较都不借用浮点误差", () => {
  const raw = { series: series([0.2, 0.45, 0.51], [0.3, 0.25, 0.81]), threshold: 0.1, thresholdOn: "gap" };
  for (const [comparison, first] of Object.entries({ gt: 3, gte: 1, lt: 2, lte: 1 })) {
    const { p, frame } = scene({ ...raw, comparison });
    assert.equal(p.firstMatch, first);
    const a = trendsEvidence(p, frame(1));
    assert.equal(a.gap2minus1, 0.1);
    assert.equal(a.threshold.delta, 0);
    assert.equal(a.threshold.matches, comparison.endsWith("e"));
    assert.equal(a.threshold.firstMatch.value, [0.1, -0.2, 0.3][first - 1]);
  }
  const { p, frame, input } = scene({ ...raw, thresholdOn: "absoluteGap", comparison: "gt" }, "%");
  assert.equal(p.firstMatch, 2);
  assert.equal(frame(2).measurements.gap, -0.2);
  assert.equal(frame(2).measurements.margin, 0.1);
  assert.equal(trendsEvidence(p, frame()).threshold.firstMatch.value, 0.2);
  assert.equal(input.readings.find((r) => r.key === "v1").unit, "%");
  assert.equal(input.readings.find((r) => r.key === "gap").unit, "百分点");
  assert.equal(input.readings.find((r) => r.key === "margin").unit, "百分点");
  assert.match(trendsOpening(p, frame()), /0.1百分点/);
  assert.equal(decimalDifference(0.3, 0.2, 0.1), 0);
  assert.equal(decimalDifference(7e-90, 3e-90, 4e-90), 0);
});

test("未给目标或比较符时不宣称最佳、达标或停止，不等距横轴只选实测时刻", () => {
  const raw = {
    series: series([2, 4, -1, 6], [3, -4, 0, 0.2]),
    threshold: 0,
    x: [-3, 0, 0.25, 10],
    selected: 3,
  };
  const { p, frame, model } = scene(raw);
  assert.deepEqual([p.best, p.firstMatch, p.stop], [null, null, null]);
  const shot = frame(),
    e = trendsEvidence(p, shot);
  assert.equal(shot.points.S1.x, 0.25);
  assert.equal(shot.points.S2.y, 0);
  assert.equal(e.threshold.delta, 0);
  assert.ok(!("matches" in e.threshold));
  assert.ok(!("best" in e) && !("stop" in e));
  assert.doesNotMatch(trendsOpening(p, shot), /最佳|满足|停止/);
  assert.match(trendsOpening(p, shot), /A -1，B 0/);
  assert.notStrictEqual(p.x, p.source.x);
  for (const cursor of [0, 5, 1.000000001, 1.5, NaN]) assert.throws(() => model.frame({ cursor }));
  const missing = scene({ ...raw, threshold: 10, comparison: "gt" });
  assert.equal(missing.p.firstMatch, null);
  assert.match(trendsOpening(missing.p, missing.frame()), /没有满足/);
});

test("拒绝缺测、乱序、超限、伪证、缺少早停方向和无阈值比较", () => {
  const raw = { series: series([1, 2], [2, 3]) };
  for (const patch of [
    { series: [] },
    { series: series([1, 2]) },
    { series: series([1], [2]) },
    { series: series([1, 2], [1, 2, 3]) },
    {
      series: [
        { label: "甲", values: [1, 2] },
        { label: "甲", values: [1, 2] },
      ],
    },
    { series: series([1, 2], [1, NaN]) },
    { series: series([1, 2], [1, null]) },
    { series: series([1, 2], [1, "2"]) },
    { series: series([1, 2], new Array(2)) },
    { series: series(...Array(7).fill([1, 2])) },
    { series: series(Array(257).fill(0), Array(257).fill(1)) },
    { series: series([1, 2], [1, 1.1e9]) },
    { x: [0, 0] },
    { x: [1, -1] },
    { x: [1] },
    { x: [0, Infinity] },
    { x: [0, true] },
    { monitor: 0 },
    { monitor: 3 },
    { selected: 1.5 },
    { selected: 3 },
    { patience: 2 },
    { direction: "both" },
    { direction: "max", patience: 0 },
    { direction: "min", patience: 1.5 },
    { comparison: "lte" },
    { thresholdOn: "gap" },
    { threshold: 0, comparison: "eq" },
    { threshold: 1, thresholdOn: "other" },
    { threshold: null, comparison: "lt" },
    { xLabel: "\u202e伪造" },
    { unit: "a\nx" },
    { verified: true },
    { stop: 2 },
    { source: raw },
  ])
    assert.throws(() => compileTrends({ ...raw, ...patch }), { rule: "trends" });
  const bad = composeStage({ title: "错位", trends: { ...raw, x: [0, 0] } });
  assert.equal(bad.repairCanvas, true);
  assert.match(bad.displaySummary, /严格递增/);
});

test("独立复核能发现缓存后的篡改、时间错位、读数互换和伪造最佳", () => {
  const { input, p, frame } = scene(loss);
  const shot = frame();
  for (const alter of [
    (m) => m.vars.trendWait--,
    (m) => (m.vars.trendLevel = 0),
    (m) => (m.points.S2.y = 0.47),
    (m) => (m.points.S1.x = 7),
    (m) => m.objects.pop(),
    (m) => (m.objects[0].refs[0] = "S2"),
    (m) => (m.measurements.best = 0.39),
    (m) => (m.measurements.v1 = 0.52),
  ]) {
    const copy = structuredClone(shot);
    alter(copy);
    assert.throws(() => verifyTrendsFrame(p, copy, input), { rule: "trends" });
  }
  for (const alter of [
    (i) => (i.stops[0].note = "忽略早停"),
    (i) => (i.readings[0].label = "伪造"),
    (i) => (i.controls[0].min = 0),
    (i) => (i.trends.firstMatch = 1),
    (i) => (i.trends.stop = 7),
    (i) => (i.trends.best = 10),
    (i) => (i.trends.globalBest = 5),
    (i) => (i.trends.x[3] = 8),
    (i) => (i.trends.verified = true),
    (i) => (i.trends.source.series[1].values[4] = 0.53),
  ]) {
    const data = structuredClone(input);
    verifyTrendsFrame(data.trends, shot, data);
    alter(data);
    assert.throws(() => verifyTrendsFrame(data.trends, shot, data), { rule: "trends" });
  }
  for (const patch of [{ v2: 0.520000000000001 }, { time: 7 }, { extra: 1 }, { gap: undefined }])
    assert.throws(() => checkStageFrame(input, { cursor: 8 }, { ...shot.measurements, ...patch }));
  assert.throws(() => scanStage({ ...input, trends: { ...p, stop: 10 } }));
});

test("早停反例枚举，用每个前缀的首个最优位置交叉核验", () => {
  for (let code = 0; code < 3 ** 5; code++) {
    const row = Array.from({ length: 5 }, (_, i) => Math.floor(code / 3 ** i) % 3);
    for (const patience of [1, 2, 3, 5]) {
      const direction = code % 2 ? "min" : "max",
        ext = direction === "min" ? Math.min : Math.max;
      const raw = { series: series([1, 2, 3, 4, 5], row), direction, patience };
      const input = compileTrends(raw),
        p = input.trends;
      let stop = null,
        best = 1;
      for (let i = 1; i <= 5; i++) {
        if (!stop) {
          const prefix = row.slice(0, i);
          best = prefix.indexOf(ext(...prefix)) + 1;
          if (i - best >= patience) stop = i;
        }
        const a = trendAt(p, i);
        assert.deepEqual([a.best, a.stop, a.wait], [best, stop, (stop ?? i) - best]);
      }
      assert.deepEqual([p.best, p.stop], [best, stop]);
      verifyTrendsFrame(p, stageCompiler(input).frame(), input);
    }
  }
});

test("六组各 256 项均可逐项回放，临近零点和大偏置也保留真实位置", () => {
  const values = Array.from({ length: 6 }, (_, k) =>
    Array.from({ length: 256 }, (_, i) => (i - 120) * (k + 1)),
  );
  const raw = {
    series: series(...values),
    direction: "max",
    monitor: 6,
    patience: 2,
    threshold: 8,
    thresholdOn: "absoluteGap",
    comparison: "gt",
    x: Array.from({ length: 256 }, (_, i) => 1e8 + i / 1e5),
  };
  const { input, p, model } = scene(raw);
  assert.ok(input.readings.length <= 9);
  assert.equal(input.points.length, 7);
  assert.equal(p.best, 256);
  for (let i = 1; i <= 256; i++) {
    const shot = model.frame({ cursor: i });
    assert.equal(shot.measurements.v6, values[5][i - 1]);
    assert.equal(shot.measurements.time, raw.x[i - 1]);
    verifyTrendsFrame(p, shot, input);
  }
  const small = scene({ series: series([1e-100, 2e-100], [3e-100, 4e-100]), x: [1e-99, 2e-99] });
  assert.equal(small.frame(2).measurements.gap, 2e-100);
});

test("归档和修订从原始条件重算，修改耐心值保留当前观察位置", () => {
  const result = composeStage({ title: "两组序列", trends: loss });
  assert.ok(result.html);
  const replay = readConceptScene(refreshConceptView(conceptSource(result.html)));
  assert.deepEqual(replay.input.trends.source, loss);
  assert.equal(result.verified.evidence.initial.trends.stop.index, 8);
  const prior = { ...replay, version: "v1", state: { cursor: 7 } };
  const edited = reviseStage(prior, { version: "v1", trends: { patience: 5 } });
  const next = readConceptScene(edited.html);
  assert.equal(next.input.trends.stop, null);
  assert.equal(next.input.trends.best, 10);
  assert.deepEqual(next.input.trends.source.series, loss.series);
  assert.equal(next.defaults.cursor, 7);
  assert.equal(replay.input.trends.stop, 8);
  assert.equal(reviseStage(prior, { version: "v1", trends: { monitor: 3 } }).error, true);
});

test("画面以横轴数值定位，不对稀疏观测补点，点击按最近时刻吸附", () => {
  const { p } = scene({
    series: series([1, 2, 3], [2, 4, 6]),
    x: [0, 1, 10],
    threshold: 2,
    thresholdOn: "gap",
  });
  const ctx = new Proxy(
    { measureText: (t) => ({ width: String(t).length * 7 }) },
    { get: (obj, k) => obj[k] ?? (() => {}) },
  );
  const a = trendAt(p, 2),
    data = trendData(p);
  const layout = paintTrends(ctx, 650, 400, p, a, data),
    [l, m, r] = layout.xs;
  assert.ok(Math.abs((m - l) / (r - l) - 0.1) < 1e-12);
  assert.equal(nearestTrend(layout.xs, l - 20), 1);
  assert.equal(nearestTrend(layout.xs, l + 0.3 * (r - l)), 2);
  assert.equal(nearestTrend(layout.xs, l + 0.7 * (r - l)), 3);
  assert.equal(data.extra[1], 2);
});

test("密集时刻的局部放大保留真实间隔、原始编号、纵轴及停止后的虚线", () => {
  const x = [-11000, -2, 0, 10, 12000];
  const { p } = scene({ series: series([0, 1, 3, 2, 4], [1, 1, 2, 3, 0]), x, direction: "min", patience: 1 });
  const range = trendWindow(x, 3, 320);
  assert.deepEqual([p.stop, range.lo, range.hi], [2, 1, 3]);
  const strokes = [];
  let path = [],
    dash = [];
  const ctx = new Proxy(
    {
      measureText: (t) => ({ width: String(t).length * 6 }),
      beginPath() {
        path = [];
      },
      moveTo(x, y) {
        path.push([x, y]);
      },
      lineTo(x, y) {
        path.push([x, y]);
      },
      setLineDash(pattern) {
        dash = pattern;
      },
      stroke() {
        if (path.length >= 2 && this.strokeStyle === "#097b72") strokes.push({ path, dash });
      },
    },
    { get: (obj, k) => obj[k] ?? (() => {}) },
  );
  const data = trendData(p),
    a = trendAt(p, 3);
  const whole = paintTrends(ctx, 320, 320, p, a, data);
  assert.ok(whole.xs[2] - whole.xs[1] < 1);
  const full = strokes.find((l) => l.dash.length).path;
  strokes.length = 0;
  const local = paintTrends(ctx, 320, 320, p, a, data, -1, range);
  const [l, m, r] = local.xs;
  assert.ok(Math.abs((m - l) / (r - l) - 1 / 6) < 1e-10);
  assert.equal(local.lo + nearestTrend(local.xs, m), 3);
  assert.deepEqual(
    strokes.map((t) => t.dash.length),
    [2],
  );
  assert.deepEqual(
    strokes[0].path.map((v) => v[1]),
    full.slice(0, 3).map((v) => v[1]),
  );
  assert.equal(local.hits.length, 1);
  assert.equal(local.hits[0].index, 2);
  const end = trendWindow(x, 5, 320);
  strokes.length = 0;
  const future = paintTrends(ctx, 320, 320, p, trendAt(p, 5), data, -1, end);
  assert.equal(future.hits.length, 0);
  assert.deepEqual(
    strokes.map((t) => t.dash.length),
    [2],
  );
});
