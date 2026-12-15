// Do not infer a misconception from a final number. Only identify a first
// failed step if a rubric actually checked it. A carried error isn't a new one.
export function diagnosis(attempts) {
  const latest = attempts?.find((a) => a.kind !== "manual" && a.kind !== "repeat");
  if (!latest || latest.status !== "wrong") return null;
  const first = latest.steps?.find((s) => s.status === "wrong");
  const carried = latest.steps?.filter((s) => s.status === "carried").length || 0;
  const reason = first?.reason || latest.reason || "";
  const base = first ? "先看「" + (first.skill || first.prompt) + "」" : "从本次作答复盘";
  const extra = carried ? "另有 " + carried + " 步沿用前面的结果，先改前一步。" : "";
  let suggestion = "重新圈出已知条件，在第一处和参考答案不同的地方停下来。";
  if (/单位|量纲/.test(reason)) suggestion = "列出每个量的单位，统一单位后再代入。";
  else if (/符号|方向|正负/.test(reason)) suggestion = "先标明正方向，再逐项检查符号。";
  return { base, reason, extra, suggestion };
}
