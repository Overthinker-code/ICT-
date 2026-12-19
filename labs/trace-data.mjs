// Matrix and series traces use the common cursor and measurement protocol.
// An unavailable logit never participates in the normalisation denominator.
function need(test, reason) {
  if (!test) throw RangeError(reason);
}
const bounded = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6;
const dimension = (n) => Number.isSafeInteger(n) && n >= 2 && n <= 9;
const metric = (label, unit = "") => ({ label, unit });
export function probabilities(s, frameOf) {
  const { size, cells, temperature = 1, causal = true } = s;
  const count = cells?.length ?? size;
  need(
    typeof causal === "boolean" && Number.isFinite(temperature) && temperature > 0 && temperature <= 100,
    "请给出布尔量 causal 和 (0,100] 内的温度。",
  );
  need(dimension(count) && (size === undefined || size === count), "size 应为序列长度，范围 2–9。");
  need(
    cells === undefined
      ? s.equal === true
      : s.equal === undefined &&
          Array.isArray(cells) &&
          cells.every((row) => Array.isArray(row) && row.length === count && row.every(bounded)),
    "请给出实际的方阵 cells，明确各项得分相同时可只用 size 与 equal:true。",
  );
  need(temperature >= 1e-5, "温度过低，当前数值精度不足。");
  const scores = cells ?? Array.from({ length: count }, () => Array(count).fill(0));
  function row(v, n) {
    const peak = Math.max(...v.slice(0, n));
    const exps = v.map((x, j) => (j < n ? Math.exp((x - peak) / temperature) : 0));
    const sum = exps.reduce((a, b) => a + b);
    return exps.map((e) => e / sum);
  }
  const matrices = [scores.map((v) => row(v, count)), scores.map((v, j) => row(v, j + 1))];
  return frameOf(
    s,
    count,
    {
      query: metric("查询行"),
      visible: metric("可见位置"),
      self: metric("当前位置权重"),
      total: metric("权重之和"),
    },
    (index, view) => {
      const weights = matrices[view][index];
      return {
        scores,
        weights,
        table: matrices[view],
        read: {
          query: index + 1,
          visible: view ? index + 1 : count,
          self: weights[index],
          total: weights.reduce((a, b) => a + b),
        },
      };
    },
    { label: "可见范围", items: ["全部位置", "因果遮挡"], value: +causal },
  );
}

export function series(s, frameOf) {
  const { items, unit = "", label = "观测量", view = "level" } = s;
  need(items.length >= 2 && items.every(bounded), "请输入至少两项等间隔的观测值。");
  need(
    [unit, label].every((x) => typeof x === "string" && x.length <= 12 && !/[\x00-\x1f]/.test(x)) &&
      label.trim(),
    "单位和观测量的名称均不超过12个字符。",
  );
  need(["level", "delta"].includes(view), "选择 level 或 delta。");
  const delta = items.map((v, j) => (j === 0 ? null : v - items[j - 1]));
  const limits = (values) => [Math.min(0, ...values), Math.max(0, ...values)];
  const starts = items.slice(0, -1),
    ends = items.slice(1);
  return frameOf(
    s,
    items.length - 1,
    { from: metric("前一期", unit), to: metric("后一期", unit), change: metric("本段增量", unit) },
    (j, mode) => {
      const values = mode ? delta : items;
      return {
        values,
        label,
        unit,
        limits: limits(values),
        read: { from: starts[j], to: ends[j], change: delta[j + 1] },
      };
    },
    { label: "比较方式", items: [label, "相邻增量"], value: +(view === "delta") },
  );
}
