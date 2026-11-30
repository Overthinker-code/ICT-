import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  scrypt as hash,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { runtimeLabel, provider, modelId, supportsEffort } from "./model.mjs";
import { registry } from "./tools.mjs";
const scrypt = promisify(hash);
const filename = process.env.DB_PATH || ".data/workspace.sqlite";
mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(filename);
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,pass TEXT,auto INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user TEXT REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,created INTEGER);
CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,user TEXT REFERENCES users(id),title TEXT,created INTEGER,project TEXT REFERENCES projects(id));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,chat TEXT REFERENCES chats(id),role TEXT,body TEXT);
CREATE TABLE IF NOT EXISTS memories(user TEXT REFERENCES users(id),key TEXT,value TEXT,source TEXT,updated INTEGER,topic TEXT,project TEXT,PRIMARY KEY(user,key));
CREATE TABLE IF NOT EXISTS installed(user TEXT REFERENCES users(id),server TEXT,PRIMARY KEY(user,server));
CREATE TABLE IF NOT EXISTS artifacts(id TEXT PRIMARY KEY,message INTEGER REFERENCES messages(id),server TEXT,tool TEXT,title TEXT,topic TEXT,html TEXT,defaults TEXT,summary TEXT);
CREATE TABLE IF NOT EXISTS exercises(id TEXT PRIMARY KEY,user TEXT REFERENCES users(id),chat TEXT REFERENCES chats(id),message INTEGER REFERENCES messages(id),topic TEXT,prompt TEXT,gold TEXT,tolerance REAL,submitted TEXT,correct INTEGER,created INTEGER);
CREATE INDEX IF NOT EXISTS by_user_chat ON chats(user,created);
CREATE INDEX IF NOT EXISTS by_chat_message ON messages(chat,id);`);
if (
  !db
    .prepare("PRAGMA table_info(artifacts)")
    .all()
    .some((c) => c.name === "preference_keys")
) {
  db.exec(
    "ALTER TABLE artifacts ADD COLUMN preference_keys TEXT NOT NULL DEFAULT '[]'",
  );
}
for (const [table, columns] of Object.entries({
  messages: {
    image: "TEXT",
    trace: "TEXT",
    recall: "TEXT",
    can_learn: "INTEGER NOT NULL DEFAULT 1",
  },
  users: { instructions: "TEXT NOT NULL DEFAULT ''" },
  chats: {
    archived: "INTEGER DEFAULT 0",
    pinned: "INTEGER DEFAULT 0",
    effort: "TEXT DEFAULT 'none'",
  },
})) {
  const existing = db.prepare("PRAGMA table_info(" + table + ")").all();
  for (const [name, definition] of Object.entries(columns))
    if (!existing.some((c) => c.name === name))
      db.exec(
        "ALTER TABLE " + table + " ADD COLUMN " + name + " " + definition,
      );
}
export function run(sql, ...args) {
  return db.prepare(sql).run(...args);
}
export function row(sql, ...args) {
  return db.prepare(sql).get(...args);
}
export function rows(sql, ...args) {
  return db.prepare(sql).all(...args);
}
export async function password(raw, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + (await scrypt(raw, salt, 64)).toString("hex");
}
export async function matches(raw, encoded) {
  if (!encoded) return false;
  const guess = await password(raw, encoded.split(":")[0]);
  return timingSafeEqual(Buffer.from(guess), Buffer.from(encoded));
}
const digest = (t) => createHash("sha256").update(t).digest("hex");
export function loginCookie(res, user) {
  const token = randomBytes(32).toString("hex"),
    age = 1000 * 60 * 60 * 24 * 14;
  run(
    "INSERT INTO sessions VALUES(?,?,?)",
    digest(token),
    user,
    Date.now() + age,
  );
  res.cookie("gw_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "1",
    maxAge: age,
    path: "/",
  });
}
export function session(req) {
  const token = (req.headers.cookie || "").match(
    /(?:^|;\s*)gw_session=([0-9a-f]{64})(?:;|$)/,
  )?.[1];
  return token
    ? row(
        "SELECT u.*,s.token FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND expires>?",
        digest(token),
        Date.now(),
      )
    : null;
}
export function guest(res) {
  const id = randomUUID();
  run("INSERT INTO users(id) VALUES(?)", id);
  loginCookie(res, id);
  return id;
}
export function remember(
  user,
  key,
  value,
  source,
  topic = null,
  project = null,
) {
  run(
    "INSERT INTO memories VALUES(?,?,?,?,?,?,?) ON CONFLICT(user,key) DO UPDATE SET value=excluded.value,source=excluded.source,updated=excluded.updated,topic=excluded.topic,project=excluded.project",
    user,
    key,
    value,
    source,
    Date.now(),
    topic,
    project,
  );
}
export function memories(id) {
  return rows(
    "SELECT key,value,source,updated,topic,project FROM memories WHERE user=? ORDER BY updated DESC",
    id,
  );
}
export function available(id) {
  const ids = rows("SELECT server FROM installed WHERE user=?", id).map(
    (s) => s.server,
  );
  return registry().filter((s) => ids.includes(s.id));
}
export function dashboard(id) {
  const u = row("SELECT name,auto,instructions FROM users WHERE id=?", id),
    installed = new Set(available(id).map((s) => s.id));
  return {
    user: { name: u.name, auto: !!u.auto, instructions: u.instructions },
    runtime: runtimeLabel,
    provider,
    supportsEffort,
    model: ["maas", "agentarts-sdk"].includes(provider) ? modelId : null,
    tools: registry().map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description || "",
      installed: installed.has(s.id),
    })),
    projects: rows(
      "SELECT id,name FROM projects WHERE user=? ORDER BY created DESC",
      id,
    ),
    chats: rows(
      "SELECT id,title,project,pinned,effort,archived FROM chats WHERE user=? ORDER BY pinned DESC,created DESC",
      id,
    ),
    memories: memories(id),
    attempts: rows(
      "SELECT id,chat,topic,prompt,correct,created FROM exercises WHERE user=? AND submitted IS NOT NULL ORDER BY created DESC LIMIT 40",
      id,
    ),
  };
}
