import { ownedExercise, ownedMistake, stepLog, workFor } from "./exercise-records.mjs";
import { assessAnswer, gradingKey, practiceHint } from "./grading.mjs";
import { bad, ownedChat, str } from "./http-input.mjs";
import { checkPart, finishParts } from "./steps.mjs";
import { atomic, dashboard, remember, row, rows, run } from "./store.mjs";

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
      if (a.review_of && a.practice_kind !== "repeat")
        run(
          "UPDATE exercises SET review_due=?,verified_at=NULL WHERE id=?",
          correct ? Date.now() + 86400000 : null,
          a.review_of,
        );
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
      if (a.review_of && ok !== null && kind !== "repeat") {
        const root = ownedMistake(user, a.review_of);
        const previous =
          root.review_due == null
            ? row(
                "SELECT correct,graded_at FROM exercises WHERE review_of=? AND id!=? AND practice_kind!='repeat' AND correct IS NOT NULL ORDER BY graded_at DESC,rowid DESC LIMIT 1",
                root.id,
                a.id,
              )
            : null;
        const due =
          root.review_due ??
          (previous?.correct ? previous.graded_at + 86400000 : null);
        const verified =
          ok &&
          kind === "transfer" &&
          !a.used_hint &&
          !revised &&
          due &&
          a.created >= due;
        run(
          "UPDATE exercises SET review_due=?,verified_at=?,deferred_until=NULL WHERE id=?",
          ok ? now + (verified ? 7 : 1) * 86400000 : null,
          verified ? now : null,
          root.id,
        );
      }
      if (req.user.auto && a.can_learn && ok !== null) {
        const scope = ownedChat(user, a.chat).project;
        const stats = rows(
          `SELECT e.correct FROM exercises e JOIN messages m ON m.id=e.message JOIN chats c ON c.id=e.chat
          WHERE e.user=? AND e.topic=? AND c.project IS ? AND m.can_learn=1 AND e.correct IS NOT NULL AND e.import_key IS NULL
          AND c.deleted=0 ORDER BY coalesce(e.graded_at,e.created) DESC,e.rowid DESC LIMIT 5`,
          user,
          a.topic,
          scope,
        );
        remember(
          user,
          "review:" + (scope || "personal") + ":" + a.topic,
          (ok ? "最近一次答对" : "建议复习") +
            "，最近 " +
            stats.length +
            " 次作答中答对 " +
            stats.filter((x) => x.correct).length +
            " 次",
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
