import { randomUUID } from "node:crypto";
import { workFor } from "./exercise-records.mjs";
import { practiceHint } from "./grading.mjs";
import { bad, ownedChat, ownedProject, requireIdle, str } from "./http-input.mjs";
import { attachmentsByMessage } from "./materials.mjs";
import { publicRun } from "./runs.mjs";
import { available, dashboard, rows, run } from "./store.mjs";

export function conversation(chat) {
  const messages = rows(
    "SELECT id,role,body,image,trace,recall,citations FROM messages WHERE chat=? ORDER BY id",
    chat,
  );
  const artifacts = rows(
    "SELECT a.id,a.message,a.title,a.server,a.tool,a.lesson FROM artifacts a JOIN messages m ON m.id=a.message WHERE m.chat=? AND a.html IS NOT NULL ORDER BY a.rowid",
    chat,
  );
  const practice = rows(
    `SELECT e.id,e.plan,e.message,e.prompt,e.submitted,e.correct,e.used_hint,e.practice_kind,a.status,a.reason,CASE WHEN e.submitted IS NOT NULL THEN json_extract(e.gold,'$') END AS reference
      FROM exercises e LEFT JOIN exercise_attempts a ON a.exercise=e.id WHERE e.chat=? ORDER BY e.created,e.rowid`,
    chat,
  );
  // Keep the full question, image and recovery checkpoint out of this
  // projection. An interrupted turn only needs a flag to offer continuation.
  const works = new Map(), experiments = new Map();
  for (const { experiment, ...record } of rows(
    `SELECT id,chat,reply,question,effort,created,status,reason,timeline,usage,
            (checkpoint IS NOT NULL AND length(checkpoint)>0) AS checkpoint,
            CASE WHEN json_type(options,'$.experiment.title')='text'
              THEN json_extract(options,'$.experiment') END AS experiment
       FROM chat_runs WHERE chat=? ORDER BY reply`,
    chat,
  )) {
    works.set(record.reply, publicRun(record));
    if (experiment) experiments.set(record.question, JSON.parse(experiment));
  }
  const files = attachmentsByMessage(chat);
  const figures = Map.groupBy(artifacts, a => a.message);
  const exercises = Map.groupBy(practice, e => e.message);
  const hints = practice.length ? Map.groupBy(rows(
    `SELECT h.* FROM exercises e JOIN exercise_hints h ON h.exercise=e.id WHERE e.chat=?`,
    chat,
  ), h => h.exercise) : new Map();
  const entries = practice.some(e => e.plan) ? Map.groupBy(rows(
    `SELECT s.* FROM exercises e JOIN step_entries s ON s.exercise=e.id
      WHERE e.chat=? ORDER BY s.exercise, s.revision`,
    chat,
  ), s => s.exercise) : new Map();

  function showExercise({ plan: raw, ...e }) {
    const plan = JSON.parse(raw ?? "null");
    const records = { hints: hints.get(e.id) ?? [], entries: entries.get(e.id) ?? [] };
    const h = e.used_hint ? records.hints.find(hint => hint.part === "") : null;
    const hintLevel = h?.level ?? e.used_hint;
    return {
      ...e,
      hintFocus: h?.focus ?? "",
      hintLevel,
      ...(plan?.parts.length && { work: workFor(e.id, plan, e.submitted !== null, records) }),
      hint: e.used_hint ? practiceHint(e.prompt, hintLevel, plan?.method, h?.focus) : null,
    };
  }
  return messages.map((m) => ({
    ...(works.has(m.id) && { run: works.get(m.id) }),
    ...(experiments.has(m.id) && { experiment: experiments.get(m.id) }),
    ...m,
    files: files.get(m.id) ?? [],
    citations: JSON.parse(m.citations || "[]"),
    recall: m.recall ? JSON.parse(m.recall) : [],
    trace: m.trace ? JSON.parse(m.trace) : [],
    artifacts: (figures.get(m.id) ?? []).map(({ lesson, ...a }) => ({
      ...a,
      ...(lesson && { lesson: JSON.parse(lesson) }),
    })),
    exercises: (exercises.get(m.id) ?? []).map(showExercise),
  }));
}

export function conversationRoutes(app) {
  app.post("/api/projects", (req, res) => {
    const id = randomUUID();
    run(
      "INSERT INTO projects(id,user,name,created) VALUES(?,?,?,?)",
      id,
      req.user.id,
      str(req.body.name, 50),
      Date.now(),
    );
    res.json({ id, state: dashboard(req.user.id) });
  });
  app.patch("/api/projects/:id", (req, res) => {
    ownedProject(req.user.id, req.params.id);
    if (typeof req.body.archived === "boolean")
      run(
        "UPDATE projects SET archived=? WHERE id=?",
        +req.body.archived,
        req.params.id,
      );
    else
      run(
        "UPDATE projects SET name=? WHERE id=?",
        str(req.body.name, 50),
        req.params.id,
      );
    res.json(dashboard(req.user.id));
  });
  app.patch("/api/chats/:id", (req, res) => {
    ownedChat(req.user.id, req.params.id);
    const fields = [],
      values = [];
    if (Object.hasOwn(req.body, "project")) {
      requireIdle(req.params.id);
      fields.push("project=?");
      values.push(ownedProject(req.user.id, req.body.project)?.id ?? null);
    }
    if (Object.hasOwn(req.body, "title")) {
      fields.push("title=?");
      values.push(str(req.body.title, 80));
    }
    if (Object.hasOwn(req.body, "pinned")) {
      if (typeof req.body.pinned !== "boolean") throw bad(400, "置顶设置无效");
      fields.push("pinned=?");
      values.push(+req.body.pinned);
    }
    if (Object.hasOwn(req.body, "archived")) {
      if (typeof req.body.archived !== "boolean") throw bad(400, "归档设置无效");
      fields.push("archived=?");
      values.push(+req.body.archived);
    }
    if (Object.hasOwn(req.body, "tools")) {
      const tools = req.body.tools;
      if (
        !Array.isArray(tools) ||
        tools.length > 24 ||
        tools.some((x) => typeof x !== "string")
      )
        throw bad(400, "无效的工具选择");
      const installed = new Set(available(req.user.id).map((s) => s.id));
      fields.push("tool_scope=?");
      values.push(
        JSON.stringify([...new Set(tools)].filter((x) => installed.has(x))),
      );
    }
    if (!fields.length) throw bad(400, "缺少要修改的字段");
    run(
      "UPDATE chats SET " + fields.join(",") + " WHERE id=? AND user=?",
      ...values,
      req.params.id,
      req.user.id,
    );
    res.json(dashboard(req.user.id));
  });
  app.get("/api/chats/:id", (req, res) => {
    ownedChat(req.user.id, req.params.id);
    res.json(conversation(req.params.id));
  });
}
