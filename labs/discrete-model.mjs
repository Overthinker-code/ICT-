import { indexScan } from "./index-scan.mjs";
import { switchPlan } from "./switch-sequence.mjs";
import { mixturePlan } from "./mixture-model.mjs";
import { drawsPlan } from "./draws-model.mjs";
import { memoryTypes, memoryPlan } from "./memory-trace.mjs";
import { partsPlan, marksPlan } from "./parts-model.mjs";
// Pure builders: only original inputs travel over the wire. Neither tree
// geometry nor an answer supplied by a language model is executed here.
const check = (pass, note) => {
  if (!pass) throw RangeError(note);
};
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const fields = (o, names) =>
  o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => names.includes(k));
const label = (x) =>
  typeof x === "string" && x.trim() && x.length <= 10 && !/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/.test(x);
const sorted = (a) => a.every((v, i) => !i || v > a[i - 1]);
const control = (key, label, min, max, value, unit = "") => ({
  key,
  label,
  min,
  max,
  value,
  unit,
  step: 1,
  discrete: true,
});
const quantity = (label, unit = "") => ({ label, unit });
export const neat = (x) => String(Number(x.toPrecision(6))).replace("-", "−");

function plan(controls, quantities, steps, frame, extra = {}) {
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  const checked = (p) => {
    for (const f of controls) check(int(p?.[f.key], f.min, f.max), f.label + "超出可选范围或不是整数。");
    const state = frame(p);
    check(Object.values(state.read).every(Number.isFinite), "读数必须为有限值。");
    return state;
  };
  for (const step of steps) checked(step.set);
  return { controls, quantities, steps, frame: checked, defaults, initial: checked(defaults), ...extra };
}

// Three levels, order 3. Each internal page can route to two or three
// children; leaf records are distinct, sorted and linked from left to right.
function makePages(separators, right) {
  return Array.from({ length: separators.length + 1 }, (_, i) => {
    const left = separators[i - 1],
      mid = separators[i];
    const lo = left == null ? mid - 16 + (right ? 0 : 1) : left + (right ? 0 : 1);
    const hi = mid == null ? lo + 15 : mid - (right ? 1 : 0);
    const span = hi + 1 - lo;
    check(span >= 2, "演示树中每个内页至少要有两个叶页，请提供间距更大的整数分隔键。");
    const count = Math.min(4, span);
    const keys = Array.from({ length: count }, (_, j) =>
      right ? lo + Math.floor((j * span) / count) : hi - Math.floor(((count - 1 - j) * span) / count),
    );
    return [keys.slice(0, Math.ceil(count / 2)), keys.slice(Math.ceil(count / 2))];
  });
}
function index(source) {
  check(
    fields(source, ["kind", "separators", "queries", "rule", "pages", "initial", "range", "bounds", "adjustable"]),
    "索引树只需根分隔键、边界约定、示例页与查询值。",
  );
  const { rule = "right", separators } = source;
  check(rule === "right" || rule === "left", "请说明分隔键是右侧最小键还是左侧最大键。");
  const key = (n) => int(n, -9999, 9999);
  check(
    Array.isArray(separators) && int(separators.length, 1, 2) && separators.every(key) && sorted(separators),
    "三阶教学树根上需要一至两个严格递增的整数分隔键。",
  );
  const right = rule === "right";
  const pages = source.pages ?? makePages(separators, right);
  check(
    Array.isArray(pages) &&
      pages.length === separators.length + 1 &&
      pages.every(
        (sub) =>
          Array.isArray(sub) &&
          int(sub.length, 2, 3) &&
          sub.every((leaf) => Array.isArray(leaf) && int(leaf.length, 1, 2) && leaf.every(key)),
      ),
    "根的每个子页需要 2 或 3 个叶页，每个叶页含 1 到 2 个键。",
  );
  const flat = pages.flat(2);
  check(sorted(flat), "全部叶键须升序且不重复。");
  const boundaries = (groups) =>
    groups.slice(1).map((g, i) => (right ? g.flat(2)[0] : groups[i].flat(2).at(-1)));
  check(
    boundaries(pages).every((v, i) => separators[i] === v),
    "叶页边界和题给根分隔键不符。",
  );
  const nodes = pages.map(boundaries);
  const choose = (q, keys) => keys.filter((v) => q > v || (right && q === v)).length;
  const locate = (query) => {
    const branch = choose(query, separators);
    const inner = choose(query, nodes[branch]);
    const leaf = pages[branch][inner];
    const position = inner + pages.slice(0, branch).flat().length;
    const found = leaf.includes(query);
    return {
      branch,
      inner,
      position,
      leaf,
      found,
      query,
      read: { route: branch + 1, leaf: position + 1, hits: Number(found), pages: 3 },
    };
  };
  const tree = { separators, pages, nodes, right, example: source.pages === undefined };
  check(source.adjustable === undefined || (source.range !== undefined && typeof source.adjustable==="boolean"), "仅范围扫描支持调节上下界。");
  if (source.range !== undefined) return indexScan(tree, source, locate, plan);
  check(source.bounds === undefined, "仅范围扫描需要开闭约定。");
  const queries = source.queries ?? [separators[0], separators[0] - 1];
  check(
    Array.isArray(queries) && int(queries.length, 1, 6) && queries.every(key),
    "请列出 1 到 6 个整数查询值。",
  );
  const min = Math.min(...flat, ...queries) - 1,
    max = Math.max(...flat, ...queries) + 1;
  const initial = source.initial ?? queries[0];
  const frame = ({query}) => locate(query);
  const keys = [...new Set([initial, ...queries, ...separators])].slice(0, 7);
  const steps = keys.map((query) => ({ label: "查询 " + query, set: { query } }));
  return plan(
    [control("query", "查找键", min, max, initial)],
    {
      route: quantity("根的第几支"),
      leaf: quantity("叶页编号"),
      hits: quantity("匹配条数"),
      pages: quantity("访问页数"),
    },
    steps,
    frame,
    { ...tree, queries },
  );
}

