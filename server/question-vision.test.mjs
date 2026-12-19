import assert from "node:assert/strict";
import test from "node:test";
import {
  diagramSource,
  parseTranscription,
  transcribeDiagram,
  singleSheetQuestion,
} from "./question-vision.mjs";
const original = {
  id: "i",
  page: 1,
  key: "S1",
  name: "q.jpg",
  visual: true,
  imageIndex: 1,
  originalIncluded: true,
};
const data = {
  question: " 图示的两个相邻区域。",
  observations: ["横轴单位为秒", "D为空心点"],
  uncertain: [],
};
const text = JSON.stringify(data);
test("sheet reading carries only the problem and observed facts into the reasoning turn", async () => {
  const images = ["data:image/jpeg;base64,test"];
  const usage = { prompt_tokens: 1300, completion_tokens: 208 };
  const result = await transcribeDiagram(
    (ctx) => {
      assert.deepEqual(ctx.images, images);
      assert.deepEqual(ctx.memory, []);
      assert.deepEqual(ctx.history, []);
      assert.deepEqual(ctx.tools, []);
      assert.equal(ctx.sessionId, "x-source");
      return async () => ({ text: "\x60\x60\x60json\n" + text + "\n\x60\x60\x60", usage });
    },
    { sessionId: "x", images },
  );
  assert.equal(result.timing.outcome, "read");
  assert.equal(result.usage, usage);
  const ref = diagramSource(original, result.reading);
  assert.equal(ref.key, "S1");
  assert.equal(ref.excerpt, data.question.trim());
  assert.equal(ref.imageIndex, undefined);
  assert.deepEqual(ref.observations, data.observations);
  assert.equal(original.visual, true);
});
test("ambiguous/partial images keep the original and never promote a guess", async () => {
  for (const obj of [
    null,
    {},
    [],
    { ...data, question: " " },
    { ...data, observations: [] },
    { ...data, uncertain: null },
    { ...data, observations: ["x".repeat(321)] },
    { ...data, observations: [123] },
    { ...data, observations: ["A", false] },
  ])
    assert.equal(parseTranscription(JSON.stringify(obj)), null);
  assert.equal(parseTranscription("bad " + text), null);
  assert.equal(diagramSource(original, { ...data, uncertain: ["横轴单位"] }), null);
  for (const finish of ["length", "error"]) {
    const reading = await transcribeDiagram(
      () => async () => {
        if (finish === "error") throw Error();
        return { text, finish };
      },
      { sessionId: "t", images: [] },
    );
    assert.equal(diagramSource(original, reading.reading), null);
  }
});
test("cancellations remain cancellations", async () => {
  const a = new AbortController();
  a.abort();
  await assert.rejects(
    transcribeDiagram(() => async () => ({ text }), { sessionId: "t", images: [], signal: a.signal }),
    { name: "AbortError" },
  );
});
test("a description, OCR request or literal visual inspection stays multimodal", () => {
  for (const q of [
    "帮我检查这题的字迹",
    "只看原图解题",
    "请逐字提取这道题的文字",
    "介绍一下这只鸟",
    "这张图是什么",
  ])
    assert.equal(singleSheetQuestion(q), false, q);
  for (const q of ["这道数学怎么做", "解答这张图里所有小问", "Solve the item in this diagram."])
    assert.equal(singleSheetQuestion(q), true, q);
});
