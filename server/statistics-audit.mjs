import { fail, result } from "./experiment-rules.mjs";

const requireSample = (ok, msg) => {
  if (!ok) fail("statistics", msg);
};
const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
function agree(key, reported, expected, scale = 0) {
  const tolerance = 2e-12 + 6e-12 * Math.max(Math.abs(expected), scale);
  requireSample(
    Number.isFinite(reported) && Math.abs(reported - expected) <= tolerance,
    "样本复算与 " + key + " 读数不一致，请核对原编号、排序和数据。",
  );
}

// Independent verification. Express the lower quartile as a fractional
// rank and reflect it in the ordered list for the upper quartile. Compare
// the original finite decimals exactly with each fence and each bin edge.
function reference(values, index, bins, mode) {
  const n = values.length;
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
  const decimals = sorted.map(({ v }) => {
    const [s, e] = String(v).split("e");
    const fraction = s.includes(".") ? s.length - s.indexOf(".") - 1 : 0;
    return [BigInt(s.replace(".", "")), Number(e || 0) - fraction];
  });
  const power = Math.min(0, ...decimals.map((r) => r[1]));
  const integers = decimals.map(([v, e]) => v * 10n ** BigInt(e - power));
  const read = (v, n = 1) => Number(v + "e" + power) / n;
  const rank =
    mode === "linear"
      ? (n - 1) / 4
      : (Math.max(1, mode === "includeMedian" ? Math.ceil(n / 2) : Math.floor(n / 2)) - 1) / 2;
  const interpolate = (k) => {
    const l = Math.floor(k),
      f = BigInt(4 * (k - l));
    return 4n * integers[l] + (integers[Math.ceil(k)] - integers[l]) * f;
  };
  const q1 = interpolate(rank),
    q3 = interpolate(n - 1 - rank),
    lo = 5n * q1 - 3n * q3,
    hi = 5n * q3 - 3n * q1;
  const within = integers.filter((v) => 8n * v >= lo && 8n * v <= hi);
  const sum = integers.reduce((a, b) => a + b, 0n);
  const mean = read(sum, n);
  const sumSquares = integers.reduce((s, u) => s + read(BigInt(n) * u - sum, n) ** 2, 0);
  const min = integers[0],
    max = integers.at(-1);
  const groups = Array(min === max ? 1 : bins).fill(0);
  let selectedBin;
  for (const [j, v] of integers.entries()) {
    let group = 0;
    while (group + 1 < groups.length && BigInt(group + 1) * (max - min) <= BigInt(bins) * (v - min)) group++;
    groups[group]++;
    if (sorted[j].i === index) selectedBin = group;
  }
  return {
    mean,
    median: read(interpolate((n - 1) / 2), 4),
    q1: read(q1, 4),
    q3: read(q3, 4),
    iqr: read(q3 - q1, 4),
    lowerFence: read(lo, 8),
    upperFence: read(hi, 8),
    outlierCount: n - within.length,
    lowerWhisker: read(within[0]),
    upperWhisker: read(within.at(-1)),
    sampleSize: n,
    populationVariance: sumSquares / n,
    ...(n > 1 ? { sampleVariance: sumSquares / (n - 1) } : {}),
    selected: values[index],
    selectedCount: groups[selectedBin],
    groups,
  };
}

function checkRegression(input, index, m, expected) {
  const { points } = input,
    n = points.length;
  let xx = 0,
    xy = 0,
    yy = 0;
  // Pairwise differences make the residual and the correlation independent
  // of the mean-centering implementation in the rendering service.
  for (let i = 1; i < n; i++)
    for (let j = 0; j < i; j++) {
      const dx = points[i][0] - points[j][0],
        dy = points[i][1] - points[j][1];
      xx += dx * dx;
      xy += dx * dy;
      yy += dy * dy;
    }
  const xBar = points.reduce((a, b) => a + b[0] / n, 0);
  if (!xx) {
    for (const k of ["slope", "intercept", "residual", "correlation"])
      requireSample(m[k] === undefined, "横坐标全部相同时不能给出拟合直线与相关系数。");
    return;
  }
  const slope = xy / xx,
    intercept = expected.mean - slope * xBar;
  agree("拟合斜率", m.slope, slope);
  agree("截距", m.intercept, intercept, Math.abs(slope * xBar));
  agree(
    "残差",
    m.residual,
    points[index][1] - expected.mean - slope * (points[index][0] - xBar),
    Math.abs(intercept),
  );
  if (yy) agree("相关系数", m.correlation, xy / Math.sqrt(xx * yy));
  else requireSample(m.correlation === undefined, "纵坐标全部相同时相关系数没有定义。");
}

