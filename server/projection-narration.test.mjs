import test from "node:test";
import assert from "node:assert/strict";
import { maasTurn } from "./model.mjs";
import { composeStage } from "./stage-tool.mjs";
import { falseEquality } from "./calculus-arithmetic.mjs";
import { projectionProof, checkedProjectionText } from "./projection-narration.mjs";

function solve(projections) {
  const a = composeStage({ title: "核对堆高", projections });
  assert.ok(!a.error, a.summary);
  return [{ tool: "compose_scene", has_view: true, summary: a.summary, verified: a.verified }];
}
const views = solve({
  front: [3, 2, 2],
  right: [3, 2],
  top: [
    [1, 1, 1],
    [1, 0, 1],
  ],
});
const invalid = "最少块数\n\n$$3+1+1+1+2=9.$$\n\n最多块数\n\n$$1+0+2+3+2+2=11.$$";

test("极值式中一项错了不能改总数，按行列极值重建两份高度表及全部解", () => {
  const checked = checkedProjectionText(invalid, projectionProof(views));
  assert.match(checked, /6\+3=9/);
  assert.match(checked, /7\+4=11/);
  assert.match(checked, /5 种搭法/);
  assert.equal(checked.match(/^- 10 块/gm).length, 3);
  assert.equal(falseEquality(checked), false);
});
test("支持两向约束、仅有一排、唯一解及无法完整列举的高度表", () => {
  for (const p of [
    { front: [4, 1], right: [4] },
    { front: [2, 1], right: [2, 2] },
    {
      front: [2, 1],
      right: [2, 2],
      top: [
        [1, 1],
        [1, 1],
      ],
    },
    { front: [3, 3, 3], right: [3, 3, 3] },
  ]) {
    const proof = projectionProof(solve(p));
    assert.ok(proof);
    const out = checkedProjectionText(invalid, proof);
    assert.match(out, new RegExp("下限是 " + proof.minimum));
    assert.equal(falseEquality(out), false);
    if (!proof.all) assert.doesNotMatch(out, /逐一核对所有/);
  }
});
test("保留本来正确的讲解、反例、引用的错误尝试及无证据的多图场景", () => {
  for (const text of [
    "每排相加 $6+3=9$。",
    "若 $3+1=2$ 会产生矛盾。",
    "你算的 $4+1=6$ 不成立。",
    "> $4+1=6$",
    "$x+3=9$",
    "$1/3\\approx0.333$",
  ])
    assert.equal(checkedProjectionText(text, projectionProof(views)), text);
  for (const input of [[], [...views, ...views], [{}]]) assert.equal(projectionProof(input), undefined);
  const fake = structuredClone(views);
  fake[0].verified.evidence.projections.witnesses[0].heights[0].reverse();
  assert.equal(projectionProof(fake), undefined);
});
test("实际回复流中错误等式不会先闪现或二次请求，重算后显示值与保存值一致", async () => {
  const events = [];
  let n = 0;
  const create = maasTurn(
    { query: "给出搭法", history: [], memory: [], tools: [], effort: "none", emit: (e) => events.push(e) },
    async () => {
      n++;
      const body = [{ content: invalid.slice(0, 17) }, { content: invalid.slice(17) }, {}]
        .map(
          (delta, i) =>
            "data: " +
            JSON.stringify({ choices: [{ delta, finish_reason: i === 2 ? "stop" : null }] }) +
            "\n\n",
        )
        .join("");
      return new Response(body + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    },
  );
  const r = await create(views, { canvasAnswer: true, final: true, opening: "按所给视图搭积木。" });
  assert.match(r.text, /6\+3=9/);
  assert.equal(n, 1);
  assert.equal(
    events
      .filter((e) => e.type === "text")
      .map((e) => e.text)
      .join(""),
    r.text,
  );
});
