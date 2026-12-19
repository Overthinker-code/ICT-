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

// A follow-up such as “只用文字，沿用刚才的定义域” selects the *output*
// medium. Preserve the previous text only if every restriction is about the
// presentation and no material is in scope. Source exclusion and retrieval
// decisions remain unchanged. Never put a previous image back in this case.
export function mayRecallText(context, evidence) {
  if(!evidence.restricted)return true;
  if(evidence.scoped!==false || context.files.length || context.exclude.length ||
    evidence.selected.length || evidence.refs.length || evidence.images.length)return false;
  const directives=/(?:别看|排除|不要(?:看|用|参考)|不参考|忽略|只看|仅参考|只参考|只用)/g;
  const markers=[...context.q.matchAll(directives)];
  if(!markers.length||/附件|上传|原文|引用|文档|讲义|文件|课本|文献|参考|资料|背景|之前的答案|忘掉|上文/.test(context.q))return false;
  return markers.every(({0:verb,index})=>verb==="只用"&&
   /^\s*(?:纯文字|文字|文本|语言|图形|图解|图像|中文|英文|公式)(?=回答|说明|解释|告诉|说|讲|表示|表达|给|回复|描述|推导|分析|作答|[，。,；！、？\s]|$)/u.test(context.q.slice(index+verb.length)));
}
