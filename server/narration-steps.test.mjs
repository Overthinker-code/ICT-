import test from "node:test";
import assert from "node:assert/strict";
import { checkNarration } from "./narration-check.mjs";
import { reconcileNarration } from "./narration-repair.mjs";
import { composeStage } from "./stage-tool.mjs";

const axis = { key: "k", label: "步骤", min: 0, max: 3, step: 1, value: 0, discrete: true, unit: "步" };
const first = { key: "a", label: "第一个数", min: 4, max: 9, step: 1, value: 6, discrete: true };
const final = { key: "out", label: "最终结果", unit: "", expr: "a+2" };
const count = { key: "n", label: "队列长度", unit: "个", expr: "k" };

function scene(readings, controls = [axis, first]) {
  const r = composeStage({
    title: "离散过程演示",
    controls,
    driver: "k",
    unit: "m",
    points: [{ id: "P", x: "k", y: "a" }],
    objects: [{ type: "point", at: "P" }],
    readings,
  });
  assert.ok(r.verified, r.summary);
  return r.verified;
}

const trace = String.raw`| 步号 | 当前输入 | 队列 |
|---:|---|---|
| 0 | 未读 | \([]\) |
| 1 | 第1个符号：\(7\) | \([7]\) |
| 2 | 第2个符号：\(3\) | \([7,3]\) |
| 3 | 第3个符号：\(1\) | \([7,3,1]\) |

原式最终值：\(\boxed{9}\)。`;

test("bind the first explicitly read number, not the default, to both row counts and the final scalar", () => {
  const v = scene([count, final]);
  const result = checkNarration(trace, v);
  assert.equal(result.checked, 5);
  assert.deepEqual(result.conflicts, []);
  const wrong = scene([
    { ...count, expr: "min(k,1)" },
    { ...final, expr: "a-2" },
  ]);
  const { conflicts } = checkNarration(trace, wrong);
  assert.deepEqual(
    conflicts.map((c) => [c.line, c.field, c.set.k, c.set.a, c.reported, c.expected]),
    [
      [7, "最终结果", 3, 7, 9, 5],
      [5, "队列长度", 3, 7, 3, 1],
      [4, "队列长度", 2, 7, 2, 1],
    ],
  );
  assert.ok(conflicts.every((c) => c.source === "离散回放"));
  const fractional = scene([{ ...final, expr: "a+2.5" }]);
  assert.equal(checkNarration(trace, fractional).conflicts[0].expected, 9.5);
  assert.equal(checkNarration(trace.replace("最终值：", "最终值约为"), fractional).checked, 0);
});

test("replay same-named numeric fields with explicit unit conversion and multiple controls", () => {
  const v = scene([{ key: "travel", label: "位移", expr: "k*a", unit: "cm" }]);
  const text = "步骤 | 第一个数 | 位移\n---|---|---\n0 | 7 | 0m\n1 | 6 | 60mm\n2 | 5 | 0.12m";
  const check = checkNarration(text, v);
  assert.equal(check.checked, 3);
  assert.equal(check.conflicts.length, 1);
  assert.equal(check.conflicts[0].expected, 0.1);
  assert.deepEqual(check.conflicts[0].set, { k: 2, a: 5 });
  assert.equal(checkNarration(text.replace("0.12m", "10cm"), v).feedback, "");
  assert.equal(checkNarration(text.replace("0.12m", "8-12cm"), v).checked, 2);
  assert.equal(checkNarration(text.replace("0.12m", "10s"), v).checked, 2);
});

test("stack cardinality does not presume a domain algorithm or item order", () => {
  const v = scene([{ ...count, label: "栈深", expr: "min(k,2)" }]);
  const result = checkNarration(trace.replaceAll("队列", "栈"), v);
  assert.equal(result.checked, 4);
  assert.deepEqual(
    result.conflicts.map((c) => [c.expected, c.reported]),
    [[2, 3]],
  );
  for (const [name, label] of [
    ["树", "树深度"],
    ["向量", "向量长度"],
  ]) {
    const unrelated = scene([{ ...count, label, expr: "min(k,2)" }]);
    assert.equal(checkNarration(trace.replaceAll("队列", name), unrelated).checked, 0);
  }
});

test("ambiguous text, missing inputs, off-grid rows and non-final positions never authorize a final claim", () => {
  const v = scene([final]);
  for (const text of [
    trace.replace("第1个符号：", ""),
    trace.replace("第1个符号：", "第2个符号："),
    trace.replace("第1个符号：", "第1个符号：约"),
    trace.replace("7", "12"),
    trace.replace("| 2 |", "| 2.5 |"),
    trace.replace("| 2 |", "| 1 |"),
    trace.replace("| 3 |", "| 4 |"),
    trace.replace("步号", "行号"),
    trace.replace("当前输入", "队列"),
    trace.replace("最终值", "最终值约"),
    trace.replace("最终值", "最终值？"),
    trace.replace("原式", "若改输入，"),
    trace.replace("原式", "\n改用其他条件。\n原式"),
    trace.replace(/\| 3 \|.*\n/, ""),
    "~~~\n" + trace + "\n~~~",
    "以下是假设的错误演算。\n\n" + trace,
  ])
    assert.equal(checkNarration(text, v).checked, 0, text);
  assert.equal(checkNarration(trace, { ...v, evidence: { unchecked: true } }).checked, 0);
  assert.equal(checkNarration(trace, null, { arithmeticOnly: true }).checked, 0);
  const ambiguous = scene([final, { ...final, key: "other", label: "最终值" }]);
  assert.equal(checkNarration(trace, ambiguous).checked, 0);
});

test("a table discrepancy is a warning, not permission to rewrite a correct derivation", async () => {
  const v = scene([{ ...final, expr: "a-2" }]);
  let calls = 0;
  const out = await reconcileNarration({
    text: trace,
    verified: v,
    question: "比较每步",
    makeTurn: () => {
      calls++;
    },
    signal: new AbortController().signal,
  });
  assert.equal(out.text, trace);
  assert.equal(out.stats.finish, "conflict");
  assert.match(out.notice, /最终结果/);
  assert.equal(calls, 0);
});

test("sparse, large and competing scopes stay unbound; never compare a selector as a reading", () => {
  const v = scene([final, { key: "seen", label: "步号", expr: "k+100" }]);
  assert.equal(checkNarration(trace, v).checked, 1);
  assert.equal(checkNarration(trace.replace("第1个符号：", "第1个符号：1 "), v).checked, 0);
  assert.equal(checkNarration(trace + " ".repeat(16000), v).checked, 0);
  const rows = "|步骤|第一个数|\n|---|---|\n|0|4|\n|1|4|\n|2|4|\n|3|5|\n最终结果=9。";
  assert.equal(checkNarration(rows, v).checked, 0);
  assert.equal(checkNarration(rows.replace("3|5", "3|4"), v).conflicts[0].expected, 6);
  assert.equal(
    checkNarration(rows.replace("3|5", "3|4").replace("最终结果=9", "最终结果=9至10"), v).checked,
    0,
  );
  assert.equal(checkNarration(rows.replace("3|5", "3|4").replace("第一个数", "其他量"), v).checked, 0);
});
