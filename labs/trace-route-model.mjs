// A bounded, non-negative weighted graph. Decimal costs are compared in
// integer ticks; in particular 0.1 + 0.2 ties 0.3 without a tolerance band.
export const weightScale = 10000;
export const routeWeight = (w) =>
  Number.isFinite(w) && w >= 0 && w <= 1000000 && Math.round(w * weightScale) / weightScale === w;
const ticks = (w) => Math.round(w * weightScale);
const cost = (t) => (Number.isFinite(t) ? t / weightScale : null);
const requireRoute = (ok, message) => {
  if (!ok) throw new RangeError(message);
};
const unique = (list) => [...new Set(list)];
export function vertexName(v) {
  requireRoute(
    (typeof v === "string" || Number.isSafeInteger(v)) &&
      /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,9}$/u.test(String(v).trim()),
    "顶点请用 1 至 10 个字母、汉字或数字组成的短名称。",
  );
  return String(v).trim();
}
export function routeGraph(raw) {
  requireRoute(
    raw?.kind === "dijkstra" &&
      Object.keys(raw).every((k) =>
        ["kind", "nodes", "edges", "source", "target", "directed", "at"].includes(k),
      ),
    "最短路请只给 kind、source、target、edges 和可选的 nodes、directed、at，距离和前驱由图重新计算。",
  );
  const source = vertexName(raw.source),
    target = vertexName(raw.target);
  requireRoute(
    raw.directed === undefined || typeof raw.directed === "boolean",
    "directed 请用布尔值，默认有向图。",
  );
  const directed = raw.directed ?? true;
  requireRoute(
    Array.isArray(raw.edges) && raw.edges.length >= 1 && raw.edges.length <= 24,
    "请给 1 至 24 条带权边，每条为 [起点,终点,非负权重]。",
  );
  const seen = new Set();
  const edges = Array.from(raw.edges, (edge) => {
    requireRoute(Array.isArray(edge) && edge.length === 3, "每条边必须给出起点、终点和权重。");
    const u = vertexName(edge[0]),
      v = vertexName(edge[1]),
      w = edge[2];
    requireRoute(
      routeWeight(w),
      u + " → " + v + " 的权重须为 0 至 100 万的非负数，最多四位小数。Dijkstra 不能用于负权边。",
    );
    const key = directed || u <= v ? u + "→" + v : v + "→" + u;
    requireRoute(!seen.has(key), "同一方向不能重复给边。平行边请先明确采用的权重。");
    seen.add(key);
    return [u, v, w];
  });
  const used = unique([source, ...edges.flatMap(([u, v]) => [u, v]), target]);
  requireRoute(raw.nodes === undefined || Array.isArray(raw.nodes), "节点优先顺序须为节点名数组。");
  const nodes = raw.nodes === undefined ? used : Array.from(raw.nodes, vertexName);
  requireRoute(
    nodes.length >= 2 &&
      nodes.length <= 9 &&
      unique(nodes).length === nodes.length &&
      used.every((v) => nodes.includes(v)),
    "请给 2 至 9 个不同顶点，按暂定距离并列时的取出优先级排列，包含起点、终点与各条边的端点。",
  );
  return {
    kind: "dijkstra",
    nodes,
    edges,
    source,
    target,
    directed,
    ...(raw.at !== undefined && { at: raw.at }),
  };
}
export function routeArcs(s) {
  const index = new Map(s.nodes.map((v, i) => [v, i]));
  return s.edges.flatMap(([u, v, w], edge) => {
    const from = index.get(u),
      to = index.get(v),
      weight = ticks(w);
    return [
      { edge, from, to, weight },
      ...(!s.directed && from !== to ? [{ edge, from: to, to: from, weight }] : []),
    ];
  });
}
export function routeSourceAt(s, state = {}) {
  const edges = s.edges.map(([u, v, w], i) => {
    const key = "weight" + (i + 1),
      value = Object.hasOwn(state, key) ? state[key] : w;
    requireRoute(routeWeight(value), "边 " + u + " → " + v + " 的权重越界，须为非负数且最多四位小数。");
    return [u, v, value];
  });
  return { ...s, edges };
}

