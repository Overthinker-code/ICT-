// These helpers also run inside the standalone, offline mathematical canvas.
export function sampleExtent(values) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const precision = Math.max(
    ...values.map((x) => {
      const [a, e] = String(x).split("e");
      return (a.split(".")[1]?.length || 0) - Number(e || 0);
    }),
  );
  const step = 10 ** -Math.max(0, Math.min(14, precision));
  const span = Math.max(max - min || Math.abs(max) * 0.2, step * 4);
  const power = 10 ** Math.floor(Math.log10(span));
  const tick = power * (span / power > 5 ? 2 : span / power > 2 ? 1 : 0.5);
  const round = (x) => Number(x.toPrecision(14));
  const lo = Math.min(min, round(Math.floor((min - 0.08 * span) / tick) * tick));
  const hi = Math.max(max, round(Math.ceil((max + 0.08 * span) / tick) * tick));
  // The visible coordinate system can extend past the legal data range so
  // an observation at either extreme still has a visible drag handle.
  return { lo, hi, step, tick };
}

export function displayNumber(x) {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  return String(Number(Math.abs(x) < 1e-5 ? x.toPrecision(7) : x.toFixed(7)));
}

export function statisticsMath() {
  const methods = ["excludeMedian", "includeMedian", "linear"];
  const valid = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
  function ruleText(mode = "excludeMedian", n) {
    if (n === 1) return "只有一个观测值，三个四分位点都取该值";
    return mode === "linear"
      ? "按序位 1 + (n − 1)p 作线性插值"
      : mode === "includeMedian"
        ? "分半取中位数，奇数时两半都含中间项"
        : "分半取中位数，奇数时去掉中间项";
  }

  // The written decimals are the data. Integer comparisons avoid both
  // floating-point drift at an exact bin edge and false fence outliers.
  function decimals(values) {
    const parts = values.map((x) => {
      const [digits, exp = "0"] = String(x).split("e");
      const [whole, rest = ""] = digits.split(".");
      return { num: BigInt(whole + rest), places: rest.length - Number(exp) };
    });
    const places = Math.max(0, ...parts.map((p) => p.places));
    const units = parts.map((p) => p.num * 10n ** BigInt(places - p.places));
    // Divide before conversion to a binary number. The largest denominator
    // is 256², leaving at least 19 significant digits even in a unit ratio.
    function read(v, d = 1, squared = false) {
      const power = (squared ? 2 : 1) * places;
      if (d === 1) return Number(String(v) + "e-" + power);
      return Number(String((v * 10n ** 24n) / BigInt(d)) + "e-" + (power + 24));
    }
    return { units, read };
  }

  function summarize(values, bins = 6, mode = "excludeMedian") {
    if (!Array.isArray(values) || !values.length || values.length > 256 || !Array.from(values).every(valid))
      throw Error("请给出 1 至 256 项原始观测值，绝对值不超过 100 万。");
    if (!Number.isInteger(bins) || bins < 1 || bins > 20) throw Error("直方图请分为 1 至 20 组。");
    if (!methods.includes(mode)) throw Error("四分位数算法可选 excludeMedian、includeMedian 或 linear。");
    const n = values.length,
      N = BigInt(n);
    const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
    const sorted = order.map((i) => values[i]),
      { units, read } = decimals(values);
    const at = (k) => units[order[k]];
    const sum = units.reduce((s, v) => s + v, 0n);
    const squared = N * units.reduce((s, v) => s + v * v, 0n) - sum * sum;
    // Quartiles are integer multiples of a quarter unit. Fences use
    // eighths. An exact fence value is an inlier under the 1.5-IQR rule.
    const half = (l, r) => 2n * (at((l + r - 1) >> 1) + at((l + r) >> 1));
    const q = (rank) => {
      if (mode === "linear") {
        const pos = (n - 1) * rank,
          low = pos >> 2,
          t = BigInt(pos % 4);
        return (4n - t) * at(low) + t * at(Math.min(n - 1, low + 1));
      }
      const len = n === 1 ? 1 : mode === "includeMedian" ? Math.ceil(n / 2) : Math.floor(n / 2);
      return rank === 1 ? half(0, len) : half(n - len, n);
    };
    const q1 = q(1),
      q3 = q(3),
      diff = q3 - q1;
    const lower = 2n * q1 - 3n * diff,
      upper = 2n * q3 + 3n * diff;
    const outlierIndices = [],
      inside = [];
    for (const i of order) {
      const v = 8n * units[i];
      (v < lower || v > upper ? outlierIndices : inside).push(i);
    }
    const low = at(0),
      high = at(n - 1),
      span = high - low;
    const count = span === 0n ? 1 : bins,
      k = BigInt(count);
    const members = Array.from({ length: count }, () => []);
    const binOf = units.map((v, i) => {
      const b = span === 0n ? 0 : Math.min(count - 1, Number(((v - low) * k) / span));
      members[b].push(i);
      return b;
    });
    const edges = Array.from({ length: count + 1 }, (_, i) => read(low * k + BigInt(i) * span, count));
    return {
      sorted,
      order,
      sampleSize: n,
      sum: read(sum),
      mean: read(sum, n),
      median: read(half(0, n), 4),
      minimum: sorted[0],
      maximum: sorted[n - 1],
      middleIndices: n % 2 ? [order[n >> 1]] : [order[(n >> 1) - 1], order[n >> 1]],
      q1: read(q1, 4),
      q3: read(q3, 4),
      iqr: read(diff, 4),
      lowerFence: read(lower, 8),
      upperFence: read(upper, 8),
      lowerWhisker: values[inside[0]],
      upperWhisker: values[inside.at(-1)],
      lowerIndex: inside[0],
      upperIndex: inside.at(-1),
      outlierCount: outlierIndices.length,
      outlierIndices,
      populationVariance: read(squared, n * n, true),
      ...(n > 1 ? { sampleVariance: read(squared, n * (n - 1), true) } : {}),
      histogram: {
        count,
        edges,
        members,
        binOf,
        counts: members.map((g) => g.length),
        width: read(span, count),
      },
    };
  }

  const boxKeys = [
    "q1",
    "q3",
    "iqr",
    "lowerWhisker",
    "upperWhisker",
    "lowerFence",
    "upperFence",
    "outlierCount",
  ];
  function frame(values, index, value, bins = 6, mode = "excludeMedian") {
    if (!Number.isInteger(index) || index < 0 || index >= values.length)
      throw Error("样本编号应在 1 到 " + values.length + " 之间。");
    if (!valid(value)) throw Error("观测值应在 −100 万到 100 万之间。");
    const changed = values.with(index, value);
    const stats = summarize(changed, bins, mode);
    const selectedBin = stats.histogram.binOf[index];
    const readings = {
      mean: stats.mean,
      median: stats.median,
      ...Object.fromEntries(boxKeys.map((k) => [k, stats[k]])),
    };
    return {
      changed,
      index,
      stats,
      readings,
      selectedBin,
      selectedCount: stats.histogram.counts[selectedBin],
    };
  }
  function histogramScale(stats, scale = "relative") {
    const { sampleSize: n, histogram: g } = stats;
    const kind = scale === "density" && (!g.width || !Number.isFinite(1 / g.width)) ? "count" : scale;
    const heights = g.counts.map((c) =>
      kind === "count" ? c : kind === "density" ? c / n / g.width : c / n,
    );
    const peak = Math.max(...heights);
    const power = 10 ** Math.floor(Math.log10(peak));
    const upper =
      kind === "relative"
        ? [0.05, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 0.8, 1].find((v) => v >= peak) || 1
        : kind === "count"
          ? Math.ceil(peak)
          : ([1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => f * power >= peak) ?? 10) * power;
    return { kind, heights, upper };
  }
  return { summarize, frame, ruleText, valid, boxKeys, histogramScale };
}
