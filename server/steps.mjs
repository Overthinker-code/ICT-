import { assessAnswer, gradingKey, numberInUnit } from "./grading.mjs";
import { chooseMethod, methodLabel } from "./methods.mjs";

const error = (status, message) =>
  Object.assign(new Error(message), { status });
function derive(c, value) {
  const n = numberInUnit(value, c.inputUnit);
  if (
    n === null ||
    (c.operation === "reciprocal" && n === 0) ||
    (c.nonnegative && n < 0)
  )
    return null;
  const v =
    c.factor *
    (c.operation === "square"
      ? n * n
      : c.operation === "reciprocal"
        ? 1 / n
        : n);
  return Number.isFinite(v)
    ? String(v) + (c.outputUnit ? " " + c.outputUnit : "")
    : null;
}
export function exercisePlan(obj) {
  const method = chooseMethod(obj.prompt, obj.method);
  const plan = { method, parts: [] };
  if (obj.steps == null) return plan;
  if (!Array.isArray(obj.steps) || obj.steps.length < 2 || obj.steps.length > 5)
    return null;
  for (const step of obj.steps) {
    if (
      !step ||
      typeof step.prompt !== "string" ||
      !step.prompt.trim() ||
      step.prompt.length > 400 ||
      !/^[a-z][a-z0-9_]{0,23}$/.test(step.id ?? "") ||
      plan.parts.some((p) => p.id === step.id) ||
      !(
        Number.isFinite(step.answer) ||
        (typeof step.answer === "string" &&
          step.answer.trim() &&
          step.answer.length <= 200)
      )
    )
      return null;
    const policy = ["exact-unit", "expression", "text", "open"].includes(
      step.answerPolicy,
    )
      ? step.answerPolicy
      : "auto";
    const { gold, policy: answerPolicy } = gradingKey(
      step.answer,
      policy,
      step.prompt,
    );
    const part = {
      id: step.id,
      prompt: step.prompt.trim(),
      gold,
      answerPolicy,
      tolerance: Math.max(0, Math.min(1, Number(step.tolerance) || 0)),
      method: chooseMethod(step.prompt, step.method),
    };
    const c = step.carry;
    if (c) {
      const parent = plan.parts.find((s) => s.id === c.from);
      if (
        parent &&
        ["scale", "square", "reciprocal"].includes(c.operation) &&
        Number.isFinite(c.factor) &&
        c.factor !== 0 &&
        typeof c.inputUnit === "string" &&
        c.inputUnit.length <= 20 &&
        typeof c.outputUnit === "string" &&
        c.outputUnit.length <= 20
      ) {
        const rule = {
          from: c.from,
          operation: c.operation,
          factor: c.factor,
          inputUnit: c.inputUnit,
          outputUnit: c.outputUnit,
          nonnegative: c.nonnegative === true,
        };
        const check = derive(rule, parent.gold);
        if (
          check !== null &&
          assessAnswer(check, gold, part.tolerance, answerPolicy).correct ===
            true
        )
          part.carry = rule;
      }
    }
    plan.parts.push(part);
  }
  return plan;
}

export function progress(plan, entries, reveal = false) {
  const parts = [],
    states = new Map();
  for (const spec of plan?.parts ?? []) {
    const revisions = entries.filter((e) => e.part === spec.id),
      last = revisions.at(-1);
    const parent = spec.carry ? states.get(spec.carry.from) : null;
    const stale =
      !!last &&
      !!parent &&
      (last.parent_revision !== parent.revision || parent.stale);
    const state = {
      id: spec.id,
      prompt: spec.prompt,
      skill: methodLabel(spec.method),
      revision: last?.revision ?? 0,
      answer: last?.answer ?? "",
      status: stale ? "stale" : (last?.status ?? "new"),
      stale,
      reason: stale ? "前一步已修改，请重新核对这一步。" : last?.reason,
      ...(spec.carry && { dependsOn: spec.carry.from }),
      ...(reveal && { reference: spec.gold }),
      history: revisions.map((e) => ({
        revision: e.revision,
        answer: e.answer,
        status: e.status,
        reason: e.reason,
      })),
    };
    states.set(spec.id, state);
    parts.push(state);
  }
  return { parts, revision: entries.at(-1)?.revision ?? 0 };
}

export function checkPart(plan, entries, id, answer, revision) {
  const spec = plan?.parts?.find((s) => s.id === id);
  if (!spec) throw error(404, "没有这一步");
  const state = progress(plan, entries);
  if (revision !== state.revision)
    throw error(409, "另一处已更新作答，请核对最新记录后再保存");
  const parent = spec.carry
    ? state.parts.find((p) => p.id === spec.carry.from)
    : null;
  if (parent && ["new", "stale"].includes(parent.status))
    throw error(409, "请先核对依赖的前一步");
  const grade = assessAnswer(
    answer,
    spec.gold,
    spec.tolerance,
    spec.answerPolicy,
  );
  if (grade.status === "wrong" && parent && parent.status !== "correct") {
    const derived = derive(spec.carry, parent.answer);
    if (
      derived !== null &&
      assessAnswer(answer, derived, spec.tolerance, spec.answerPolicy).correct
    )
      return {
        status: "carried",
        reason: "沿用前一步的数值，计算方法成立；最终数值仍需订正。",
        parent: parent.revision,
      };
  }
  return {
    status: grade.status,
    reason: grade.reason,
    parent: parent?.revision ?? null,
  };
}
export function finishParts(state, revision) {
  if (
    state.revision !== revision ||
    state.parts.some((p) => ["stale", "new"].includes(p.status))
  )
    throw error(409, "请先核对所有步骤，再提交整题");
  const passed = state.parts.filter(
    (p) => p.status === "correct" || p.status === "carried",
  ).length;
  const status = state.parts.some(
    (p) => p.status === "wrong" || p.status === "carried",
  )
    ? "wrong"
    : state.parts.some((p) => p.status === "check")
      ? "check"
      : "correct";
  return {
    status,
    correct: status === "check" ? null : status === "correct",
    reason: "步骤核对 " + passed + " / " + state.parts.length + " 项成立",
  };
}
