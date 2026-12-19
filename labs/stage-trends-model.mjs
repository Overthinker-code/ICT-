// Observations are addressed by one-based ordinal. Their abscissas can be irregular.
export const trendsKeys = Object.freeze([
  "trendX",
  "trendGap",
  "trendWait",
  "trendBest",
  "trendLevel",
  "trendV1",
  "trendV2",
  "trendV3",
  "trendV4",
  "trendV5",
  "trendV6",
]);

// The data are finite decimal observations. Compare a gap with the threshold
// before rounding, including e.g. 0.3 - 0.2 = 0.1 exactly.
export function decimalDifference(a, b, c = 0) {
  const parts = [a, b, c].map((value) => {
    const [mantissa, exponent = 0] = String(value).split("e");
    const places = (mantissa.split(".")[1] ?? "").length;
    return [BigInt(mantissa.replace(".", "")), Number(exponent) - places];
  });
  const power = Math.min(...parts.map((part) => part[1]));
  const [u, v, w] = parts.map(([coefficient, e]) => coefficient * 10n ** BigInt(e - power));
  return Number(String(u - v - w) + "e" + power);
}

export const thresholdSigns = { gt: ">", gte: "≥", lt: "<", lte: "≤" };
export function trendThreshold(source, values) {
  if (source.threshold == null) return null;
  const { threshold: level, thresholdOn: target = "monitor", comparison } = source;
  let a = values[(source.monitor ?? 2) - 1],
    b = 0;
  if (target !== "monitor") {
    [b, a] = values;
    if (target === "absoluteGap" && a < b) [a, b] = [b, a];
  }
  const delta = decimalDifference(a, b, level);
  return {
    target,
    level,
    value: decimalDifference(a, b),
    delta,
    ...(comparison
      ? {
          comparison,
          matches: { gt: delta > 0, gte: delta >= 0, lt: delta < 0, lte: delta <= 0 }[comparison],
        }
      : {}),
  };
}

export function trendHistory(source, until = source.series[0].values.length) {
  if (!source.direction) return { best: null, wait: 0, stop: null, globalBest: null };
  const values = source.series[(source.monitor ?? 2) - 1].values;
  let best = 1,
    wait = 0,
    stop = null,
    globalBest = 1;
  const better = (a, b) => (source.direction === "min" ? a < b : a > b);
  for (let i = 2; i <= until; i++) {
    const v = values[i - 1];
    if (better(v, values[globalBest - 1])) globalBest = i;
    if (stop !== null) continue;
    if (better(v, values[best - 1])) {
      best = i;
      wait = 0;
    } else if (++wait === source.patience) stop = i;
  }
  return { best, wait, stop, globalBest };
}

export function trendAt(p, cursor) {
  const { source, x } = p;
  if (!Number.isInteger(cursor) || cursor < 1 || cursor > x.length) throw Error("请选择范围内的观测编号。");
  const values = source.series.map((row) => row.values[cursor - 1]),
    monitor = (source.monitor ?? 2) - 1;
  const history = trendHistory(source, cursor);
  return {
    cursor,
    x: x[cursor - 1],
    values,
    gap: decimalDifference(values[1], values[0]),
    value: values[monitor],
    bestValue: history.best ? source.series[monitor].values[history.best - 1] : null,
    threshold: trendThreshold(source, values),
    ...history,
    hypothetical: history.stop !== null && cursor > history.stop,
  };
}
export function trendsTerms(p, { cursor }) {
  const at = trendAt(p, cursor);
  return {
    trendX: at.x,
    trendGap: at.gap,
    trendWait: at.wait,
    trendBest: at.bestValue ?? 0,
    trendLevel: at.threshold?.delta ?? 0,
    ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => ["trendV" + (i + 1), at.values[i] ?? 0])),
  };
}

export const trendNumber = (n) => String(n);
export function trendPosition(p, i) {
  const label = p.source.xLabel ?? (p.source.x ? "时刻" : null);
  const match = label?.match(/^(.+?)\s*[(（]([^()（）]+)[)）]$/);
  if (match) return match[1] + " " + trendNumber(p.x[i - 1]) + " " + match[2];
  return label ? label + " " + trendNumber(p.x[i - 1]) : "第 " + i + " 项";
}
export function gapLabel(source, absolute = false) {
  const [a, b] = source.series.map((row) => row.label);
  const pair = a.length + b.length < 13 ? b + "−" + a : "第2组−第1组";
  return absolute ? "|" + pair + "|" : pair;
}
export const gapUnit = (source) => (["%", "％"].includes(source.unit) ? "百分点" : (source.unit ?? ""));
export const gapThreshold = (source) => source.thresholdOn === "gap" || source.thresholdOn === "absoluteGap";
export const thresholdUnit = (source) => (gapThreshold(source) ? gapUnit(source) : (source.unit ?? ""));
export function thresholdLabel(source) {
  return gapThreshold(source)
    ? gapLabel(source, source.thresholdOn === "absoluteGap")
    : source.series[(source.monitor ?? 2) - 1].label;
}
