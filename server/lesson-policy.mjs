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

// “忽略阻力”与“忽略讲义”都会触发资料过滤。只在空白会话允许用这条问题
// 自身的条件搭建实验。历史、检索、附件及已有实验仍沿用原来的排除规则。
export function mayCompose(context, evidence) {
  if (!evidence.restricted) return true;
  return evidence.scoped === false && !context.experiment && !context.image && !context.origin
    && !context.history.length && !context.files.length && !context.exclude.length
    && !evidence.selected.length && !evidence.refs.length && !evidence.images.length;
}
