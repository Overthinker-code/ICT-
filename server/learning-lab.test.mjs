import test from "node:test";
import assert from "node:assert/strict";
import { exercisePlan, progress, checkPart, finishParts } from "./steps.mjs";
import { chooseMethod, practiceHint } from "./methods.mjs";
const plan = exercisePlan({
  prompt: "静止弹簧伸长与弹性势能",
  steps: [
    {
      id: "dx",
      prompt: "求静止弹簧在外力作用下的平衡伸长，单位 m",
      answer: "0.05 m",
      method: "balance",
    },
    {
      id: "energy",
      prompt: "求弹性势能，单位 J",
      answer: "0.5 J",
      method: "energy",
      carry: {
        from: "dx",
        operation: "square",
        factor: 200,
        inputUnit: "m",
        outputUnit: "J",
        nonnegative: true,
      },
    },
  ],
});
function submit(log, id, answer) {
  const grade = checkPart(plan, log, id, answer, log.length);
  log.push({
    part: id,
    revision: log.length + 1,
    answer,
    status: grade.status,
    reason: grade.reason,
    parent_revision: grade.parent,
  });
}
test("同词不同解法，模型的错误提示方向不会盖过明确题意", () => {
  for (const [q, bad, expected] of [
    [
      "一轻弹簧受外力 20 N，保持静止。求相对自然长度的伸长。",
      "energy",
      "balance",
    ],
    [
      "小木块从斜面滑下压缩弹簧，求第一次停下时的最大压缩量。",
      "balance",
      "energy",
    ],
    ["已知二次函数的一个零点。求顶点的横坐标。", "roots", "vertex"],
    ["已知二次函数顶点在 x 轴下方，判断不同实根的个数。", "vertex", "roots"],
  ])
    assert.equal(chooseMethod(q, bad), expected);
  assert.notEqual(
    practiceHint("求顶点", "1", "vertex"),
    practiceHint("求顶点", 2, "vertex"),
  );
  assert.ok(
    practiceHint("弹簧保持静止，求平衡伸长", 1).includes("平衡") ||
      practiceHint("弹簧保持静止，求平衡伸长", 1).includes("静止"),
  );
});
test("带单位的后继步骤可独立给分，前值变化强制复核并保留历史", () => {
  const log = [];
  assert.throws(() => submit(log, "energy", "2 J"), /前一步/);
  submit(log, "dx", "10 cm");
  submit(log, "energy", "2 J");
  assert.deepEqual(
    progress(plan, log).parts.map((p) => p.status),
    ["wrong", "carried"],
  );
  assert.equal(
    finishParts(progress(plan, log), 2).reason,
    "步骤核对 1 / 2 项成立",
  );
  assert.ok(!JSON.stringify(progress(plan, log)).includes("0.05 m"));
  submit(log, "dx", "5 cm");
  assert.equal(progress(plan, log).parts[1].status, "stale");
  assert.throws(() => finishParts(progress(plan, log), 3), /核对/);
  assert.throws(() => checkPart(plan, log, "energy", "0.5 J", 2), /另一处/);
  submit(log, "energy", "2 J");
  assert.equal(log.at(-1).status, "wrong");
  submit(log, "energy", "0.5 J");
  assert.equal(finishParts(progress(plan, log), 5).correct, true);
  assert.equal(progress(plan, log, true).parts[1].history.length, 3);
});
test("错误量纲、非法数域或无法用标准答案复算的规则不得给沿用分", () => {
  for (const ans of ["10 kg", "-0.10 m"]) {
    const log = [];
    submit(log, "dx", ans);
    submit(log, "energy", "2 J");
    assert.equal(log.at(-1).status, "wrong");
  }
  const spec = {
    prompt: "两问",
    steps: [
      { id: "x", prompt: "前值", answer: 2 },
      {
        id: "y",
        prompt: "后值",
        answer: 3,
        carry: {
          from: "x",
          operation: "scale",
          factor: 10,
          inputUnit: "",
          outputUnit: "",
        },
      },
    ],
  };
  assert.ok(!exercisePlan(spec).parts[1].carry);
});
