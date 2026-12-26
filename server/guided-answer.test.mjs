import test from "node:test";
import assert from "node:assert/strict";
import { explainFigure } from "./guided-answer.mjs";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";

async function capture(q, solved) {
  const events = [],
    requests = [];
  const context = {
    id: "lesson",
    q,
    effort: "max",
    user: { instructions: "用中文解释" },
    history: [],
    memory: [],
  };
  const result = await explainFigure({
    context,
    solved,
    emit: (event) => events.push(event),
    makeTurn: (request) => async () => {
      requests.push(request);
      request.emit({ type: "reasoning", text: "private" });
      request.emit({ type: "text", text: "观察这一步。" });
      return { text: "观察这一步。", finish: "stop", timing: { firstTextMs: 45 } };
    },
  });
  assert.equal(requests.length, 1);
  const [req] = requests;
  assert.equal(req.effort, "max");
  assert.equal(req.supplement, true);
  assert.equal(result.text, "观察这一步。");
  assert.doesNotMatch(JSON.stringify(events), /private/);
  assert.equal(events.at(-1).firstTextMs, 45);
  const { material, preferences } = JSON.parse(req.instructions);
  assert.equal(preferences, context.user.instructions);
  return { req, material };
}

test("checked scene gives the tutor the original question once and the actual observations in order", async () => {
  const q = "用归并排序排 [6,4,6,2,1]，为什么两个 6 不会颠倒？";
  const lab = conceptLab(q);
  const { answer, steps } = conceptLesson(lab, "new");
  const { req, material } = await capture(q, {
    title: lab.title,
    heading: "再想一步",
    explanation: answer,
    checkedLesson: "归并排序",
    observedSteps: steps,
  });
  assert.equal(material.student_question, q);
  assert.equal(material.given, lab.opening);
  assert.deepEqual(
    material.observations,
    steps.map(({ title, text }) => [title, text]),
  );
  assert.match(material.observations.at(-1)[1], /6A.*6B/);
  assert.doesNotMatch(req.instructions, /bindings|#canvas-|actions/);
  assert.ok(!req.query.includes(q));
});

test("verified counterfactual is supplied as evidence, initial controls stay distinct", async () => {
  const verifiedTrial = { operation: "增大支点到施力点的距离", observation: "所需拉力变小" };
  const { req, material } = await capture("力臂有什么用？", {
    title: "杠杆",
    explanation: "杠杆处于平衡。",
    checkedLesson: "力矩平衡",
    controls: { 力臂: "2 m" },
    verifiedTrial,
  });
  assert.deepEqual(material.checked_comparison, verifiedTrial);
  assert.deepEqual(material.initial_settings, { 力臂: "2 m" });
  assert.match(req.query, /checked_comparison/);
});

test("derivations and compound questions preserve full depth and are not reclassified as short captions", async () => {
  for (const q of [
    "请逐步推导并证明这个关系。",
    "角速度怎么变？速度之比又是多少？",
    "Derive the formula in detail.",
  ]) {
    const { req, material } = await capture(q, {
      title: "双星",
      explanation: "两星周期相同。",
      checkedLesson: "圆轨道双星",
    });
    assert.equal(req.query, q);
    assert.equal(material.student_question, undefined);
    assert.doesNotMatch(req.lessonGuide, /两三句|不重算/);
  }
});
