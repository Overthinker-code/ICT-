// Identity is an index in the original input. An equal key never needs a
// synthetic value or a second comparison to make the merge stable.
export function mergeTrace({ values, descending = false }) {
  if (
    !Array.isArray(values) ||
    values.length < 2 ||
    values.length > 12 ||
    !values.every((v) => Number.isFinite(v) && String(v).length <= 6) ||
    typeof descending !== "boolean"
  )
    throw RangeError("请给出 2 至 12 个可显示的数。");
  const nodes = [],
    frames = [];
  let comparisons = 0,
    writes = 0;
  const tag = (id) =>
    String(values[id]) +
    (values.indexOf(values[id]) !== values.lastIndexOf(values[id])
      ? String.fromCharCode(65 + values.slice(0, id).filter((v) => v === values[id]).length)
      : "");
  function sort(ids, depth) {
    const node = { ids, depth, at: frames.length };
    nodes.push(node);
    const record = (phase, left, right, out, caption, choice = null) => {
      frames.push({
        node,
        phase,
        left: [...left],
        right: [...right],
        out: [...out],
        caption,
        choice,
        read: { comparisons, writes, width: ids.length },
      });
    };
    if (ids.length === 1) {
      node.end = node.at;
      node.sorted = ids;
      return node;
    }
    const middle = Math.floor(ids.length / 2),
      a = ids.slice(0, middle),
      b = ids.slice(middle);
    record("split", a, b, [], "按位置分成 " + a.length + " 项和 " + b.length + " 项。单项本身有序。");
    node.a = sort(a, depth + 1);
    node.b = sort(b, depth + 1);
    const left = node.a.sorted.slice(),
      right = node.b.sorted.slice(),
      out = [];
    node.merge = frames.length;
    record("start", left, right, out, "左右两段都已有序。只比较两个队首，取走一个就补看下一个。");
    while (left.length || right.length) {
      const x = left[0],
        y = right[0],
        pair = x !== undefined && y !== undefined;
      const fromLeft =
        y === undefined || (x !== undefined && (descending ? values[x] >= values[y] : values[x] <= values[y]));
      if (pair) comparisons++;
      const id = (fromLeft ? left : right).shift();
      const tie = pair && values[x] === values[y];
      const reason = pair
        ? tie
          ? "键值相等，先取左侧的 " + tag(x) + "，保留原先次序。"
          : tag(x) +
            (values[x] > values[y] ? " > " : " < ") +
            tag(y) +
            "，" +
            (descending ? "较大" : "较小") +
            "的 " +
            tag(id) +
            " 先写入。"
        : "一侧已空，直接写入 " + tag(id) + "，无需比较。";
      writes++;
      out.push(id);
      record("take", left, right, out, reason, { id, fromLeft, tie, pair });
    }
    node.end = frames.length - 1;
    node.sorted = out;
    return node;
  }
  const root = sort(
    values.map((_, i) => i),
    0,
  );
  for (const node of nodes) {
    if (node.ids.length === 1) node.at = nodes.find((n) => n.a === node || n.b === node).merge;
  }
  return { root, nodes, frames, tag };
}
