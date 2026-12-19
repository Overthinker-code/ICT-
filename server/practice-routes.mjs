import { ownedExercise, ownedMistake, stepLog, workFor } from "./exercise-records.mjs";
import { assessAnswer, gradingKey, practiceHint } from "./grading.mjs";
import { bad, ownedChat, str } from "./http-input.mjs";
import { checkPart, finishParts } from "./steps.mjs";
import { atomic, dashboard, remember, row, rows, run } from "./store.mjs";
import { studySources, permittedSource } from "./study-sources.mjs";
import { day } from "./study-calendar.mjs";
import { reviewAfter } from "./study-review.mjs";
import { studyFocus } from "../shared/study-focus.mjs";

function scheduleReview(user, a, kind, correct, independent, at) {
  if (!a.review_of || kind === "repeat") return;
  const root = ownedMistake(user, a.review_of);
  const last = row(
    `SELECT id FROM exercises WHERE user=? AND review_of=? AND practice_kind!='repeat'
     AND correct IS NOT NULL ORDER BY graded_at DESC,rowid DESC LIMIT 1`,
    user, root.id,
  );
  // Resolving an old "check" after a newer answer must not move the due date.
  if (last?.id !== a.id) return;
  const previous = row(
    `SELECT id,correct,graded_at,verified_at,review_due,practice_kind FROM exercises WHERE user=? AND review_of=?
     AND id!=? AND practice_kind!='repeat' AND correct IS NOT NULL ORDER BY graded_at DESC,rowid DESC LIMIT 1`,
    user, root.id, a.id,
  );
  const due = root.review_due ?? (previous?.correct ? previous.review_due ?? previous.graded_at + day : null);
  const verifiedAt = row("SELECT verified_at FROM exercises WHERE user=? AND id=?", user, root.id)?.verified_at;
  // Older rows only kept the latest pass on the original. Preserve it when
  // the exact checked transfer and its timestamp agree, before replacing it.
  if (verifiedAt && previous?.correct && previous.practice_kind === "transfer" &&
      previous.graded_at === verifiedAt && previous.verified_at == null && previous.review_due == null) {
    run("UPDATE exercises SET verified_at=?, review_due=? WHERE id=? AND user=?",
      verifiedAt, due, previous.id, user);
  }
  const next = reviewAfter({
    correct, independent, transfer: kind === "transfer", created: a.created, at,
    due, verifiedAt,
  });
  // Store the outcome on the actual attempt as well as the current root.
  // A later failure can reset the interval without erasing a past success.
  run(
    "UPDATE exercises SET review_due=?,verified_at=? WHERE user=? AND id=?",
    next.due, next.verifiedAt, user, a.id,
  );
  // An optional, early independent success leaves the current interval
  // intact. The early attempt itself never receives a verification mark.
  const keep = correct && independent && due > at;
  run(
    "UPDATE exercises SET review_due=?,verified_at=?,deferred_until=NULL WHERE user=? AND id=?",
    next.due, keep ? verifiedAt : next.verifiedAt, user, root.id,
  );
}