function merge(source) {
  check(fields(source, ["kind", "weights", "labels", "initial"]), "合并树只传叶子权重与名称。");
  const { weights } = source;
  check(
    Array.isArray(weights) &&
      int(weights.length, 2, 9) &&
      weights.every((v) => Number.isFinite(v) && v >= 1e-8 && v <= 1e6),
    "请输入 2 至 9 个正权重。",
  );
  const labels = source.labels ?? weights.map((_, i) => String.fromCharCode(65 + i));
  check(
    Array.isArray(labels) &&
      labels.length === weights.length &&
      labels.every(label) &&
      new Set(labels).size === labels.length,
    "每个权重都需要一个不重复的短名称。",
  );
  const leaves = weights.map((w, i) => ({ id: i, label: labels[i], w }));
  const forest = [...leaves],
    nodes = [...leaves],
    history = [];
  let cost = 0;
  while (forest.length) {
    forest.sort((a, b) => a.w - b.w || a.id - b.id);
    const [l, r] = forest;
    history.push({ forest: forest.map((n) => n.id), pending: r ? [l.id, r.id] : [], cost });
    if (!r) break;
    const parent = { id: nodes.length, w: l.w + r.w, children: [l, r] };
    cost += parent.w;
    nodes.push(parent);
    forest.splice(0, 2, parent);
  }
  const codes = [];
  function walk(node, word) {
    if (!node.children) {
      codes.push({ name: node.label, weight: node.w, code: word, depth: word.length });
      return;
    }
    node.children.forEach((child, i) => walk(child, word + i));
  }
  walk(forest[0], "");
  const max = weights.length - 1;
  const stops = [...new Set([0, 1, Math.ceil(max / 2), max])];
  const frame = ({ cursor }) => {
    const f = history[cursor];
    return {
      ...f,
      cursor,
      read: {
        trees: f.forest.length,
        cost: f.cost,
        combined: cursor ? nodes[weights.length + cursor - 1].w : 0,
      },
    };
  };
  return plan(
    [control("cursor", "已合并", 0, max, source.initial ?? 0, "次")],
    { trees: quantity("剩余子树"), combined: quantity("本次合并权重"), cost: quantity("累计代价") },
    stops.map((cursor) => ({ label: cursor ? "合并 " + cursor + " 次" : "初始叶子", set: { cursor } })),
    frame,
    { nodes, leaves, root: forest[0], codes, history, labels },
  );
}

function portion(source) {
  check(fields(source, ["kind", "groups", "initial", "unit"]), "分组比较只用两组原始计数、样本量及其单位。");
  const { groups, unit = "" } = source;
  check(
    Array.isArray(groups) &&
      groups.length === 2 &&
      groups.every(
        (g) =>
          fields(g, ["label", "count", "total"]) &&
          label(g.label) &&
          int(g.total, 1, 100000) &&
          int(g.count, 0, g.total),
      ),
    "每组需提供名称、总数和其中符合条件的数量，分母必须为正。",
  );
  check(groups[0].label !== groups[1].label && (unit === "" || label(unit)), "组名应不同，单位请简短。");
  const [a, b] = groups;
  const first = a.count / a.total;
  const changes = [
    ...new Set([b.count, Math.round(first * b.total), ...[a.count].filter((x) => x <= b.total)]),
  ];
  const frame = ({ count }) => {
    const current = count / b.total,
      delta = count * a.total - a.count * b.total;
    return {
      count,
      first,
      current,
      delta,
      read: {
        first: first * 100,
        current: current * 100,
        difference: count - a.count,
        points: (delta * 100) / (a.total * b.total),
      },
    };
  };
  return plan(
    [control("count", b.label + "的数量", 0, b.total, source.initial ?? b.count, unit)],
    {
      first: quantity(a.label + "占比", "%"),
      current: quantity(b.label + "占比", "%"),
      difference: quantity("数量差", unit),
      points: quantity("占比差", "百分点"),
    },
    changes.map((count) => ({
      label: count === b.count ? "原始样本" : count === a.count ? "相同数量" : "接近相同比例",
      set: { count },
    })),
    frame,
    { groups, unit },
  );
}

