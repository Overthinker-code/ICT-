import { practiceHint } from "./grading.mjs";
import { bad, ownedChat } from "./http-input.mjs";
import { progress } from "./steps.mjs";
import { row, rows } from "./store.mjs";

export function ownedMistake(user, id) {
  const item = row(
    "SELECT e.id,e.chat,e.topic,e.prompt,e.submitted,e.mistake_note,e.review_due,m.can_learn FROM exercises e JOIN messages m ON m.id=e.message WHERE e.id=? AND e.user=? AND e.correct=0 AND e.review_of IS NULL AND e.detached_variant=0",
    id,
    user,
  );
  if (!item) throw bad(404, "错题不存在");
  return item;
}

export function ownedExercise(owner, id) {
  const a = row(
    "SELECT e.*,m.can_learn FROM exercises e JOIN messages m ON m.id=e.message WHERE e.user=? AND e.id=?",
    owner,
    id,
  );
  if (!a) throw bad(404, "练习不存在");
  ownedChat(owner, a.chat);
  return a;
}
export function stepLog(id) {
  return rows(
    "SELECT * FROM step_entries WHERE exercise=? ORDER BY revision",
    id,
  );
}
export function workFor(id, plan, reveal, records) {
  const state = progress(plan, records?.entries ?? stepLog(id), reveal);
  const hints = records?.hints ?? rows("SELECT * FROM exercise_hints WHERE exercise=?", id);
  for (const [i, p] of state.parts.entries()) {
    const h = hints.find((x) => x.part === p.id);
    if (h) {
      p.usedHint = h.level;
      p.hint = practiceHint(p.prompt, h.level, plan.parts[i].method, h.focus);
    }
  }
  return state;
}
