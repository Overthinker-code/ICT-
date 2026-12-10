import { createTurn, provider } from "./model.mjs";
import { assessAnswer } from "./grading.mjs";
import { validExercise } from "./tools.mjs";
import { readQuestionWithModel } from "./question-selections.mjs";

export async function sourceExercise(
  evidence,
  selections,
  question,
  seed,
  signal,
) {
  if (evidence.selected.length !== 1) return null;
  let draft = selections.find((s) => s.material === evidence.selected[0].id);
  if (
    !draft &&
    evidence.images.length &&
    ["maas", "agentarts-sdk"].includes(provider)
  ) {
    try {
      const location = [
        ...question.matchAll(
          /第\s*[一二三四五六七八九十零〇0-9]+\s*[题问页]/gu,
        ),
      ]
        .map((m) => m[0])
        .slice(0, 3)
        .join(" ");
      draft = await readQuestionWithModel(
        evidence.images.slice(0, 4),
        location,
        signal,
      );
    } catch {
      signal.throwIfAborted();
    }
  }
  if (!draft)
    draft = {
      question,
      body: evidence.refs
        .map((r) => r.excerpt)
        .join("\n")
        .slice(0, 6000),
      conditions: "",
      target: "",
      uncertainty: "",
    };
  if (draft.uncertainty) return { clarification: draft.uncertainty };
  const { makeMathVariant } =
    await import("../math-mcp/verified-exercises.mjs");
  const { makePhysicsVariant } =
    await import("../physics-mcp/verified-exercises.mjs");
  const proposed =
    makePhysicsVariant(draft, seed) || makeMathVariant(draft, seed);
  if (!proposed) return null;
  const ex = validExercise(proposed);
  if (!ex) throw Error("学科变式未通过题型和答案结构校验");
  return { exercise: { ...ex, topic: proposed.topic || "随堂练习" } };
}

// For unmatched source-based exercises obtain a second solution without disclosing
// the proposed answer, then compare final and intermediate answers using the grader.
export async function crossCheckExercise(exercise, seed, signal) {
  if (!["maas", "agentarts-sdk"].includes(provider)) return false;
  const parts = exercise.plan?.parts || [];
  const specification = {
    problem: exercise.prompt,
    parts: parts.map((p) => ({ id: p.id, question: p.prompt })),
  };
  const query =
    "独立解答以下高中题并检查条件是否足够，仅返回 JSON 对象，answer 为最终数值（有单位则带单位），parts 是各小问相同顺序的答案数组，solvable 是布尔值。缺必要条件或存在多解就令 solvable 为 false。直接计算，题干中的引用标记只是编号。\n" +
    JSON.stringify(specification);
  const next = createTurn({
    sessionId: seed,
    query,
    effort: "none",
    history: [],
    memory: [],
    tools: [],
    signal,
  });
  try {
    const response = await next([]);
    const check = JSON.parse(
      response.text
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/i, "")
        .replace(/\s*\x60{3}$/, ""),
    );
    if (
      check.solvable !== true ||
      !Array.isArray(check.parts) ||
      check.parts.length !== parts.length
    )
      return false;
    const matches = (given, gold, tolerance, policy) =>
      ["number", "string"].includes(typeof given) &&
      assessAnswer(String(given), gold, tolerance, policy).correct === true;
    return (
      matches(
        check.answer,
        exercise.answer,
        exercise.tolerance,
        exercise.answerPolicy,
      ) &&
      parts.every((p, i) =>
        matches(check.parts[i], p.gold, p.tolerance, p.answerPolicy),
      )
    );
  } catch {
    signal.throwIfAborted();
    return false;
  }
}
