import { fail } from "./experiment-rules.mjs";
import {
  trendAt,
  trendHistory,
  trendThreshold,
  trendPosition,
  thresholdSigns,
  thresholdLabel,
  gapUnit,
  gapLabel,
  thresholdUnit,
  gapThreshold,
} from "../labs/stage-trends-model.mjs";

export const trendsGuide =
  "同一纵轴的多组观测、训练/验证曲线只传 trends:{series:[{label,values:[数…]}],x?:递增时刻数组(默认1起),xLabel?,yLabel?,unit?:仅纵轴单位，损失等无量纲读数省略，横轴轮次不要填入,monitor?:从1计序列号默认2,direction?:'min'或'max',patience?:正整数,selected?:从1计选中项,threshold?:数,thresholdOn?:'monitor'(默认)或'gap'(第2减第1)或'absoluteGap',comparison?:'gt'|'gte'|'lt'|'lte'}。2–6组等长，各2–256项。早停要给direction和patience，连续未严格改善达到该项数即停止。只录题给数据，缺失勿补。";

const check = (ok, message) => {
  if (!ok) fail("trends", message);
};
function fields(o, allowed, label) {
  check(
    o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k)),
    label + "含未知字段，请只提供原始观测及比较条件。",
  );
}
function name(value, field, max = 18) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.trim().length <= max &&
      !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value),
    field + "请用不超过 " + max + " 字的纯文本。",
  );
  return value.trim();
}
const valid = (n) => Number.isFinite(n) && Math.abs(n) <= 1e9 && (n === 0 || Math.abs(n) >= 1e-100);
function observations(raw, unit) {
  fields(
    raw,
    [
      "series",
      "x",
      "xLabel",
      "yLabel",
      "unit",
      "threshold",
      "thresholdOn",
      "comparison",
      "selected",
      "monitor",
      "direction",
      "patience",
    ],
    "趋势参数",
  );
  check(
    Array.isArray(raw.series) && raw.series.length >= 2 && raw.series.length <= 6,
    "请给出 2 至 6 组同单位的观测序列。",
  );
  const n = raw.series[0]?.values?.length;
  check(Number.isInteger(n) && n >= 2 && n <= 256, "每组需要 2 至 256 项观测。");
  const series = Array.from(raw.series, (r, i) => {
    fields(r, ["label", "values"], "序列");
    const label = name(r.label, "第 " + (i + 1) + " 组名称");
    check(
      Array.isArray(r.values) && r.values.length === n && Array.from(r.values).every(valid),
      label + "需与第一组等长，每项为 0 或绝对值在 10⁻¹⁰⁰ 至 10⁹ 内的有限数。缺测时请先核对数据。",
    );
    return { label, values: [...r.values] };
  });
  check(new Set(series.map((r) => r.label)).size === series.length, "请给各组不同的名称，便于核对。");
  const source = { series };
  if (raw.x != null) {
    check(
      Array.isArray(raw.x) &&
        raw.x.length === n &&
        Array.from(raw.x).every((v, i) => valid(v) && (!i || v > raw.x[i - 1])),
      "横坐标需与各组等长、严格递增，每项为 0 或绝对值在 10⁻¹⁰⁰ 至 10⁹ 内的有限数。",
    );
    source.x = [...raw.x];
  }
  for (const k of ["xLabel", "yLabel"]) if (raw[k] != null) source[k] = name(raw[k], "坐标轴名称");
  const label = raw.unit ?? unit;
  if (label !== "") {
    const yUnit=name(label, "纵轴单位", 12);
    const score = /损失|准确率|正确率|精确率|召回率|概率|\bloss\b|\baccuracy\b/iu;
    const dimensionless=score.test(source.yLabel ?? "") || (!source.yLabel && series.every(r=>score.test(r.label)));
    // Epoch counts index observations. A measured duration per cycle still has its own unit.
    if (!dimensionless || !/^(轮|轮次|步|次|回合|代|epochs?|steps?)$/iu.test(yUnit)) source.unit=yUnit;
  }
  for (const [k, max, title] of [
    ["monitor", series.length, "监测序列"],
    ["selected", n, "选中项"],
    ["patience", 1e9, "耐心值"],
  ]) {
    if (raw[k] == null) continue;
    check(Number.isInteger(raw[k]) && raw[k] >= 1 && raw[k] <= max, title + "需是 1 至 " + max + " 的整数。");
    source[k] = raw[k];
  }
  if (raw.direction != null) {
    check(["min", "max"].includes(raw.direction), "改善方向请填 min（越低越好）或 max（越高越好）。");
    source.direction = raw.direction;
  }
  check(
    source.patience == null || source.direction,
    "早停需要明确监测序列是越低越好（min）还是越高越好（max）。",
  );
  if (raw.threshold != null) {
    check(valid(raw.threshold), "阈值必须为 0 或绝对值在 10⁻¹⁰⁰ 至 10⁹ 内的有限数。");
    source.threshold = raw.threshold;
    if (raw.thresholdOn != null) {
      check(
        ["monitor", "gap", "absoluteGap"].includes(raw.thresholdOn),
        "阈值只可比较监测值、第 2 组减第 1 组，或两者的绝对差。",
      );
      source.thresholdOn = raw.thresholdOn;
    }
    if (raw.comparison != null) {
      check(["gt", "gte", "lt", "lte"].includes(raw.comparison), "比较条件请给 gt、gte、lt 或 lte。");
      source.comparison = raw.comparison;
    }
  } else check(raw.thresholdOn == null && raw.comparison == null, "给出了比较条件，还需要题设中的阈值。");
  return source;
}

