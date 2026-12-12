import { randomUUID } from "node:crypto";
import { atomic, db, row, rows, run } from "./store.mjs";
import { applyTurnEvent, emptyTurn } from "../shared/turn-state.mjs";

db.exec(`
CREATE TABLE IF NOT EXISTS chat_runs(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id),
  chat TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  question INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  reply INTEGER NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL, signature TEXT NOT NULL,
  effort TEXT NOT NULL, options TEXT NOT NULL,
  status TEXT NOT NULL, created INTEGER NOT NULL, lease INTEGER NOT NULL,
  cancel INTEGER NOT NULL DEFAULT 0, checkpoint TEXT, timeline TEXT,
  reason TEXT, usage TEXT, UNIQUE(owner,request_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS active_by_chat ON chat_runs(chat) WHERE status='running';
CREATE INDEX IF NOT EXISTS runs_activity ON chat_runs(owner,created) WHERE status='done';
CREATE INDEX IF NOT EXISTS runs_by_chat ON chat_runs(chat,reply);
CREATE INDEX IF NOT EXISTS active_by_lease ON chat_runs(lease) WHERE status='running';
CREATE TABLE IF NOT EXISTS chat_events(
  run TEXT NOT NULL REFERENCES chat_runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, frame TEXT NOT NULL,
  PRIMARY KEY(run,seq)
);
`);

const active = new Map();
const watchers = new Map();
const leaseWindow = 16000;

export function runForRequest(owner, key) {
  return row(
    "SELECT * FROM chat_runs WHERE owner=? AND request_key=?",
    owner,
    key,
  );
}
export function chatRun(id) {
  return row("SELECT * FROM chat_runs WHERE id=?", id);
}
export function publicRun(r) {
  return {
    id: r.id,
    chat: r.chat,
    message: r.reply,
    effort: r.effort,
    created: r.created,
    status: r.status,
    reason: r.reason,
    canContinue:
      !!r.checkpoint &&
      ["interrupted", "partial", "failed", "stopped"].includes(r.status),
    ...(r.timeline && { timeline: JSON.parse(r.timeline) }),
    ...(r.usage && { usage: JSON.parse(r.usage) }),
  };
}

export function newRun({
  owner,
  chat,
  question,
  reply,
  key,
  signature,
  effort,
  options,
}) {
  const id = randomUUID(),
    now = Date.now();
  run(
    `INSERT INTO chat_runs(id,owner,chat,question,reply,request_key,signature,effort,options,status,created,lease)
       VALUES (?,?,?,?,?,?,?,?,?,'running',?,?)`,
    id,
    owner,
    chat,
    question,
    reply,
    key,
    signature,
    effort,
    JSON.stringify(options),
    now,
    now + leaseWindow,
  );
  return chatRun(id);
}

function broadcast(id) {
  for (const reader of watchers.get(id) || []) reader();
}
function addEvent(id, seq, frame) {
  run(
    "INSERT INTO chat_events(run,seq,frame) VALUES(?,?,?)",
    id,
    seq,
    JSON.stringify(frame),
  );
}
function lastSeq(id) {
  return row(
    "SELECT coalesce(max(seq),0) AS seq FROM chat_events WHERE run=?",
    id,
  ).seq;
}

function settle(entry, outcome, timeline, seq, expired = false) {
  const frame = { type: "finished", ...outcome, at: Date.now(), seq: seq + 1 };
  const finalState = applyTurnEvent(timeline, frame);
  const settled = atomic(() => {
    const current = chatRun(entry.id);
    if (current?.status !== "running") return false;
    if (expired && (current.lease >= Date.now() || lastSeq(entry.id) !== seq))
      return false;
    addEvent(entry.id, frame.seq, frame);
    run(
      "UPDATE chat_runs SET status=?,timeline=?,reason=?,usage=? WHERE id=?",
      outcome.status,
      JSON.stringify(finalState),
      outcome.reason ?? null,
      outcome.usage ? JSON.stringify(outcome.usage) : null,
      entry.id,
    );
    if (outcome.status !== "done") {
      const text =
        finalState.parts.filter((part) => part.kind === "text").at(-1)?.text ||
        "";
      run(
        "UPDATE messages SET body=? WHERE id=? AND body=''",
        text,
        entry.reply,
      );
    }
    return true;
  });
  if (settled) broadcast(entry.id);
}

