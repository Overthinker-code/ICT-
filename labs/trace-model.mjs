import { dpModel } from "./trace-dp.mjs";
import { routeModel } from "./trace-route-model.mjs";
import { isStepTrace, stepsModel } from "./trace-steps-model.mjs";
import { topoModel } from "./trace-topo-model.mjs";
import { sparseModel } from "./trace-sparse-model.mjs";
import { probabilities, series } from "./trace-data.mjs";
// Bounded discrete experiments. The model supplies the input, never the
// snapshots or lesson values. Replay can seek to any step in either direction.
const ok = (cond, message) => {
  if (!cond) throw RangeError(message);
};
const int = (n, l, h) => Number.isSafeInteger(n) && n >= l && n <= h;
const numeric = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
const atom = (x) =>
  numeric(x) ||
  (typeof x === "string" &&
    x.trim().length > 0 &&
    x.length <= 14 &&
    !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(x));
const matrix = (m, max) =>
  Array.isArray(m) &&
  int(m.length, 1, max) &&
  int(m[0]?.length, 1, max) &&
  m.every((row) => Array.isArray(row) && row.length === m[0].length && row.every(numeric));
export const labels = {
  sum: "和",
  max: "最大值",
  min: "最小值",
  mean: "平均值",
  dot: "对应乘积之和",
  distinct: "不同元素数",
};
export const showNumber = (x) =>
  typeof x === "number" ? String(Number.isSafeInteger(x) ? x : Number(x.toPrecision(5))) : x;
