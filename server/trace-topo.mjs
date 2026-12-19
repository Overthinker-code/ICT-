import { topoSource, topoModel, candidateDetail, topoDetail } from "../labs/trace-topo-model.mjs";
import { topoDefaults, topoLandmarks } from "./trace-topo-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";

export const topoGuide =
  "先修关系、依赖分层或拓扑排序用 trace:{kind:'topo',nodes:[全部节点名],edges:[[先完成的节点,依赖它的节点],…],unit?:'学期'|'轮'|'天',candidate?:题中要求核验的顺序数组}。1 至 18 项，等时长，可并行，无边时填 []。工具计算最少轮数、全部串行顺序数及合法示例。";
const need = (ok, why) => {
  if (!ok) throw RangeError(why);
};
const fmt = (order) => order.join(" → ");
const atom = "(?<![A-Za-z0-9_])(?:[A-Z][A-Za-z0-9_]{0,11}|[a-z][0-9]{0,3}|[0-9]{1,6})(?![A-Za-z0-9_])";
const separator = "(?:、|,|和|与|及|以及|\\band\\b)";
const group = atom + "(?:\\s*" + separator + "\\s*" + atom + "){0,17}";
const ids = (list) => list.match(new RegExp(atom, "gu"));
const key = (u, v) => JSON.stringify([u, v]);
const normalize = (q) =>
  String(q ?? "")
    .normalize("NFKC")
    .replace(/\$|\x60/g, "")
    .replace(/\\(?:longrightarrow|rightarrow|to)\b|⟶|[-=]>/g, "→")
    .replace(/<-/g, "←");

// Check only explicit dependency statements. In particular, arrows in a
// proposed order are not extra edges of the problem.
function facts(q) {
  const edges = new Map(),
    exact = new Set();
  const add = (u, v) => edges.set(key(u, v), [u, v]);
  const closed = q.match(/(?:假设|若|并且)?(?:没有|无)其[他它](?:的)?(?:依赖|先修|约束|限制)/u);
  let rest = closed ? q.slice(0, closed.index) : q;
  const verb = /(?:是|依赖|需要|只需|先于|先修|前置|先学|完成|学完)/;
  const startsClause = new RegExp(
    "^\\s*(?:课程|任务)?\\s*" +
      atom +
      "\\s*(?:都|均|只|仅|必须)?(?:需要|依赖|只需|需|先于|是|为|的先修(?:课|课程)?(?:是|为))",
    "u",
  );
  rest = rest
    .split(/[;。!?\n]/u)
    .map((part) =>
      part
        .split(",")
        .reduce(
          (a, b) => a + (verb.test(a.slice(a.lastIndexOf(";") + 1)) && startsClause.test(b) ? ";" : ",") + b,
        ),
    )
    .join(";");
  const take = (pattern, reverse, exclusive = false) => {
    rest = rest.replace(new RegExp("(" + group + ")\\s*" + pattern, "gu"), (_all, a, b) => {
      for (const x of ids(a)) {
        if (exclusive) exact.add(x);
        for (const y of ids(b)) reverse ? add(y, x) : add(x, y);
      }
      return " ";
    });
  };
  take("(?:是|为)\\s*(" + group + ")\\s*的(?:先修课(?:程)?|先修|前置(?:课(?:程)?|任务|条件)?)", false);
  take("的(?:先修(?:课(?:程)?)?|前置(?:课(?:程)?|任务|条件)?)\\s*(?:是|为|:)\\s*(" + group + ")", true);
  take("(?:都|均)?(?:只|仅)(?:需要|依赖于?|需先修|需)\\s*(" + group + ")", true, true);
  take(
    "(?:都|均)?(?:必须|需要|要|需)?(?:依赖于?|需要|先修完|先完成|先学完)\\s*(" +
      group +
      ")\\s*(?:都学完|都完成|均已完成|学完|完成)?(?!\\s*(?:之前|之后|以后|前先|后才))",
    true,
  );
  take("(?:必须|要|应)?先于\\s*(" + group + ")", false);
  for (const part of rest.split(/[;。!?\n]/u)) {
    if (
      /候选|待检|检查|核验|验证|判断|顺序为|序列为|合法[吗么]|可行[吗么]|是否|删|去掉|取消|移除|remove|order\s+is/i.test(
        part,
      )
    )
      continue;
    const arrow = new RegExp("(?=(" + atom + ")\\s*([→←])\\s*(" + atom + "))", "gu");
    for (const [, u, dir, v] of part.matchAll(arrow)) dir === "→" ? add(u, v) : add(v, u);
  }
  const exhaustive = !!closed && edges.size > 0 && !rest.replace(/课程|任务|[ \t.,。;、\n]/gu, "");
  return { edges, exact, exhaustive };
}

