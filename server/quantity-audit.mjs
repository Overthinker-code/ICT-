import { same, fail } from "./experiment-rules.mjs";

// The drawing uses reduced fractions. For the reference, reconstruct the
// running balance independently, from inputs only. Match absolute readings
// as well as relative shares. Missing or extra fields are rejected upstream.
const unpack = (n) => {
  const [a, b = 1] = String(n).split("/").map(Number);
  return a / b;
};
export function auditQuantity(source, { cursor }, read, model) {
  if (source.kind === "marks") {
    const numbers = Array.from(new Set(source.values.map(unpack))).sort((a, b) => a - b);
    const at = numbers[cursor];
    same("数轴位置", read.value, at);
    same("最左端起算", read.fromMin + numbers[0], at);
    same("相邻距离", read.gap + (numbers[cursor - 1] ?? at), at);
    same("等比例", model.ordered[cursor].u * (numbers.at(-1) - numbers[0]), at - numbers[0]);
    return;
  }
  const sum = source.weights
    ? source.weights.reduce((total, { weight }) => total + unpack(weight), 0)
    : unpack(source.total);
  let taken = 0,
    last = 0;
  for (let k = 0; k < cursor; k++) {
    const part = source.cuts?.[k];
    if (part) {
      if (part.rest != null) last = (sum - taken) * unpack(part.rest);
      else if (part.whole != null) last = sum * unpack(part.whole);
      else last = unpack(part.amount);
    } else last = unpack(source.piece ?? source.weights[k].weight);
    same("分段起点", model.segments[k].left * sum, taken, Math.max(1, sum));
    taken += last;
    same("分段终点", model.segments[k].right * sum, taken, Math.max(1, sum));
  }
  same("分量", read.portion, last, Math.max(1, sum));
  same("占原量比例", read.percent * sum, 100 * last, 100 * Math.max(1, sum));
  same("累计取走", read.taken, taken);
  same("总量不变", read.left + read.taken, sum);
  if (read.left < 0 || read.portion < 0 || read.percent > 100) fail("range", "分量越界。");
  if (cursor === model.segments.length && source.piece != null && read.left >= unpack(source.piece))
    fail("piece", "还可再分出一整份。");
}
