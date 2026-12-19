import { tableCheck, tableSamples } from "./trace-dp-audit.mjs";
import { auditRoute, checkRouteFrame, routeLandmarks } from "./trace-route-audit.mjs";
import { isStepTrace } from "../labs/trace-steps-model.mjs";
import { auditSteps, checkStepsFrame, stepsLandmarks } from "./trace-steps-audit.mjs";
import { auditTopo, checkTopoFrame, topoLandmarks } from "./trace-topo-audit.mjs";
import { auditSparse, checkSparseFrame, sparseLandmarks } from "./trace-sparse-audit.mjs";
import { traceModel } from "../labs/trace-model.mjs";
import { fail, same, result } from "./experiment-rules.mjs";

const rules = ["编号范围", "逐步状态与独立复算", "切换与回放"];
function match(a, b) {
  if (JSON.stringify(a) !== JSON.stringify(b)) fail("identity", "当前顺序、元素身份或焦点不符合输入。");
}
function referenceValue(op, entries) {
  if (op === "distinct") return entries.filter((x, i) => entries.indexOf(x) === i).length;
  if (["max", "min"].includes(op)) {
    const sorted = entries.slice().sort((a, b) => a - b);
    return op === "max" ? sorted.at(-1) : sorted[0];
  }
  let sum = 0;
  for (let j = entries.length - 1; j >= 0; j--) sum += entries[j];
  return op === "mean" ? sum / entries.length : sum;
}
function checkAggregate(op, items, m) {
  const scale = op === "distinct" ? items.length : Math.max(...items.map(Math.abs));
  same("窗口结果", m.output, referenceValue(op, items), scale);
}

