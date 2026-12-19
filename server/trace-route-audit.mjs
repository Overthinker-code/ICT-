import { routeModel, routeSourceAt } from "../labs/trace-route-model.mjs";
import { fail, result } from "./experiment-rules.mjs";

const requireMatch = (ok, message) => {
  if (!ok) fail("dijkstra", message);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rules = ["边权和方向", "取出顺序与严格松弛", "前驱链、等长简单路径及不可达状态"];
const value = (k) => (Number.isFinite(k) ? k / 10000 : null);

// Independent reference. All-pairs closure gives the exact cost of each
// settled vertex. At each prefix recover tentative labels from the edges
// crossing the cut, considering settled origins in their extraction order.
function certificate(s) {
  const { nodes, edges } = s,
    n = nodes.length,
    start = nodes.indexOf(s.source),
    end = nodes.indexOf(s.target);
  const matrix = nodes.map(() => Array(n).fill(Infinity));
  for (const [u, v, w] of edges) {
    const i = nodes.indexOf(u),
      j = nodes.indexOf(v);
    requireMatch(i >= 0 && j >= 0 && w >= 0 && Math.round(w * 10000) / 10000 === w, "节点或权重不合法。");
    matrix[i][j] = Math.round(w * 10000);
    if (!s.directed) matrix[j][i] = matrix[i][j];
  }
  const d = matrix.map((r, i) => r.map((a, j) => (i === j ? 0 : a)));
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  const goal = d[start][end],
    seen = [],
    history = [],
    rows = [];
  for (;;) {
    const dist = Array(n).fill(Infinity),
      parent = Array(n).fill(null);
    dist[start] = 0;
    for (const u of seen)
      for (let v = 0; v < n; v++) {
        const candidate = d[start][u] + matrix[u][v];
        if (candidate < dist[v]) {
          dist[v] = candidate;
          parent[v] = u;
        }
      }
    let v = end;
    const route = [];
    if (Number.isFinite(dist[end])) {
      while (v !== null) {
        requireMatch(route.length < n, "前驱链出现循环。");
        route.unshift(nodes[v]);
        v = parent[v];
      }
      const length = value(dist[end]);
      if (history.at(-1)?.value !== length)
        history.push({ cursor: seen.length + 1, value: length, via: nodes[parent[end]] ?? null });
    }
    const pending = nodes.map((_, i) => i).filter((i) => !seen.includes(i) && Number.isFinite(dist[i]));
    pending.sort((a, b) => dist[a] - dist[b] || a - b);
    const tie = pending.filter((i) => dist[i] === dist[pending[0]]);
    rows.push({
      order: seen.map((i) => nodes[i]),
      dist,
      parents: parent.map((i) => nodes[i] ?? null),
      history: history.slice(),
      route,
      tie: tie.map((i) => nodes[i]),
    });
    if (!tie.length) break;
    requireMatch(dist[tie[0]] === d[start][tie[0]], "当前最小点仍不是全局最短距离。");
    seen.push(tie[0]);
  }

  // Count only simple paths by extending visited subsets in increasing
  // order. Zero cycles on a shortest route affect walks, not that count.
  let count = 0,
    zeroCycle = false;
  if (Number.isFinite(goal)) {
    const rows = Array.from({ length: 1 << n }, () => Array(n).fill(0));
    rows[1 << start][start] = 1;
    for (let mask = 1; mask < rows.length; mask++) {
      count += rows[mask][end];
      for (let u = 0; u < n; u++)
        if (u !== end && rows[mask][u]) {
          for (let v = 0; v < n; v++)
            if (!(mask & (1 << v)) && d[start][u] + matrix[u][v] + d[v][end] === goal)
              rows[mask | (1 << v)][v] += rows[mask][u];
        }
    }
    zeroCycle = matrix.some((row, i) =>
      row.some((w, j) => w === 0 && d[j][i] === 0 && d[start][i] + d[j][end] === goal),
    );
  }
  return {
    matrix,
    rows,
    count,
    zeroCycle,
    goal,
    history: history.map((h) => h.value),
    settledAt: seen.includes(end) ? seen.indexOf(end) + 2 : null,
  };
}

function verify(s, ref, cursor, frame, m) {
  const { nodes, source, target } = s,
    end = nodes.indexOf(target);
  const now = ref.rows[cursor - 1],
    last = ref.rows[cursor - 2];
  requireMatch(
    now &&
      frame.cursor === cursor &&
      same(frame.order, now.order) &&
      frame.current === (now.order.at(-1) ?? null) &&
      same(frame.tie, last?.tie ?? []),
    "当前取出点或同距优先顺序不符合原图。",
  );
  requireMatch(
    same(frame.distances, now.dist.map(value)) &&
      same(frame.parents, now.parents) &&
      same(frame.history, now.history) &&
      same(frame.route, now.route),
    "暂定距离、严格前驱或目标距离变化与独立复算不符。",
  );
  const events = [];
  if (last) {
    const from = now.order.at(-1),
      u = nodes.indexOf(from);
    for (const [edge, [a, b, weight]] of s.edges.entries()) {
      const to = a === from ? b : !s.directed && b === from ? a : null;
      if (to === null) continue;
      const v = nodes.indexOf(to),
        before = last.dist[v],
        candidate = last.dist[u] + ref.matrix[u][v];
      events.push({
        edge,
        from,
        to,
        weight,
        before: value(before),
        candidate: value(candidate),
        after: value(now.dist[v]),
        via: now.parents[v],
        result: candidate === before ? "equal" : now.dist[v] < before ? "better" : "longer",
      });
    }
  }
  requireMatch(same(events, frame.events), "本轮检查的有向边、候选长度或等长时保留的前驱不符。");
  const fixed = now.order.includes(target),
    distance = value(now.dist[end]);
  const expected = {
    taken: now.order.length,
    improved: events.filter((e) => e.result === "better").length,
    fixed: +fixed,
    ...(distance !== null && { distance }),
  };
  requireMatch(
    frame.fixed === fixed &&
      [frame.read, m].every(
        (obj) =>
          obj &&
          Object.keys(obj).length === Object.keys(expected).length &&
          Object.entries(expected).every(([k, v]) => obj[k] === v),
      ),
    "读数与该轮状态不符，尚未发现的节点不能填零。",
  );
  const final = frame.final,
    done = ref.rows.at(-1);
  requireMatch(
    final &&
      final.distance === value(ref.goal) &&
      same(final.selected, done.route) &&
      same(final.order, done.order) &&
      same(final.parents, done.parents) &&
      same(final.distances, done.dist.map(value)) &&
      same(final.history, ref.history) &&
      final.settledAt === ref.settledAt,
    "终点距离或程序实际保留的前驱链不正确。",
  );
  requireMatch(
    final.count === ref.count &&
      final.zeroCycle === ref.zeroCycle &&
      Array.isArray(final.alternatives) &&
      final.alternatives.length === Math.min(4, Math.max(0, ref.count - 1)),
    "等长路径数量或零权环判断不符。",
  );
  const unique = new Set();
  for (const path of ref.count ? [final.selected, ...final.alternatives] : []) {
    const ids = path.map((v) => nodes.indexOf(v));
    const k = JSON.stringify(path);
    requireMatch(
      !unique.has(k) &&
        ids.every((i) => i >= 0) &&
        new Set(ids).size === ids.length &&
        path[0] === source &&
        path.at(-1) === target &&
        ids.slice(1).reduce((n, v, i) => n + ref.matrix[ids[i]][v], 0) === ref.goal,
      "备选路径应当不同、简单、方向正确，且与所选路径等长。",
    );
    unique.add(k);
  }
}

export function routeLandmarks(model) {
  const { total, source } = model;
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const all = Array.from({ length: total }, (_, i) => model.frame({ cursor: i + 1 }));
  const last = all.at(-1),
    key = new Set([2, total]);
  const add = (i) => {
    if (i && key.size < 5) key.add(i);
  };
  add(last.final.settledAt);
  add(all.find((f) => f.events.some((e) => e.to === source.target && e.result === "equal"))?.cursor);
  for (const mark of [...last.history].reverse()) add(mark.cursor);
  add(1);
  add(source.at);
  add(Math.ceil(total / 2));
  return [...key].sort((a, b) => a - b);
}

function metadata(input, model) {
  requireMatch(
    same(input.controls, model.controls) && same(input.landmarks, routeLandmarks(model)),
    "边权控件或回放关键位置与图不一致。",
  );
}
export function verifyRouteFrame(input, state, frame, measurements = frame?.read) {
  const graph = routeSourceAt(input.source, state);
  requireMatch(same(frame?.source, graph), "边权变动后仍在使用旧图。");
  verify(graph, certificate(graph), state.cursor, frame, measurements);
}
export function checkRouteFrame(input, state, measurements) {
  const model = routeModel(input.source);
  metadata(input, model);
  requireMatch(
    model.controls.every((c) => Object.hasOwn(state ?? {}, c.key)),
    "请回传完整的轮次和当前全部边权。",
  );
  requireMatch(measurements && typeof measurements === "object", "请提供当前轮次的读数。");
  verifyRouteFrame(input, state, model.frame(state), measurements);
  return result("带权最短路 · 当前轮次", ...rules);
}
export function auditRoute(input, defaults) {
  const report = {
    version: "route-1",
    scope: "非负权最短路",
    ok: false,
    checked: false,
    issues: [],
    rules: [],
  };
  try {
    const model = routeModel(input.source);
    metadata(input, model);
    requireMatch(
      Object.keys(defaults).length === model.controls.length &&
        model.controls.every((c) => defaults[c.key] === c.value),
      "初始边权和轮次必须来自题设。",
    );
    let samples = 0;
    const sweep = (state, positions) => {
      const graph = routeSourceAt(model.source, state),
        ref = certificate(graph);
      requireMatch(ref.rows.length === model.total, "可达节点数量不符。");
      for (const cursor of positions) {
        const shot = model.frame({ ...state, cursor });
        requireMatch(same(shot.source, graph), "修改后使用了旧图。");
        verify(graph, ref, cursor, shot, shot.read);
        samples++;
      }
    };
    sweep(
      defaults,
      Array.from({ length: model.total }, (_, i) => i + 1),
    );
    for (const c of model.controls.slice(1))
      sweep({ ...defaults, [c.key]: c.value === 0 ? 1 : 0 }, new Set([2, model.total]));
    return { ...report, checked: true, ok: true, samples, rules };
  } catch (e) {
    return { ...report, issues: [{ code: e.rule ?? "dijkstra", message: e.message }] };
  }
}
