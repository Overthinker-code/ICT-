import { studyFocus } from "../shared/study-focus.mjs";

// A carried error isn't a new one. The newest checked task and the note use
// the same attribution as the plan and the next practice request.
export function diagnosis(attempts, note) {
  const latest = attempts?.find((a) => a.kind !== "manual" && a.kind !== "repeat");
  if (!latest || latest.status !== "wrong") return null;
  const first = latest.steps?.find((s) => s.status === "wrong");
  const carried = latest.steps?.filter((s) => s.status === "carried").length || 0;
  const reason = first?.reason || latest.reason || "";
  const focus = studyFocus(latest, note);
  const base = first ? "先看「" + (first.skill || first.prompt) + "」"
    : focus?.source === "note" ? "你标记了「" + focus.label + "」"
    : focus ? "先核对「" + focus.skill + "」" : "从本次作答复盘";
  const extra = carried ? "另有 " + carried + " 步沿用前面的结果，先改前一步。" : "";
  const suggestion = focus?.suggestion || "重新圈出已知条件，在第一处和参考答案不同的地方停下来。";
  return { base, reason, extra, suggestion };
}
