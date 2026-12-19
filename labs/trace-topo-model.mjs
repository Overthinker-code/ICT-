// A dependency [u,v] means that u must be finished before v may start.
// All jobs have unit duration. Parallel layers and serial orders answer
// different questions, even though they use the same prerequisite sets.
const need = (ok, msg) => {
  if (!ok) throw RangeError(msg);
};
const integer = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;
const keys = ["kind", "nodes", "edges", "unit", "candidate", "rank", "at"];
const indexOfBit = (bit) => 31 - Math.clz32(bit);

function label(value) {
  if (Number.isSafeInteger(value)) value = String(value);
  need(
    typeof value === "string" &&
      value === value.trim() &&
      /^[\p{L}\p{N}\p{M}_.+() \-]{1,16}$/u.test(value) &&
      value.trim(),
    "节点名限 1 至 16 个字母、汉字、数字或简短标记。",
  );
  return value;
}
export function topoSource(raw) {
  need(
    raw?.kind === "topo" && Object.keys(raw).every((k) => keys.includes(k)),
    "拓扑排序只需节点 nodes 和先修边 edges，可选 unit、待查顺序 candidate、序号 rank 和位置 at。不能填写推算的层数、顺序数或核验结论。",
  );
  need(
    Array.isArray(raw.nodes) && integer(raw.nodes.length, 1, 18),
    "请列出全部 1 至 18 个不同节点，包括没有依赖的节点。",
  );
  const nodes = Array.from(raw.nodes, label),
    labels = new Set(nodes);
  need(nodes.length === labels.size, "节点名要互不相同。");
  const { unit = "轮", at, rank } = raw;
  need(["轮", "学期", "天"].includes(unit), "并行时间单位可用轮、学期或天。");
  need(Array.isArray(raw.edges) && raw.edges.length <= 324, "请给出全部先修边，没有依赖时用空数组。");
  const edges = [],
    seen = new Set();
  for (const pair of raw.edges) {
    need(Array.isArray(pair) && pair.length === 2, "每条边按 [必须先完成的节点,后续节点] 给出。");
    const u = label(pair[0]),
      v = label(pair[1]),
      key = u + "\0" + v;
    need(labels.has(u) && labels.has(v), "边 " + u + " → " + v + " 的两个端点都应在节点表内。");
    if (!seen.has(key)) edges.push([u, v]);
    seen.add(key);
  }
  const source = { kind: "topo", nodes, edges, unit };
  if (raw.candidate !== undefined) {
    need(
      Array.isArray(raw.candidate) && raw.candidate.length <= 36,
      "candidate 只填题目给出的待核验顺序，用数组按原顺序写节点名。",
    );
    source.candidate = Array.from(raw.candidate, label);
  }
  if (rank !== undefined) {
    need(Number.isSafeInteger(rank), "顺序编号应为整数。");
    source.rank = rank;
  }
  if (at !== undefined) {
    need(Number.isSafeInteger(at), "回放位置应为整数。");
    source.at = at;
  }
  return source;
}

function inspect(source) {
  if (!source.candidate) return;
  const { nodes, edges, candidate: order } = source;
  const missing = nodes.filter((v) => !order.includes(v));
  const repeated = [...new Set(order.filter((v, i) => order.indexOf(v) < i))];
  const unknown = [...new Set(order.filter((v) => !nodes.includes(v)))];
  const violations = edges.filter(([u, v]) => order.includes(v) && order.indexOf(u) >= order.indexOf(v));
  const valid = !missing.length && !repeated.length && !unknown.length && !violations.length;
  return { order, valid, missing, repeated, unknown, violations };
}

// Find an actual directed cycle. Not every task that remains blocked
// belongs to the cycle, so the residual graph alone is not a witness.
function loop(next, nodes) {
  const path = [],
    seen = new Set();
  function walk(v) {
    const k = path.indexOf(v);
    if (k >= 0) return [...path.slice(k), v];
    if (seen.has(v)) return;
    seen.add(v);
    path.push(v);
    for (const w of next.get(v)) {
      const found = walk(w);
      if (found) return found;
    }
    path.pop();
  }
  for (const v of nodes) {
    const cycle = walk(v);
    if (cycle) return cycle;
  }
}