function viaPredecessors(parent, source, target) {
  const ids = [];
  let v = target;
  while (v !== null) {
    requireRoute(ids.length < parent.length, "前驱链有环，请核对权重与更新规则。");
    ids.push(v);
    if (v === source) return ids.reverse();
    v = parent[v];
  }
  return [];
}

// Build the tight subgraph, without using it to change a predecessor.
// Zero-weight cycles can yield infinitely many walks, but the displayed
// alternatives always refer to distinct, vertex-simple paths.
function optionsOf(nodes, arcs, dist, start, end, chosen) {
  if (!Number.isFinite(dist[end])) return { count: 0, alternatives: [], zeroCycle: false };
  const tight = arcs.filter((a) => Number.isFinite(dist[a.from]) && dist[a.from] + a.weight === dist[a.to]);
  const live = new Set([end]);
  for (let i = 1; i < nodes.length; i++) for (const a of tight) if (live.has(a.to)) live.add(a.from);
  const next = nodes.map((_, v) => tight.filter((a) => a.from === v && live.has(a.to)).map((a) => a.to));
  const color = Array(nodes.length).fill(0);
  const cycle = (v) => {
    if (color[v]) return color[v] === 1;
    color[v] = 1;
    if (next[v].some(cycle)) return true;
    color[v] = 2;
    return false;
  };
  const zeroCycle = cycle(start);
  const memo = new Map();
  function countFrom(v, seen) {
    if (v === end) return 1;
    const id = seen * nodes.length + v;
    if (memo.has(id)) return memo.get(id);
    let n = 0;
    for (const u of next[v]) if (!(seen & (1 << u))) n += countFrom(u, seen | (1 << u));
    memo.set(id, n);
    return n;
  }
  const count = countFrom(start, 1 << start),
    alternatives = [];
  const walk = (v, seen, path) => {
    if (v === end) {
      if (path.length !== chosen.length || path.some((u, j) => u !== chosen[j]))
        alternatives.push(path.map((u) => nodes[u]));
      return;
    }
    for (const u of next[v]) {
      if (alternatives.length >= 4) break;
      if (!(seen & (1 << u)) && countFrom(u, seen | (1 << u))) walk(u, seen | (1 << u), [...path, u]);
    }
  };
  walk(start, 1 << start, [start]);
  return { count, alternatives, zeroCycle };
}

