import { randomUUID } from "node:crypto";
import { workFor } from "./exercise-records.mjs";
import { practiceHint } from "./grading.mjs";
import { bad, ownedChat, ownedProject, requireIdle, str } from "./http-input.mjs";
import { storedFiles } from "./materials.mjs";
import { publicRun } from "./runs.mjs";
import { available, dashboard, row, rows, run } from "./store.mjs";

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
  const works = new Map(
    rows("SELECT * FROM chat_runs WHERE chat=?", chat).map((r) => [
      r.reply,
      publicRun(r),
    ]),
  );
  const experiments = new Map(
    rows(
      `
    SELECT question, json_extract(options,'$.experiment') AS experiment FROM chat_runs
    WHERE chat=? AND json_type(options,'$.experiment.title')='text'
  `,
      chat,
    ).map(({ question, experiment }) => [question, JSON.parse(experiment)]),
  );
  return messages.map((m) => ({
    ...(works.has(m.id) && { run: works.get(m.id) }),
    ...(experiments.has(m.id) && { experiment: experiments.get(m.id) }),
    ...m,
    files: storedFiles(m.id),
    citations: JSON.parse(m.citations || "[]"),
    recall: m.recall ? JSON.parse(m.recall) : [],
    trace: m.trace ? JSON.parse(m.trace) : [],
    artifacts: artifacts.filter((a) => a.message === m.id).map(({ lesson, ...a }) => ({ ...a, ...(lesson && { lesson: JSON.parse(lesson) }) })),
    exercises: practice
      .filter((e) => e.message === m.id)
      .map(({ plan: raw, ...e }) => {
        const plan = JSON.parse(raw ?? "null");
        const h = e.used_hint
          ? row(
              "SELECT focus,level FROM exercise_hints WHERE exercise=? AND part=''",
              e.id,
            )
          : null;
        return {
          ...e,
          hintFocus: h?.focus ?? "",
          hintLevel: h?.level ?? e.used_hint,
          ...(plan?.parts.length && {
            work: workFor(e.id, plan, e.submitted !== null),
          }),
          hint: e.used_hint
            ? practiceHint(
                e.prompt,
                h?.level ?? e.used_hint,
                plan?.method,
                h?.focus,
              )
            : null,
        };
      }),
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
