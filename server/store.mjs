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
  memories: { paused: "INTEGER NOT NULL DEFAULT 0" },
  exercises: {
    review_of: "TEXT REFERENCES exercises(id)",
    graded_at: "INTEGER",
    mistake_note: "TEXT NOT NULL DEFAULT ''",
  },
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
db.exec(
  "CREATE INDEX IF NOT EXISTS exercise_review ON exercises(user,review_of,graded_at DESC)",
);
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
    "INSERT INTO memories(user,key,value,source,updated,topic,project) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user,key) DO UPDATE SET value=excluded.value,source=excluded.source,updated=excluded.updated,topic=excluded.topic,project=excluded.project",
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
    "SELECT key,value,source,updated,topic,project,paused FROM memories WHERE user=? ORDER BY updated DESC",
    id,
  );
}
export function available(id) {
  const ids = rows("SELECT server FROM installed WHERE user=?", id).map(
    (s) => s.server,
  );
  return registry().filter((s) => ids.includes(s.id));
}
// The newest graded variant determines the review state. Unanswered drafts do not count.
const reviewEntries = `WITH variants AS (
  SELECT review_of, correct, graded_at,
    count(*) OVER (PARTITION BY review_of) AS tries,
    row_number() OVER (PARTITION BY review_of ORDER BY graded_at DESC,rowid DESC) AS position
  FROM exercises WHERE user=? AND review_of IS NOT NULL AND submitted IS NOT NULL
), entries AS (
  SELECT e.id,e.user AS owner,e.chat,e.topic,e.prompt,e.submitted,e.gold,e.mistake_note AS note,e.created,
    c.project,p.name AS project_name,COALESCE(v.tries,0) AS tries,v.correct AS last_correct,
    COALESCE(v.graded_at,e.graded_at,e.created) AS touched
  FROM exercises e JOIN chats c ON c.id=e.chat LEFT JOIN projects p ON p.id=c.project
  LEFT JOIN variants v ON v.review_of=e.id AND v.position=1
  WHERE e.user=? AND e.correct=0 AND e.review_of IS NULL
)`;
export function reviewBook(id, filter, query, page) {
  const where = ` WHERE (?='all' OR (?='done')=COALESCE(last_correct,0))
 AND instr(lower(prompt||' '||topic||' '||COALESCE(project_name,'')||' '||note),lower(?))>0`;
  const args = [id, id, filter, filter, query],
    size = 12;
  const count = row(
    reviewEntries + " SELECT count(*) AS n FROM entries" + where,
    ...args,
  ).n;
  const current = Math.min(page, Math.max(1, Math.ceil(count / size)));
  const items = rows(
    reviewEntries +
      ` SELECT entries.*, (SELECT json_object('id',x.id,'chat',x.chat) FROM exercises x WHERE x.user=entries.owner AND x.review_of=entries.id AND x.submitted IS NULL ORDER BY x.created DESC,x.rowid DESC LIMIT 1) AS unfinished FROM entries` +
      where +
      " ORDER BY touched DESC,id LIMIT ? OFFSET ?",
    ...args,
    size,
    (current - 1) * size,
  ).map(({ gold, owner, unfinished, ...item }) => ({
    unfinished: unfinished ? JSON.parse(unfinished) : null,
    ...item,
    reference: JSON.parse(gold),
  }));
  return { items, count, page: current, pages: Math.ceil(count / size) };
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
      "SELECT c.id,c.title,c.project,c.pinned,c.effort,c.archived,(SELECT max(m.id) FROM messages m WHERE m.chat=c.id) AS activity FROM chats c WHERE user=? ORDER BY pinned DESC,activity DESC,c.created DESC",
      id,
    ),
    memories: memories(id),
    reviewCounts: row(
      reviewEntries +
        " SELECT count(*) AS total,count(CASE WHEN COALESCE(last_correct,0)=0 THEN 1 END) AS pending FROM entries",
      id,
      id,
    ),
    attempts: rows(
      "SELECT id,chat,topic,prompt,correct,created FROM exercises WHERE user=? AND submitted IS NOT NULL ORDER BY created DESC LIMIT 40",
      id,
    ),
  };
}
