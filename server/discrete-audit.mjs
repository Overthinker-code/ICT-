import { checkSwitches } from "./switch-audit.mjs";
import { checkMixtureFrame, mixtureLedger } from "./mixture-audit.mjs";
import { verifyDraws } from "./draws-audit.mjs";
import { auditMemory } from "./memory-audit.mjs";
import { auditQuantity } from "./quantity-audit.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { same, fail, result } from "./experiment-rules.mjs";

const rules = {
  mixture: ["逐轮余量和容量上限", "按抽出前浓度扣减溶质", "补液与溶质守恒", "相同总量一次抽补对照"],
  switches: ["采样边界与方向", "保持区状态", "接通与断开次数"],
  draws: ["互斥分支求和", "组合计数独立核对", "全概率与条件概率"],
  deque: ["读写下标", "逻辑顺序与物理槽位", "空满与拒绝操作"],
  forest: ["集合成员关系", "父指针与压缩路径", "逐次合并深度"],
  heap: ["顺序表复核根节点", "父子交换", "操作结束时堆序"],
  parts: ["用量守恒", "分取基准与原量占比", "各分段端点与累计量"],
  marks: ["合并等值数", "相邻点间距", "同轴等比例"],
  index: ["叶键严格递增", "分隔键与叶页边界", "逐页路径与有序表独立比对"],
  merge: ["有序双队列复算合并", "前缀无冲突", "带权路径与合并代价"],
  portion: ["分母有效", "样本数与标准化比率", "数量差与百分点分别核对"],
  dial: ["整数分度", "累计角与单位圆投影", "整周与余角"],
};
// The renderer descends the tree. The oracle flattens its leaves and
// looks for a boundary in the sorted records, including missing keys.
function checkIndex(model, { query, cursor, lower, upper }, m, {range, bounds = "[]", adjustable}) {
  if (adjustable) range = [lower,upper];
  if (range) query = range[0];
  const leaves = model.pages.flat();
  const select = (pages) =>
    model.right
      ? Math.max(
          0,
          pages.findLastIndex((g) => g.flat()[0] <= query),
        )
      : Math.min(pages.length - 1, pages.filter((g) => g.flat().at(-1) < query).length);
  same("根分支", m.route, select(model.pages) + 1);
  if (range) {
    const [lo, hi] = range;
    const start = select(leaves);

    const last = leaves.findIndex((leaf,i) => i >= start && leaf.at(-1) >= hi);
    const end = last === -1 ? leaves.length - 1 : last;
    if (adjustable) cursor = end - start + 2;
    else same("扫描终点", model.controls[0].max, end - start + 2);
    const current = start + cursor - 2;
    same("访问页数", m.pages, cursor + 1);
    same("当前叶页", m.leaf, cursor < 2 ? 0 : current + 1);
    // Independent prefix filter over unique integer keys, no cursor transitions.
    const minKey = lo + Number(bounds[0] === "(");
    const maxKey = hi - Number(bounds[1] === ")");
    const prefix = cursor < 2 ? [] : leaves.slice(0,current+1).flat();
    const expected = prefix.filter(k => minKey <= k && k <= maxKey);
    same("范围命中", m.hits, expected.length);
    const actual = model.frame(adjustable ? {lower,upper} : {cursor}).results;
    same("结果个数", actual.length, expected.length);
    expected.forEach((v,i) => same("匹配值", actual[i], v));
    return;
  }
  same("叶位置", m.leaf, select(leaves) + 1);
  same("落叶", m.hits, Number(leaves.flat().includes(query)));
  same("访问页数", m.pages, 3);
}
// Sorted leaf and aggregate queues are independently monotone. A queue
// carries weights only and cannot see the visual tree's adjacency list.
function checkMerge(model, source, { cursor }, m) {
  const leaves = [...source.weights].sort((x, y) => x - y),
    parents = [];
  const min = () =>
    leaves.length && (!parents.length || leaves[0] <= parents[0]) ? leaves.shift() : parents.shift();
  let total = 0,
    last = 0;
  for (let i = 0; i < cursor; i++) {
    last = min() + min();
    parents.push(last);
    total += last;
  }
  same("子树数", m.trees, parents.length + leaves.length);
  same("最后一对", m.combined, last);
  same("累计合并", m.cost, total);
  const { forest, pending } = model.history[cursor];
  const weights = forest.map((i) => model.nodes[i].w);
  const expected = [...leaves, ...parents].sort((a, b) => a - b);
  same("队列长度", weights.length, expected.length);
  expected.forEach((v, i) => same("待选权重", weights[i], v));
  if (expected.length > 1) {
    same("下一对", pending.length, 2);
    pending.forEach((id, i) => same("最小权重", model.nodes[id].w, expected[i]));
    return;
  }
  let cost = 0;
  const { codes, labels } = model;
  same("叶数", codes.length, source.weights.length);
  if (new Set(codes.map((c) => c.name)).size !== labels.length) fail("labels", "存在重复的叶标签。");
  for (const row of codes) {
    if (!/^[01]+$/.test(row.code) || codes.some((c) => row !== c && c.code.startsWith(row.code)))
      fail("prefix", "存在冲突前缀。");
    same("叶权", row.weight, source.weights[labels.indexOf(row.name)]);
    same("码长", row.depth, row.code.length);
    cost += row.code.length * row.weight;
  }
  same("带权路径长度", cost, total);
}
function check(model, source, p, m, ledger) {
  const { key, min, max } = model.controls[0];
  if (!Number.isSafeInteger(p[key]) || p[key] < min || p[key] > max) fail("bounds", "位置超出范围。");
  if (!m || Object.keys(m).some((k) => !Object.hasOwn(model.quantities, k)))
    fail("metric", "出现未定义的读数。");
  switch (source.kind) {
    case "mixture":
      checkMixtureFrame(model, source, p, m, ledger);
      break;
    case "switches":
      checkSwitches(source, p, m);
      break;
    case "draws":
      verifyDraws(source, p, m, model);
      break;
    case "deque":
    case "forest":
    case "heap":
      auditMemory(source, p, m, model);
      break;
    case "parts":
    case "marks":
      auditQuantity(source, p, m, model);
      break;
    case "index":
      checkIndex(model, p, m, source);
      break;
    case "merge":
      checkMerge(model, source, p, m);
      break;
    case "portion": {
      const [a, b] = model.groups;
      same("基准数量", m.first * a.total, 100 * a.count);
      same("对照数量", m.current * b.total, 100 * p.count);
      same("样本差", m.difference + a.count, p.count);
      same("百分点", m.points, m.current - m.first);
      break;
    }
    case "dial": {
      const { advance, divisions, start } = model;
      const amount = p.cursor * advance;
      const rest = amount - divisions * Math.floor(amount / divisions);
      same("总角度", m.total * divisions, amount * 360);
      same("整周", m.rounds, Math.trunc(Math.abs(m.total) / 360 + 1e-9));
      same("方位", m.position, (start + rest) % divisions);
      same("相对起点", m.phase * divisions, rest * 360);
      const alpha = (amount / divisions) * 2 * Math.PI,
        beta = (m.phase / 180) * Math.PI;
      same("单位圆横坐标", Math.cos(beta), Math.cos(alpha), 1);
      same("单位圆纵坐标", Math.sin(beta), Math.sin(alpha), 1);
      break;
    }
  }
  return result("离散过程 · 当前状态", ...rules[source.kind]);
}
export function checkDiscreteFrame(input, p, m) {
  return check(discreteModel(input.source), input.source, p, m);
}
function samplePoints(model) {
  const { key, min, max, value } = model.controls[0];
  if(model.scan?.adjustable){
    const samples = model.steps.map(s=>s.set);
    for(const n of model.pages.flat(2)){
      for(const k of [n-1,n,n+1]){
        if(k>=min && k<=max)samples.push({lower:min,upper:k},{lower:k,upper:max},{lower:k,upper:k});
      }
    }
    return samples;
  }
  const samples = new Set([min, max, value, ...model.steps.map((s) => s.set[key])]);
  if (model.pages && key === "query") {
    for (const n of model.pages.flat(2)) {
      samples
        .add(n - 1)
        .add(n)
        .add(n + 1);
    }
  }
  const n = Math.min(128, max - min);
  for (let i = 1; i < n; i++) samples.add(min + Math.round((i * (max - min)) / n));
  return Array.from(samples, (x) => ({ [key]: x }));
}
export function auditDiscrete(input, defaults, quantities) {
  const report = {
    version: "discrete-1",
    scope: "离散过程",
    rules: [],
    ok: false,
    checked: false,
    issues: [],
  };
  try {
    const model = discreteModel(input.source);
    if (input.source.kind === "mixture") {
      if (Object.keys(defaults).length !== 1 || !Object.hasOwn(defaults, "cursor"))
        fail("mixture", "初始状态只能给出已完成轮次。");
      // Archived records can omit display metadata. Explicit labels and
      // units, when present, must still agree with the recomputed basis.
      if (quantities !== undefined && (!quantities || typeof quantities !== "object" ||
          Array.isArray(quantities) || Object.entries(quantities).some(([key, field]) =>
            !Object.hasOwn(model.quantities, key) || !field || typeof field !== "object" || Array.isArray(field) ||
            Object.entries(field).some(([k, v]) =>
              !["label", "unit"].includes(k) || (v !== "" && v !== model.quantities[key][k])))))
        fail("mixture-basis", "溶液读数的量纲或标签与原始条件不一致。");
    }
    const { key, value } = model.controls[0];
    if (JSON.stringify(input.controls) !== JSON.stringify(model.controls))
      fail("controls", "控件与题设不一致。");
    if (JSON.stringify(input.landmarks) !== JSON.stringify(model.steps.map((s) => s.set)))
      fail("steps", "发现无效的教学步骤。");
    same("初始位置", defaults[key], value);
    if(model.scan?.adjustable)same("初始上界",defaults.upper,model.defaults.upper);
    const ledger = input.source.kind === "mixture" ? mixtureLedger(input.source) : undefined;
    const samples = ledger ? ledger.map((_, cursor) => ({ cursor })) : samplePoints(model);
    for (const p of samples) check(model, input.source, p, model.frame(p).read, ledger);
    return { ...report, ok: true, checked: true, rules: input.source.kind === "index" && model.scan ? [...rules.index,"独立复算前缀匹配与停止页"] : rules[input.source.kind], samples: samples.length };
  } catch (error) {
    return { ...report, issues: [{ code: error.rule ?? "discrete", message: error.message }] };
  }
}