function shape(d, max) {
  ok(
    Array.isArray(d) && d.length === 2 && d.every((v) => int(v, 1, max)),
    "请给 [行数,列数]，每一维为 1 到 " + max + " 的整数。",
  );
  return d;
}
const aggregate = (operation, values) => {
  if (operation === "distinct") return new Set(values).size;
  if (operation === "min") return Math.min(...values);
  if (operation === "max") return Math.max(...values);
  const sum = values.reduce((a, b) => a + b, 0);
  return operation === "mean" ? sum / values.length : sum;
};
function frameOf(source, total, quantities, produce, lenses) {
  const at = source.at ?? 1;
  ok(int(at, 1, total), "焦点 at 必须从第 1 步到第 " + total + " 步。");
  ok(total >= 2 || lenses, "请给至少两个不同的观察位置。");
  const controls = [{ key: "cursor", label: "观察位置", min: 1, max: total, step: 1, value: at }];
  if (lenses)
    controls.push({ key: "view", label: lenses.label, min: 0, max: 1, step: 1, value: lenses.value });
  return {
    source,
    total,
    quantities,
    controls,
    lenses,
    frame(state) {
      const { cursor, view } = state;
      ok(int(cursor, 1, total) && (!lenses || int(view, 0, 1)), "位置或观察方式越界。");
      const frame = produce(cursor - 1, view);
      ok(
        Object.values(frame.read).every((v) => Number.isFinite(v) && Math.abs(v) <= 1e14),
        "运算结果超出数值范围。",
      );
      return frame;
    },
  };
}
const metric = (label, unit = "") => ({ label, unit });
const coordinates = { row: metric("行"), column: metric("列") };
function grid(s) {
  const [rows, cols] = shape(s.shape, 10);
  const { order = "row", base = 1 } = s;
  ok(["row", "column"].includes(order) && [0, 1].includes(base), "编号从 0 或 1 开始，选择 row 或 column。");
  const count = rows * cols;
  return frameOf(
    s,
    count,
    { ...coordinates, number: metric("当前位置编号") },
    (i, view) => {
      const values = Array.from(
        { length: count },
        (_, j) => base + (view ? (j % cols) * rows + Math.floor(j / cols) : j),
      );
      const index = values.indexOf(base + i);
      return {
        rows,
        cols,
        values,
        active: [index],
        read: { row: 1 + Math.floor(index / cols), column: (index % cols) + 1, number: base + i },
      };
    },
    { label: "编号顺序", items: ["逐行", "逐列"], value: +(order === "column") },
  );
}
function scan(s) {
  const { cells, kernel, stride = 1, op = kernel ? "dot" : "sum" } = s;
  ok(matrix(cells, 9), "cells 是 1–9 行、每行至多 9 项的等宽数值矩阵。");
  ok(
    int(stride, 1, 9) && ["dot", "mean", "sum", "min", "max"].includes(op),
    "步长必须为正整数，选择 dot、mean、sum、min 或 max。",
  );
  ok(op === "dot" ? matrix(kernel, 6) : kernel == null, "仅 dot 提供数值核 kernel，最大 6 行 6 列。");
  const [h, w] = kernel ? [kernel.length, kernel[0].length] : shape(s.shape, 9);
  if (kernel && s.shape) ok(shape(s.shape, 9)[0] === h && s.shape[1] === w, "核与窗口形状不一致。");
  const rows = cells.length,
    cols = cells[0].length;
  const targetH = 1 + Math.floor((rows - h) / stride),
    targetW = 1 + Math.floor((cols - w) / stride);
  ok(targetH >= 1 && targetW >= 1, "窗口不能大于输入。这里不在边缘补零。");
  const windows = Array.from({ length: targetH * targetW }, (_, i) => {
    const r = Math.floor(i / targetW) * stride,
      c = (i % targetW) * stride;
    const active = [],
      factors = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        active.push((r + y) * cols + (c + x));
        factors.push(cells[r + y][c + x] * (kernel?.[y]?.[x] ?? 1));
      }
    return { active, factors, read: { row: r + 1, column: c + 1, output: aggregate(op, factors) } };
  });
  const values = cells.flat(),
    results = windows.map((v) => v.read.output);
  return frameOf(
    s,
    windows.length,
    { ...coordinates, output: metric(labels[op]) },
    (i) => ({
      ...windows[i],
      values,
      results,
      rows,
      cols,
      targetH,
      targetW,
      kernel,
      op,
      h,
      w,
    }),
    { label: "结果范围", items: ["逐格", "全部"], value: 0 },
  );
}
function windowed(s) {
  const { items, width, op = "distinct", stride = 1 } = s;
  ok(
    int(width, 1, items.length) && int(stride, 1, items.length),
    "宽度 width 和步长需为序列长度以内的正整数。",
  );
  ok(
    ["distinct", "min", "max", "sum", "mean"].includes(op) && (op === "distinct" || items.every(numeric)),
    "数值汇总仅用于数字序列，符号序列可用 distinct。",
  );
  const count = 1 + Math.floor((items.length - width) / stride);
  const results = Array.from({ length: count }, (_, i) =>
    aggregate(op, items.slice(i * stride, i * stride + width)),
  );
  return frameOf(
    s,
    count,
    { left: metric("左端序号"), right: metric("右端序号"), output: metric(labels[op]) },
    (i) => {
      const left = i * stride,
        right = left + width;
      return {
        values: items,
        active: Array.from({ length: width }, (_, j) => left + j),
        op,
        results,
        read: { left: left + 1, right, output: results[i] },
      };
    },
  );
}
function cache(s) {
  const { items, capacity, policy = "lru" } = s;
  ok(
    int(capacity, 1, 12) && ["lru", "fifo"].includes(policy),
    "capacity 需为 1 到 12，替换策略选 lru 或 fifo。",
  );
  function build(lru) {
    const history = new Map();
    let hits = 0;
    return items.map((value, i) => {
      const before = Array.from(history.keys()),
        hit = history.has(value);
      let evicted;
      if (hit) {
        hits++;
        if (lru) history.delete(value);
      } else if (history.size === capacity) {
        evicted = before[0];
        history.delete(evicted);
      }
      history.set(value, i);
      return {
        values: items,
        active: [i],
        before,
        evicted,
        after: [...history.keys()],
        read: { hit: +hit, hits, misses: i + 1 - hits, slots: history.size },
      };
    });
  }
  const traces = [build(true), build(false)];
  return frameOf(
    s,
    items.length,
    {
      hit: metric("本次命中"),
      hits: metric("累计命中"),
      misses: metric("累计未命中"),
      slots: metric("已占位置"),
    },
    (i, view) => traces[view][i],
    { label: "替换策略", items: ["LRU", "FIFO"], value: +(policy === "fifo") },
  );
}