function checkpoints(p) {
  const { source: s, stop, best, firstMatch, x, globalBest } = p;
  const list = new Map();
  function add(i, title, note) {
    if (!i || list.has(i) || list.size >= 5) return;
    list.set(i, { title, set: { cursor: i }, note });
  }
  if (stop)
    add(
      stop,
      "首次停止",
      "连续 " + s.patience + " 项未严格改善，达到早停条件。此时的值和可恢复的最佳值需要分别读取。",
    );
  if (best)
    add(
      best,
      stop ? "恢复至最佳" : s.direction === "min" ? "监测最低" : "监测最高",
      (stop ? "停止前" : "给定观测中") + "首次达到最优值的位置。相同的值不算一次新改善。",
    );
  if (firstMatch) {
    const condition =
      thresholdLabel(s) + " " + thresholdSigns[s.comparison] + " " + s.threshold + thresholdUnit(s);
    const title = stop && firstMatch > stop ? "假想首次满足" : "首次满足阈值";
    if (list.has(firstMatch)) list.get(firstMatch).note += "这也是第一个满足 " + condition + " 的观测。";
    else add(firstMatch, title, "按 " + condition + " 逐项检查。折线只连接观测，不推算两次观测之间的值。");
  }
  if (stop && stop < x.length)
    add(
      globalBest > stop ? globalBest : x.length,
      "假想后续",
      "虚线部分只供对照。即使有更优的值，原来的停止和恢复位置也不变。",
    );
  if (s.selected) add(s.selected, "指定观测", "对齐各组，逐个读取题设指定位置的观测值。");
  add(1, "起点", "从第一项开始，沿横轴移动读数线，比较同一时刻的各组数值。");
  add(x.length, "末项", "比较起点与末项，检查各组的变化是否一致。");
  return [...list.values()].sort((a, b) => a.set.cursor - b.set.cursor);
}

function graph(p) {
  const { source: s, x, initial } = p,
    unit = s.unit ?? "";
  const controls = [
    {
      key: "cursor",
      label: "观测编号",
      unit: "",
      min: 1,
      max: x.length,
      value: initial,
      step: 1,
      discrete: true,
    },
  ];
  const points = s.series.map((_, i) => ({ id: "S" + (i + 1), x: "trendX", y: "trendV" + (i + 1) }));
  // The discrete scrubber has its own ordinal coordinate, even for two very
  // close timestamps. Never replace the real x positions of the data by it.
  points.push({ id: "Index", x: "cursor", y: 0 });
  const objects = points.map(({ id }) => ({ type: "point", at: id }));
  const readings = [
    { key: "time", label: s.xLabel ?? (s.x ? "时刻" : "编号"), unit: "", expr: "trendX" },
    ...s.series.map(({ label }, i) => ({ key: "v" + (i + 1), label, unit, expr: "trendV" + (i + 1) })),
  ];
  if (s.series.length === 2 || gapThreshold(s))
    readings.push({ key: "gap", label: gapLabel(s), unit: gapUnit(s), expr: "trendGap" });
  if (s.patience) readings.push({ key: "waited", label: "连续未改善", unit: "项", expr: "trendWait" });
  if (s.direction && readings.length < 9)
    readings.push({ key: "best", label: "截至此处最佳", unit, expr: "trendBest" });
  if (s.threshold != null && readings.length < 9)
    readings.push({ key: "margin", label: "比较量−阈值", unit: gapUnit(s), expr: "trendLevel" });
  return { unit, controls, driver: "cursor", readings, points, objects, stops: checkpoints(p), trends: p };
}