function dial(source) {
  check(
    fields(source, ["kind", "divisions", "advance", "start", "until", "initial", "unit"]),
    "等分转盘只需分度、起点、每步格数和总步数。",
  );
  const { divisions, advance = 1, start = 0, until, initial = 0, unit = "步" } = source;
  check(
    int(divisions, 2, 60) &&
      int(advance, -1000, 1000) &&
      advance !== 0 &&
      int(start, 0, divisions - 1) &&
      int(until, 1, 1000) &&
      label(unit),
    "请给 2 至 60 个等分、整数起点和步幅、1 至 1000 步。",
  );
  const angle = 360 / divisions;
  const frame = ({ cursor }) => {
    const shift = advance * cursor,
      rest = ((shift % divisions) + divisions) % divisions;
    return {
      cursor,
      shift,
      read: {
        total: shift * angle,
        phase: rest * angle,
        position: (start + rest) % divisions,
        rounds: Math.floor(Math.abs(shift) / divisions),
      },
    };
  };
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const period = divisions / gcd(divisions, Math.abs(advance));
  const stops = [...new Set([0, 1, Math.min(until, period), until])];
  return plan(
    [control("cursor", "推进", 0, until, initial, unit)],
    {
      total: quantity("累计转角", "°"),
      phase: quantity("相对初始方向", "°"),
      position: quantity("刻度位置"),
      rounds: quantity("完整圈数", "圈"),
    },
    stops.map((cursor) => ({ label: cursor ? cursor + unit : "起点", set: { cursor } })),
    frame,
    { angle, advance, period, start, divisions, unit },
  );
}

export function discreteModel(source) {
  if (memoryTypes.includes(source?.kind)) return memoryPlan(source, plan);
  const builders = {
    mixture: (s) => mixturePlan(s, plan),
    index,
    merge,
    portion,
    dial,
    switches: (s) => switchPlan(s, plan),
    draws: (s) => drawsPlan(s, plan),
    parts: (s) => partsPlan(s, plan),
    marks: (s) => marksPlan(s, plan),
  };
  check(
    typeof source?.kind === "string" && Object.hasOwn(builders, source.kind),
    "请选择支持的离散结构或数量关系。",
  );
  return builders[source.kind](source);
}

export function explainFrame(kind, model, f) {
  if (f.detail) return f.detail;
  if (kind === "index") {
    const { query, found, leaf, read } = f;
    const routed = (read.route === 1 ? "左" : read.route === model.pages.length ? "右" : "中") + "支";
    return (
      "查 " +
      neat(query) +
      " 走根的" +
      routed +
      "，到第 " +
      read.leaf +
      " 个叶页 [" +
      leaf.map(neat).join(", ") +
      "]。" +
      (model.separators.includes(query)
        ? "这是题给的分隔键，也是" + (model.right ? "右侧最小键" : "左侧最大键") + "，在叶页中必有此键。"
        : (found ? "页中有这个键。" : "页中没有这个键。") +
          (model.example ? "这次查找的命中情况只适用于示例页。" : ""))
    );
  }
  if (kind === "merge") {
    if (!f.pending.length)
      return "合并完成。每个叶子的权重乘以它的深度，再求和等于 " + neat(f.cost) + "，与累计代价相同。";
    const [a, b] = f.pending.map((i) => model.nodes[i].w);
    return (
      "下一步取权重最小的两棵子树，" +
      neat(a) +
      " + " +
      neat(b) +
      " = " +
      neat(a + b) +
      "。合并后把新节点放回队列。"
    );
  }
  if (kind === "portion") {
    const [a, b] = model.groups;
    const delta = (v, unit) =>
      v === 0 ? "不变" : (v > 0 ? "增加 " : "减少 ") + neat(Math.abs(v)) + " " + unit;
    return (
      "从" +
      a.label +
      "到" +
      b.label +
      "，数量" +
      delta(f.read.difference, model.unit) +
      "，占比" +
      delta(f.read.points, "个百分点") +
      "。结论限于这两组样本。"
    );
  }
  return (
    "每" +
    model.unit +
    "转 " +
    neat(model.advance * model.angle) +
    "°。" +
    f.cursor +
    " " +
    model.unit +
    "后累计 " +
    neat(f.read.total) +
    "°，相对起点的方位为 " +
    neat(f.read.phase) +
    "°。"
  );
}