function recoverStale() {
  for (const entry of rows(
    "SELECT * FROM chat_runs WHERE status='running' AND lease<?",
    Date.now(),
  )) {
    if (active.has(entry.id)) continue;
    try {
      const events = rows(
        "SELECT seq,frame FROM chat_events WHERE run=? ORDER BY seq",
        entry.id,
      );
      const timeline = events.reduce(
        (state, { frame }) => applyTurnEvent(state, JSON.parse(frame)),
        emptyTurn(entry.created),
      );
      settle(
        entry,
        { status: "interrupted", reason: "工作台重启，已保留上次的进度" },
        timeline,
        events.at(-1)?.seq ?? 0,
        true,
      );
    } catch (error) {
      console.error("Could not recover chat run", error.message);
    }
  }
}

export function watchRun(entry, signal, send) {
  let cursor = entry.cursor,
    ended = false,
    timer,
    pulse;
  return new Promise((resolve) => {
    function finish() {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      clearInterval(pulse);
      signal.removeEventListener("abort", finish);
      watchers.get(entry.id)?.delete(read);
      if (!watchers.get(entry.id)?.size) watchers.delete(entry.id);
      resolve();
    }
    function read() {
      if (ended) return;
      const batch = rows(
        "SELECT seq,frame FROM chat_events WHERE run=? AND seq>? ORDER BY seq LIMIT 128",
        entry.id,
        cursor,
      );
      for (const event of batch) {
        cursor = event.seq;
        send(JSON.parse(event.frame));
      }
      if (batch.length === 128) setImmediate(read);
      else if (!active.has(entry.id) && chatRun(entry.id)?.status !== "running")
        finish();
    }
    if (signal.aborted) return finish();
    signal.addEventListener("abort", finish, { once: true });
    if (!watchers.has(entry.id)) watchers.set(entry.id, new Set());
    watchers.get(entry.id).add(read);
    timer = setInterval(read, 750);
    pulse = setInterval(() => send({ type: "heartbeat" }), 10000);
    read();
  });
}

export function launchRun(entry, executor) {
  const controller = new AbortController();
  let seq = lastSeq(entry.id),
    timeline = emptyTurn(entry.created),
    text = "",
    timer;
  function store(frame) {
    if (!active.has(entry.id)) return;
    const event = { ...frame, at: Date.now(), seq: ++seq };
    addEvent(entry.id, seq, event);
    timeline = applyTurnEvent(timeline, event);
    broadcast(entry.id);
  }
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!text) return;
    const batch = text;
    text = "";
    store({ type: "text", text: batch });
  }
  function emit(event) {
    if (controller.signal.aborted) return;
    if (event.type === "text") {
      text += event.text;
      timer ??= setTimeout(flush, 48);
    } else {
      flush();
      store(event);
    }
  }
  active.set(entry.id, controller);
  const lease = setInterval(() => {
    if (chatRun(entry.id)?.cancel) controller.abort();
    run(
      "UPDATE chat_runs SET lease=? WHERE id=? AND status='running'",
      Date.now() + leaseWindow,
      entry.id,
    );
  }, 3000);
  setImmediate(async () => {
    let outcome;
    try {
      outcome = await executor({
        signal: controller.signal,
        emit,
        checkpoint: (value) => {
          controller.signal.throwIfAborted();
          run(
            "UPDATE chat_runs SET checkpoint=? WHERE id=?",
            JSON.stringify(value),
            entry.id,
          );
        },
      });
    } catch (error) {
      outcome = controller.signal.aborted
        ? { status: "stopped", reason: "已停止生成" }
        : {
            status: "failed",
            reason:
              error.name === "TimeoutError"
                ? error.message
                : error.status
                  ? error.message
                  : "生成暂时中断，可以从已保留的内容继续",
          };
      if (!controller.signal.aborted)
        console.warn("Chat run interrupted:", error.message);
    } finally {
      flush();
      clearInterval(lease);
      active.delete(entry.id);
    }
    settle(entry, outcome, timeline, seq);
  });
}

export function stopRun(id) {
  run("UPDATE chat_runs SET cancel=1 WHERE id=? AND status='running'", id);
  active.get(id)?.abort();
}

recoverStale();
setInterval(recoverStale, 2500).unref();
