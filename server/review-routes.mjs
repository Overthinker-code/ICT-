import { randomUUID } from "node:crypto";
import { ownedMistake, workFor } from "./exercise-records.mjs";
import { bad, ownedChat, ownedProject, str } from "./http-input.mjs";
import { bindFiles, fileList } from "./materials.mjs";
import { addPracticeFocus } from "./study-sources.mjs";
import { studyCalendar } from "./study-calendar.mjs";
import {
  atomic,
  dashboard,
  guidanceSuggestions,
  remember,
  reviewBook,
  row,
  rows,
  run,
  studyToday,
} from "./store.mjs";

export function reviewRoutes(app) {
  app.post("/api/mistakes", (req, res) => {
    const user = req.user.id,
      body = req.body,
      key = str(body.requestId, 80);
    if (body.accountKey !== undefined && body.accountKey !== user)
      throw bad(409, "账号已经切换，请重新打开错题本");
    const prompt = str(body.prompt, 700),
      gold = str(body.reference, 200),
      submitted = str(body.submitted, 200),
      topic = str(body.topic, 36);
    const proj = ownedProject(user, body.project ?? null);
    const files = fileList(user, body.file ? [body.file] : []);
    const id = atomic(() => {
      const prior = row(
        `SELECT e.id,e.prompt,e.gold,e.topic,e.submitted,c.project,(SELECT material FROM message_materials WHERE message=e.message AND kind='attachment' LIMIT 1) AS file
          FROM exercises e JOIN chats c ON c.id=e.chat WHERE e.user=? AND e.import_key=?`,
        user,
        key,
      );
      if (prior) {
        if (
          prior.prompt !== prompt ||
          JSON.parse(prior.gold) !== gold ||
          prior.topic !== topic ||
          prior.submitted !== submitted ||
          prior.project !== (proj?.id ?? null) ||
          prior.file !== (files[0]?.id ?? null)
        )
          throw bad(409, "这次收录的内容已变更，请重新保存");
        return prior.id;
      }
      const chat = randomUUID(),
        id = randomUUID(),
        now = Date.now();
      run(
        "INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)",
        chat,
        user,
        "错题 · " + topic,
        now,
        proj?.id ?? null,
      );
      const message = Number(
        run(
          "INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)",
          chat,
          "user",
          "我收录了一道「" + topic + "」错题。",
          Number(!!req.user.auto),
        ).lastInsertRowid,
      );
      bindFiles(
        message,
        files.map((f) => f.id),
        "attachment",
      );
      run(
        `INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,created,submitted,correct,graded_at,practice_kind,import_key)
        VALUES(?,?,?,?,?,?,?,0,?,?,0,?,'manual',?)`,
        id,
        user,
        chat,
        message,
        topic,
        prompt,
        JSON.stringify(gold),
        now,
        submitted,
        now,
        key,
      );
      run(
        "INSERT INTO exercise_attempts VALUES(?,?,?,?,?,?,?,?,?,1)",
        id,
        user,
        "manual",
        prompt,
        submitted,
        "wrong",
        "本人核对并收录",
        0,
        now,
      );
      return id;
    });
    res.json({ id, state: dashboard(user) });
  });
  app.get("/api/mistakes", (req, res) => {
    const { filter = "pending", q = "", page = "1" } = req.query;
    if (
      !["all", "pending", "done", "due"].includes(filter) ||
      typeof q !== "string" ||
      q.length > 100 ||
      !/^\d{1,8}$/.test(page) ||
      Number(page) < 1
    )
      throw bad(400, "无效的错题筛选条件");
    const book = reviewBook(req.user.id, filter, q.trim(), Number(page));
    addPracticeFocus(rows, req.user.id, book.items);
    res.set("Cache-Control", "no-store").json({ ...book, accountKey: req.user.id });
  });
  app.get("/api/mistakes/:id/note", (req, res) => {
    const item = ownedMistake(req.user.id, req.params.id);
    res.json({ note: item.mistake_note });
  });
  app.put("/api/mistakes/:id/note", (req, res) => {
    const item = ownedMistake(req.user.id, req.params.id);
    if (typeof req.body?.text !== "string" || req.body.text.length > 500)
      throw bad(400, "错因笔记最多 500 字");
    if (req.body.base !== undefined && (typeof req.body.base !== "string" || req.body.base.length > 500))
      throw bad(400, "请检查原笔记");
    const note = req.body.text.trim();
    const saved = run(
      "UPDATE exercises SET mistake_note=? WHERE user=? AND id=? AND mistake_note=?",
      note,
      req.user.id,
      req.params.id,
      req.body.base ?? item.mistake_note,
    );
    if (!saved.changes && ownedMistake(req.user.id, req.params.id).mistake_note !== note)
      throw bad(409, "另一处已经修改这条笔记。草稿已保留，请先查看最新内容。");
    res.json({ note });
  });
  app.post("/api/study/guidance/:id", (req, res) => {
    const owner = req.user.id,
      choice = req.params.id,
      action = req.body.action;
    if (!["accept", "dismiss"].includes(action))
      throw bad(400, "无效的学习偏好选择");
    atomic(() => {
      if (
        row(
          "SELECT 1 FROM study_choices WHERE owner=? AND choice=?",
          owner,
          choice,
        )
      )
        return;
      const item = guidanceSuggestions(owner).find((r) => r.key === choice);
      if (!item) throw bad(404, "这条建议已失效");
      if (action === "accept")
        remember(
          owner,
          "guidance:study:" + choice,
          item.value,
          "本人根据两次独立作答选择采用",
          item.topic,
          item.project,
          { chat: item.examples[0].chat, message: item.examples[0].message },
        );
      run("INSERT INTO study_choices VALUES(?,?)", owner, choice);
    });
    res.json(dashboard(owner));
  });
  app.get("/api/study/today", (req, res) => {
    const project = ownedProject(req.user.id, req.query.project ?? null);
    res.json(studyToday(req.user.id, project?.id ?? null));
  });
  // An activity day records completed conversations or submitted work only.
  // Opening the homepage, partial answers and repeated page views do not count.
  app.get("/api/study/week", (req,res)=>{
    const today=new Date();
    today.setHours(0,0,0,0);
    const days=Array.from({length:7},(_,i)=>{
      const d=new Date(today);
      d.setDate(d.getDate()+i-6);
      return {start:d.getTime(),questions:0,attempts:0};
    });
    const ts=days[0].start, owner=req.user.id;
    const events=rows(
      `WITH activity AS (
         SELECT r.created at, r.chat, 'questions' kind FROM chat_runs r
         WHERE r.owner=? AND r.status='done' AND r.created>=?
         UNION ALL
         SELECT a.at, e.chat, 'attempts' FROM exercise_attempts a JOIN exercises e ON a.exercise=e.id
         WHERE a.owner=? AND a.at>=? AND e.import_key IS NULL
       )
       SELECT a.at,a.kind FROM activity a JOIN chats c ON c.id=a.chat LEFT JOIN projects p ON p.id=c.project
       WHERE c.user=? AND c.deleted=0 AND coalesce(p.deleted,0)=0 AND a.at<=?`,owner,ts,owner,ts,owner,Date.now());
    for(const {at,kind} of events)days.findLast(day=>day.start<=at)[kind]++;
    res.json({days});
  });
  app.post("/api/mistakes/:id/later", (req, res) => {
    ownedMistake(req.user.id, req.params.id);
    const midnight = studyCalendar(Date.now(), req.body?.tz).start(1);
    run(
      "UPDATE exercises SET deferred_until=? WHERE id=? AND user=?",
      midnight,
      req.params.id,
      req.user.id,
    );
    res.json(dashboard(req.user.id));
  });
  app.get("/api/mistakes/:id/history", (req, res) => {
    ownedMistake(req.user.id, req.params.id);
    res.json(
      rows(
        `SELECT e.id,e.chat,e.plan,CASE WHEN e.review_of IS NOT NULL THEN e.verified_at END verified_at,
      CASE WHEN e.review_of IS NOT NULL THEN e.review_due END review_due,
      a.kind,a.status,a.at,a.hinted,a.submitted,a.reason,a.prompt,a.grader_version
      FROM exercise_attempts a JOIN exercises e ON e.id=a.exercise AND e.user=a.owner
      JOIN chats c ON c.id=e.chat AND c.user=e.user LEFT JOIN projects p ON p.id=c.project
      WHERE a.owner=? AND (e.id=? OR e.review_of=?) AND c.deleted=0
        AND (c.project IS NULL OR (p.user=e.user AND p.deleted=0)) ORDER BY a.at DESC,e.rowid DESC`,
        req.user.id,
        req.params.id,
        req.params.id,
      ).map(({ plan, ...entry }) => ({
        ...entry,
        ...(plan && { steps: workFor(entry.id, JSON.parse(plan), true).parts }),
      })),
    );
  });
  app.post("/api/mistakes/:id/repeat", (req, res) => {
    const entry = atomic(() => {
      const root = ownedMistake(req.user.id, req.params.id);
      ownedChat(req.user.id, root.chat);
      const existing = row(
        "SELECT id,chat FROM exercises WHERE user=? AND review_of=? AND practice_kind='repeat' AND submitted IS NULL",
        req.user.id,
        root.id,
      );
      if (existing) return existing;
      const id = randomUUID();
      run(
        `INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,answer_policy,created,review_of,practice_kind,plan)
        SELECT ?,user,chat,message,topic,prompt,gold,tolerance,answer_policy,?,id,'repeat',plan FROM exercises WHERE id=?`,
        id,
        Date.now(),
        root.id,
      );
      return { id, chat: root.chat };
    });
    res.json(entry);
  });
}
