import test from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { reconcileNarration } from "./narration-repair.mjs";

const verified = composeStage({
  title: "测试读数",
  unit: "cm",
  driver: "l",
  controls: [{ key: "l", label: "边长", unit: "cm", min: 1, max: 10, value: 4 }],
  points: [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: "l", y: 0 },
    { id: "C", x: 0, y: 4 },
  ],
  objects: [
    { type: "area", points: ["A", "B", "C"] },
    { type: "line", from: "B", to: "C" },
  ],
  readings: [{ label: "面积", key: "S", unit: "cm²", expr: "2*l" }],
}).verified;
const sentence = "当边长=6cm时，面积=15cm²。";
const clean = "当边长=6cm时，面积=12cm²。";
const text = "依次连接三个顶点。\n" + sentence + "\n改变横向底边，另一条直角边不动。";
const options = { text, verified, question: "观察面积。", signal: new AbortController().signal };
const reply = (line, answer) => (ctx) => async () => {
  assert.deepEqual(ctx.tools, []);
  const data = JSON.parse(ctx.query);
  assert.equal(data.claims.length, 1);
  assert.equal(data.claims[0].text, sentence);
  return { text: JSON.stringify({ edits: [{ line, text: answer }] }), usage: { completion_tokens: 15 } };
};

test("a narration correction is local, non-recursive and replayed at the same setting", async () => {
  const res = await reconcileNarration({ ...options, makeTurn: reply(1, clean) });
  assert.equal(res.text, text.replace(sentence, clean));
  assert.equal(res.stats.finish, "corrected");
  assert.equal(res.stats.remaining, 0);
  assert.equal(res.usage.completion_tokens, 15);
});
test("a deletion, a different state, a different calculation or an edit to correct prose cannot pass", async () => {
  for (const [i, v] of [
    [0, clean],
    [1, ""],
    [1, "再看图。"],
    [1, "2+3=5。"],
    [1, "当边长=5cm时，面积=10cm²。"],
    [1, clean + "[link](https://example.org)"],
    [1, sentence],
  ]) {
    const res = await reconcileNarration({ ...options, makeTurn: reply(i, v) });
    assert.equal(res.stats.finish, "conflict", v);
    assert.equal(res.text, text);
    assert.ok(res.notice);
  }
});
test("a clean or unbound assertion triggers no inference, a transport error preserves the draft", async () => {
  let count = 0;
  const makeTurn = () => {
    count++;
    throw Error("connection");
  };
  for (const prose of [clean, "观察底边。"]) await reconcileNarration({ ...options, text: prose, makeTurn });
  assert.equal(count, 0);
  assert.equal((await reconcileNarration({ ...options, makeTurn })).text, text);
  assert.equal(count, 1);
  await assert.rejects(reconcileNarration({ ...options, makeTurn, signal: AbortSignal.abort() }), {
    name: "AbortError",
  });
});

test("a rejected graph supplies no evidence to the independent arithmetic-only fallback", async () => {
  const judgement = await reconcileNarration({
    ...options,
    verified: undefined,
    arithmeticOnly: true,
    text: "曲线暂时不可用。\n18/10=2.4。",
    makeTurn: (ctx) => async () => {
      assert.deepEqual(ctx.tools, []);
      return { text: JSON.stringify({ edits: [{ line: 1, text: "18/10=1.8。" }] }) };
    },
  });
  assert.equal(judgement.stats.finish, "corrected");
  assert.equal(judgement.text, "曲线暂时不可用。\n18/10=1.8。");
});

test("a correction preserves the original canvas cue exactly once", async () => {
  const prefix = "[看图](#canvas-proof-v1) ";
  const res = await reconcileNarration({ ...options, text: prefix + sentence, makeTurn: reply(0, clean) });
  assert.equal(res.text, prefix + clean);
});

test("do not rewrite an explicit disagreement to fit a questionable graph", async () => {
  const disagree = sentence + "这张画布与原题不一致。";
  const a = await reconcileNarration({ ...options, text: disagree, makeTurn: () => assert.fail() });
  assert.equal(a.stats.finish, "disputed");
  assert.equal(a.text, disagree);
  const b = await reconcileNarration({ ...options, text: clean + "如果画布与原题不一致，请核对数据。" });
  assert.equal(b.stats.finish, "consistent");
});

test("a genuine disagreement blocks edits, not normal comparison or a negated discrepancy", async () => {
  for (const msg of ["画布与题设没有矛盾。", "图中两组数据存在差异。", "画布与原题不存在任何差异。"]) {
    const a = await reconcileNarration({ ...options, text: clean + msg });
    assert.equal(a.stats.finish, "consistent", msg);
  }
  const b = await reconcileNarration({
    ...options,
    text: sentence + "图上给出的值不正确。",
    makeTurn: () => assert.fail(),
  });
  assert.equal(b.stats.finish, "disputed");
});
test("never leave stale conclusions after an arithmetic edit, but unrelated questions can be separate", async () => {
  const base = {
    ...options,
    verified: undefined,
    arithmeticOnly: true,
    makeTurn: () => async () => ({ text: JSON.stringify({ edits: [{ line: 0, text: "18/10=1.8。" }] }) }),
  };
  for (const tail of ["所以答案是 2.4。", "因此所求为2.40。"]) {
    const a = await reconcileNarration({ ...base, text: "18/10=2.4。\n" + tail });
    assert.equal(a.stats.finish, "conflict");
  }
  const b = await reconcileNarration({ ...base, text: "18/10=2.4。\n另一个问题的最大值需要另外计算。" });
  assert.equal(b.stats.finish, "corrected");
});

test("do not change a possibly correct result just to match a mistaken projection or angle", async () => {
  for (const prose of ["y=10*sin30°=8.66m", "sinα=0.5，α=60°"]) {
    let attempts = 0;
    const res = await reconcileNarration({
      ...options,
      arithmeticOnly: true,
      text: prose,
      makeTurn: () => {
        attempts++;
        throw Error("must not infer");
      },
    });
    assert.equal(attempts, 0);
    assert.equal(res.text, prose);
    assert.equal(res.stats.finish, "conflict");
    assert.match(res.notice, /核对代入/);
  }
});
