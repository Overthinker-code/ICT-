import { day } from "./study-calendar.mjs";

export function nextInterval(due, verifiedAt) {
  const previous = verifiedAt && due ? Math.round((due - verifiedAt) / day) : 0;
  return previous >= 14 ? 30 : previous >= 7 ? 14 : 7;
}

// The next interval grows only after a new, independent transfer created
// after its due time. Opening an exercise early and submitting later cannot
// earn a delayed pass. Hints, revisions and self-checks reset the interval.
export function reviewAfter({ correct, independent, transfer, created, at, due, verifiedAt }) {
  if (!correct) return { due: null, verifiedAt: null };
  const verified = !!(independent && transfer && due && created >= due && created <= at);
  const interval = verified ? nextInterval(due, verifiedAt) : 1;
  const scheduled = at + interval * day;
  const next = !verified && due > at && independent ? due : scheduled;
  return { due: next, verifiedAt: verified ? at : null };
}

// Only count consecutive, independently evaluated failures on distinct
// prompts. A retry, a hint, a self-check or a tag is not a second observation.
export function traceAttempt(root, attempt, parts, pending, verified) {
  const a = attempt;
  const focus = a.coaching;
  const supported = a.hinted || parts.some((p) => p.history.length > 1);
  const observed = focus && focus.source !== "note" && !supported && a.grader_version === 1 && a.hinted === 0;
  if (!observed || focus.skill !== root.observedSkill) {
    root.prompts = new Set();
    root.observedSkill = observed ? focus.skill : null;
  }
  if (observed) root.prompts.add(a.prompt.normalize("NFKC").replace(/\s+/g, ""));
  const status = pending
    ? "待核对"
    : a.grader_version === 2
      ? "本人核对"
      : !a.correct
        ? "需要订正"
        : verified
          ? "延迟验证通过"
          : a.independent
            ? "独立答对"
            : a.hinted
              ? "提示后答对"
              : "已答对";
  const entry = {
    id: a.id,
    chat: a.chat,
    at: a.at,
    kind: a.kind,
    status,
    reason: a.focus?.reason || a.reason,
  };
  root.trace ??= [];
  root.trace.unshift(entry);
  if (root.trace.length > 3) root.trace.pop();
}

export function reviewReason(root, current, due, coaching) {
  if (root.resume) return "上次的练习还没有提交。";
  if (due) {
    if (current.independent) return "上次独立答对了，换个情境再试一次。";
    if (current.hinted) return "上次借助提示答对了，这次试着独立完成。";
    if (current.grader_version === 2) return "上次由你对照答案确认。这次试试独立作答。";
    return "上次已答对，这次换个情境独立验证。";
  }
  if (coaching?.source === "note") return "你标记了「" + coaching.label + "」。";
  if (root.prompts?.size > 1)
    return "最近 " + root.prompts.size + " 道不同题目都需要核对「" + coaching.skill + "」。";
  if (coaching?.source === "step") return "上次卡在「" + current.focus.skill + "」这一步。";
  if (coaching?.source === "grade") return current.reason.replace(/[。.!！]+$/, "") + "。";
  if (root.repeat) return "原题已重做答对，试一题条件不同的变式。";
  if (root.import_key && !root.last) return "你收录了这道错题，试一题变式。";
  return "最近一次作答需要订正。";
}