// An explicitly supplied test sequence must not be silently replaced by a
// convenient valid one. Do not infer a sequence merely from a list of edges.
function proposed(q, nodes) {
  if (!nodes.every((v) => /^[A-Za-z0-9]$/u.test(v))) return;
  const mark =
    /(?:待检(?:验)?|候选|核验|验证|检查|判断)(?:一下)?(?:顺序|序列|排列)?\s*(?:是|为|:)?\s*([A-Za-z0-9](?:(?:\s*[→、,]\s*|\s*)[A-Za-z0-9]){1,35})(?![A-Za-z0-9])/gu;
  const list = [...q.matchAll(mark)];
  if (list.length !== 1) return;
  const order = list[0][1].match(/[A-Za-z0-9]/gu);
  if (!order.some((v) => nodes.includes(v)) || order.length < nodes.length) return;
  const tail = q.slice(list[0].index + list[0][0].length);
  if (/^\s*(?:是否|能否|是|能|可行|合法|[!.。?]|$)/u.test(tail)) return { order, text: list[0][0] };
}

export function resolveTopo(raw, question = "") {
  if (raw?.kind !== "topo") return null;
  const q = normalize(question);
  need(
    !/(?:每(?:个)?(?:学期|轮|天)|同时)(?:最多|至多|只能|限|不超过)(?:选修|修|选|学|做|完成|执行|开)?\s*(?:[2-9]\d*|1\d+|[两二三四五六七八九十])\s*(?:项|门|个)|(?:时长|耗时|工期|工时)(?:各)?(?:不同|不等|分别)|(?:different durations|capacity limit)/iu.test(
      q,
    ),
    "此图只核算等时长、可任意并行时的最少轮数及一次一项的合法顺序。限并发或不同工期需另行建模。",
  );
  const unit = /(?:学期|semester)/i.test(q) ? "学期" : /(?:每|几|多少|\d)\s*天/.test(q) ? "天" : undefined;
  const source = topoSource({ ...(unit && { unit }), ...raw });
  if (unit) need(source.unit === unit, "请按题目给出的并行时间单位 " + unit + " 记录。");
  const candidate = proposed(q, source.nodes);
  if (candidate) {
    if (source.candidate)
      need(
        JSON.stringify(source.candidate) === JSON.stringify(candidate.order),
        "请原样核验题中给出的顺序 " + fmt(candidate.order) + "，不要预先改成合法顺序。",
      );
    source.candidate = candidate.order;
  }
  const given = facts(candidate ? q.replace(candidate.text, "") : q);
  const actual = new Set(source.edges.map(([u, v]) => key(u, v)));
  for (const [k, edge] of given.edges)
    need(actual.has(k), "缺少题设的先修关系 " + fmt(edge) + "。请按从先修项到后续项的方向记录。");
  for (const [u, v] of source.edges)
    if (given.exhaustive || given.exact.has(v))
      need(given.edges.has(key(u, v)), "题设未给出额外依赖 " + fmt([u, v]) + "，请保留原有的先修条件。");
  return source;
}

export function activeTopoSource(prior) {
  const model = topoModel(prior.input.source),
    f = model.frame(prior.state ?? prior.defaults ?? topoDefaults(model));
  return { ...model.source, rank: f.rank, at: f.cursor };
}
export function updateTopo(prior, patch, question = "") {
  need(
    patch &&
      typeof patch === "object" &&
      !Array.isArray(patch) &&
      (!Object.hasOwn(patch, "kind") || patch.kind === "topo") &&
      Object.keys(patch).some((k) => k !== "kind"),
    "修改先修图时，请只传变更的节点、完整边表、待检顺序或回放位置。",
  );
  const s = { ...activeTopoSource(prior), ...patch };
  if (Object.hasOwn(patch, "nodes") || Object.hasOwn(patch, "edges") || Object.hasOwn(patch, "candidate")) {
    if (!Object.hasOwn(patch, "rank")) delete s.rank;
    if (!Object.hasOwn(patch, "at")) delete s.at;
  }
  if (patch.candidate === null) delete s.candidate;
  const source = resolveTopo(s, question),
    q = normalize(question);
  const change = q.match(
    new RegExp(
      "^(?:请|再|把|将|只|仅|原图中|在原图中|沿用原图,?)*\\s*(加入|新增|增加|加上|添加|去掉|删除|取消|移除)\\s*(?:依赖|先修|有向)?(?:关系|边)?\\s*(" +
        atom +
        ")\\s*→\\s*(" +
        atom +
        ")\\s*(?:[,.。!?]|$)",
      "u",
    ),
  );
  if (change && (q.match(/→/gu) ?? []).length === 1) {
    const [, op, u, v] = change,
      original = prior.input.source;
    const expected = new Set(original.edges.map(([a, b]) => key(a, b)));
    if (/去掉|删除|取消|移除/.test(op)) expected.delete(key(u, v));
    else expected.add(key(u, v));
    need(
      source.nodes.length === original.nodes.length &&
        source.nodes.every((v) => original.nodes.includes(v)) &&
        expected.size === source.edges.length &&
        source.edges.every(([a, b]) => expected.has(key(a, b))),
      "题目只变更一条依赖关系，请保留其他节点和边。",
    );
  }
  return source;
}