export function compileTrends(raw, unit = "") {
  const source = observations(raw, unit),
    x = source.x?.slice() ?? source.series[0].values.map((_, i) => i + 1);
  const { best, stop, globalBest } = trendHistory(source);
  const firstMatch = source.comparison
    ? x.findIndex(
        (_, i) =>
          trendThreshold(
            source,
            source.series.map((r) => r.values[i]),
          ).matches,
      ) + 1 || null
    : null;
  const initial = source.selected ?? stop ?? firstMatch ?? best ?? Math.ceil(x.length / 2);
  return graph({ source, x, initial, best, stop, globalBest, firstMatch });
}

// Independently validate using the spacing of successive record extrema.
// A gap of exactly patience is still allowed when the endpoint improves.
// The final sentinel at n+1 covers every unfinished run of non-improvements.
function records(source, n) {
  if (!source.direction) return { indices: [], stop: null, best: null, globalBest: null };
  const y = source.series[(source.monitor ?? 2) - 1].values;
  const ext = source.direction === "max" ? Math.max : Math.min;
  const indices = [1];
  let record = y[0];
  for (let i = 1; i < n; i++) {
    const next = ext(record, y[i]);
    if (next !== record) indices.push(i + 1);
    record = next;
  }
  const wait = source.patience;
  const stopped = wait && indices.find((item, i) => (indices[i + 1] ?? n + 1) - item > wait);
  return {
    indices,
    stop: stopped ? stopped + wait : null,
    best: stopped ?? indices.at(-1),
    globalBest: indices.at(-1),
  };
}

// Cross-check decimal comparisons with a single fixed-point scale covering
// every permitted input (smallest magnitude 1e-100, up to 17 significant digits).
function fixed(n) {
  const [s, e = 0] = String(n).split("e");
  return BigInt(s.replace(".", "") + "0".repeat(120 + Number(e) - (s.split(".")[1]?.length ?? 0)));
}
const floating = (n) => Number(String(n) + "e-120");
function compare(source, i) {
  const y = source.series.map((r) => r.values[i - 1]);
  const gap = fixed(y[1]) - fixed(y[0]);
  let v = fixed(y[(source.monitor ?? 2) - 1]);
  if (source.thresholdOn === "gap") v = gap;
  if (source.thresholdOn === "absoluteGap") v = gap < 0n ? -gap : gap;
  const t = fixed(source.threshold ?? 0);
  return {
    values: y,
    gap: floating(gap),
    delta: source.threshold == null ? 0 : floating(v - t),
    matches: { lt: v < t, lte: v <= t, gt: v > t, gte: v >= t }[source.comparison],
  };
}

const replayCache = new WeakMap();
function certify(p) {
  fields(p, ["source", "x", "initial", "best", "stop", "globalBest", "firstMatch"], "序列协议");
  const fingerprint = JSON.stringify(p),
    old = replayCache.get(p);
  if (old?.fingerprint === fingerprint) return old;
  const s = observations(p.source, ""),
    n = s.series[0].values.length;
  const x = s.x ?? Array.from({ length: n }, (_, i) => i + 1);
  const { indices, best, stop, globalBest } = records(s, n);
  const frames = x.map((_, i) => compare(s, i + 1));
  const firstMatch = frames.findIndex((f) => f.matches) + 1 || null;
  const initial = s.selected ?? stop ?? firstMatch ?? best ?? Math.ceil(n / 2);
  check(
    Array.isArray(p.x) &&
      p.x.length === n &&
      x.every((v, i) => p.x[i] === v) &&
      p.initial === initial &&
      p.best === best &&
      p.stop === stop &&
      p.globalBest === globalBest &&
      p.firstMatch === firstMatch,
    "时刻、首个阈值位置、早停或恢复位置与原始序列不一致。",
  );
  const result = {
    fingerprint,
    indices,
    frames,
    expected: graph({ source: s, x, best, stop, globalBest, firstMatch, initial }),
  };
  replayCache.set(p, result);
  return result;
}
function rowsFit(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    expected.every((row, i) =>
      Object.entries(row).every(([k, v]) =>
        k === "set"
          ? actual[i]?.set?.cursor === v.cursor && Object.keys(actual[i].set).length === 1
          : actual[i]?.[k] === v,
      ),
    )
  );
}

