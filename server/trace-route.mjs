import {
  routeGraph,
  routeModel,
  routeSourceAt,
  routePath,
  routeWeight,
  vertexName,
  routeEvent,
} from "../labs/trace-route-model.mjs";
import { routeLandmarks } from "./trace-route-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";

export const routeGuide =
  "带权图最短路只给 trace:{kind:'dijkstra',source:起点名,target:终点名,edges:[[点名,点名,非负权重],…],directed?:默认true,nodes?:同距取出顺序,at?}，2–9点、1–24边，权重最多四位小数。仅严格变小改前驱。改权用 trace.weights:[[起点,终点,新权重],…]，不传推演过的距离序列。";
const insist = (ok, message) => {
  if (!ok) throw new RangeError(message);
};
const keyword = /dijkstra|迪杰斯特拉|迪克斯特拉|戴克斯特拉|最短(?:路径|路)|暂定距离|shortest path/i;
const changed =
  /改(?:为|成|到)|修改|设(?:置)?为|调整(?:为|成)|换成|调到|调成|更新为|变(?:成|为)|change|set\b/i;
const esc = (s) => s.replace(/[.*+?^\x24{}()|[\]\\]/g, "\\$&");
const normalized = (q) =>
  String(q ?? "")
    .normalize("NFKC")
    .replace(/\\(?:rightarrow|to)(?![a-z])|-+>|⟶|⇒/gi, "→")
    .replace(/[$\x60]/g, "")
    .replace(/−/g, "-");
const number = "[-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?![\\d.])";
const atom = "[A-Za-z0-9_]{1,10}";
function token(nodes) {
  return nodes?.length
    ? "(?:" +
        [...nodes]
          .sort((a, b) => b.length - a.length)
          .map(esc)
          .join("|") +
        ")"
    : atom;
}
function readEdges(q, nodes) {
  const name = token(nodes);
  const body = "(" + name + ")\\s*(→|↔|—|--|-|到|至|\\bto\\b)\\s*(" + name + ")\\s*";
  const label = "(?:这条)?(?:有向)?(?:边)?(?:的)?\\s*(?:边权|权重|权值|代价|权|长度|weight)?\\s*";
  const from = "(?:(?:由|从|from)\\s*(" + number + ")\\s*)?";
  const op =
    "(改(?:为|成|到)|(?:修改|调整|切换|更新|设置)(?:为|成)|设为|调到|调成|换成|变(?:成|为)|to|=|:|是|为|\\()?\\s*";
  const pattern = new RegExp(
    "(?<![A-Za-z0-9_])" + body + label + from + op + "(" + number + ")(?![A-Za-z0-9_.])",
    "giu",
  );
  const found = [];
  for (const m of q.matchAll(pattern)) {
    const [, u, arrow, v, before, verb, n] = m;
    if (!verb && before === undefined && !/权|weight|代价|长度|\s[-+.\d]/i.test(m[0])) continue;
    found.push({
      edge: [u, v, Number(n)],
      change: !!(before !== undefined || changed.test(verb ?? "")),
      before: before === undefined ? null : Number(before),
      arrow,
    });
  }
  const tuple = new RegExp(
    "[\\[(]\\s*(" + name + ")\\s*[,，]\\s*(" + name + ")\\s*[,，]\\s*(" + number + ")\\s*[\\])]",
    "gu",
  );
  for (const m of q.matchAll(tuple)) found.push({ edge: [m[1], m[2], Number(m[3])] });
  return found;
}
const edgeId = (s, u, v) => (s.directed || u <= v ? u + "→" + v : v + "→" + u);
function endpoint(q, type, nodes) {
  const name = token(nodes);
  const patterns =
    type === "source"
      ? [
          "(?:从|自|源点|起点|源顶点|source|from)\\s*(?:为|是|设为|[:=])?\\s*(" +
            name +
            ")(?=\\s*(?:出发|开始|到|至|去|前往|为起点|,|。|\\bto\\b|$))",
          "(" + name + ")\\s*(?:为|作)(?:源点|起点)",
        ]
      : [
          "(?:终点|目标点|目标节点|终点节点|target)\\s*(?:为|是|[:=])?\\s*(" + name + ")(?=\\s|[,。]|$)",
          "(?:从|from)\\s*" + name + "\\s*(?:到|至|去|前往|to)\\s*(" + name + ")",
          "(" + name + ")\\s*(?:的)?(?:暂定距离|最终距离|为终点|作终点)",
        ];
  for (const p of patterns) {
    const m = q.match(new RegExp(p, "iu"));
    if (m) return m[1];
  }
  return null;
}
function checkRule(q) {
  insist(
    !/(?:等长|相等|等于时|相同距离)(?:时)?(?:也要|也|仍要|也会|就)(?:修改|更新|换|改|覆盖|替换)(?:其|该)?前驱|(?:小于等于|不大于).{0,6}(?:更新|修改|改)前驱/.test(
      q,
    ),
    "此回放采用距离严格变小时才更新前驱的规则，不能替代相等时也改写前驱的算法。",
  );
}
function declarations(q, s) {
  if (!changed.test(q)) return [];
  const parsed = readEdges(q, s?.nodes);
  // Also check unknown ASCII endpoint names. A mistyped edge must not
  // accidentally change another one merely because its label is a suffix.
  const literal = readEdges(q).filter((r) => r.change);
  if (literal.length)
    insist(
      literal.every(({ edge: [a, b] }) => s.nodes.includes(a) && s.nodes.includes(b)),
      "找不到指定的端点。请核对原图节点名及大小写。",
    );
  const explicit = parsed.filter((r) => r.change);
  return explicit.length ? explicit : parsed;
}
export function activeRouteSource(prior) {
  const s = routeGraph(prior.input.source);
  return routeSourceAt(s, prior.state ?? prior.defaults ?? {});
}