export function runRoute(s) {
  const { nodes, source, target } = s,
    arcs = routeArcs(s);
  const start = nodes.indexOf(source),
    end = nodes.indexOf(target),
    n = nodes.length;
  const dist = Array(n).fill(Infinity),
    parent = Array(n).fill(null),
    taken = [],
    frames = [],
    history = [];
  dist[start] = 0;
  const name = (i) => (i == null ? null : nodes[i]);
  function save(current, tie, events) {
    const cursor = frames.length + 1;
    const route = viaPredecessors(parent, start, end).map(name);
    const value = cost(dist[end]),
      fixed = taken.includes(end);
    if (value !== null && history.at(-1)?.value !== value)
      history.push({ cursor, value, via: name(parent[end]) });
    frames.push({
      cursor,
      current: name(current),
      tie: tie.map(name),
      order: taken.map(name),
      distances: dist.map(cost),
      parents: parent.map(name),
      route,
      events,
      history: history.slice(),
      fixed,
      read: {
        taken: taken.length,
        improved: events.filter((e) => e.result === "better").length,
        fixed: +fixed,
        ...(value !== null ? { distance: value } : {}),
      },
    });
  }
  save(null, [], []);
  for (;;) {
    let best = Infinity,
      tie = [];
    for (let i = 0; i < n; i++)
      if (!taken.includes(i) && Number.isFinite(dist[i])) {
        if (dist[i] < best) {
          best = dist[i];
          tie = [i];
        } else if (dist[i] === best) tie.push(i);
      }
    if (!tie.length) break;
    const current = tie[0];
    taken.push(current);
    const events = [];
    for (const a of arcs) {
      if (a.from !== current) continue;
      const v = a.to,
        old = dist[v],
        candidate = best + a.weight;
      const result = candidate < old ? "better" : candidate === old ? "equal" : "longer";
      if (result === "better") {
        requireRoute(!taken.includes(v), "已确定点的距离不能降低。");
        dist[v] = candidate;
        parent[v] = current;
      }
      events.push({
        edge: a.edge,
        from: name(current),
        to: name(v),
        weight: cost(a.weight),
        before: cost(old),
        candidate: cost(candidate),
        after: cost(dist[v]),
        via: name(parent[v]),
        result,
      });
    }
    save(current, tie, events);
  }
  const chosen = viaPredecessors(parent, start, end);
  const final = {
    distance: cost(dist[end]),
    selected: chosen.map(name),
    ...optionsOf(nodes, arcs, dist, start, end, chosen),
    history: history.map((v) => v.value),
    order: taken.map(name),
    parents: parent.map(name),
    distances: dist.map(cost),
    settledAt: taken.indexOf(end) < 0 ? null : taken.indexOf(end) + 2,
  };
  return { frames, final };
}

export function routeModel(raw) {
  const source = routeGraph(raw);
  let graph = source,
    run = runRoute(source);
  const total = run.frames.length,
    initial = source.at ?? 2;
  requireRoute(
    Number.isInteger(initial) && initial >= 1 && initial <= total,
    "at 从 1（尚未取出起点）到 " + total + "，每次取出一个可达节点。",
  );
  const controls = [
    { key: "cursor", label: "观察位置", min: 1, max: total, step: 1, value: initial },
    ...source.edges.map(([u, v, w], i) => ({
      key: "weight" + (i + 1),
      label: u + (source.directed ? "→" : "—") + v + " 权重",
      min: 0,
      max: 1e6,
      step: 0.0001,
      value: w,
    })),
  ];
  const quantities = {
    taken: { label: "已确定点数", unit: "" },
    improved: { label: "本轮改进", unit: "次" },
    fixed: { label: "终点已确定", unit: "" },
    distance: { label: source.target + " 当前距离", unit: "" },
  };
  const keys = new Set(controls.map((c) => c.key));
  return {
    source,
    total,
    controls,
    quantities,
    frame(state) {
      requireRoute(
        state &&
          Number.isInteger(state.cursor) &&
          state.cursor >= 1 &&
          state.cursor <= total &&
          Object.keys(state).every((k) => keys.has(k)),
        "请在给定取出轮次和边权范围内操作。",
      );
      if (
        graph.edges.some(([, , v], i) => {
          const key = "weight" + (i + 1);
          return (Object.hasOwn(state, key) ? state[key] : source.edges[i][2]) !== v;
        })
      ) {
        graph = routeSourceAt(source, state);
        run = runRoute(graph);
      }
      return { ...run.frames[state.cursor - 1], source: graph, final: run.final };
    },
  };
}

export const routePath = (path) => path.join(" → ");
export const routeValue = (v) => (v == null ? "∞" : String(v));
export function routeEvent(e) {
  const lhs = e.from + " → " + e.to + "，" + e.candidate;
  if (e.result === "better") return lhs + " < " + routeValue(e.before) + "，前驱改为 " + e.via + "。";
  if (e.result === "equal")
    return (
      lhs + " = " + e.before + "，等长，" + (e.via === null ? "起点不设前驱。" : "仍保留前驱 " + e.via + "。")
    );
  return lhs + " > " + e.before + "，不更新。";
}
