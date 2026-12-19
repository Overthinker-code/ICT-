import { sparseModel } from "../labs/trace-sparse-model.mjs";
import { fail, result } from "./experiment-rules.mjs";
const expect = (ok, message) => {
  if (!ok) fail("sparse", message);
};
const rules = ["严格有序的原始非零项", "有序并集前缀与指针位置", "映射求交及独立整数点积"];
const amount = (x) => Number(x) / 1e6;
const integer = (x) => BigInt(Math.round(x * 1000));
function equal(a, b) {
  return (
    a === b ||
    !!(
      a &&
      b &&
      typeof a === "object" &&
      typeof b === "object" &&
      Array.isArray(a) === Array.isArray(b) &&
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
    )
  );
}

// Independent of the moving-pointer loop. Each comparison consumes exactly
// one distinct coordinate in the ordered union, ending at the smaller of
// the two largest coordinates. Hash membership determines the intersection.
function certificate(s) {
  const { u, v } = s,
    dot = s.op === "dot";
  const left = new Map(u),
    right = new Map(v);
  expect(left.size === u.length && right.size === v.length, "同一向量的下标不可重复。");
  const limit = Math.min(u.at(-1)?.[0] ?? -1, v.at(-1)?.[0] ?? -1);
  const keys = [...new Set([...left.keys(), ...right.keys()])]
    .filter((k) => k <= limit)
    .sort((a, b) => a - b);
  const common = [...left.keys()].filter((k) => right.has(k));
  const product = (k) => integer(left.get(k) ?? 0) * integer(right.get(k) ?? 0);
  const total = (k) => common.filter((a) => a <= k).reduce((sum, j) => sum + product(j), 0n);
  const consumed = (list, k) => list.filter(([a]) => a <= k).length;
  const frames = [-1, ...keys].map((key, step) => {
    const i = consumed(u, key),
      j = consumed(v, key),
      done = step === keys.length;
    let event = null;
    if (step) {
      const p = i - Number(left.has(key)),
        q = j - Number(right.has(key));
      const move = common.includes(key) ? "both" : left.has(key) ? "u" : "v";
      event = { step, i: p, j: q, left: u[p], right: v[q], move };
      if (dot)
        Object.assign(event, {
          before: amount(total(key) - product(key)),
          product: amount(product(key)),
          sum: amount(total(key)),
        });
    }
    const read = { i, j, comparisons: step, matches: common.filter((k) => k <= key).length, done: +done };
    if (i < u.length) read.indexU = u[i][0];
    if (j < v.length) read.indexV = v[j][0];
    if (dot) read.dot = amount(total(key));
    return { cursor: step + 1, i, j, event, done, read };
  });
  const last = frames.at(-1);
  const final = {
    comparisons: keys.length,
    matches: common.length,
    indices: common,
    remaining: [u.length - last.i, v.length - last.j],
    ...(dot && { dot: amount(total(limit)) }),
  };
  return { frames, final };
}

export function sparseLandmarks(model) {
  if (model.total <= 5) return Array.from({ length: model.total }, (_, i) => i + 1);
  const points = new Set([1, model.total]);
  const add = (k) => {
    if (k && points.size < 5) points.add(k);
  };
  const match = model.events.find((e) => e.move === "both");
  if (match) {
    add(match.step);
    add(match.step + 1);
  }
  add(model.source.at);
  add(2);
  add(Math.ceil(model.total / 2));
  add(model.total - 1);
  return [...points].sort((a, b) => a - b);
}
function validate(input) {
  const model = sparseModel(input.source);
  const ref = certificate(model.source);
  expect(
    equal(model.controls, input.controls) && equal(sparseLandmarks(model), input.landmarks),
    "关键帧或回放范围与非零项不符。",
  );
  expect(
    model.total === ref.frames.length && equal(model.final, ref.final),
    "点积、交集、剩余项或比较次数不符。",
  );
  return { model, ref };
}
function compare(expected, frame, m) {
  expect(equal(expected, frame), "非零项、指针、移动方向或累计结果与独立复算不符。");
  expect(equal(expected.read, m), "请核对当前指针、比较次数和累计读数，读完一列后不再有当前下标。");
}
export function verifySparseFrame(input, state, frame, m = frame?.read) {
  const { model, ref } = validate(input);
  model.frame(state);
  compare(ref.frames[state.cursor - 1], frame, m);
}
export function checkSparseFrame(input, state, m) {
  const { model, ref } = validate(input);
  const frame = model.frame(state);
  compare(ref.frames[state.cursor - 1], frame, m);
  return result("稀疏双指针 · 当前步骤", ...rules);
}
export function auditSparse(input, defaults) {
  const report = {
    version: "sparse-1",
    scope: "稀疏双指针",
    ok: false,
    checked: false,
    issues: [],
    rules: [],
  };
  try {
    const { model, ref } = validate(input);
    expect(equal(defaults, { cursor: model.controls[0].value }), "初始回放位置不符。");
    for (const f of ref.frames) {
      const actual = model.frame({ cursor: f.cursor });
      compare(f, actual, actual.read);
    }
    return { ...report, checked: true, ok: true, rules, samples: model.total };
  } catch (e) {
    return { ...report, issues: [{ code: e.rule ?? "sparse", message: e.message }] };
  }
}
