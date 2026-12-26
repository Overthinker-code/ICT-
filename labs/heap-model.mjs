// One frame per key comparison or slot exchange. Tags are presentation only:
// comparing a tag would inadvertently turn equal keys into distinct values.
export function heapTrace({ values, descending = false }) {
  if (
    !Array.isArray(values) ||
    values.length < 2 ||
    values.length > 12 ||
    !Array.from(values).every(Number.isFinite) ||
    typeof descending !== "boolean"
  )
    throw RangeError("请给出 2 至 12 个有限数值和有效排序方向。");
  const n = values.length,
    order = Array.from({ length: n }, (_, i) => i),
    frames = [];
  const labels = order.map((id) => {
    const v = values[id],
      repeated = values.indexOf(v) !== values.lastIndexOf(v);
    const suffix = repeated ? String.fromCharCode(65 + values.slice(0, id).filter((x) => x === v).length) : "";
    return String(v) + suffix;
  });
  const tag = (id) => labels[id];
  const name = (i) => tag(order[i]);
  const ahead = (a, b) =>
    descending ? values[order[a]] < values[order[b]] : values[order[a]] > values[order[b]];
  const relation = (a, b) => {
    const x = values[order[a]],
      y = values[order[b]];
    return name(a) + (x < y ? " < " : x > y ? " > " : " = ") + name(b);
  };
  const heap = descending ? "小顶堆" : "大顶堆",
    priority = descending ? "较小" : "较大";
  let comparisons = 0,
    swaps = 0,
    size = n;
  function record(phase, active, caption) {
    frames.push({
      order: [...order],
      phase,
      size,
      active,
      caption,
      read: { comparisons, swaps, sorted: n - size },
    });
  }
  function swap(a, b) {
    [order[a], order[b]] = [order[b], order[a]];
    swaps++;
  }
  function sink(i, phase) {
    while (2 * i + 1 < size) {
      const left = 2 * i + 1,
        right = left + 1;
      let child = left;
      if (right < size) {
        if (ahead(right, left)) child = right;
        comparisons++;
        record(
          phase,
          [left, right],
          "两个孩子 " +
            relation(left, right) +
            "，" +
            (values[order[left]] === values[order[right]]
              ? "相等时取左孩子。"
              : "先选" + priority + "的 " + name(child) + " 与父节点比较。"),
        );
      }
      const move = ahead(child, i);
      comparisons++;
      record(
        phase,
        [i, child],
        "父子比较 " +
          relation(i, child) +
          "。" +
          (move ? name(child) + " 应在上方，下一步交换。" : "父节点已满足堆序，停止下沉。"),
      );
      if (!move) break;
      swap(i, child);
      record(
        phase,
        [i, child],
        name(i) +
          " 上移，" +
          name(child) +
          " 下沉" +
          (2 * child + 1 < size ? "，继续检查它的新子树。" : "至叶节点。"),
      );
      i = child;
    }
  }
  record(
    "start",
    [],
    "从最后一个非叶节点开始，自底向上建" +
      heap +
      "。" +
      (descending ? "最小" : "最大") +
      "值将先被放到数组末尾。",
  );
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) sink(i, "build");
  record("build", [0], heap + "建成，堆顶为 " + name(0) + "。堆序只约束父子关系。");
  while (size > 1) {
    const end = --size;
    swap(0, end);
    record(
      "extract",
      [0, end],
      "交换堆顶与堆尾，" +
        name(end) +
        " 固定在第 " +
        (end + 1) +
        " 位。" +
        (size > 1 ? "只在前 " + size + " 项中恢复堆序。" : "堆中只剩最后一项。"),
    );
    sink(0, "sift");
  }
  size = 0;
  record(
    "finish",
    [0],
    "最后一项 " + name(0) + " 就位。共比较 " + comparisons + " 次，交换 " + swaps + " 次。",
  );
  return { frames, tag };
}