function reweight(previous, updates) {
  insist(
    Array.isArray(updates) && updates.length && updates.length <= previous.edges.length,
    "请按 [起点,终点,新权重] 指定需要重算的边。",
  );
  const pending = new Map();
  for (const edge of updates) {
    insist(
      Array.isArray(edge) && edge.length === 3 && routeWeight(edge[2]),
      "每条修改需要两个端点和非负新权重，最多四位小数。",
    );
    const [u, v] = edge.slice(0, 2).map(vertexName),
      key = edgeId(previous, u, v);
    insist(!pending.has(key), "同一条边只给一次新权重。");
    pending.set(key, edge[2]);
  }
  const edges = previous.edges.map(([u, v, w]) => {
    const key = edgeId(previous, u, v),
      next = pending.get(key) ?? w;
    pending.delete(key);
    return [u, v, next];
  });
  insist(!pending.size, "找不到要修改的边，请检查端点和方向。未改动原图。");
  return { ...previous, edges };
}
function applyDeclared(previous, list) {
  for (const {
    edge: [u, v],
    before,
  } of list)
    if (before != null) {
      const found = previous.edges.find(([a, b]) => edgeId(previous, a, b) === edgeId(previous, u, v));
      insist(found && found[2] === before, "题述修改前的权重与当前图不一致，请先核对当前边权。");
    }
  return reweight(
    previous,
    list.map((r) => r.edge),
  );
}

// Extract only an unambiguous, explicitly weighted edge list or a named
// change on the active graph. A previously displayed series is never a graph.
export function routeSource(question, prior) {
  const q = normalized(question);
  if (prior?.input?.source?.kind === "dijkstra") {
    const old = activeRouteSource(prior),
      edits = declarations(q, old);
    if (edits.length) {
      checkRule(q);
      const next = applyDeclared(old, edits);
      return { ...next, at: routeModel(next).total };
    }
  }
  if (!keyword.test(q)) return null;
  const rows = readEdges(q);
  if (!rows.length || rows.some((r) => r.change)) return null;
  const edges = rows.map((r) => r.edge),
    names = [...new Set(edges.flatMap(([u, v]) => [u, v]))];
  const start = endpoint(q, "source", names),
    end = endpoint(q, "target", names);
  if (!start || !end) return null;
  if ((q.match(/→|↔/g)?.length ?? 0) > rows.length) return null;
  const directed = !/无向|双向|undirected|↔/i.test(q);
  if (!/无向|有向|双向|directed|→|↔/i.test(q)) return null;
  checkRule(q);
  return routeGraph({ kind: "dijkstra", source: start, target: end, directed, edges });
}