function report(model, initial) {
  const { source, orders: count, layers, critical, candidate, cycle } = model;
  const header = cycle
    ? topoDetail(model, initial)
    : "同一层可以并行，最少 " + layers.length + " " + source.unit + "。逐项完成有 " + count + " 种合法顺序。";
  const fork = model.frame({ cursor: model.fork, rank: count ? 1 : 0 });
  const partition = fork.branches.length > 1 ? { prefix: fork.prefix, branches: fork.branches } : null;
  const ranks = Array.from({ length: Math.min(count, 12) }, (_, i) => i + 1);
  if (initial.rank > 12) ranks[ranks.length - 1] = initial.rank;
  const orders = ranks.map((rank) => model.frame({ rank, cursor: 1 }).order);
  let answer = header;
  if (count) {
    answer +=
      "分层为 " + layers.map((list) => list.join("、")).join(" ｜ ") + "。关键链为 " + fmt(critical) + "。";
    if (partition)
      answer +=
        (partition.prefix.length ? "在 " + fmt(partition.prefix) + " 后，" : "起点处，") +
        partition.branches.map((b) => "选 " + b.node + " 有 " + b.count + " 种").join("，") +
        "。";
    if (count <= 12) answer += "全部合法顺序为 " + orders.map(fmt).join("，") + "。";
    else
      answer +=
        "画布当前选中第 " + initial.rank + " 种，即 " + fmt(initial.order) + "。其余顺序可按编号查阅。";
  }
  const evidence = {
    source,
    initial,
    layers,
    critical,
    cycle,
    orderCount: count,
    orders,
    ranks,
    allListed: orders.length === count,
    partition,
    ...(count && { minTerms: layers.length }),
    ...(candidate && { candidate }),
    answer: answer + candidateDetail(candidate),
    law: "一条 u → v 要求 u 严格早于 v。每轮可并行完成所有前提已满足的节点。串行时每步只能从已解锁节点选一个，各分支的可续数相加。不能把同层节点必须相邻当成约束。编号按输入节点的顺序排列。",
  };
  return { header: header + candidateDetail(candidate), evidence };
}
export function composeTopo(title, source, question = "") {
  const model = topoModel(source),
    defaults = topoDefaults(model),
    landmarks = topoLandmarks(model);
  const { controls, quantities } = model,
    initial = model.frame(defaults);
  const { evidence, header } = report(model, initial);
  const steps = landmarks.map((p, i) => [
    "stop" + i,
    model.cycle
      ? "依赖环"
      : p.cursor === 1
        ? "并行分层"
        : p.rank > 1
          ? "另一条分支"
          : p.cursor === model.total
            ? "完整顺序"
            : "可选分支",
    topoDetail(model, model.frame(p)),
  ]);
  const lab = {
    kind: "traceScene",
    title,
    input: { source: model.source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening: header,
  };
  const result = buildConceptArtifact(lab);
  result.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  result.displaySummary =
    source.nodes.length + " 个节点 · " + (model.cycle ? "存在依赖环" : model.orders + " 种顺序");
  result.verified = {
    type: lab.kind,
    evidence,
    stage: { source: model.source, landmarks },
    verification: result.verification,
    controls,
    solvedByConstraint: !/证明|复杂度|最优性|加权|prove|complexity/i.test(question),
    values: Object.fromEntries(
      Object.entries(initial.read).map(([k, value]) => [k, { ...quantities[k], value }]),
    ),
  };
  return result;
}