// Independent state reconstruction uses timestamps for eviction, rather than
// relying on iteration order or the renderer's sequence of insertions.
function memoryReference(s, view, end, frame) {
  const entries = [];
  let hits = 0,
    hit,
    drop;
  for (let i = 0; i < end; i++) {
    const v = s.items[i];
    const current = entries.find((row) => row.v === v);
    drop = undefined;
    hit = !!current;
    if (hit) {
      current.last = i;
      hits++;
    } else {
      if (entries.length === s.capacity) {
        const oldest = entries.reduce((a, b) =>
          a[view ? "first" : "last"] < b[view ? "first" : "last"] ? a : b,
        );
        drop = oldest.v;
        entries.splice(entries.indexOf(oldest), 1);
      }
      entries.push({ v, first: i, last: i });
    }
  }
  const order = view ? "first" : "last";
  match(
    frame.after,
    entries.sort((a, b) => a[order] - b[order]).map((r) => r.v),
  );
  match(frame.evicted, drop);
  return { hits, hit: +hit, slots: entries.length, misses: end - hits };
}
// Independently compute the minimum by matching repeated occurrences in
// order. A legal adjacent transposition changes the inversion count by one.
function relativeInversions(current, target) {
  const used = new Set();
  const ranks = current.map((value) => {
    const j = target.findIndex((v, i) => v === value && !used.has(i));
    if (j < 0) fail("permutation", "元素与目标序列不匹配。");
    used.add(j);
    return j;
  });
  let inversions = 0;
  for (let i = 0; i < ranks.length; i++) for (let j = 0; j < i; j++) if (ranks[j] > ranks[i]) inversions++;
  return inversions;
}
function minimumReference(s, cursor, frame) {
  const minimum = relativeInversions(s.items, s.target);
  const swaps = cursor - 1;
  const next = frame.before.slice();
  if (swaps) {
    const { a, b } = frame;
    if (frame.op !== "swap" || a < 1 || b > next.length || b !== a + 1) fail("adjacent", "需交换相邻两项。");
    [next[a - 1], next[b - 1]] = [next[b - 1], next[a - 1]];
  } else
    match(
      next,
      s.items.map((value, i) => ({ value, id: i + 1 })),
    );
  match(frame.after, next);
  const remaining = relativeInversions(
    next.map((x) => x.value),
    s.target,
  );
  if (swaps + remaining !== minimum) fail("distance", "剩余逆序数与已有步数不一致。");
  return { swaps, remaining, minimum };
}
function arrayReference(s, cursor, frame) {
  if (s.target) return minimumReference(s, cursor, frame);
  let data = s.items.map((value, i) => ({ value, id: i + 1 }));
  let swaps = 0,
    id = data.length;
  for (let i = 0; i < cursor; i++) {
    if (i === cursor - 1) match(frame.before, data);
    const [op, a, b] = s.operations[i];
    if (op === "pop") data = data.slice(0, -1);
    else if (op === "shift") data = data.slice(1);
    else if (op === "push") data = data.concat({ value: a, id: ++id });
    else if (op === "unshift") data = [{ value: a, id: ++id }, ...data];
    else if (op === "swap") {
      data = data.map((entry, j) => (j === a - 1 ? data[b - 1] : j === b - 1 ? data[a - 1] : entry));
      swaps++;
    } else if (op === "move") {
      const other = data.filter((_, j) => j !== a - 1);
      data = [...other.slice(0, b - 1), data[a - 1], ...other.slice(b - 1)];
    } else if (op === "reverse")
      data = data.map((entry, j) => (j >= a - 1 && j < b ? data[a + b - 2 - j] : entry));
    else fail("array", "无效操作。");
  }
  match(frame.after, data);
  return { swaps, size: data.length, count: frame.before.length };
}
function independent(s, p, f) {
  const i = p.cursor - 1;
  switch (s.kind) {
    case "normalize": {
      const n = s.cells?.length ?? s.size;
      const row = s.cells?.[i] ?? Array(n).fill(0);
      const visible = p.view ? i + 1 : n;
      const t = s.temperature ?? 1;
      // Compare each normalised entry against the other logits directly,
      // independent of max shifting and of the numerical implementation.
      const expected = row.map((x, j) =>
        j >= visible ? 0 : 1 / row.slice(0, visible).reduce((sum, v) => sum + Math.exp((v - x) / t), 0),
      );
      for (let j = 0; j < n; j++) {
        same("行权重", f.table[i][j], expected[j], 1);
        same("行视图", f.weights[j], expected[j], 1);
        if (j >= visible && f.table[i][j] !== 0) fail("mask", "被遮挡的位置不应有权重。");
      }
      return { query: i + 1, visible, self: expected[i], total: 1 };
    }
    case "series": {
      const a = s.items[i],
        b = s.items[i + 1];
      const view = p.view ? s.items.map((v, k) => (k === 0 ? null : v - s.items[k - 1])) : s.items;
      match(view, f.values);
      same("恢复原始观测", a + f.read.change, b, Math.max(Math.abs(a), Math.abs(b)));
      return { from: a, to: b, change: b - a };
    }
    case "scan": {
      const w = s.kernel?.[0].length ?? s.shape[1],
        h = s.kernel?.length ?? s.shape[0];
      const stride = s.stride ?? 1;
      const colCount = Math.floor((s.cells[0].length - w) / stride) + 1;
      const r = Math.floor(i / colCount) * stride,
        c = (i % colCount) * stride;
      const selected = s.cells.slice(r, r + h).flatMap((row) => row.slice(c, c + w));
      const weights = s.kernel?.flat() ?? [];
      match(
        f.active.map((k) => s.cells.flat()[k]),
        selected,
      );
      checkAggregate(
        s.op ?? (s.kernel ? "dot" : "sum"),
        selected.map((v, k) => v * (weights[k] ?? 1)),
        f.read,
      );
      return { row: r + 1, column: c + 1 };
    }
    case "grid": {
      const { row, column, number } = f.read;
      const index = p.view ? (column - 1) * s.shape[0] + row - 1 : (row - 1) * s.shape[1] + column - 1;
      same("行列编号", index, i);
      match(f.active, [(row - 1) * s.shape[1] + column - 1]);
      same("选中的数", f.values[f.active[0]], number);
      return { number: (s.base ?? 1) + i };
    }
    case "window": {
      const start = i * (s.stride ?? 1);
      const values = s.items.filter((_, k) => start <= k && k < start + s.width);
      match(
        f.active.map((k) => s.items[k]),
        values,
      );
      checkAggregate(s.op ?? "distinct", values, f.read);
      return { left: start + 1, right: start + s.width };
    }
    case "arrange":
      return arrayReference(s, p.cursor, f);
    case "cache":
      return memoryReference(s, p.view, p.cursor, f);
    case "cycle": {
      const start = s.start ?? 0,
        tick = start + i;
      let delta = 0,
        previous = start,
        stride = 1;
      for (const [at, r] of s.changes ?? []) {
        if (at > tick) break;
        delta += (at - previous) * stride;
        stride = r;
        previous = at;
      }
      delta += (tick - previous) * stride;
      const slot = delta - Math.floor(delta / s.items.length) * s.items.length;
      match(f.active, [slot]);
      return { tick, position: slot + 1, stride };
    }
  }
  fail("discrete", "未知的离散过程。");
}
const tableAudit = (s) => (s.kind === "paths" || s.kind === "lcs") ? tableCheck(s) : null;
function check(model, p, m, audit = tableAudit(model.source)) {
  const frame = model.frame(p);
  for (const [key, v] of Object.entries(audit ? audit(p, frame) : independent(model.source, p, frame))) same(key, frame.read[key], v);
  for (const [key, v] of Object.entries(frame.read)) {
    if (audit && v !== m[key]) fail("table", "递推读数必须与整数表格完全一致。");
    same(key, m[key], v);
  }
}
export function checkTraceFrame(input, p, m) {
  if (input.source?.kind === "dijkstra") return checkRouteFrame(input, p, m);
  if (isStepTrace(input.source?.kind)) return checkStepsFrame(input, p, m);
  if (input.source?.kind === "topo") return checkTopoFrame(input, p, m);
  if (input.source?.kind === "sparse") return checkSparseFrame(input, p, m);
  check(traceModel(input.source), p, m);
  return result("离散过程 · 当前位置", ...rules);
}
export function auditTrace(input, defaults) {
  if (input.source?.kind === "dijkstra") return auditRoute(input, defaults);
  if (isStepTrace(input.source?.kind)) return auditSteps(input, defaults);
  if (input.source?.kind === "topo") return auditTopo(input, defaults);
  if (input.source?.kind === "sparse") return auditSparse(input, defaults);
  const report = { version: "trace-1", checked: false, ok: false, scope: "离散过程", rules: [], issues: [] };
  try {
    const model = traceModel(input.source);
    const expected = Object.fromEntries(model.controls.map((c) => [c.key, c.value]));
    match(input.controls, model.controls);
    match(input.landmarks, traceLandmarks(model));
    for (const [k, v] of Object.entries(expected)) same(k, defaults[k], v);
    let samples = 0;
    const audit = tableAudit(input.source);
    if (audit) {
      match(Object.keys(defaults).sort(), Object.keys(expected).sort());
      model.frame(defaults);
    }
    if (input.source.kind === "arrange" && input.source.target) {
      let previous;
      for (let cursor = 1; cursor <= model.total; cursor++) {
        const f = model.frame({ cursor, view: 0 });
        if (previous) match(f.before, previous);
        previous = f.after;
      }
      match(
        previous.map((x) => x.value),
        input.source.target,
      );
    }
    for (let cursor = 1; cursor <= model.total; cursor++)
      for (const view of model.lenses ? [0, 1] : [undefined]) {
        const p = { ...expected, cursor, ...(view !== undefined && { view }) };
        check(model, p, model.frame(p).read, audit);
        samples++;
      }
    if (audit) for (const p of tableSamples(model, expected)) {
      check(model, p, model.frame(p).read, audit);
      samples++;
    }
    const verifiedRules = audit ? rules.concat(input.source.kind === "paths" ? "首个障碍分类计数与路径核对" : "子序列枚举、去重与回溯") : rules;
    return { ...report, ok: true, checked: true, samples, rules: verifiedRules, scope: "离散过程 · " + samples + " 组状态" };
  } catch (e) {
    return { ...report, issues: [{ code: e.rule || "trace", message: e.message }] };
  }
}

export function traceLandmarks(model) {
  if (model.source?.kind === "dijkstra") return routeLandmarks(model);
  if (isStepTrace(model.source?.kind)) return stepsLandmarks(model);
  if (model.source?.kind === "topo") return topoLandmarks(model);
  if (model.source?.kind === "sparse") return sparseLandmarks(model);
  const focus = model.source.at ?? 1;
  const count = model.total;
  const keys = new Set([1, focus, count]);
  if (count > 1) keys.add(Math.ceil(count / 2));
  if (count <= 5) for (let i = 2; i < count; i++) keys.add(i);
  return [...keys].sort((a, b) => a - b);
}
