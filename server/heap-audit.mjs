import { heapTrace } from "../labs/heap-model.mjs";
import { fail, same, result } from "./experiment-rules.mjs";

// Independent checks use an ordered suffix oracle and one-based tree
// coordinates. Infer exchanges from permutations, not from the event counts.
export function checkHeap(input, p, readings) {
  const { values, descending } = input;
  const { frames } = heapTrace(input);
  if (!Number.isInteger(p?.step) || !frames[p.step]) fail("step", "堆排序步骤越界。");
  const n = values.length;
  const sorted = values.slice().sort((a, b) => (descending ? b - a : a - b));
  let comparisons = 0,
    swaps = 0;
  const invalid = () => fail("heap", "堆序、建堆顺序或交换过程有误。");
  let position = 0;
  const next = (phase, slots, size, exchange = false) => {
    const previous = frames[position - 1],
      f = frames[position++];
    if (
      !f ||
      phase !== f.phase ||
      f.size !== size ||
      f.active.length !== slots.length ||
      slots.some((slot, i) => f.active[i] !== slot - 1)
    )
      invalid();
    if (
      f.order.length !== n ||
      new Set(f.order).size !== n ||
      f.order.some((id) => !Number.isInteger(id) || id < 0 || id >= n)
    )
      fail("identity", "元素身份未保留。");
    f.order.forEach((id, i) => {
      const [a, b] = slots;
      const prior = exchange ? (i === a - 1 ? b - 1 : i === b - 1 ? a - 1 : i) : i;
      if (id !== (previous ? previous.order[prior] : i)) invalid();
      if (i >= size && values[id] !== sorted[i]) fail("order", "已就位后缀不正确。");
    });
    if (exchange) swaps++;
    else if (slots.length === 2) comparisons++;
    same("帧比较", f.read.comparisons, comparisons);
    same("帧交换", f.read.swaps, swaps);
    same("帧后缀", f.read.sorted, n - size);
    if (position - 1 === p.step) {
      same("比较次数", readings.comparisons, comparisons);
      same("交换次数", readings.swaps, swaps);
      same("已排序项数", readings.sorted, n - size);
    }
  };
  const score = (slot) => values[frames[position - 1].order[slot - 1]] * (descending ? -1 : 1);
  function checkSubtree(parent, size, phase) {
    const a = parent * 2,
      b = a + 1;
    if (a > size) return;
    if (b <= size) next(phase, [a, b], size);
    const child = b > size || score(a) >= score(b) ? a : b;
    next(phase, [parent, child], size);
    if (score(parent) >= score(child)) return;
    next(phase, [parent, child], size, true);
    checkSubtree(child, size, phase);
  }
  next("start", [], n);
  for (let i = n >> 1; i > 0; i--) checkSubtree(i, n, "build");
  next("build", [1], n);
  for (let size = n; size > 1; size--) {
    for (let j = 2; j <= size; j++) if (score(j) > score(j >> 1)) invalid();
    next("extract", [1, size], size - 1, true);
    checkSubtree(1, size - 1, "sift");
  }
  next("finish", [1], 0);
  if (position !== frames.length) invalid();
  return result("堆排序", "逐层建堆与父子堆序", "身份守恒与有序后缀", "比较和交换计数");
}
