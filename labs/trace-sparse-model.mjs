// Keep only the stored nonzero entries. Positions i and j index those
// lists, while entry[0] is a coordinate in the original vector.
const need = (ok, msg) => {
  if (!ok) throw new RangeError(msg);
};
const ticks = (x) => Math.round(x * 1000);
const amount = (x) => x / 1000000;
const maxIndex = 1e12;
const integer = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;

function sparseSource(raw) {
  need(
    raw?.kind === "sparse" &&
      Object.keys(raw).every((k) => ["kind", "op", "u", "v", "size", "base", "labels", "at"].includes(k)),
    "稀疏归并只需原始非零项及可选的 op、size、base、labels、at，不能输入推演的指针或累计值。",
  );
  const { op = "dot", base = 0, size, at, labels = ["u", "v"] } = raw;
  need(op === "dot" || op === "intersection", "op 选 dot（点积）或 intersection（非零下标交集）。");
  need(base === 0 || base === 1, "向量下标起点 base 应为 0 或 1。");
  need(size === undefined || integer(size, 0, maxIndex), "向量维度应为 0 至 10¹² 的整数。");
  need(
    Array.isArray(labels) &&
      labels.length === 2 &&
      labels[0] !== labels[1] &&
      Array.from(labels).every((x) => typeof x === "string" && /^[\p{L}\p{N}_.-]{1,10}$/u.test(x)),
    "请给两个不同的简短向量名称。",
  );
  function entries(list, label) {
    need(
      Array.isArray(list) && list.length <= 32,
      label + " 请给按下标严格递增排列的非零项，最多 32 对，空向量传 []。",
    );
    let previous = base - 1;
    return Array.from(list, (item) => {
      need(Array.isArray(item) && item.length === 2, label + " 的每一项都应是 [下标,非零值]。");
      const [k, x] = item;
      need(integer(k, base, (size ?? maxIndex) + base - 1), label + " 的下标越界，请核对下标起点和维度。");
      need(k > previous, label + " 的下标必须严格递增，同一向量不能重复给出一个下标。");
      // A product is at most 10^14 micro-units. Even 32 products fit in
      // a safe integer, so cancellation and negative values are exact.
      need(
        Number.isFinite(x) && x !== 0 && Math.abs(x) <= 10000 && ticks(x) / 1000 === x,
        label + " 在下标 " + k + " 的值须非零，绝对值不超过 10000 且最多三位小数。",
      );
      previous = k;
      return [k, x];
    });
  }
  const u = entries(raw.u, labels[0]),
    v = entries(raw.v, labels[1]);
  return {
    kind: "sparse",
    op,
    u,
    v,
    base,
    labels: [...labels],
    ...(size !== undefined && { size }),
    ...(at !== undefined && { at }),
  };
}

export function sparseModel(raw) {
  const source = sparseSource(raw);
  const { u, v, op, labels } = source,
    dot = op === "dot";
  const frames = [],
    events = [],
    indices = [];
  let i = 0,
    j = 0,
    totalTicks = 0;
  function save(event) {
    const done = i === u.length || j === v.length;
    const read = {
      i,
      j,
      comparisons: events.length,
      matches: indices.length,
      done: +done,
      ...(u[i] && { indexU: u[i][0] }),
      ...(v[j] && { indexV: v[j][0] }),
      ...(dot && { dot: amount(totalTicks) }),
    };
    frames.push({ cursor: frames.length + 1, i, j, event, done, read });
  }
  save(null);
  while (i < u.length && j < v.length) {
    const left = u[i],
      right = v[j],
      a = left[0],
      b = right[0];
    const move = a === b ? "both" : a < b ? "u" : "v";
    const product = move === "both" ? ticks(left[1]) * ticks(right[1]) : 0;
    const event = { step: events.length + 1, i, j, left, right, move };
    if (move === "both") indices.push(a);
    if (dot) {
      event.before = amount(totalTicks);
      event.product = amount(product);
      totalTicks += product;
      event.sum = amount(totalTicks);
    }
    if (move !== "v") i++;
    if (move !== "u") j++;
    events.push(event);
    save(event);
  }
  const total = frames.length,
    initial = source.at ?? 1;
  need(integer(initial, 1, total), "回放位置从 1（尚未比较）到 " + total + "。");
  const final = {
    comparisons: events.length,
    matches: indices.length,
    indices,
    remaining: [u.length - i, v.length - j],
    ...(dot && { dot: amount(totalTicks) }),
  };
  const controls = [{ key: "cursor", label: "回放位置", min: 1, max: total, value: initial, step: 1 }];
  const quantities = {};
  for (const [k, label] of Object.entries({
    i: labels[0] + " 存储偏移",
    j: labels[1] + " 存储偏移",
    indexU: labels[0] + " 当前下标",
    indexV: labels[1] + " 当前下标",
    comparisons: "已比较",
    matches: "匹配数",
    done: "已结束",
    ...(dot && { dot: "累计点积" }),
  }))
    quantities[k] = { label, unit: "" };
  return {
    source,
    events,
    final,
    total,
    controls,
    quantities,
    frame(state) {
      need(
        state && Object.keys(state).length === 1 && integer(state.cursor, 1, total),
        "请选择实际存在的双指针步骤。",
      );
      return frames[state.cursor - 1];
    },
  };
}

export const signedFactor = (n) => (n < 0 ? "(" + n + ")" : String(n));
export function sparseAction(source, event) {
  const [a, b] = source.labels;
  const { left, right, move } = event;
  if (move === "both")
    return (
      "下标 " +
      left[0] +
      " 相同，" +
      (source.op === "dot"
        ? signedFactor(left[1]) + " × " + signedFactor(right[1]) + " = " + event.product + "，"
        : "记入交集，") +
      "两指针同时前进。"
    );
  const first = move === "u";
  return (
    left[0] +
    (first ? " < " : " > ") +
    right[0] +
    "，" +
    (first ? b : a) +
    " 后续下标只会更大，跳过 " +
    (first ? a : b) +
    " 的下标 " +
    (first ? left[0] : right[0]) +
    "。"
  );
}
export function sparseDetail(source, frame) {
  const { event, done, i, j } = frame;
  const action = event ? sparseAction(source, event) : "两根指针都从各自非零项表的开头出发。";
  if (!done) return action + "接着比较下标 " + source.u[i][0] + " 和 " + source.v[j][0] + "。";
  const [a, b] = source.labels;
  const end =
    i === source.u.length ? (j === source.v.length ? "两列都已读完" : a + " 已读完") : b + " 已读完";
  return (
    action +
    end +
    "，停止比较。" +
    (source.op === "dot" ? "点积为 " + frame.read.dot + "。" : "共有 " + frame.read.matches + " 个相同下标。")
  );
}