export function topoModel(raw) {
  const source = topoSource(raw),
    { nodes, edges, unit } = source,
    n = nodes.length;
  const bit = new Map(nodes.map((v, i) => [v, 1 << i])),
    full = (1 << n) - 1;
  const pred = new Int32Array(n),
    next = new Map(nodes.map((v) => [v, []]));
  for (const [u, v] of edges) {
    pred[nodes.indexOf(v)] |= bit.get(u);
    next.get(u).push(v);
  }
  function ready(mask) {
    let options = 0;
    for (let rest = full ^ mask; rest; rest &= rest - 1) {
      const b = rest & -rest;
      if (!(pred[indexOfBit(b)] & ~mask)) options |= b;
    }
    return options;
  }
  const unpack = (mask) => nodes.filter((v) => mask & bit.get(v));
  let mask = 0;
  const layers = [];
  while (mask !== full) {
    const layer = ready(mask);
    if (!layer) break;
    layers.push(unpack(layer));
    mask |= layer;
  }
  const feasible = mask === full,
    cycle = feasible ? null : loop(next, nodes);
  const critical = [];
  if (feasible) {
    let end = layers.at(-1)[0];
    critical.push(end);
    for (let k = layers.length - 2; k >= 0; k--) {
      end = layers[k].find((v) => next.get(v).includes(end));
      critical.unshift(end);
    }
  } else layers.length = 0;
  // A mask contains the completed jobs. Count extensions once per mask.
  // 18! = 6,402,373,705,728,000 < Number.MAX_SAFE_INTEGER. The suffix
  // of an acyclic graph always has an extension, so 0 denotes an empty slot.
  const memo = new Float64Array(feasible ? full + 1 : 0);
  const factorial = [1];
  for (let k = 1; k <= n; k++) factorial.push(k * factorial[k - 1]);
  function count(mask) {
    if (mask === full) return 1;
    if (memo[mask]) return memo[mask];
    let options = ready(mask),
      ways = 0;
    if (options === (full ^ mask)) {
      let k = 0;
      for (; options; options &= options - 1) k++;
      ways = factorial[k];
    } else for (; options; options &= options - 1) ways += count(mask | (options & -options));
    return (memo[mask] = ways);
  }
  const orders = feasible ? count(0) : 0,
    candidate = inspect(source);
  function choices(mask, from) {
    return unpack(ready(mask)).map((node) => {
      const size = count(mask | bit.get(node)),
        branch = { node, from, to: from + size - 1, count: size };
      from += size;
      return branch;
    });
  }
  if (candidate?.valid) {
    let rank = 1,
      placed = 0;
    for (const node of candidate.order) {
      rank = choices(placed, rank).find((x) => x.node === node).from;
      placed |= bit.get(node);
    }
    candidate.rank = rank;
  }
  let fixed = 0;
  while (feasible && fixed !== full) {
    const options = ready(fixed);
    if (options & (options - 1)) break;
    fixed |= options;
  }
  const fork = feasible && fixed !== full ? unpack(fixed).length + 1 : 1;
  const total = feasible ? n + 1 : 1;
  const controls = [
    { key: "cursor", label: "回放位置", min: 1, max: total, step: 1, value: source.at ?? fork },
    {
      key: "rank",
      label: "顺序编号",
      min: feasible ? 1 : 0,
      max: orders,
      step: 1,
      value: source.rank ?? candidate?.rank ?? +feasible,
    },
  ];
  for (const c of controls)
    need(integer(c.value, c.min, c.max), c.label + " 应为 " + c.min + " 到 " + c.max + " 的整数。");
  const quantities = {
    orders: { label: "合法顺序", unit: "种" },
    ...(feasible
      ? {
          minTerms: { label: "并行最少", unit },
          completed: { label: "串行已完成", unit: "项" },
          ready: { label: "下一项可选", unit: "项" },
          remaining: { label: "此前缀可续", unit: "种" },
        }
      : { cycleLength: { label: "环上节点", unit: "个" } }),
    ...(candidate && { valid: { label: "候选顺序合法", unit: "" } }),
  };
  const frame = (state) => {
    need(
      state &&
        Object.keys(state).length === controls.length &&
        controls.every((c) => Object.hasOwn(state, c.key) && integer(state[c.key], c.min, c.max)),
      "回放位置或顺序编号超出此图的可选范围。",
    );
    const { cursor, rank } = state,
      order = [],
      read = { orders, ...(candidate && { valid: +candidate.valid }) };
    if (!feasible)
      return {
        cursor,
        rank,
        order,
        prefix: [],
        branches: [],
        read: { ...read, cycleLength: cycle.length - 1 },
      };
    let placed = 0,
      from = 1,
      branches = [];
    while (placed !== full) {
      const list = choices(placed, from);
      if (order.length === cursor - 1) branches = list;
      const selected = list.find((x) => rank <= x.to);
      order.push(selected.node);
      placed |= bit.get(selected.node);
      from = selected.from;
    }
    const prefix = order.slice(0, cursor - 1);
    return {
      cursor,
      rank,
      order,
      prefix,
      branches,
      read: {
        ...read,
        minTerms: layers.length,
        completed: prefix.length,
        ready: branches.length,
        remaining: branches.length ? branches.reduce((sum, b) => sum + b.count, 0) : 1,
      },
    };
  };
  return { source, orders, layers, critical, cycle, candidate, controls, quantities, total, fork, frame };
}

export function candidateDetail(c) {
  if (!c) return "";
  if (c.valid) return "待检顺序合法，对应第 " + c.rank + " 种。";
  const reasons = [];
  if (c.missing.length) reasons.push("缺少 " + c.missing.join("、"));
  if (c.unknown.length) reasons.push("未知节点 " + c.unknown.join("、"));
  if (c.repeated.length) reasons.push("重复 " + c.repeated.join("、"));
  if (c.violations.length) reasons.push("违反 " + c.violations.map(([u, v]) => u + " → " + v).join("、"));
  return "待检顺序不合法，" + reasons.join("，") + "。";
}

export function topoDetail(model, f) {
  if (model.cycle)
    return "发现依赖环 " + model.cycle.join(" → ") + "。环上没有可先完成的节点，合法顺序为 0 种。";
  if (!f.prefix.length)
    return (
      "同一层可并行。关键链 " +
      model.critical.join(" → ") +
      " 要占 " +
      model.layers.length +
      " " +
      model.source.unit +
      "。"
    );
  if (!f.branches.length)
    return "第 " + f.rank + " 种顺序为 " + f.order.join(" → ") + "。每条边的起点都在终点之前。";
  const options = f.branches.map((b) => b.node + "（" + b.count + " 种）");
  return "已完成 " + f.prefix.join(" → ") + "，接下来可选 " + options.join("、") + "。";
}