export function checkStatisticsFrame(input, p, m, kind = "statistics") {
  const domain = kind === "sample_statistics";
  const paired = domain && Array.isArray(input.points);
  if (paired)
    requireSample(
      input.values === undefined &&
        Array.from(input.points).every(
          (row) => Array.isArray(row) && row.length === 2 && Array.from(row).every(finite),
        ),
      "请核对样本横纵坐标。",
    );
  const raw = paired ? input.points.map((pt) => pt[1]) : input.values;
  requireSample(
    Array.isArray(raw) && raw.length >= 1 && raw.length <= 256 && Array.from(raw).every(finite),
    "原始观测值需有 1 至 256 项且均在允许范围内。",
  );
  if (domain && p.item !== undefined) requireSample(Number.isInteger(p.item), "样本编号必须是整数。");
  const index = domain ? (p.item ?? 1) - 1 : p.index;
  requireSample(
    Number.isInteger(index) && index >= 0 && index < raw.length,
    "所选项超出原始样本的编号范围。",
  );
  const value = domain && p.value === undefined ? raw[index] : p.value;
  requireSample(finite(value) && (!paired || p.value === undefined), "请核对当前样本值及数据类型。");
  if (!domain)
    requireSample(
      [...raw, value].every((x) => Math.abs(x - Number(x.toFixed(4))) <= 1e-9),
      "本实验的原始样本和调整值最多保留四位小数。",
    );
  const bins = p.bins ?? input.bins ?? 6,
    mode = input.quartiles ?? "excludeMedian";
  requireSample(Number.isInteger(bins) && bins >= 1 && bins <= 20, "分组数应为 1 至 20 的整数。");
  requireSample(["excludeMedian", "includeMedian", "linear"].includes(mode), "未识别的四分位数规则。");
  const expected = reference(raw.with(index, value), index, bins, mode);
  const keys = ["mean", "median"];
  const box = ["q1", "q3", "iqr", "lowerFence", "upperFence", "lowerWhisker", "upperWhisker", "outlierCount"];
  const extended =
    !paired &&
    (box.some((k) => Object.hasOwn(m, k)) ||
      input.quartiles !== undefined ||
      (domain ? p.value !== undefined : p.bins !== undefined));
  if (extended) keys.push(...box);
  if (domain) {
    keys.push("sampleSize", "populationVariance");
    if (raw.length > 1) keys.push("sampleVariance");
    else requireSample(m.sampleVariance === undefined, "单项样本的样本方差没有定义。");
    if (paired) checkRegression(input, index, m, expected);
    else keys.push("selected", "selectedCount");
  }
  for (const k of keys) {
    if (["sampleSize", "outlierCount", "selectedCount"].includes(k))
      requireSample(Number.isInteger(m[k]), "观测项数与组内频数必须是整数。");
    agree(k, m[k], expected[k]);
  }
  if (m.counts !== undefined)
    requireSample(
      !paired &&
        Array.isArray(m.counts) &&
        m.counts.length === expected.groups.length &&
        expected.groups.every((v, i) => m.counts[i] === v),
      "各组频数与观测值不一致，末组应包含最大值。",
    );
  return result(
    paired ? "二维样本 · 最小二乘拟合" : "原始样本 · 逐项复算",
    "原始编号",
    "平均数和中位数",
    ...(extended ? ["四分位数与围栏", "上下须及异常项"] : []),
    ...(domain ? [paired ? "拟合直线与残差" : "分组与选中项", "方差分母"] : []),
  );
}
