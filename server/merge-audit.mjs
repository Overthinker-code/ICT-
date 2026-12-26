import { mergeTrace } from "../labs/merge-model.mjs";
import { fail, same, result } from "./experiment-rules.mjs";

// Independent reference: rank elements by value and original index. Check
// each emitted prefix against this order, without running a second merge.
export function checkMerge(input, p, readings) {
  const { values, descending } = input;
  const { frames, root } = mergeTrace(input);
  const rank = (a, b) => (descending ? -1 : 1) * (values[a] - values[b]) || a - b;
  const active = frames[p.step];
  if (!active || !Number.isInteger(p.step)) fail("step", "归并步骤越界。");
  const expected = root.ids.slice().sort(rank);
  if (root.sorted.some((id, i) => id !== expected[i])) fail("stable", "结果不满足稳定次序。");
  let comparisons = 0,
    writes = 0;
  for (const frame of frames) {
    const { left, right, out, node, phase } = frame;
    const sequence = [...out, ...left, ...right];
    if (
      sequence.length !== node.ids.length ||
      new Set(sequence).size !== node.ids.length ||
      sequence.some((i) => !node.ids.includes(i))
    )
      fail("identity", "合并过程中元素身份有误。");
    if (phase === "take") {
      const sorted = node.ids.slice().sort(rank);
      if (out.some((id, i) => id !== sorted[i])) fail("order", "已写入的前缀次序有误。");
      writes++;
      const last = out.at(-1);
      if (last < node.b.ids[0] ? right.length : left.length) comparisons++;
    }
    if (frame === active) break;
  }
  same("比较次数", readings.comparisons, comparisons);
  same("写入次数", readings.writes, writes);
  same("分组宽度", readings.width, active.node.ids.length);
  return result("归并排序", "输入身份守恒", "稳定次序", "写入前缀与比较次数");
}
