import { isDeepStrictEqual as equal } from "node:util";
import { topoModel } from "../labs/trace-topo-model.mjs";
import { fail, result } from "./experiment-rules.mjs";

const rules = ["有向边与各层最早开始时间", "逐条复核先后约束", "逆向删除终点复算合法顺序数与分支区间"];
const check = (ok, message) => {
  if (!ok) fail("topo", message);
};
export const topoDefaults = (model) => Object.fromEntries(model.controls.map((c) => [c.key, c.value]));

export function topoLandmarks(model) {
  const points = [];
  const add = (cursor, rank = 1) => {
    if (!points.some((p) => p.cursor === cursor && p.rank === rank)) points.push({ cursor, rank });
  };
  if (!model.orders) return [{ cursor: 1, rank: 0 }];
  add(1);
  add(model.fork);
  const choices = model.frame({ cursor: model.fork, rank: 1 }).branches;
  if (choices.length > 1) add(model.fork + 1, choices[1].from);
  add(model.total);
  return points;
}

// Compute earliest completion times by relaxing edges, independently of the
// Kahn batches. Count orders on induced subgraphs by removing a possible LAST
// task. The visual model instead adds a possible FIRST task to a prefix.
function certificate(model) {
  const { nodes, edges, candidate } = model.source,
    n = nodes.length,
    full = (1 << n) - 1;
  const id = new Map(nodes.map((v, i) => [v, i]));
  const bit = (v) => 1 << id.get(v);
  const arcs = edges.map(([u, v]) => [id.get(u), id.get(v)]);
  const after = new Int32Array(n),
    before = new Int32Array(n);
  for (const [i, j] of arcs) {
    after[i] |= 1 << j;
    before[j] |= 1 << i;
  }
  const times = Array(n).fill(1);
  let changed = false;
  for (let k = 0; k < n; k++) {
    changed = false;
    for (const [i, j] of arcs)
      if (times[j] <= times[i]) {
        times[j] = times[i] + 1;
        changed = true;
      }
    if (!changed) break;
  }
  const hasCycle = changed,
    terms = hasCycle ? 0 : Math.max(...times);
  const layers = Array.from({ length: terms }, (_, l) => nodes.filter((_, i) => times[i] === l + 1));
  check(equal(model.layers, layers), "存在跨层提前开始的任务，或最早完成时间不符。");
  const path = (list) => list.every((v, i) => id.has(v) && (!i || after[id.get(list[i - 1])] & bit(v)));
  if (hasCycle) {
    const cycle = model.cycle;
    check(
      Array.isArray(cycle) &&
        cycle.length > 1 &&
        cycle.at(-1) === cycle[0] &&
        new Set(cycle).size === cycle.length - 1 &&
        path(cycle),
      "无法按原图有向边回代依赖环。",
    );
    check(model.orders === 0 && !model.critical.length, "有环时不存在完整顺序或可执行的并行计划。");
  } else {
    check(
      !model.cycle && model.critical.length === terms && path(model.critical),
      "关键链不能证明并行最少轮数。",
    );
  }
  const memo = new Float64Array(hasCycle ? 0 : full + 1);
  if (!hasCycle) memo[0] = 1;
  function count(set) {
    if (memo[set]) return memo[set];
    let sum = 0;
    for (let end = set; end; end &= end - 1) {
      const b = end & -end;
      if (!(after[31 - Math.clz32(b)] & set)) sum += count(set ^ b);
    }
    return (memo[set] = sum);
  }
  const orders = hasCycle ? 0 : count(full);
  check(
    Number.isSafeInteger(orders) && orders === model.orders,
    "按终点分类得到的拓扑序总数与图中结果不符。",
  );
  function serial(order, cursor) {
    const positions = new Map(order.map((v, i) => [v, i]));
    check(
      order.length === n &&
        positions.size === n &&
        nodes.every((v) => positions.has(v)) &&
        edges.every(([u, v]) => positions.get(u) < positions.get(v)),
      "展示的顺序存在缺项、重复，或违反先修边。",
    );
    let set = full,
      base = 1,
      branches = [],
      remaining = 1;
    for (let k = 0; k < n; k++) {
      const list = [];
      let first = base;
      for (let j = 0; j < n; j++)
        if (set & (1 << j) && !(set & before[j])) {
          const ways = count(set ^ (1 << j));
          list.push({ node: nodes[j], from: first, to: first + ways - 1, count: ways });
          first += ways;
        }
      if (k === cursor - 1) {
        remaining = count(set);
        branches = list;
        check(first - base === remaining, "按下一项分类的顺序数不闭合。");
      }
      const choice = list.find((b) => b.node === order[k]);
      check(choice, "前缀中缺少必要的先修项。");
      base = choice.from;
      set ^= bit(order[k]);
    }
    return { rank: base, branches, remaining };
  }
  let valid = {};
  if (candidate) {
    const counts = new Map();
    for (const v of candidate) counts.set(v, (counts.get(v) ?? 0) + 1);
    const unique = [...counts.keys()];
    const missing = nodes.filter((v) => !counts.has(v)),
      unknown = unique.filter((v) => !id.has(v));
    const repeated = unique
      .filter((v) => counts.get(v) > 1)
      .sort(
        (a, b) =>
          candidate.indexOf(a, candidate.indexOf(a) + 1) - candidate.indexOf(b, candidate.indexOf(b) + 1),
      );
    const violations = edges.filter(
      ([u, v]) => counts.has(u) && counts.has(v) && !candidate.slice(0, candidate.indexOf(v)).includes(u),
    );
    const legal = !(missing.length || unknown.length || repeated.length || violations.length);
    const expected = {
      order: candidate,
      valid: legal,
      missing,
      unknown,
      repeated,
      violations,
      ...(legal && { rank: serial(candidate, 1).rank }),
    };
    check(equal(model.candidate, expected), "待检验顺序的缺项、重复、违反的边或合法编号不符。");
    valid = { valid: +legal };
  } else check(!model.candidate, "未提供待检序列时不能给出检验结论。");
  return (p, f, read = f.read) => {
    check(
      f.cursor === p.cursor && f.rank === p.rank && equal(f.prefix, f.order.slice(0, p.cursor - 1)),
      "回放的前缀与顺序编号不符。",
    );
    let expected;
    if (hasCycle) {
      check(!f.order.length && !f.branches.length && !f.prefix.length, "存在依赖环时不能给出合法示例。");
      expected = { orders: 0, cycleLength: model.cycle.length - 1, ...valid };
    } else {
      const { rank, branches, remaining } = serial(f.order, p.cursor);
      check(rank === p.rank && equal(f.branches, branches), "合法顺序编号或每个后继的可续种数不符。");
      expected = {
        orders,
        minTerms: terms,
        completed: p.cursor - 1,
        ready: branches.length,
        remaining,
        ...valid,
      };
    }
    check(
      equal(expected, f.read) && equal(expected, read),
      "当前顺序、先修约束、最少轮数或可选数量与独立复算不一致。",
    );
  };
}
function validate(input) {
  const model = topoModel(input.source);
  check(
    equal(input.controls, model.controls) && equal(input.landmarks, topoLandmarks(model)),
    "回放范围或关键位置与当前依赖图不符。",
  );
  return { model, verify: certificate(model) };
}