export function practiceRoutes(app) {
  app.get("/api/exercises/:id/steps", (req, res) => {
    const a = ownedExercise(req.user.id, req.params.id);
    res.json(workFor(a.id, JSON.parse(a.plan), a.submitted !== null));
  });
  app.post("/api/exercises/:id/steps/:part", (req, res) => {
    const work = atomic(() => {
      const a = ownedExercise(req.user.id, req.params.id),
        plan = JSON.parse(a.plan),
        entries = stepLog(a.id);
      const value = str(req.body.answer, 200),
        key = str(req.body.requestId, 80);
      if (!/^[\w-]{16,80}$/.test(key)) throw bad(400, "无效的作答编号");
      const prior = entries.find((e) => e.request_id === key);
      if (prior && (prior.part !== req.params.part || prior.answer !== value))
        throw bad(409, "这次作答的内容已变更");
      if (prior) return workFor(a.id, plan, a.submitted !== null);
      if (a.submitted !== null) throw bad(409, "这道题已经提交");
      const result = checkPart(
        plan,
        entries,
        req.params.part,
        value,
        req.body.revision,
      );
      run(
        "INSERT INTO step_entries VALUES(?,?,?,?,?,?,?,?,?)",
        a.id,
        (entries.at(-1)?.revision ?? 0) + 1,
        req.params.part,
        key,
        value,
        result.status,
        result.reason,
        result.parent,
        Date.now(),
      );
      return workFor(a.id, plan, false);
    });
    res.json(work);
  });
  app.post("/api/exercises/:id/correction", (req, res) => {
    const user = req.user.id;
    atomic(() => {
      const a = ownedExercise(user, req.params.id);
      const attempt = row(
        "SELECT status FROM exercise_attempts WHERE exercise=?",
        a.id,
      );
      const status = req.body?.status ?? "wrong";
      if (!["wrong", "correct"].includes(status))
        throw bad(400, "无效的核对结果");
      if (
        attempt?.status === status &&
        row("SELECT grader_version FROM exercise_attempts WHERE exercise=?", a.id)
          .grader_version === 2
      )
        return;
      if (attempt?.status !== "check" || a.submitted == null)
        throw bad(409, "只可核对待确认的作答");
      const correct = Number(status === "correct");
      run("UPDATE exercises SET correct=? WHERE id=?", correct, a.id);
      run(
        "UPDATE exercise_attempts SET status=?,reason=?,grader_version=2 WHERE exercise=?",
        status,
        correct ? "本人对照参考答案确认" : "本人核对后选择订正",
        a.id,
      );
      scheduleReview(user, a, a.practice_kind, correct, false, Date.now());
    });
    res.json(dashboard(user));
  });
  app.post("/api/exercises/:id/hint", (req, res) => {
    const a = ownedExercise(req.user.id, req.params.id);
    if (a.submitted != null) throw bad(409, "此练习已经提交");
    const level = req.body?.level ?? 1;
    if (![1, 2].includes(level)) throw bad(400, "提示层级无效");
    const plan = JSON.parse(a.plan),
      part = plan?.parts.find((p) => p.id === req.body.part);
    if (req.body.part && !part) throw bad(400, "无效的步骤");
    const key = part?.id ?? "",
      focus = req.body.focus ?? null;
    if (
      focus !== null &&
      !["conditions", "model", "calculation", "units"].includes(focus)
    )
      throw bad(400, "无效的提示方向");
    const previous = row(
      "SELECT level,focus FROM exercise_hints WHERE exercise=? AND part=?",
      a.id,
      key,
    );
    const shown = Math.max(previous?.focus === focus ? previous.level : 0, level);
    atomic(() => {
      run(
        "UPDATE exercises SET used_hint=max(used_hint,?) WHERE id=?",
        shown,
        a.id,
      );
      run(
        "INSERT INTO exercise_hints VALUES(?,?,?,?) ON CONFLICT(exercise,part) DO UPDATE SET focus=excluded.focus,level=excluded.level",
        a.id,
        key,
        focus,
        shown,
      );
    });
    res.json({
      hint: practiceHint(
        part?.prompt ?? a.prompt,
        shown,
        part?.method ?? plan?.method,
        req.body.focus,
      ),
      level: shown,
    });
  });
  app.post("/api/exercises/:id", (req, res) => {
    const user = req.user.id;
    const result = atomic(() => {
      const a = ownedExercise(user, req.params.id);
      const { gold, policy } = gradingKey(
        JSON.parse(a.gold),
        a.answer_policy,
        a.prompt,
      );
      const plan = JSON.parse(a.plan);
      const prior = row(
        "SELECT status,reason FROM exercise_attempts WHERE exercise=?",
        a.id,
      );
      if (prior)
        return {
          gold,
          ...prior,
          correct: a.correct === null ? null : !!a.correct,
        };
      const work = plan?.parts.length ? workFor(a.id, plan, false) : null;
      const grade = work
        ? finishParts(work, req.body.revision)
        : assessAnswer(str(req.body.answer, 200), gold, a.tolerance, policy);
      const value = work
        ? work.parts.map((p, i) => i + 1 + ". " + p.answer).join(" / ")
        : str(req.body.answer, 200);
      const revised = work?.parts.some((p) =>
        p.history.some((h) => h.status !== "correct"),
      );
      const now = Date.now();
      const ok = grade.correct == null ? null : Number(grade.correct);
      const kind =
        a.review_of && a.practice_kind === "original"
          ? "variant"
          : a.practice_kind;
      run(
        "UPDATE exercises SET submitted=?,correct=?,graded_at=?,gold=?,answer_policy=? WHERE id=?",
        value,
        ok,
        now,
        JSON.stringify(gold),
        policy,
        a.id,
      );
      run(
        "INSERT INTO exercise_attempts(exercise,owner,kind,prompt,submitted,status,reason,hinted,at,grader_version) VALUES(?,?,?,?,?,?,?,?,?,1)",
        a.id,
        user,
        kind,
        a.prompt,
        value,
        grade.status,
        grade.reason,
        a.used_hint,
        now,
      );
      if (ok !== null) scheduleReview(user, a, kind, ok, !a.used_hint && !revised, now);
      if (req.user.auto && a.can_learn && ok !== null && kind !== "repeat" && !a.detached_variant) {
        const scope = ownedChat(user, a.chat).project;
        const stats = rows(
          `SELECT e.id,e.correct,ea.hinted,EXISTS(SELECT 1 FROM step_entries s WHERE s.exercise=e.id AND s.status!='correct') revised
          ${studySources} JOIN exercise_attempts ea ON ea.exercise=e.id AND ea.owner=e.user
          WHERE e.user=? AND e.topic=? AND c.project IS ? AND e.correct IS NOT NULL AND e.import_key IS NULL
          AND ea.grader_version=1 AND ea.kind!='repeat' AND ea.at<=? AND ${permittedSource}
          ORDER BY coalesce(e.graded_at,e.created) DESC,e.rowid DESC LIMIT 5`,
          user,
          a.topic,
          scope,
          now,
        );
        const focus = studyFocus({ kind, ...grade, steps: work?.parts });
        if (stats[0]?.id === a.id) remember(
          user,
          "review:" + (scope || "personal") + ":" + a.topic,
          (ok ? a.used_hint ? "最近一次提示后答对" : revised ? "最近一次订正后答对" : "最近一次独立答对" : "最近一次需订正") +
            "，最近 " + stats.length + " 次作答中独立答对 " +
            stats.filter((x) => x.correct && !x.hinted && !x.revised).length + " 次。" +
            (focus ? "下次先练「" + focus.skill + "」。" : ""),
          a.prompt,
          a.topic,
          scope,
          { chat: a.chat, message: a.message },
        );
      }
      return { gold, ...grade, ...(work && { work: workFor(a.id, plan, true) }) };
    });
    res.json({ ...result, state: dashboard(req.user.id) });
  });
}
