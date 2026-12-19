import { createHash, randomUUID } from "node:crypto";
import { conversation } from "./conversation.mjs";
import { bad, ownedChat, requireIdle } from "./http-input.mjs";
import { answer } from "./lesson-router.mjs";
import { bindFiles } from "./materials.mjs";
import { bindQuestions } from "./question-selections.mjs";
import { chatRun, launchRun, newRun, publicRun, runForRequest, stopRun, watchRun } from "./runs.mjs";
import { atomic, dashboard, row, run } from "./store.mjs";
import { prepareTurn } from "./turn-input.mjs";

function submissionKey(value) {
  if (typeof value !== "string" || !/^[\w-]{16,100}$/.test(value))
    throw bad(400, "缺少有效的提交编号");
  return value;
}

// An open editor can outlive its login in another tab. The optional guard
// belongs to the session, not the generation options or idempotency key.
function acceptRun(user, { accountKey, ...body }) {
  if (accountKey !== undefined && accountKey !== user.id)
    throw bad(409, "账号已经切换，请回到原账号再发送。");
  submissionKey(body.requestId);
  const signature = createHash("sha256")
    .update(JSON.stringify(body))
    .digest("hex");
  let def, context, continued;
  atomic(() => {
    def = runForRequest(user.id, body.requestId);
    if (def) {
      ownedChat(user.id, def.chat);
      if (signature !== def.signature)
        throw bad(409, "这次提交的内容已经变更，请重新发送");
      return;
    }
    if (body.resume) {
      const prior = chatRun(body.resume);
      if (!prior || prior.owner !== user.id) throw bad(404, "生成记录不存在");
      ownedChat(user.id, prior.chat);
      requireIdle(prior.chat);
      if (
        !publicRun(prior).canContinue ||
        row("SELECT max(id) AS last FROM messages WHERE chat=?", prior.chat)
          .last !== prior.reply
      )
        throw bad(409, "请从对话最新一轮继续");
      continued = { ...prior, ...JSON.parse(prior.checkpoint) };
    }
    const options = continued
      ? {
          ...JSON.parse(continued.options),
          chat: continued.chat,
          effort: body.effort ?? continued.effort,
        }
      : { ...body };
    delete options.requestId;
    context = prepareTurn(user, options, continued);
    if (context.experiment) options.experiment = context.experiment;
    else delete options.experiment;
    const {
      id,
      chat,
      project,
      origin,
      q,
      image,
      ids,
      saveFiles,
      effort,
      scope,
      useMemory,
    } = context;
    if (chat) requireIdle(id);
    else
      run(
        "INSERT INTO chats(id,user,title,created,project) VALUES(?,?,?,?,?)",
        id,
        user.id,
        origin ? "复习 · " + origin.topic : q.length > 38 ? Array.from(q).slice(0, 36).join("").replace(/[，、。 ]+$/,"") + "…" : q,
        Date.now(),
        project?.id ?? null,
      );
    run(
      "UPDATE chats SET effort=?,tool_scope=? WHERE id=?",
      effort,
      scope === null ? null : JSON.stringify(scope),
      id,
    );
    const question =
      continued?.question ??
      Number(
        run(
          "INSERT INTO messages(chat,role,body,image) VALUES(?,?,?,?)",
          id,
          "user",
          q,
          image,
        ).lastInsertRowid,
      );
    bindFiles(question, ids, "attachment");
    bindQuestions(question, context.questionSelections);
    if (saveFiles)
      for (const file of ids)
        run(
          "INSERT OR IGNORE INTO project_materials VALUES(?,?)",
          project.id,
          file,
        );
    const reply = Number(
      run(
        "INSERT INTO messages(chat,role,body,can_learn) VALUES(?,?,?,?)",
        id,
        "assistant",
        "",
        Number(!!(user.auto && useMemory)),
      ).lastInsertRowid,
    );
    def = newRun({
      owner: user.id,
      chat: id,
      question,
      reply,
      key: body.requestId,
      signature,
      effort,
      options,
    });
  });
  if (context) launchRun(def, (work) => answer(context, def, work, continued));
  return def;
}
function ownedRun(user, id) {
  const entry = chatRun(id);
  if (!entry || entry.owner !== user) throw bad(404, "生成记录不存在");
  ownedChat(user, entry.chat);
  return entry;
}
function attachStream(res) {
  res.type("application/x-ndjson");
  res.set("X-Accel-Buffering", "no");
  res.flushHeaders();
}
function streamObserver(res) {
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  return controller.signal;
}
function writeFrame(res, event) {
  if (!res.destroyed && !res.writableEnded)
    res.write(JSON.stringify(event) + "\n");
}

function submissionResult(entry) {
  return {
    run: publicRun(entry),
    messages: conversation(entry.chat),
    state: dashboard(entry.owner),
  };
}

export function chatRoutes(app) {
  app.post("/api/chat/runs", (req, res) => {
    res.status(202).json(submissionResult(acceptRun(req.user, req.body ?? {})));
  });
  // A disconnected client may no longer be allowed to replay the original
  // request. Look up a committed submission without ever starting a new run.
  app.get("/api/chat/runs/by-request/:requestId", (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const owner = req.user.id;
    const entry = runForRequest(owner, submissionKey(req.params.requestId));
    if (!entry) return res.status(204).end();
    try {
      ownedChat(owner, entry.chat);
    } catch (error) {
      if (error.status === 404) return res.status(204).end();
      throw error;
    }
    res.json(submissionResult(entry));
  });
  app.get("/api/chat/runs/:id/events", async (req, res) => {
    const entry = ownedRun(req.user.id, req.params.id);
    const cursor = Number(req.query.after ?? 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0)
      throw bad(400, "无效的进度位置");
    attachStream(res);
    await watchRun({ id: entry.id, cursor }, streamObserver(res), (event) =>
      writeFrame(res, event),
    );
    res.end();
  });
  app.post("/api/chat/runs/:id/cancel", (req, res) => {
    const entry = ownedRun(req.user.id, req.params.id);
    stopRun(entry.id);
    res.status(202).json({ run: publicRun(chatRun(entry.id)) });
  });
  app.post("/api/chat", async (req, res) => {
    const entry = acceptRun(req.user, { ...req.body, requestId: req.body?.requestId ?? randomUUID() });
    const live = req.get("accept") === "application/x-ndjson";
    if (live) attachStream(res);
    const observer = streamObserver(res);
    await watchRun({ id: entry.id, cursor: 0 }, observer, (event) => {
      // Heartbeats keep an idle HTTP connection open. They have no sequence
      // number and never advance the persisted event cursor.
      if (live && event.type !== "finished")
        writeFrame(res, event);
    });
    if (observer.aborted) return;
    const settled = chatRun(entry.id);
    if (!["done", "partial"].includes(settled.status))
      throw bad(502, settled.reason);
    ownedChat(req.user.id, entry.chat);
    const messages = conversation(entry.chat);
    const output = {
      id: entry.chat,
      messages,
      active: messages.find(message => message.id === entry.reply)?.artifacts.at(-1)?.id || null,
      ...(settled.usage && { usage: JSON.parse(settled.usage) }),
      state: dashboard(req.user.id),
    };
    if (live) {
      writeFrame(res, { type: "done", result: output });
      res.end();
    } else res.json(output);
  });
}
