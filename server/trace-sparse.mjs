import { sparseModel, sparseDetail, signedFactor } from "../labs/trace-sparse-model.mjs";
import { sparseLandmarks } from "./trace-sparse-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";
export const sparseGuide =
  "稀疏向量点积或非零下标交集用 trace:{kind:'sparse',u:[[下标,非零值],…],v:同格式,op?:'dot'或'intersection',labels?:[两个向量名],base?:0或1,size?:维度}。每侧按原顺序至多32项，可空，值允许负数、最多三位小数。只传原始非零项。";
const requireFact = (ok, why) => {
  if (!ok) throw new RangeError(why);
};
const sparseCue = /稀疏|非零项|有序下标|双指针|sparse|non.zero/i;
const dotCue = /点积|内积|数量积|dot product|inner product/i;
const crossCue = /交集|公共下标|共有下标|intersection/i;

// Use only fully stated groups of coordinate-value pairs. An unlabeled
// list of numbers or a sequence of cumulative values cannot define a vector.
function vectors(q) {
  const num = "[-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
  const pair = "[\\[(]\\s*(-?\\d+)\\s*[,，]\\s*(" + num + ")\\s*[\\])]";
  const groups = [];
  const declaration = /([A-Za-z][A-Za-z0-9_.-]{0,9})\s*(?:的非零项)?\s*(?:为|是|=|:)\s*/gu;
  for (const m of q.matchAll(declaration)) {
    const tail = q.slice(m.index + m[0].length);
    const start = tail.match(/^\s*[\[{]\s*(?=\[|\()/u);
    const text = tail.slice(start?.[0].length ?? 0);
    const list = [];
    let offset = 0;
    const take = new RegExp(pair, "yu");
    while (offset < text.length && list.length <= 32) {
      take.lastIndex = offset;
      const next = take.exec(text);
      if (!next) break;
      list.push([Number(next[1]), Number(next[2])]);
      const rest = text.slice(take.lastIndex);
      const join = rest.match(/^\s*(?:[,、;]|和|及)?\s*/u);
      offset = take.lastIndex + join[0].length;
    }
    if (list.length || /^\[\s*\]/.test(text)) groups.push({ label: m[1], list });
  }
  return groups.length === 2 ? groups : null;
}
export function resolveSparse(raw, question = "") {
  const q = String(question ?? "")
    .normalize("NFKC")
    .replace(/−/g, "-")
    .replace(/[$\x60]/g, "");
  if (
    raw?.kind !== "sparse" &&
    !(raw?.kind === "series" && sparseCue.test(q) && (dotCue.test(q) || crossCue.test(q)))
  )
    return null;
  const pairs = vectors(q);
  const op = dotCue.test(q) === crossCue.test(q) ? undefined : dotCue.test(q) ? "dot" : "intersection";
  const base = q.match(/(?:下标|索引)(?:从|起点为)\s*([01])\s*(?:开始|起|计)/u);
  const size = q.match(
    /(?:维度|向量长度)\s*(?:为|是|=|:)?\s*(\d+)(?![\d.^])|(?:^|[^\d.^])(\d+)\s*维(?:的|向量|稀疏)/u,
  );
  const facts = {};
  if (op) facts.op = op;
  if (base) facts.base = Number(base[1]);
  if (size) facts.size = Number(size[1] ?? size[2]);
  if (pairs) facts.labels = pairs.map((g) => g.label);
  if (raw.kind === "series") {
    requireFact(pairs && op, "请给两组原始非零项，使用 trace.kind=sparse，不能直接回放估算的累计数列。");
    raw = { kind: "sparse", u: pairs[0].list, v: pairs[1].list };
  }
  const source = sparseModel({ ...facts, ...raw }).source;
  for (const key of ["op", "base", "size"])
    if (facts[key] !== undefined)
      requireFact(source[key] === facts[key], "请核对原题的 " + key + "，应为 " + facts[key] + "。");
  if (pairs) {
    for (const [j, key] of ["u", "v"].entries()) {
      const given = pairs[j],
        list = source[key];
      requireFact(
        given.label === source.labels[j] &&
          list.length === given.list.length &&
          given.list.every(([k, x], i) => k === list[i][0] && x === list[i][1]),
        "请保留 " + given.label + " 的全部非零项，核对原下标、符号、数值与顺序。",
      );
    }
  }
  return source;
}
export function updateSparse(prior, patch, question = "") {
  requireFact(
    patch &&
      typeof patch === "object" &&
      !Array.isArray(patch) &&
      (!Object.hasOwn(patch, "kind") || patch.kind === "sparse") &&
      Object.keys(patch).some((k) => k !== "kind"),
    "修改双指针实验只需变更原始向量、操作或回放位置。",
  );
  const source = { ...prior.input.source, ...patch };
  if (!Object.hasOwn(patch, "at")) delete source.at;
  return resolveSparse(source, question);
}

function summary(model) {
  const { source, events, final } = model;
  const matches = final.indices.length
    ? "相同下标为 " + final.indices.join("、") + "。"
    : "两个非零下标集合没有交集。";
  let text = "比较下标 " + final.comparisons + " 次。" + matches;
  if (source.op === "dot") {
    const products = events.filter((e) => e.move === "both").map((e) => signedFactor(e.product));
    const terms = products.length > 1 && products.length <= 8 ? products.join(" + ") + " = " : "";
    text += "点积为 " + terms + final.dot + "。";
  }
  return text;
}

export function composeSparse(title, source, question = "") {
  const model = sparseModel(source);
  const { controls, quantities, events, final, total } = model;
  const defaults = { cursor: controls[0].value },
    landmarks = sparseLandmarks(model);
  const initial = model.frame(defaults);
  const steps = landmarks.map((cursor, i) => {
    const f = model.frame({ cursor });
    return [
      "stop" + i,
      f.done ? "结束" : f.event ? "比较 " + f.event.step : "初始指针",
      sparseDetail(source, f),
    ];
  });
  const lab = {
    kind: "traceScene",
    title,
    input: { source, controls, landmarks },
    defaults,
    quantities,
    steps,
    opening: sparseDetail(source, initial),
  };
  const result = buildConceptArtifact(lab);
  const evidence = {
    source,
    initial,
    observations: events,
    final,
    answer: summary(model),
    law:
      "i、j 是非零项表从 0 开始的存储偏移。只比较两项的原向量下标，不比较数值大小。较小下标的指针前进，相同下标则匹配后同时前进。任何一列读完即停。原向量无需展开。" +
      (source.op === "dot" ? "只有下标相同才把对应数值相乘后累加。" : "交集只包含共同的非零下标。"),
  };
  result.lessonTargets = steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  result.displaySummary =
    source.u.length + " + " + source.v.length + " 个非零项 · 比较 " + (total - 1) + " 次";
  result.verified = {
    type: lab.kind,
    evidence,
    stage: { source, landmarks },
    verification: result.verification,
    controls,
    solvedByConstraint: !/证明|复杂度|prove|derive in detail/i.test(question),
    values: Object.fromEntries(
      Object.entries(initial.read).map(([k, value]) => [k, { ...quantities[k], value }]),
    ),
  };
  return result;
}
