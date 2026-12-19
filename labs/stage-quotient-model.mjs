// The displayed quotient is evaluated by polynomial division. The removed
// denominator root stays part of the model, even when the remainder vanishes.
export const quotientKeys = ["inDomain", "divided", "representable", "divisor"];
export function quotientValue(p, x) {
  if (x === p.excluded) return null;
  return p.m * x + p.b + (p.cancelled ? 0 : p.residue / (x - p.excluded));
}
export function quotientTerms(p, { probe }) {
  const value = quotientValue(p, probe);
  const ok = value != null && Number.isFinite(value) && Math.abs(value) <= 1e6;
  const [d] = p.source.denominator;
  return {
    inDomain: Number(value != null),
    divided: ok ? value : 0,
    representable: Number(ok),
    divisor: d * (probe - p.excluded),
  };
}
export function quotientReadings({ bounded, fx, ...other }) {
  return bounded ? { ...other, fx } : other;
}
export const qtext = (n) => String(Number(n.toPrecision(7))).replace("-", "−");
export function polynomial(coefficients, labels) {
  const parts = [];
  for (const [i, v] of coefficients.entries()) {
    if (!v) continue;
    const power = coefficients.length - i - 1;
    parts.push(
      (v < 0 ? (parts.length ? " − " : "−") : parts.length ? " + " : "") +
        (power && Math.abs(v) === 1 ? "" : labels ? labels[i].replace("−", "") : qtext(Math.abs(v))) +
        ["", "x", "x²"][power],
    );
  }
  return parts.join("") || "0";
}
export function quotientStatus(p, x) {
  const value = quotientValue(p, x);
  const label =
    "x = " +
    (x === p.excluded ? p.display.excluded : String(Number(x.toPrecision(12))).replace("-", "−")) +
    " 时，";
  if (value == null)
    return (
      label +
      "原分母为零。" +
      (p.cancelled
        ? "空心点的纵坐标 " + p.display.limit + " 是两侧趋近的值，这里没有函数值。"
        : "竖直渐近线把两支曲线分开，这里没有函数值。")
    );
  return (
    label +
    "原分母为 " +
    qtext(p.source.denominator[0] * (x - p.excluded)) +
    "，函数值为 " +
    qtext(value) +
    "。" +
    (p.cancelled ? "向空心点靠近，比较两边的读数。" : "沿虚线两侧移动，比较函数值的方向。")
  );
}
