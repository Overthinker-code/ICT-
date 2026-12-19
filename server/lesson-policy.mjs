import { independentExplanation, shortAnswerRequested } from "./subject-tools.mjs";

export async function timedPreparation(emit, stage, work) {
  const start = performance.now();
  try { return await work(); }
  finally { emit({ type: "turn-timing", stage, duration: Math.round(performance.now() - start) }); }
}

export function canBuildConcept(context, continued) {
  return !continued && context.mode === "explain" && context.labDisplay !== "text" && independentExplanation(context.q)
    && context.scope === null && !context.origin && !context.experiment
    && !context.image && !context.files.length
    && !/可评分|自测题|等我作答|只要结论|不要讲解/.test(context.q) && !shortAnswerRequested(context.q);
}