// Pull each requested value from the nearest unmatched position. Keeping
// equal elements in their original order avoids gratuitous crossings.
function adjacent({ items, target, operations }) {
  ok(
    operations === undefined &&
      items.length > 0 &&
      Array.isArray(target) &&
      target.length === items.length &&
      target.every(atom),
    "相邻交换请只给原序列和等长目标序列，不另给 operations。",
  );
  const order = items.slice(),
    steps = [];
  for (let i = 0; i < target.length; i++) {
    let j = order.indexOf(target[i], i);
    ok(j >= 0, "目标序列与原序列的元素和重复次数需要一致。");
    for (; j > i; j--) {
      [order[j - 1], order[j]] = [order[j], order[j - 1]];
      steps.push(["swap", j, j + 1]);
    }
  }
  return steps;
}

// Stable identities distinguish equal values through moves and swaps.
function arrange(s) {
  const { items } = s;
  const minimal = Object.hasOwn(s, "target");
  const operations = minimal ? adjacent(s) : s.operations;
  if (!minimal)
    ok(Array.isArray(operations) && int(operations.length, 1, 32), "operations 为 1 到 32 次有序操作。");
  let uid = 0;
  const acc = items.map((value) => ({ value, id: ++uid }));
  let swaps = 0;
  const steps = operations.map((operation) => {
    ok(Array.isArray(operation) && typeof operation[0] === "string", "每一步需要给出数组和操作名。");
    const [op, a, b] = operation;
    const arity = op === "pop" || op === "shift" ? 1 : op === "push" || op === "unshift" ? 2 : 3;
    ok(operation.length === arity, "操作名后有多余或缺少的参数。");
    const before = acc.slice();
    let removed,
      mark = [];
    if (["push", "unshift"].includes(op)) {
      ok(atom(a) && b == null, "入列时需给出一个有效值。");
      const fresh = { value: a, id: ++uid };
      acc[op](fresh);
      mark = [fresh];
    } else if (["pop", "shift"].includes(op)) {
      ok(acc.length > 0 && a == null, "空队列无法取出元素。");
      removed = acc[op]();
      mark = [removed];
    } else if (op === "swap" || op === "move" || op === "reverse") {
      ok(
        int(a, 1, acc.length) && int(b, 1, acc.length) && a !== b,
        "操作必须使用当前序列内的两个不同位置，从 1 开始。",
      );
      if (op === "swap") {
        mark = [acc[a - 1], acc[b - 1]];
        [acc[a - 1], acc[b - 1]] = [acc[b - 1], acc[a - 1]];
        swaps++;
      } else if (op === "move") {
        mark = acc.splice(a - 1, 1);
        acc.splice(b - 1, 0, mark[0]);
      } else {
        ok(a < b, "反转区间的前端序号必须较小。");
        mark = acc.slice(a - 1, b);
        acc.splice(a - 1, mark.length, ...mark.slice().reverse());
      }
    } else throw RangeError("未知序列操作。用 swap、move、reverse、pop、push、shift、unshift。");
    ok(acc.length <= 24, "序列同时最多展示 24 个位置。");
    return {
      before,
      after: acc.slice(),
      removed,
      focus: mark.map((x) => x.id),
      op,
      a,
      b,
      read: { size: acc.length, swaps, count: before.length },
    };
  });
  if (minimal) {
    const minimum = steps.length;
    const start = items.map((value, i) => ({ value, id: i + 1 }));
    steps.unshift({ op: "start", before: start, after: start, focus: [] });
    return frameOf(
      s,
      steps.length,
      {
        swaps: metric("已交换"),
        remaining: metric("剩余逆序对"),
        minimum: metric("最少交换"),
      },
      (i) => ({ ...steps[i], read: { swaps: i, remaining: minimum - i, minimum } }),
      { label: "显示方式", items: ["数值", "原始编号"], value: 0 },
    );
  }
  return frameOf(
    s,
    steps.length,
    { size: metric("操作后长度"), swaps: metric("累计交换"), count: metric("操作前长度") },
    (i) => steps[i],
    { label: "显示方式", items: ["数值", "原始编号"], value: 0 },
  );
}
function cycle(s) {
  const { items, until, changes = [], start = 0 } = s;
  ok(
    int(start, 0, 1e6) && int(until, start + 1, start + 99) && Array.isArray(changes) && changes.length <= 10,
    "请提供非负整数起点 start、终点 until，最多 100 个状态。",
  );
  const events = new Map();
  let previous = start - 1;
  for (const pair of changes) {
    ok(
      Array.isArray(pair) &&
        pair.length === 2 &&
        int(pair[0], previous + 1, until - 1) &&
        int(pair[1], -1e3, 1e3),
      "每项 changes=[时刻,之后的步幅]，按时刻严格递增。",
    );
    events.set(...pair);
    previous = pair[0];
  }
  let index = 0,
    stride = 1;
  const history = [];
  for (let tick = start; tick <= until; tick++) {
    stride = events.get(tick) ?? stride;
    history.push({ values: items, active: [index], read: { tick, position: index + 1, stride } });
    index = (((index + stride) % items.length) + items.length) % items.length;
  }
  return frameOf(
    s,
    history.length,
    { tick: metric("时刻"), position: metric("周期内序号"), stride: metric("下一步步幅") },
    (i) => ({ ...history[i], past: history.slice(0, i + 1).map((item) => item.active[0]) }),
  );
}
const variants = {
  paths: dpModel,
  lcs: dpModel,
  normalize: (s) => probabilities(s, frameOf),
  series: (s) => series(s, frameOf),
  grid,
  scan,
  window: windowed,
  cache,
  arrange,
  cycle,
};
const keys = {
  paths: ["shape", "blocked"],
  lcs: ["a", "b"],
  normalize: ["size", "cells", "equal", "temperature", "causal"],
  series: ["items", "unit", "label", "view"],
  grid: ["shape", "order", "base"],
  scan: ["cells", "kernel", "shape", "stride", "op"],
  window: ["items", "width", "stride", "op"],
  cache: ["items", "capacity", "policy"],
  arrange: ["items", "operations", "target"],
  cycle: ["items", "start", "until", "changes"],
};
export function traceModel(source) {
  if (source?.kind === "dijkstra") return routeModel(source);
  if (isStepTrace(source?.kind)) return stepsModel(source);
  if (source?.kind === "topo") return topoModel(source);
  if (source?.kind === "sparse") return sparseModel(source);
  ok(
    source &&
      typeof source === "object" &&
      !Array.isArray(source) &&
      typeof source.kind === "string" &&
      Object.hasOwn(variants, source.kind),
    "请选择 paths、lcs、grid、scan、window、cache、arrange、cycle、series 或 normalize。",
  );
  const allowed = ["kind", "at", ...keys[source.kind]];
  ok(
    Object.keys(source).every((k) => allowed.includes(k)),
    "当前操作仅允许 " + allowed.join("、") + "。",
  );
  if (!["grid", "scan", "normalize", "paths", "lcs"].includes(source.kind)) {
    ok(
      Array.isArray(source.items) &&
        int(source.items.length, source.kind === "arrange" ? 0 : 1, 24) &&
        source.items.every(atom),
      "items 是最多 24 项的数或短标签序列。",
    );
    const kinds = new Set(source.items.map(String));
    const raw = new Set(source.items);
    ok(kinds.size === raw.size, "请区分相同字面量的数字和文本，统一输入类型。");
  }
  return variants[source.kind](source);
}
