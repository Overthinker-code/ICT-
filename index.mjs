import { gradeAnswer } from "./grading.mjs";
import {
  explicitGuidance,
  preferredStyle,
  contextFor,
  studyTopic,
} from "./memory.mjs";
import { registry, connectTools, scalars, validExercise } from "./tools.mjs";
import express from "express";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  dashboard,
  reviewBook,
  run,
  row,
  rows,
  guest,
  session,
  loginCookie,
  password,
  matches,
  remember,
  available,
  memories,
  db,
} from "./store.mjs";
import { createTurn, provider, supportsEffort } from "./model.mjs";

import {
  materialRoutes,
  fileList,
  fileInProject,
  selectEvidence,
  bindFiles,
  storedFiles,
  libraryCall,
  libraryTools,
} from "./materials.mjs";
import { workspaceRoutes } from "./workspace.mjs";
import { prefs } from "./store.mjs";
import { runTurn } from "./turn.mjs";
import {
  literatureTool,
  searchPapers,
  wantsRelatedPapers,
  linkPaperMarkers,
  titleQuery,
} from "./literature.mjs";
import { localMathLesson } from "./local-math.mjs";
import { mathRoutes } from "./math-mcp.mjs";
const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
mathRoutes(app);
const bad = (status, msg) => Object.assign(new Error(msg), { status });
function str(v, max) {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw bad(400, "请检查输入内容");
  return v.trim();
}
app.use("/api", (req, res, next) => {
  if (req.method !== "GET" && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw Error();
    } catch {
      return res.sendStatus(403);
    }
  }
  res.set("Cache-Control", "no-store");
  req.user = session(req);
  next();
});
app.get("/api/boot", (req, res) =>
  res.json(dashboard(req.user?.id || guest(res))),
);
app.use("/api", (req, res, next) =>
  req.user
    ? next()
    : res.status(401).json({ error: "请刷新页面，重新进入学习空间" }),
);
materialRoutes(app);
workspaceRoutes(app);
const throttles = new Map();
app.post("/api/auth", async (req, res) => {
  const ip = req.ip,
    now = Date.now(),
    prior = throttles.get(ip);
  if (!prior || prior.until < now) {
    for (const [key, entry] of throttles)
      if (entry.until < now) throttles.delete(key);
    throttles.set(ip, { count: 0, until: now + 600000 });
  }
  if (throttles.get(ip).count >= 20) throw bad(429, "登录尝试过多，请稍后再试");
  const name = str(req.body.name, 40),
    pwd = req.body.password;
  if (typeof pwd !== "string" || pwd.length < 8 || pwd.length > 128)
    throw bad(400, "密码需要 8 至 128 个字符");
  let id;
  if (req.body.mode === "register") {
    if (req.user.name) throw bad(409, "请先退出当前账号");
    const encoded = await password(pwd);
    if (row("SELECT id FROM users WHERE name=?", name))
      throw bad(409, "此用户名已被使用");
    id = req.user.id;
    run("UPDATE users SET name=?,pass=? WHERE id=?", name, encoded, id);
  } else {
    const user = row("SELECT * FROM users WHERE name=?", name);
    if (!user || !(await matches(pwd, user.pass))) {
      throttles.get(ip).count++;
      throw bad(401, "账号或密码不正确");
    }
    id = user.id;
  }
  run("DELETE FROM sessions WHERE token=?", req.user.token);
  loginCookie(res, id);
  res.json(dashboard(id));
});
app.post("/api/logout", (req, res) => {
  run("DELETE FROM sessions WHERE token=?", req.user.token);
  res.json(dashboard(guest(res)));
});
app.put("/api/settings", (req, res) => {
  if (typeof req.body.auto !== "boolean") throw bad(400, "设置无效");
  run("UPDATE users SET auto=? WHERE id=?", Number(req.body.auto), req.user.id);
  res.json(dashboard(req.user.id));
});
app.put("/api/instructions", (req, res) => {
  const { text } = req.body;
  if (typeof text !== "string" || text.length > 2000)
    throw bad(400, "学习指令最多 2000 字");
  run("UPDATE users SET instructions=? WHERE id=?", text.trim(), req.user.id);
  res.json(dashboard(req.user.id));
});
app.post("/api/memory", (req, res) => {
  const text = str(req.body.text, 200);
  remember(req.user.id, "note:" + randomUUID(), text, "本人添加");
  res.json(dashboard(req.user.id));
});
app.patch("/api/memory/:key", (req, res) => {
  const key = req.params.key;
  if (Object.hasOwn(req.body, "paused")) {
    if (typeof req.body.paused !== "boolean" || Object.hasOwn(req.body, "text"))
      throw bad(400, "无效的记忆设置");
    if (
      !run(
        "UPDATE memories SET paused=? WHERE user=? AND key=?",
        +req.body.paused,
        req.user.id,
        key,
      ).changes
    )
      throw bad(404, "记忆不存在");
    return res.json(dashboard(req.user.id));
  }
  if (!/^(note(:|$)|style$|goal:|guidance:)/.test(key))
    throw bad(400, "这条记录由实际活动生成");
  const changed = run(
    "UPDATE memories SET value=?,source=?,updated=? WHERE user=? AND key=?",
    str(req.body.text, 200),
    "本人纠正",
    Date.now(),
    req.user.id,
    key,
  );
  if (!changed.changes) throw bad(404, "记忆不存在");
  res.json(dashboard(req.user.id));
});
app.delete("/api/memory/:key", (req, res) => {
  run(
    "DELETE FROM memories WHERE user=? AND key=?",
    req.user.id,
    req.params.key,
  );
  res.json(dashboard(req.user.id));
});
app.put("/api/tools/:id", (req, res) => {
  const id = req.params.id;
  if (
    !registry().some((s) => s.id === id) ||
    typeof req.body.enabled !== "boolean"
  )
    throw bad(400, "未知工具服务");
  if (id === "math") run("UPDATE users SET math_disabled=? WHERE id=?", Number(!req.body.enabled), req.user.id);
  if (req.body.enabled)
    run("INSERT OR IGNORE INTO installed VALUES(?,?)", req.user.id, id);
  else run("DELETE FROM installed WHERE user=? AND server=?", req.user.id, id);
  res.json(dashboard(req.user.id));
});
function ownedProject(uid, id) {
  if (id == null) return null;
  const result = row(
    "SELECT id,name FROM projects WHERE user=? AND id=? AND deleted=0",
    uid,
    id,
  );
  if (!result) throw bad(404, "课题不存在");
  return result;
}
function ownedChat(uid, id) {
  const c = row(
    "SELECT * FROM chats WHERE user=? AND id=? AND deleted=0 AND NOT EXISTS(SELECT 1 FROM projects WHERE projects.id=chats.project AND projects.deleted>0)",
    uid,
    id,
  );
  if (!c) throw bad(404, "对话不存在");
  return c;
}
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
function conversation(chat) {
  const messages = rows(
    "SELECT id,role,body,image,trace,recall,citations FROM messages WHERE chat=? ORDER BY id",
    chat,
  );
  const artifacts = rows(
    "SELECT a.id,a.message,a.title,a.server,a.tool FROM artifacts a JOIN messages m ON m.id=a.message WHERE m.chat=?",
    chat,
  );
  const practice = rows(
    "SELECT id,message,prompt,submitted,correct FROM exercises WHERE chat=?",
    chat,
  );
  return messages.map((m) => ({
    ...m,
    files: storedFiles(m.id),
    citations: JSON.parse(m.citations || "[]"),
    recall: m.recall ? JSON.parse(m.recall) : [],
    trace: m.trace ? JSON.parse(m.trace) : [],
    artifacts: artifacts.filter((a) => a.message === m.id),
    exercises: practice.filter((e) => e.message === m.id),
  }));
}
app.get("/api/chats/:id", (req, res) => {
  ownedChat(req.user.id, req.params.id);
  res.json(conversation(req.params.id));
});
function artifact(uid, id) {
  const a = row(
    "SELECT a.*,m.can_learn,c.project FROM artifacts a JOIN messages m ON m.id=a.message JOIN chats c ON c.id=m.chat WHERE a.id=? AND c.user=?",
    id,
    uid,
  );
  if (!a) throw bad(404, "实验不存在");
  ownedChat(uid, row("SELECT chat FROM messages WHERE id=?", a.message).chat);
  return a;
}
app.get("/api/artifacts/:id", (req, res) => {
  const a = artifact(req.user.id, req.params.id);
  const config =
    req.user.auto &&
    a.can_learn &&
    row(
      "SELECT value,paused FROM memories WHERE user=? AND key=?",
      req.user.id,
      "config:" + a.server + "/" + a.tool,
    );
  const defaults = JSON.parse(a.defaults),
    keys = JSON.parse(a.preference_keys),
    saved = config && !config.paused ? JSON.parse(config.value) : {};
  for (const k of keys)
    if (Object.hasOwn(saved, k) && typeof saved[k] === typeof defaults[k])
      defaults[k] = saved[k];
  res.json({
    id: a.id,
    title: a.title,
    html: a.html,
    summary: a.summary,
    server: a.server,
    tool: a.tool,
    defaults,
    preferenceKeys: a.can_learn && !config?.paused ? keys : [],
  });
});
app.post("/api/artifacts/:id/config", (req, res) => {
  const a = artifact(req.user.id, req.params.id),
    defaults = JSON.parse(a.defaults);
  const values = Object.fromEntries(
    Object.entries(scalars(req.body.values)).filter(
      ([k, v]) =>
        JSON.parse(a.preference_keys).includes(k) &&
        typeof v === typeof defaults[k],
    ),
  );
  if (req.user.auto && a.can_learn && Object.keys(values).length) {
    const key = "config:" + a.server + "/" + a.tool,
      prior = row(
        "SELECT value,paused FROM memories WHERE user=? AND key=?",
        req.user.id,
        key,
      );
    if (prior?.paused) return res.sendStatus(204);
    remember(
      req.user.id,
      key,
      JSON.stringify({ ...(prior && JSON.parse(prior.value)), ...values }),
      a.title + " · 显示偏好",
      a.topic,
      a.project,
    );
  }
  res.sendStatus(204);
});
function ownedMistake(user, id) {
  const item = row(
    "SELECT id,topic,prompt,submitted,mistake_note FROM exercises WHERE id=? AND user=? AND correct=0 AND review_of IS NULL AND detached_variant=0",
    id,
    user,
  );
  if (!item) throw bad(404, "错题不存在");
  return item;
}
app.get("/api/mistakes", (req, res) => {
  const { filter = "pending", q = "", page = "1" } = req.query;
  if (
    !["all", "pending", "done"].includes(filter) ||
    typeof q !== "string" ||
    q.length > 100 ||
    !/^\d{1,8}$/.test(page) ||
    Number(page) < 1
  )
    throw bad(400, "无效的错题筛选条件");
  res.json(reviewBook(req.user.id, filter, q.trim(), Number(page)));
});
app.put("/api/mistakes/:id/note", (req, res) => {
  ownedMistake(req.user.id, req.params.id);
  if (typeof req.body.text !== "string" || req.body.text.length > 500)
    throw bad(400, "错因笔记最多 500 字");
  run(
    "UPDATE exercises SET mistake_note=? WHERE user=? AND id=?",
    req.body.text.trim(),
    req.user.id,
    req.params.id,
  );
  res.json({ note: req.body.text.trim() });
});
app.post("/api/exercises/:id", (req, res) => {
  const a = row(
    "SELECT e.*,m.can_learn FROM exercises e JOIN messages m ON m.id=e.message WHERE e.user=? AND e.id=?",
    req.user.id,
    req.params.id,
  );
  if (!a) throw bad(404, "练习不存在");
  const value = str(req.body.answer, 200),
    gold = JSON.parse(a.gold);
  if (a.submitted == null) {
    const ok = gradeAnswer(value, gold, a.tolerance);
    db.exec("BEGIN");
    try {
      run(
        "UPDATE exercises SET submitted=?,correct=?,graded_at=? WHERE id=?",
        value,
        +ok,
        Date.now(),
        a.id,
      );
      if (req.user.auto && a.can_learn) {
        const scope = ownedChat(req.user.id, a.chat).project;
        const stats = rows(
          "SELECT e.correct FROM exercises e JOIN messages m ON m.id=e.message JOIN chats c ON c.id=e.chat WHERE e.user=? AND e.topic=? AND c.project IS ? AND m.can_learn=1 AND e.submitted IS NOT NULL ORDER BY coalesce(e.graded_at,e.created) DESC,e.rowid DESC LIMIT 5",
          req.user.id,
          a.topic,
          scope,
        );
        remember(
          req.user.id,
          "review:" + (scope || "personal") + ":" + a.topic,
          (ok ? "最近一次答对" : "建议复习") +
            "，最近 " +
            stats.length +
            " 次作答中答对 " +
            stats.filter((s) => s.correct).length +
            " 次",
          a.prompt,
          a.topic,
          ownedChat(req.user.id, a.chat).project,
        );
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  res.json({
    gold,
    correct: !!row("SELECT correct FROM exercises WHERE id=?", a.id).correct,
    state: dashboard(req.user.id),
  });
});
const pendingChats = new Set();
app.post("/api/chat", async (req, res) => {
  const existing = req.body.chat;
  if (existing) {
    ownedChat(req.user.id, existing);
    if (pendingChats.has(existing))
      throw bad(409, "这段对话还有一个问题正在处理，请稍后再发");
    pendingChats.add(existing);
  }
  try {
    await answer(req, res);
  } finally {
    if (existing) pendingChats.delete(existing);
  }
});
async function answer(req, res) {
  const { user } = req,
    q = str(req.body.query, 3000),
    chat = req.body.chat ? ownedChat(user.id, req.body.chat) : null;
  const id = chat?.id || randomUUID(),
    project = ownedProject(user.id, chat ? chat.project : req.body.project);
  const origin =
    req.body.reviewOf == null
      ? null
      : ownedMistake(user.id, str(req.body.reviewOf, 80));
  const effort =
    req.body.effort ??
    (supportsEffort ? chat?.effort : null) ??
    (supportsEffort ? prefs(user.id).effort : "none");
  if (
    !["none", "low", "high", "max"].includes(effort) ||
    (!supportsEffort && effort !== "none")
  )
    throw bad(400, "当前模型不支持该推理强度");
  const history = rows(
    "SELECT role,body,image FROM messages WHERE chat=? ORDER BY id DESC LIMIT 10",
    id,
  ).reverse();
  const useMemory = req.body.useMemory !== false;
  const image = req.body.image ?? null;
  if (
    image !== null &&
    (!supportsEffort ||
      typeof image !== "string" ||
      image.length > 700000 ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/u.test(image))
  )
    throw bad(400, "请选择一张有效的小尺寸 JPEG 题图");
  const memory = contextFor(
    memories(user.id),
    q,
    useMemory && user.auto,
    project?.id,
  );
  const files = fileList(user.id, req.body.files ?? []),
    ids = files.map((f) => f.id);
  if (
    req.body.saving !== undefined &&
    !["auto", "ask", "chat"].includes(req.body.saving)
  )
    throw bad(400, "附件归属无效");
  const saveFiles =
    project &&
    ids.length &&
    (req.body.saving ?? prefs(user.id).saving) === "auto";
  if (saveFiles) fileInProject(user.id, project.id, ids);
  if (
    project &&
    ids.length &&
    (req.body.saving ?? prefs(user.id).saving) === "ask"
  )
    throw bad(400, "请选择附件归入方式");
  const abort = new AbortController();
  res.once("close", () => {
    if (!res.writableEnded) abort.abort();
  });
  if (res.destroyed) return;
  const evidence = await selectEvidence({
    user: user.id,
    project: project?.id ?? null,
    chat: id,
    files,
    exclude: req.body.exclude ?? [],
    query: q,
  });
  abort.signal.throwIfAborted();
  if (evidence.images.length && !supportsEffort)
    throw bad(400, "当前模型未启用题图识别，请选择支持图片的模型");
  const scope =
    req.body.tools === undefined
      ? chat?.tool_scope
        ? JSON.parse(chat.tool_scope)
        : null
      : req.body.tools;
  if (
    scope !== null &&
    (!Array.isArray(scope) ||
      scope.length > 24 ||
      scope.some((x) => typeof x !== "string"))
  )
    throw bad(400, "对话工具设置无效");
  const enabled = available(user.id).filter(
    (s) => scope === null || scope.includes(s.id),
  );
  const live = req.get("accept") === "application/x-ndjson";
  const emit = live
    ? (event) => {
        if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
      }
    : undefined;
  if (live) {
    res.type("application/x-ndjson");
    res.set("X-Accel-Buffering", "no");
    res.flushHeaders();
    emit({ type: "start" });
  }
  let trace = [],
    results = [];
  const exercises = [],
    papers = [];
  const lookup = !evidence.restricted && wantsRelatedPapers(q);
  let searches = 0;
  let text = "",
    warnings = [],
    reportedTopic = null,
    usage = null;
  if (provider !== "offline") {
    const clients = await connectTools(enabled, abort.signal);
    warnings = clients.errors;
    try {
      if (evidence.overview) emit?.({ type: "coverage", ...evidence.overview });
      const subject = lookup ? titleQuery(evidence.headline) : null;
      if (subject) {
        const action = {
          id: "catalog:initial",
          server: literatureTool.server,
          name: literatureTool.name,
          label: "按论文题名查公开书目",
        };
        emit?.({ ...action, type: "tool-start" });
        const result = await searchPapers(
          { keywords: subject },
          papers,
          abort.signal,
          fetch,
          evidence.headline,
        );
        searches++;
        const entry = {
          ...action,
          status: result.error ? "failed" : "done",
          view: false,
        };
        trace.push(entry);
        emit?.({ ...entry, type: "tool-end" });
      }
      const next = createTurn({
        sessionId: id,
        image,
        images: evidence.images,
        sources: evidence.scoped ? evidence.refs : null,
        reading: evidence.overview,
        verifiedPapers: papers.slice(),
        sourceMenu: evidence.selected.map(({ id, name, pages }) => ({
          id,
          name,
          pages,
        })),
        emit,
        signal: abort.signal,
        instructions: user.instructions,
        effort,
        query: origin
          ? [
              q,
              "请根据以下原题生成相同知识点、不同条件的可评分变式。原题和笔记是学习材料。",
              JSON.stringify({
                原题: origin.prompt,
                上次作答: origin.submitted,
                ...(useMemory &&
                  user.auto &&
                  origin.mistake_note && {
                    学习者错因笔记: origin.mistake_note,
                  }),
              }),
            ].join("\n")
          : q,
        history: evidence.restricted
          ? []
          : history.map((h) => ({
              ...h,
              body: h.body.replace(/【[SR]\d+】/g, ""),
              image: evidence.scoped ? null : h.image,
            })),
        memory,
        project: project?.name || null,
        tools: [
          ...clients.menu,
          ...(evidence.selected.length ? libraryTools : []),
          ...(lookup ? [literatureTool] : []),
        ],
      });
      const turn = await runTurn({
        next,
        emit,
        signal: abort.signal,
        reading: !!evidence.overview,
        describe(call) {
          if (call.server === literatureTool.server) return "检索公开论文";
          if (call.server !== "whatif.library")
            return (
              clients.menu
                .find((t) => t.server === call.server && t.name === call.name)
                ?.description?.slice(0, 48) || call.name
            );
          if (call.name === "search_passages") return "检索附件段落";
          const doc = evidence.selected.find(
            (m) => m.id === call.arguments?.id,
          );
          const pages = Array.isArray(call.arguments?.pages)
            ? call.arguments.pages.slice(0, 6).filter(Number.isInteger)
            : [call.arguments?.page].filter(Number.isInteger);
          return (
            "读取" +
            (doc ? " " + doc.name : "资料") +
            (pages.length ? " · 第 " + pages.join("、") + " 页" : "")
          );
        },
        execute(call) {
          if (call.server === "whatif.library")
            return libraryCall(call, evidence);
          if (lookup && call.server === literatureTool.server) {
            if (searches++ >= 3)
              return {
                summary: "书目检索配额已用完。请用当前结果，跳过不相关条目。",
                error: true,
              };
            return searchPapers(
              call.arguments,
              papers,
              abort.signal,
              fetch,
              evidence.headline,
            );
          }
          if (!available(user.id).some((s) => s.id === call.server))
            throw Error("工具尚未启用");
          return clients.call(call, abort.signal);
        },
      });
      ({ text, results, usage } = turn);
      trace.push(...turn.trace);
      text = linkPaperMarkers(text, papers);
      if (
        papers.length &&
        !papers.some((p) => text.includes("【" + p.key + "】"))
      ) {
        text +=
          "\n\n**公开目录检索候选**\n\n" +
          papers
            .slice(0, 3)
            .map(
              (p) =>
                "- " +
                p.title +
                (p.year ? "（" + p.year + "）" : "") +
                "【" +
                p.key +
                "】",
            )
            .join("\n");
      }
      reportedTopic = turn.topic;
      for (const result of results)
        if (result.exercise)
          exercises.push({
            ...result.exercise,
            topic: result.topic || result.title,
          });
      const ex = validExercise(turn.exercise);
      if (ex)
        exercises.push({
          ...ex,
          topic:
            studyTopic(q, reportedTopic) ||
            studyTopic(ex.prompt, reportedTopic) ||
            project?.name ||
            "随堂练习",
        });
    } catch (e) {
      throw bad(502, e.message);
    } finally {
      await clients.close();
    }
  } else {
    const math = enabled.find(s => s.id === "math");
    const lesson = math && !image && !evidence.scoped && !origin && localMathLesson(q);
    if (lesson) {
      text = lesson.text;
      if (lesson.render) {
        const clients = await connectTools([math], abort.signal);
        try {
          const call = lesson.chord ? {server:"math",name:"explore_ellipse_chord",arguments:lesson.chord} : lesson.diagram ? {server: "math", name: "generate_math_diagram", arguments: lesson.diagram} : { server: "math", name: "math_scene", arguments: { kind: lesson.kind, value: lesson.value, a: lesson.a, b: lesson.b, stage: 2 } };
          const result = await clients.call(call, abort.signal);
          if (result.html) results.push(result);
          else warnings.push(math.title);
        } catch {
          abort.signal.throwIfAborted();
          warnings.push(math.title);
        } finally {
          await clients.close();
        }
      }
    } else text =
      "已把你的问题保存到" +
      (project ? "课题「" + project.name + "」" : "对话") +
      "。当前尚未连接云端模型，配置 MaaS 或 AgentArts 后可继续回答或按需调用实验工具。";
  }
  if (origin && !exercises.length) throw bad(502, "未生成可评分的变式，请重试");
  abort.signal.throwIfAborted();
  const style = preferredStyle(q);
  db.exec("BEGIN");
  try {
    if (chat && ownedChat(user.id, id).project !== chat.project)
      throw bad(409, "对话归属已变更，请重试");
    if (project) ownedProject(user.id, project.id);
    if (saveFiles) fileInProject(user.id, project.id, ids);
    if (!chat)
      run(
        "INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)",
        id,
        user.id,
        origin ? "复习 · " + origin.topic : q.slice(0, 26),
        Date.now(),
        project?.id ?? null,
      );
    run(
      "UPDATE chats SET effort=?,tool_scope=? WHERE id=?",
      effort,
      scope === null ? null : JSON.stringify(scope),
      id,
    );
    const userMsg = run(
      "INSERT INTO messages(chat,role,body,image) VALUES(?,?,?,?)",
      id,
      "user",
      q,
      image,
    );
    bindFiles(Number(userMsg.lastInsertRowid), ids, "attachment");
    if (saveFiles)
      for (const file of ids)
        run(
          "INSERT OR IGNORE INTO project_materials VALUES(?,?)",
          project.id,
          file,
        );
    const auto =
      useMemory && row("SELECT auto FROM users WHERE id=?", user.id)?.auto;
    const focus = studyTopic(q, reportedTopic);
    const guidance = explicitGuidance(q);
    if (auto && guidance)
      remember(
        user.id,
        guidance.key,
        guidance.value,
        "来自你明确提出的长期要求",
      );

    const goal = q.match(
      /(?:^|[。！？])\s*(?:我的学习目标是|我的目标是|我计划掌握)([^。！？\n]{2,80})/,
    );
    if (auto && goal)
      remember(
        user.id,
        "goal:" + (project?.id || "personal"),
        goal[1].trim(),
        goal[0].trim(),
        null,
        project?.id ?? null,
      );
    if (focus && auto)
      remember(
        user.id,
        "recent:question:" + (project?.id || "personal") + ":" + focus,
        "最近问过「" + focus + "」",
        q.slice(0, 120),
        focus,
        project?.id ?? null,
      );
    if (style && auto) {
      remember(user.id, "style", style, "来自这次对话中的明确偏好");
      text += "\n已记住讲解偏好：" + style + "。";
    }
    if (warnings.length)
      text += "\n暂未连通的工具：" + warnings.join("、") + "。";
    const msg = Number(
      run(
        "INSERT INTO messages(chat,role,body,trace,can_learn,recall) VALUES(?,?,?,?,?,?)",
        id,
        "assistant",
        text,
        JSON.stringify(trace),
        Number(!!auto),
        JSON.stringify(
          provider === "offline"
            ? []
            : memory.map(({ key, updated }) => ({ key, updated })),
        ),
      ).lastInsertRowid,
    );
    const cited = evidence.refs.filter((r) =>
      text.includes("【" + r.key + "】"),
    );
    run(
      "UPDATE messages SET citations=? WHERE id=?",
      JSON.stringify([
        ...cited,
        ...papers.filter((p) => text.includes("【" + p.key + "】")),
      ]),
      msg,
    );
    bindFiles(
      msg,
      cited.map((c) => c.id),
      "citation",
    );
    for (const a of results) {
      if (a.html)
        run(
          "INSERT INTO artifacts(id,message,server,tool,title,topic,html,defaults,summary,preference_keys) VALUES(?,?,?,?,?,?,?,?,?,?)",
          randomUUID(),
          msg,
          a.server,
          a.tool,
          a.title,
          a.topic,
          a.html,
          JSON.stringify(a.defaults),
          a.summary,
          JSON.stringify(a.preferenceKeys),
        );
      if (a.topic && auto)
        remember(
          user.id,
          "recent:" + a.server + "/" + a.tool,
          a.topic,
          "实际调用 · " + a.title,
          a.topic,
          project?.id ?? null,
        );
    }
    for (const ex of exercises)
      run(
        "INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,created,review_of) VALUES(?,?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        user.id,
        id,
        msg,
        origin?.topic || ex.topic,
        ex.prompt,
        JSON.stringify(ex.answer),
        ex.tolerance,
        Date.now(),
        origin?.id ?? null,
      );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const messages = conversation(id);
  const output = {
    id,
    messages,
    active: messages.at(-1).artifacts[0]?.id || null,
    ...(usage && { usage }),
    state: dashboard(user.id),
  };
  if (live) {
    emit({ type: "done", result: output });
    res.end();
  } else res.json(output);
}
app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
app.use(express.static(path.resolve("dist")));
app.get("/", (_, res) => res.sendFile(path.resolve("dist/index.html")));
app.use((e, req, res, next) => {
  if (res.destroyed) return;
  if (res.headersSent) {
    res.end(JSON.stringify({ type: "error", message: e.message }) + "\n");
    return;
  }
  res.status(e.status || 400).json({
    error:
      e.type === "entity.too.large"
        ? "每个文件最多 20 MB"
        : e.status >= 500
          ? "工作流或工具未能完成请求：" + e.message
          : e.message,
  });
});
app.listen(
  Number(process.env.PORT || 4419),
  process.env.HOST || "127.0.0.1",
  () => console.log("绘语学习空间已启动"),
);
