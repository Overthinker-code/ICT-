import { preferredStyle, contextFor, studyTopic } from "./memory.mjs";
import { registry, connectTools, scalars, validExercise } from "./tools.mjs";
import express from "express";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  dashboard,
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
import { invoke } from "./agent.mjs";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "40kb" }));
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
app.post("/api/memory", (req, res) => {
  const text = str(req.body.text, 200);
  remember(req.user.id, "note", text, "本人编辑");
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
  if (req.body.enabled)
    run("INSERT OR IGNORE INTO installed VALUES(?,?)", req.user.id, id);
  else run("DELETE FROM installed WHERE user=? AND server=?", req.user.id, id);
  res.json(dashboard(req.user.id));
});
function ownedProject(uid, id) {
  if (id == null) return null;
  const result = row(
    "SELECT id,name FROM projects WHERE user=? AND id=?",
    uid,
    id,
  );
  if (!result) throw bad(404, "课题不存在");
  return result;
}
function ownedChat(uid, id) {
  const c = row("SELECT * FROM chats WHERE user=? AND id=?", uid, id);
  if (!c) throw bad(404, "对话不存在");
  return c;
}
app.post("/api/projects", (req, res) => {
  const id = randomUUID();
  run(
    "INSERT INTO projects VALUES(?,?,?,?)",
    id,
    req.user.id,
    str(req.body.name, 50),
    Date.now(),
  );
  res.json({ id, state: dashboard(req.user.id) });
});
app.patch("/api/projects/:id", (req, res) => {
  ownedProject(req.user.id, req.params.id);
  run(
    "UPDATE projects SET name=? WHERE id=?",
    str(req.body.name, 50),
    req.params.id,
  );
  res.json(dashboard(req.user.id));
});
app.patch("/api/chats/:id", (req, res) => {
  ownedChat(req.user.id, req.params.id);
  const p = ownedProject(req.user.id, req.body.project);
  run("UPDATE chats SET project=? WHERE id=?", p?.id ?? null, req.params.id);
  res.json(dashboard(req.user.id));
});
function conversation(chat) {
  const messages = rows(
    "SELECT id,role,body FROM messages WHERE chat=? ORDER BY id",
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
    "SELECT a.*,c.project FROM artifacts a JOIN messages m ON m.id=a.message JOIN chats c ON c.id=m.chat WHERE a.id=? AND c.user=?",
    id,
    uid,
  );
  if (!a) throw bad(404, "实验不存在");
  return a;
}
app.get("/api/artifacts/:id", (req, res) => {
  const a = artifact(req.user.id, req.params.id);
  const config =
    req.user.auto &&
    row(
      "SELECT value FROM memories WHERE user=? AND key=?",
      req.user.id,
      "config:" + a.server + "/" + a.tool,
    );
  const defaults = JSON.parse(a.defaults),
    keys = JSON.parse(a.preference_keys),
    saved = config ? JSON.parse(config.value) : {};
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
    preferenceKeys: keys,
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
  if (req.user.auto && Object.keys(values).length) {
    const key = "config:" + a.server + "/" + a.tool,
      prior = row(
        "SELECT value FROM memories WHERE user=? AND key=?",
        req.user.id,
        key,
      );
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
app.post("/api/exercises/:id", (req, res) => {
  const a = row(
    "SELECT * FROM exercises WHERE user=? AND id=?",
    req.user.id,
    req.params.id,
  );
  if (!a) throw bad(404, "练习不存在");
  const value = str(req.body.answer, 200),
    gold = JSON.parse(a.gold);
  if (a.submitted == null) {
    const ok =
      typeof gold === "number"
        ? Number.isFinite(Number(value)) &&
          Math.abs(Number(value) - gold) <= a.tolerance
        : value.toLowerCase() === gold.trim().toLowerCase();
    db.exec("BEGIN");
    try {
      run(
        "UPDATE exercises SET submitted=?,correct=? WHERE id=?",
        value,
        +ok,
        a.id,
      );
      if (req.user.auto) {
        const stats = rows(
          "SELECT correct FROM exercises WHERE user=? AND topic=? AND submitted IS NOT NULL ORDER BY created DESC LIMIT 5",
          req.user.id,
          a.topic,
        );
        remember(
          req.user.id,
          "review:" + a.topic,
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
  const history = rows(
    "SELECT role,body FROM messages WHERE chat=? ORDER BY id DESC LIMIT 10",
    id,
  ).reverse();
  const memory = contextFor(memories(user.id), q, user.auto, project?.id);
  const results = [],
    exercises = [];
  let text = "",
    warnings = [],
    reportedTopic = null;
  if (process.env.AGENTARTS_URL && process.env.AGENTARTS_KEY) {
    const clients = await connectTools(available(user.id));
    warnings = clients.errors;
    try {
      const observations = [];
      let count = 0;
      for (let i = 0; i < 3; i++) {
        const response = await invoke({
          sessionId: id,
          query: q,
          history,
          memory,
          project: project?.name || null,
          tools: clients.menu,
          observations,
        });
        if (!response.calls.length) {
          text = response.text;
          reportedTopic = response.topic;
          const ex = validExercise(response.exercise);
          if (ex)
            exercises.push({
              ...ex,
              topic:
                studyTopic(q, reportedTopic) || project?.name || "随堂练习",
            });
          break;
        }
        if (i === 2 || count + response.calls.length > 4)
          throw Error("本轮工具调用超出上限，请缩小问题范围");
        for (const call of response.calls) {
          if (!available(user.id).some((s) => s.id === call.server))
            throw Error("工具尚未安装");
          const result = await clients.call(call);
          count++;
          observations.push({
            server: result.server,
            tool: result.tool,
            summary: result.summary,
            has_view: !!result.html,
          });
          results.push(result);
          if (result.exercise)
            exercises.push({
              ...result.exercise,
              topic: result.topic || result.title,
            });
        }
      }
    } catch (e) {
      throw bad(502, e.message);
    } finally {
      await clients.close();
    }
  } else {
    text =
      "已把你的问题保存到" +
      (project ? "课题「" + project.name + "」" : "普通对话") +
      "。当前尚未连接云端模型，配置 AgentArts 后可继续回答或按需调用实验工具。";
  }
  const style = preferredStyle(q);
  db.exec("BEGIN");
  try {
    if (!chat)
      run(
        "INSERT INTO chats VALUES(?,?,?,?,?)",
        id,
        user.id,
        q.slice(0, 26),
        Date.now(),
        project?.id ?? null,
      );
    run("INSERT INTO messages(chat,role,body) VALUES(?,?,?)", id, "user", q);
    const auto = row("SELECT auto FROM users WHERE id=?", user.id)?.auto;
    const focus = studyTopic(q, reportedTopic);
    if (focus && auto)
      remember(
        user.id,
        "recent:question:" + focus,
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
        "INSERT INTO messages(chat,role,body) VALUES(?,?,?)",
        id,
        "assistant",
        text,
      ).lastInsertRowid,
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
        "INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,tolerance,created) VALUES(?,?,?,?,?,?,?,?,?)",
        randomUUID(),
        user.id,
        id,
        msg,
        ex.topic,
        ex.prompt,
        JSON.stringify(ex.answer),
        ex.tolerance,
        Date.now(),
      );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  const messages = conversation(id);
  res.json({
    id,
    messages,
    active: messages.at(-1).artifacts[0]?.id || null,
    state: dashboard(user.id),
  });
}
app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
app.use(express.static(path.resolve("dist")));
app.get("/", (_, res) => res.sendFile(path.resolve("dist/index.html")));
app.use((e, req, res, next) => {
  res.status(e.status || 400).json({
    error:
      e.status >= 500 ? "工作流或工具未能完成请求：" + e.message : e.message,
  });
});
app.listen(
  Number(process.env.PORT || 4419),
  process.env.HOST || "127.0.0.1",
  () => console.log("学习工作台已启动"),
);