export function reviseRoute(prior, patch, question = "") {
  const previous = activeRouteSource(prior),
    q = normalized(question);
  checkRule(q);
  const edits = declarations(q, previous);
  const typed = patch && typeof patch === "object" && !Array.isArray(patch);
  insist(
    typed && (Object.keys(patch).some((k) => k !== "kind") || edits.length),
    "请在 trace 中给出需要变化的原图数据。",
  );
  if (patch.kind && patch.kind !== "dijkstra") {
    insist(patch.kind === "series" && edits.length, "请沿用 dijkstra 修改边权，不能用观测序列替代原图。");
    return routeSource(q, prior);
  }
  insist(
    Object.keys(patch).every((k) =>
      ["kind", "source", "target", "edges", "directed", "nodes", "at", "weights"].includes(k),
    ),
    "修改边权只需给 weights 三元组。",
  );
  const { weights, at, ...raw } = patch;
  insist(!Object.hasOwn(patch, "weights") || Array.isArray(weights), "请按三元组数组指定 weights。");
  insist(!(weights && Object.hasOwn(raw, "edges")), "边权修改请在 weights 和全量 edges 中选择一种。");
  let candidate = { ...previous, ...raw };
  delete candidate.at;
  if (edits.length) {
    // The explicitly named change takes precedence over a stale full
    // matrix. Preserve order, direction, endpoints and all other weights.
    candidate = applyDeclared(previous, edits);
  } else if (weights) candidate = reweight(candidate, weights);
  else if (changed.test(q) && /权重|边权|权值|weight/i.test(q) && !weights && !raw.edges)
    throw Error("请给出原图中需改变的边和非负新权重。");
  const model = routeModel(candidate);
  const cursor =
    at ??
    (/最终|最后|结果|路径|路线|终点|finish|final|route/i.test(q)
      ? model.total
      : Math.min(prior.state?.cursor ?? prior.defaults?.cursor ?? 2, model.total));
  return routeGraph({ ...model.source, at: cursor });
}

export function resolveRoute(raw, question = "", prior) {
  const q = normalized(question);
  if (
    prior?.input?.source?.kind === "dijkstra" &&
    declarations(q, prior.input.source).length &&
    ["series", "dijkstra"].includes(raw?.kind)
  )
    return reviseRoute(prior, raw, q);
  if (raw?.kind === "series") {
    const explicit = routeSource(q);
    if (explicit) return explicit;
    if (keyword.test(q) || (/权重|边权|前驱|松弛/.test(q) && /最短路|选中.{0,3}路|暂定|前驱/.test(q)))
      throw Error("暂定距离必须从原始带权图重新推导。请用 trace.kind=dijkstra，并给出各条带权边。");
    return null;
  }
  if (raw?.kind !== "dijkstra") return null;
  checkRule(q);
  const s = routeGraph(raw);
  if (!keyword.test(q)) return s;
  const start = endpoint(q, "source", s.nodes),
    end = endpoint(q, "target", s.nodes);
  insist((!start || s.source === start) && (!end || s.target === end), "请核对原题给出的最短路起点与终点。");
  if (/无向图|无向边|undirected/i.test(q)) insist(!s.directed, "无向图请指定 directed:false。");
  else if (/有向图|有向边/i.test(q)) insist(s.directed, "请保留有向边的方向。");
  const rows = readEdges(q, s.nodes);
  for (const {
    edge: [u, v, w],
  } of rows) {
    insist(
      s.edges.some(([a, b, z]) => edgeId(s, a, b) === edgeId(s, u, v) && w === z),
      "请核对原题边 " + u + " → " + v + " 的方向及权重 " + w + "。",
    );
  }
  const complete = routeSource(q);
  if (complete) {
    insist(
      complete.source === s.source && complete.target === s.target && complete.directed === s.directed,
      "请保留文字明确指定的起点、终点和边的方向。",
    );
    for (const [u, v, w] of complete.edges)
      insist(
        s.edges.some(([a, b, z]) => edgeId(s, a, b) === edgeId(s, u, v) && w === z),
        "请补全题面边 " + u + " → " + v + " 并核对权重。",
      );
    if (/只有|仅有|全部边|所有边|完整边|only edges/i.test(q))
      insist(complete.edges.length === s.edges.length, "请按题面完整边集建图，不能增加或遗漏边。");
  }
  return s;
}