export function verifyTrendsFrame(p, shot, input) {
  if (!p) return;
  const { indices, frames, expected } = certify(p);
  const { source: s, stop } = expected.trends,
    at = shot?.vars?.cursor;
  check(Number.isInteger(at) && at >= 1 && at <= frames.length, "观测编号必须落在给定序列内。");
  const end = Math.min(at, stop ?? at),
    best = indices.findLast((i) => i <= end);
  const { values, gap, delta } = frames[at - 1];
  const vars = {
    trendX: p.x[at - 1],
    trendGap: gap,
    trendLevel: delta,
    trendWait: best ? end - best : 0,
    trendBest: best ? s.series[(s.monitor ?? 2) - 1].values[best - 1] : 0,
  };
  for (let i = 1; i <= 6; i++) vars["trendV" + i] = values[i - 1] ?? 0;
  check(
    Object.entries(vars).every(([k, v]) => shot.vars[k] === v),
    "序列位置、同项差值、阈值或未改善计数有误。",
  );
  check(
    Object.keys(shot.measurements ?? {}).length === expected.readings.length &&
      expected.readings.every(({ key, expr }) => shot.measurements[key] === vars[expr]),
    "显示读数与该时刻的各组观测不一致。",
  );
  check(
    shot.objects?.length === values.length + 1 &&
      expected.points.every(({ id }, i) => {
        const point = shot.points?.[id],
          obj = shot.objects[i];
        return (
          point &&
          point.x === (id === "Index" ? at : vars.trendX) &&
          point.y === (values[i] ?? 0) &&
          obj?.type === "point" &&
          obj.refs?.[0] === id &&
          obj.nodes?.[0]?.x === point.x &&
          obj.nodes[0].y === point.y
        );
      }),
    "读数线、各组坐标必须对齐给定时刻。",
  );
  if (input)
    check(
      input.driver === "cursor" &&
        ["controls", "readings", "stops", "points", "objects"].every((k) => rowsFit(input[k], expected[k])),
      "序列图的范围、标注、单位或关键时刻与原始观测不一致。",
    );
}

export function trendsEvidence(p, shot) {
  verifyTrendsFrame(p, shot);
  const a = trendAt(p, shot.vars.cursor),
    s = p.source,
    monitor = s.monitor ?? 2;
  const point = (i, value) =>
    i
      ? {
          index: i,
          x: p.x[i - 1],
          value: value ?? s.series[monitor - 1].values[i - 1],
          ...(p.stop && i > p.stop ? { hypothetical: true } : {}),
        }
      : null;
  const firstMatch = p.firstMatch ? point(p.firstMatch, trendAt(p, p.firstMatch).threshold.value) : null;
  return {
    index: a.cursor,
    x: a.x,
    values: a.values,
    labels: s.series.map((r) => r.label),
    unit: s.unit ?? "",
    gap2minus1: a.gap,
    gapUnit: gapUnit(s),
    monitor,
    hypothetical: a.hypothetical,
    ...(a.threshold
      ? { threshold: { ...a.threshold, unit: thresholdUnit(s), ...(s.comparison ? { firstMatch } : {}) } }
      : {}),
    ...(s.direction ? { direction: s.direction, bestSoFar: point(a.best), best: point(p.best) } : {}),
    ...(s.patience
      ? { patience: s.patience, wait: a.wait, stop: point(p.stop), givenBest: point(p.globalBest) }
      : {}),
  };
}

export function trendsOpening(p, shot) {
  const e = trendsEvidence(p, shot),
    s = p.source,
    mon = s.series[e.monitor - 1].label;
  const places = (i) => trendPosition(p, i),
    unit = e.unit;
  let text = places(e.index) + (e.hypothetical ? "（假想）" : "") + "，";
  if (e.values.length === 2) {
    text += e.labels.map((label, i) => label + " " + e.values[i] + unit).join("，") + "。";
  } else if (s.direction || s.threshold != null || s.monitor != null) {
    text += mon + " " + e.values[e.monitor - 1] + unit + "。";
  } else {
    text +=
      e.values.length + " 组观测值从 " + Math.min(...e.values) + " 到 " + Math.max(...e.values) + unit + "。";
  }
  if (e.stop)
    text +=
      mon +
      "连续 " +
      e.patience +
      " 项未严格改善，首次停止在" +
      places(p.stop) +
      "，恢复至" +
      places(p.best) +
      "（" +
      e.best.value +
      unit +
      "）。";
  else if (e.best)
    text +=
      mon +
      "最先在" +
      places(p.best) +
      "达到" +
      (s.direction === "min" ? "最低" : "最高") +
      "值 " +
      e.best.value +
      unit +
      "。" +
      (e.patience ? "给定序列尚未触发早停。" : "");
  if (e.stop && p.stop < p.x.length) text += "虚线为假想后续，不改变停止决定。";
  if (e.threshold) {
    const t = e.threshold;
    const quantity = thresholdLabel(s),
      condition = quantity + " " + thresholdSigns[s.comparison] + " " + t.level + t.unit;
    if (!s.comparison) text += quantity + "与阈值 " + t.level + t.unit + " 对照。";
    else if (!t.firstMatch) text += "给定观测中没有满足 " + condition + " 的项。";
    else
      text +=
        "首次满足 " +
        condition +
        " 的观测在" +
        places(p.firstMatch) +
        (t.firstMatch.hypothetical ? "（假想）" : "") +
        "。";
  }
  return text + "横向拖动读数线，对齐各组观测。";
}
