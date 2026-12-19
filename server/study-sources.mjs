import { progress } from "./steps.mjs";
import { studyFocus } from "../shared/study-focus.mjs";

// All projections of learning evidence share this boundary. A permitted
// variant alone cannot revive an excluded original or cross project scopes.
// These fragments have no interpolated request values; bind owner and time
// in the caller. The notebook itself still lists the owner's factual history.
export const studySources = `
  FROM exercises e JOIN chats c ON c.id=e.chat AND c.user=e.user
  JOIN messages m ON m.id=e.message AND m.chat=e.chat
  JOIN users u ON u.id=e.user LEFT JOIN projects p ON p.id=c.project`;

export const permittedSource = `
  u.auto=1 AND m.can_learn=1 AND e.detached_variant=0 AND c.archived=0 AND c.deleted=0
  AND (c.project IS NULL OR (p.user=e.user AND p.archived=0 AND p.deleted=0))
  AND (e.review_of IS NULL OR EXISTS (
    SELECT 1 FROM exercises root JOIN chats rc ON rc.id=root.chat AND rc.user=root.user
    JOIN messages rm ON rm.id=root.message AND rm.chat=root.chat
    WHERE root.id=e.review_of AND root.user=e.user AND root.correct=0 AND root.detached_variant=0
      AND rm.can_learn=1 AND rc.project IS c.project AND rc.archived=0 AND rc.deleted=0))`;

// Filter BEFORE ordering: when a newer variant is excluded, the most recent
// eligible submission still determines the next step. Only use a root's
// legacy schedule when it belongs to the same variant.
export function todayCandidates(select, owner, project, now) {
  const latest = (kind, time = "graded_at") => `(
    SELECT e.rowid ${studySources}
    WHERE e.user=t.owner AND e.review_of=t.id AND ${kind} AND ${permittedSource}
      AND coalesce(e.graded_at,e.created)<=t.now
    ORDER BY e.${time} DESC,e.rowid DESC LIMIT 1)`;
  return select(
    `WITH roots AS (
       SELECT e.id,e.user AS owner,e.chat,c.project,e.topic,e.prompt,e.mistake_note AS note,
         e.review_due,coalesce(e.graded_at,e.created) AS at,? AS now
       ${studySources}
       WHERE e.user=? AND e.review_of IS NULL AND e.correct=0 AND ${permittedSource}
         AND (? IS NULL OR c.project=?) AND coalesce(e.deferred_until,0)<=? AND coalesce(e.graded_at,e.created)<=?
     ), candidates AS MATERIALIZED (
       SELECT t.id,t.chat,t.project,t.topic,t.prompt,t.note,
         v.id AS variant_id,v.correct AS last_correct,r.correct AS repeat_correct,
         coalesce(v.graded_at,t.at) AS touched,
         CASE WHEN x.id IS NOT NULL THEN json_object('id',x.id,'chat',x.chat) END AS unfinished,
         CASE WHEN v.correct=1 THEN coalesce(
           CASE WHEN v.id=(SELECT id FROM exercises a WHERE a.user=t.owner AND a.review_of=t.id
             AND a.correct IS NOT NULL AND a.practice_kind!='repeat'
             ORDER BY a.graded_at DESC,a.rowid DESC LIMIT 1) THEN t.review_due END,
           v.review_due,v.graded_at+86400000) END AS due
       FROM roots t
       LEFT JOIN exercises v ON v.rowid=${latest("e.practice_kind!='repeat' AND e.correct IS NOT NULL")}
       LEFT JOIN exercises r ON r.rowid=${latest("e.practice_kind='repeat' AND e.correct IS NOT NULL")}
       LEFT JOIN exercises x ON x.rowid=${latest("e.submitted IS NULL", "created")}
     )
     SELECT * FROM candidates WHERE unfinished IS NOT NULL OR due IS NULL OR due<=?
     ORDER BY (unfinished IS NOT NULL) DESC,(due IS NOT NULL) DESC,touched DESC,id LIMIT 24`,
    now,
    owner,
    project,
    project,
    now,
    now,
    now,
  );
}

// Load just the attempts needed on this page, with their checked steps.
// The caller never copies free-form notes into a practice request.
export function addPracticeFocus(select, owner, items, now = Date.now()) {
  const targets = items.filter((item) => !item.last_correct && !item.recycled);
  if (!targets.length) return;
  const records = select(
    `SELECT e.id, e.plan, a.kind, a.status, a.reason, a.grader_version,
       (SELECT json_group_array(json_object('part',s.part,'status',s.status,'reason',s.reason,
         'revision',s.revision,'parent_revision',s.parent_revision) ORDER BY s.revision)
        FROM step_entries s WHERE s.exercise=e.id) AS steps
     ${studySources} JOIN exercise_attempts a ON a.exercise=e.id AND a.owner=e.user
     WHERE e.user=? AND e.id IN (SELECT value FROM json_each(?)) AND a.status='wrong' AND a.at<=?
       AND ${permittedSource}`,
    owner,
    JSON.stringify(targets.map((item) => item.variant_id ?? item.id)),
    now,
  );
  const attempts = new Map(
    records.map(({ id, plan, steps, ...a }) => [
      id,
      { ...a, steps: plan ? progress(JSON.parse(plan), JSON.parse(steps)).parts : [] },
    ]),
  );
  for (const item of targets) {
    const attempt = attempts.get(item.variant_id ?? item.id);
    if (!attempt) continue;
    item.canCoach = true;
    const focus = studyFocus(attempt, item.note);
    if (!focus) continue;
    const { practicePrompt, ...coaching } = focus;
    Object.assign(item, { source: "exercise", practicePrompt, coaching });
  }
}