export function routeAnswer(verified) {
  const { final, graph } = verified.evidence;
  const { source, target } = graph;
  if (final.distance === null)
    return "从 " + source + " 出发，所有可达点均已取出，仍无法到达 " + target + "。不存在可回溯的最短路径。";
  const route = routePath(final.selected);
  let text = "按严格改善规则，程序选中 " + route + "，总长 " + final.distance + "。";
  if (final.count === 1) text += "最短简单路径唯一。";
  else
    text +=
      "最短简单路径共有 " +
      final.count +
      " 条，其中 " +
      routePath(final.alternatives[0]) +
      " 也长 " +
      final.distance +
      "，但未成为最终前驱链。";
  if (final.zeroCycle) text += "最短路上有零权环，若允许重复顶点，则等长走法有无穷多条。";
  if (final.history.length > 1) text += target + " 的暂定距离依次为 " + final.history.join(" → ") + "。";
  return text;
}
function detail(f) {
  if (!f.current) return "起点 " + f.source.source + " 的距离为 0，其余节点暂为 ∞。";
  const leading = "取出 " + f.current + "，距离 " + f.distances[f.source.nodes.indexOf(f.current)] + "。";
  const focus =
    f.events.find((e) => e.to === f.source.target) ??
    f.events.find((e) => e.result === "better") ??
    f.events[0];
  if (f.current === f.source.target)
    return leading + "目标的最短距离已经确定，沿前驱回溯得到 " + routePath(f.route) + "。";
  if (f.cursor === f.final.order.length + 1 && !f.fixed)
    return leading + "所有可达点已经取出，目标仍不可达。";
  return leading + (focus ? routeEvent(focus) : "没有出边。");
}
export function routePlan(title, raw) {
  const model = routeModel(raw);
  const { controls, source, quantities, total } = model;
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value])),
    landmarks = routeLandmarks(model);
  const at = (cursor) => model.frame({ ...defaults, cursor });
  const initial = at(defaults.cursor),
    last = at(total);
  const steps = landmarks.map((cursor, i) => {
    const f = at(cursor);
    return ["stop" + i, f.current ? "取出 " + f.current : "初始化", detail(f)];
  });
  const observations = Array.from({ length: total }, (_, i) => {
    const f = at(i + 1);
    return {
      cursor: f.cursor,
      current: f.current,
      tie: f.tie,
      distances: f.distances,
      parents: f.parents,
      events: f.events,
      route: f.route,
      fixed: f.fixed,
    };
  });
  const evidence = {
    graph: source,
    final: last.final,
    observations,
    initial: observations[defaults.cursor - 1],
    law: "距离和前驱数组按 nodes 排列，null 表示尚未到达或无前驱。每轮取未确定点中距离最小者，同距按 nodes 顺序。只在严格变小时换前驱，等长保留已有记录。目标被取出才定案，之后仅核对其余可达节点。只计不重复顶点的简单路径，备选最多列四条。",
  };
  evidence.answer = routeAnswer({ evidence });
  const opening = evidence.answer;
  const lab = {
    kind: "traceScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening,
  };
  return { lab, evidence, initial, last };
}
export function composeRoute(title, raw, question = "") {
  const { lab, evidence, initial, last } = routePlan(title, raw);
  const { steps, quantities, input: { source, controls, landmarks } } = lab;
  const result = buildConceptArtifact(lab);
  result.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  result.displaySummary =
    source.nodes.length +
    " 个节点 · " +
    source.edges.length +
    " 条边 · " +
    (last.fixed ? "最短距离 " + last.final.distance : "终点不可达");
  result.verified = {
    type: "traceScene",
    evidence,
    stage: { source, landmarks },
    verification: result.verification,
    controls,
    solvedByConstraint: !/详细推导|严谨证明|证明题|逐式|prove|derive in detail/i.test(question),
    values: Object.fromEntries(
      Object.entries(initial.read).map(([k, value]) => [k, { ...quantities[k], value }]),
    ),
  };
  return result;
}