export function verifyTopoFrame(input, state, frame, measurements = frame?.read) {
  const { model, verify } = validate(input);
  model.frame(state);
  verify(state, frame, measurements);
}
export function checkTopoFrame(input, state, measurements) {
  const { model, verify } = validate(input);
  check(measurements && typeof measurements === "object", "缺少拓扑排序读数。");
  verify(state, model.frame(state), measurements);
  return result("先修关系 · 当前顺序", ...rules);
}
export function auditTopo(input, defaults) {
  const report = {
    version: "topo-1",
    scope: "依赖图与拓扑排序",
    checked: false,
    ok: false,
    issues: [],
    rules: [],
  };
  try {
    const { model, verify } = validate(input);
    check(equal(topoDefaults(model), defaults), "初始顺序或回放位置不符。");
    const ranks = new Set([defaults.rank, model.orders, ...input.landmarks.map((p) => p.rank)]);
    for (let r = 1; r <= Math.min(32, model.orders); r++) ranks.add(r);
    if (model.orders > 32) {
      for (const b of model.frame({ rank: 1, cursor: model.fork }).branches) {
        ranks.add(b.from);
        ranks.add(b.to);
      }
      ranks.add(Math.ceil(model.orders / 2));
    }
    for (const rank of ranks)
      for (let cursor = 1; cursor <= model.total; cursor++) {
        const p = { rank, cursor };
        verify(p, model.frame(p));
      }
    return { ...report, ok: true, checked: true, rules, samples: ranks.size * model.total };
  } catch (e) {
    return { ...report, issues: [{ code: e.rule ?? "topo", message: e.message }] };
  }
}
