import { activityTopic } from "./memory.mjs";
import { addPracticeFocus, studySources, permittedSource, todayCandidates } from "./study-sources.mjs";
import { chooseMethod, methodLabel } from "./methods.mjs";
import { progress } from "./steps.mjs";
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
import { runtimeLabel, provider, modelId, supportsEffort, hostedInference } from "./model.mjs";
import { registry } from "./tools.mjs";
const scrypt = promisify(hash);
const filename = process.env.DB_PATH || ".data/workspace.sqlite";
mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(filename);
db.exec(`PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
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
for (const [table, columns] of Object.entries({
  artifacts: {
    bookmarked_at: "INTEGER NOT NULL DEFAULT 0",
    library_removed_at: "INTEGER NOT NULL DEFAULT 0",
    library_purged: "INTEGER NOT NULL DEFAULT 0",
    library_title: "TEXT",
    lesson: "TEXT",
    scene: "TEXT",
    parent_artifact: "TEXT",
    evidence_selection: "TEXT",
    measurement_keys: "TEXT",
    optional_parameters: "TEXT",
    parameter_keys: "TEXT",
    quantities: "TEXT NOT NULL DEFAULT '{}'",
    preference_keys: "TEXT NOT NULL DEFAULT '[]'",
    measurements: "TEXT NOT NULL DEFAULT '{}'",
  },
  projects: { archived: "INTEGER DEFAULT 0", deleted: "INTEGER DEFAULT 0" },
  memories: {
    paused: "INTEGER NOT NULL DEFAULT 0",
    scope_locked: "INTEGER NOT NULL DEFAULT 0",
    pinned: "INTEGER NOT NULL DEFAULT 0",
    origin_chat: "TEXT",
    origin_message: "INTEGER",
    revision: "INTEGER NOT NULL DEFAULT 1",
    expires_at: "INTEGER",
  },
  exercises: {
    plan: "TEXT",
    import_key: "TEXT",
    answer_policy: "TEXT NOT NULL DEFAULT 'auto'",
    practice_kind: "TEXT NOT NULL DEFAULT 'original'",
    used_hint: "INTEGER NOT NULL DEFAULT 0",
    review_due: "INTEGER",
    deferred_until: "INTEGER",
    verified_at: "INTEGER",
    review_of: "TEXT REFERENCES exercises(id)",
    detached_variant: "INTEGER NOT NULL DEFAULT 0",
    graded_at: "INTEGER",
    mistake_note: "TEXT NOT NULL DEFAULT ''",
  },
  messages: {
    citations: "TEXT DEFAULT '[]'",
    image: "TEXT",
    trace: "TEXT",
    recall: "TEXT",
    can_learn: "INTEGER NOT NULL DEFAULT 1",
  },
  users: {
    preferences: "TEXT NOT NULL DEFAULT '{}'",
    instructions: "TEXT NOT NULL DEFAULT ''",
    track_topics:"INTEGER NOT NULL DEFAULT 1",
  },
  chats: {
    deleted: "INTEGER DEFAULT 0",
    tool_scope: "TEXT",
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
db.exec(`
CREATE TABLE IF NOT EXISTS materials(id TEXT PRIMARY KEY,user TEXT NOT NULL REFERENCES users(id),hash TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,original BLOB NOT NULL,created INTEGER NOT NULL,UNIQUE(user,hash));
CREATE TABLE IF NOT EXISTS material_pages(material TEXT REFERENCES materials(id) ON DELETE CASCADE,page INTEGER,body TEXT NOT NULL,ocr INTEGER DEFAULT 0,PRIMARY KEY(material,page));
CREATE TABLE IF NOT EXISTS project_materials(project TEXT REFERENCES projects(id) ON DELETE CASCADE,material TEXT REFERENCES materials(id) ON DELETE CASCADE,PRIMARY KEY(project,material));
CREATE TABLE IF NOT EXISTS message_materials(message INTEGER REFERENCES messages(id) ON DELETE CASCADE,material TEXT REFERENCES materials(id) ON DELETE CASCADE,kind TEXT NOT NULL,PRIMARY KEY(message,material,kind));
CREATE INDEX IF NOT EXISTS material_message ON message_materials(material);
`);
export const defaults = {
  saving: "auto",
  quota: 1024,
  effort: supportsEffort ? "max" : "none",
  shortcut: "enter",
  reduceMotion: false,
  readingSize: "standard",
  studyMode: "explain",
  weeklyDays: 0,
};
db.exec(`
  CREATE INDEX IF NOT EXISTS artifacts_by_message ON artifacts(message);
  CREATE INDEX IF NOT EXISTS exercises_by_chat ON exercises(chat,created);
  CREATE TABLE IF NOT EXISTS experiment_readings(
    artifact TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
    id TEXT NOT NULL, captured INTEGER NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(artifact,id));
  CREATE TABLE IF NOT EXISTS exercise_hints(
    exercise TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,part TEXT NOT NULL,focus TEXT,level INTEGER NOT NULL,PRIMARY KEY(exercise,part));
  CREATE TABLE IF NOT EXISTS step_entries(
    exercise TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
    part TEXT NOT NULL, request_id TEXT NOT NULL, answer TEXT NOT NULL, status TEXT NOT NULL,
    reason TEXT NOT NULL, parent_revision INTEGER, at INTEGER NOT NULL,
    PRIMARY KEY(exercise,revision),UNIQUE(exercise,request_id));
  CREATE UNIQUE INDEX IF NOT EXISTS manual_exercise_key ON exercises(user,import_key) WHERE import_key IS NOT NULL;
  CREATE TABLE IF NOT EXISTS study_choices(owner TEXT NOT NULL,choice TEXT NOT NULL,PRIMARY KEY(owner,choice));
  CREATE TABLE IF NOT EXISTS memory_versions(
    user TEXT NOT NULL, key TEXT NOT NULL, revision INTEGER NOT NULL,
    value TEXT NOT NULL, updated INTEGER NOT NULL,
    PRIMARY KEY(user,key,revision),
    FOREIGN KEY(user,key) REFERENCES memories(user,key) ON DELETE CASCADE);
  CREATE TRIGGER IF NOT EXISTS memory_value_history AFTER UPDATE OF value ON memories
  WHEN NEW.value<>OLD.value AND (OLD.key='style' OR OLD.key LIKE 'style:%' OR OLD.key='note' OR OLD.key LIKE 'note:%' OR OLD.key LIKE 'goal:%' OR OLD.key LIKE 'guidance:%')
  BEGIN
    INSERT OR IGNORE INTO memory_versions(user,key,revision,value,updated)
      VALUES(OLD.user,OLD.key,OLD.revision,OLD.value,OLD.updated);
    DELETE FROM memory_versions WHERE user=OLD.user AND key=OLD.key AND revision NOT IN
      (SELECT revision FROM memory_versions WHERE user=OLD.user AND key=OLD.key ORDER BY revision DESC LIMIT 5);
  END;
  CREATE TABLE IF NOT EXISTS forgotten_memories(user TEXT NOT NULL,key TEXT NOT NULL,through_message INTEGER NOT NULL,PRIMARY KEY(user,key));
  CREATE TABLE IF NOT EXISTS exercise_attempts(
    exercise TEXT PRIMARY KEY REFERENCES exercises(id) ON DELETE CASCADE, owner TEXT NOT NULL,
    kind TEXT NOT NULL, prompt TEXT NOT NULL, submitted TEXT NOT NULL, status TEXT NOT NULL,
    reason TEXT NOT NULL, hinted INTEGER, at INTEGER NOT NULL, grader_version INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS attempts_by_owner ON exercise_attempts(owner,at);
  INSERT OR IGNORE INTO exercise_attempts SELECT id,user,
    CASE WHEN review_of IS NULL THEN 'original' ELSE 'variant' END,prompt,submitted,
    CASE correct WHEN 1 THEN 'correct' WHEN 0 THEN 'wrong' ELSE 'check' END,
    '历史作答',NULL,COALESCE(graded_at,created,0),0
    FROM exercises WHERE submitted IS NOT NULL AND user IS NOT NULL;
`);
export function prefs(user) {
  return {
    ...defaults,
    ...JSON.parse(
      row("SELECT preferences FROM users WHERE id=?", user).preferences,
    ),
    ...(!supportsEffort && { effort: "none" }),
  };
}
export function atomic(action) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = action();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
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
  atomic(() => {
    run("INSERT INTO users(id) VALUES(?)", id);
    for (const entry of registry().filter((entry) => entry.builtin))
      run("INSERT INTO installed(user,server) VALUES(?,?)", id, entry.id);
  });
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
  origin = {},
) {
  if (
    origin.message &&
    row(
      "SELECT 1 FROM forgotten_memories WHERE user=? AND key=? AND through_message>=?",
      user,
      key,
      origin.message,
    )
  )
    return;
  const locked = row(
    "SELECT project,scope_locked,paused,expires_at FROM memories WHERE user=? AND key=?",
    user,
    key,
  );
  if(locked?.paused || (locked?.expires_at && locked.expires_at<=Date.now()))return false;
  if (locked?.scope_locked) {
    const originProject = origin.chat
      ? row(
          "SELECT project FROM chats WHERE id=? AND user=?",
          origin.chat,
          user,
        )?.project
      : project;
    // A manually selected personal scope (null) is also a boundary.
    if (originProject !== locked.project) return false;
    project = locked.project;
  }
  run(
    "INSERT INTO memories(user,key,value,source,updated,topic,project,origin_chat,origin_message) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(user,key) DO UPDATE SET revision=memories.revision+1,origin_chat=excluded.origin_chat,origin_message=excluded.origin_message, value=excluded.value,source=excluded.source,updated=excluded.updated,topic=excluded.topic,project=excluded.project",
    user,
    key,
    value,
    source,
    Date.now(),
    topic,
    project,
    origin.chat ?? null,
    origin.message ?? null,
  );
  return true;
}
export function activityKey(project,topic){
  return "recent:"+(project||"personal")+":"+digest(topic.normalize("NFKC").toLowerCase().replace(/\s+/g,""));
}

// The same canvas tool can explain many unrelated subjects. Keep separate
// entries per subject while respecting existing pin, pause and origin links.
export function rememberActivity(user,topic,source,project,origin){
  const canonical=activityKey(project,topic);
  const existing=memories(user).find(m=>m.project===project&&m.key.startsWith("recent:")&&
    activityKey(project,m.topic||m.value)===canonical);
  const key=existing?.key??canonical;
  if(!existing&&row("SELECT 1 FROM memories WHERE user=? AND key=?",user,key))return;
  return remember(user,key,topic,source,topic,project,origin);
}

export function memories(id) {
  return rows(
    `SELECT key,value,source,updated,topic,project,paused,pinned,origin_chat,origin_message,revision,expires_at,
      (SELECT count(*) FROM memory_versions h WHERE h.user=m.user AND h.key=m.key) AS previous
      FROM memories m WHERE user=? AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.id=m.origin_chat AND c.deleted>0)
      AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.id=m.project AND p.deleted>0)
      ORDER BY updated DESC,key`,id,
  ).map(m=>{
    if(!m.key.startsWith("recent:"))return m;
    const topic=activityTopic(m.topic||m.value,m.source);
    return topic&&topic!==m.topic?{...m,value:topic,topic}:m;
  });
}
export function available(id) {
  const ids = rows("SELECT server FROM installed WHERE user=?", id).map(
    (s) => s.server,
  );
  return registry().filter((s) => ids.includes(s.id));
}
// The newest graded variant determines the review state. Unanswered drafts do not count.
// An indexed lookup per root avoids scanning a materialized table of all
// variants for every mistake on long notebooks. Ties retain insertion order.
const reviewEntries = `WITH entries AS (
  SELECT e.id,e.user AS owner,e.chat,e.topic,e.prompt,e.submitted,e.gold,e.mistake_note AS note,e.created,e.review_due,e.verified_at,e.deferred_until,
    (SELECT count(*) FROM exercises rep WHERE rep.user=e.user AND rep.review_of=e.id AND rep.practice_kind='repeat' AND rep.submitted IS NOT NULL) AS repeats,
    (SELECT rep.correct FROM exercises rep
       JOIN chats rc ON rc.id=rep.chat LEFT JOIN projects rp ON rp.id=rc.project
       WHERE rep.user=e.user AND rep.review_of=e.id AND rep.practice_kind='repeat'
         AND rep.submitted IS NOT NULL AND rep.correct IS NOT NULL AND rc.deleted=0 AND coalesce(rp.deleted,0)=0
       ORDER BY rep.graded_at DESC,rep.rowid DESC LIMIT 1) AS repeat_correct,
    (c.deleted>0 OR COALESCE(p.deleted,0)>0) AS recycled,c.project,p.name AS project_name,
    (SELECT count(*) FROM exercises a WHERE a.user=e.user AND a.review_of=e.id AND a.practice_kind!='repeat'
       AND a.submitted IS NOT NULL AND a.correct IS NOT NULL) AS tries,v.correct AS last_correct,v.id AS variant_id,
    COALESCE(v.graded_at,e.graded_at,e.created) AS touched
  FROM exercises e JOIN chats c ON c.id=e.chat LEFT JOIN projects p ON p.id=c.project
  LEFT JOIN exercises v ON v.rowid=(
    SELECT x.rowid FROM exercises x WHERE x.user=e.user AND x.review_of=e.id AND x.practice_kind!='repeat'
      AND x.submitted IS NOT NULL AND x.correct IS NOT NULL ORDER BY x.graded_at DESC,x.rowid DESC LIMIT 1)
  WHERE e.user=? AND e.correct=0 AND e.review_of IS NULL AND e.detached_variant=0
)`;
// The due queue is a subset of passed variants. Keep it separate from the
// notebook totals and require the same active, permitted sources as the plan.
const reviewQueue = reviewEntries + `, eligible AS (
  SELECT entries.*, (last_correct=1 AND touched<=? AND EXISTS(
      SELECT 1 ${studySources} WHERE e.user=entries.owner AND e.review_of=entries.id
        AND e.id=entries.variant_id AND ${permittedSource}
    )) AS review_eligible FROM entries
), queue AS (
  SELECT eligible.*, (review_eligible AND coalesce(review_due,touched+86400000)<=?
    AND coalesce(deferred_until,0)<=?) AS review_ready FROM eligible
)`;
export function reviewBook(id, filter, query, page, now = Date.now()) {
  const where = `(?='all' OR CASE WHEN ?='due' THEN review_ready ELSE (?='done')=COALESCE(last_correct,0) END)
 AND instr(lower(prompt||' '||topic||' '||COALESCE(project_name,'')||' '||note),lower(?))>0`;
  const args = [id, now, now, now, filter, filter, filter, query],
    size = 12;
  const { count, dueCount, nextDue } = row(
    reviewQueue + ` SELECT count(*) FILTER (WHERE ${where}) AS count,
      count(*) FILTER (WHERE review_ready) AS dueCount,
      min(max(coalesce(review_due,touched+86400000),coalesce(deferred_until,0)))
        FILTER (WHERE review_eligible AND NOT review_ready) AS nextDue FROM queue`,
    ...args,
  );
  const current = Math.min(page, Math.max(1, Math.ceil(count / size)));
  const items = rows(
    reviewQueue +
      ` SELECT entries.*, (SELECT json_object('id',x.id,'chat',x.chat) FROM exercises x JOIN chats xc ON xc.id=x.chat LEFT JOIN projects xp ON xp.id=xc.project WHERE xc.deleted=0 AND coalesce(xp.deleted,0)=0 AND x.user=entries.owner AND x.review_of=entries.id AND x.submitted IS NULL ORDER BY x.created DESC,x.rowid DESC LIMIT 1) AS unfinished FROM queue entries WHERE ` +
      where +
      (filter === "due" ? " ORDER BY coalesce(review_due,touched+86400000),id" : " ORDER BY touched DESC,id") +
      " LIMIT ? OFFSET ?",
    ...args,
    size,
    (current - 1) * size,
  ).map(({ gold, owner, unfinished, ...item }) => ({
    unfinished: unfinished ? JSON.parse(unfinished) : null,
    ...item,
    reference: JSON.parse(gold),
  }));
  return { items, count, dueCount, nextDue, page: current, pages: Math.ceil(count / size) };
}
export function dashboard(id) {
  const u = row("SELECT name,auto,instructions,track_topics FROM users WHERE id=?", id),
    installed = new Set(available(id).map((s) => s.id));
  return {
    accountKey: id,
    today: studyToday(id),
    guidanceSuggestions: guidanceSuggestions(id),
    learningEvidence: skillEvidence(id),
    user: { name: u.name, auto: !!u.auto, trackTopics:!!u.track_topics, instructions: u.instructions },
    preferences: prefs(id),
    storage: row(
      "SELECT coalesce(sum(size),0) bytes,count(*) files FROM materials WHERE user=?",
      id,
    ),
    runtime: runtimeLabel,
    hostedInference,
    provider,
    supportsEffort,
    model: ["maas", "agentarts-sdk"].includes(provider) ? modelId : null,
    tools: registry().map((s) => ({
      ...(s.builtin && s.auth==="agentarts-iam" && {hosted:true}),
      id: s.id,
      title: s.title,
      description: s.description || "",
      subject: s.subject || "通用",
      purposes: s.purposes || ["互动展示"],
      sample:
        s.sample?.prompt ||
        (["preview", "canvas-preview"].includes(s.id)
          ? "请调用文字画布，展示我的学习目标。"
          : null),
      samples: s.samples?.map(({ label }) => label),
      installed: installed.has(s.id),
    })),
    projects: rows(
      "SELECT id,name,archived,deleted,(SELECT coalesce(sum(m.size),0) FROM project_materials pm JOIN materials m ON m.id=pm.material WHERE pm.project=p.id) bytes,(SELECT count(*) FROM chats WHERE project=p.id) chatCount,(SELECT count(*) FROM exercises e JOIN chats c ON c.id=e.chat WHERE c.project=p.id AND e.correct=0 AND e.review_of IS NULL AND e.detached_variant=0) mistakes FROM projects p WHERE user=? ORDER BY created DESC",
      id,
    ),
    chats: rows(
      "SELECT c.id,c.title,c.project,c.pinned,c.effort,c.archived,c.deleted,c.tool_scope,(SELECT count(*) FROM exercises WHERE chat=c.id AND correct=0 AND review_of IS NULL AND detached_variant=0) mistakes,(SELECT max(m.id) FROM messages m WHERE m.chat=c.id) AS activity FROM chats c WHERE user=? ORDER BY pinned DESC,activity DESC,c.created DESC",
      id,
    ),
    memories: memories(id),
    reviewCounts: row(
      reviewEntries +
        " SELECT count(*) AS total,count(CASE WHEN COALESCE(last_correct,0)=0 THEN 1 END) AS pending FROM entries",
      id,
    ),
    attempts: rows(
      `SELECT e.id,e.chat,e.topic,e.prompt,e.correct,e.created,e.practice_kind,e.graded_at
       FROM exercises e JOIN chats c ON c.id=e.chat LEFT JOIN projects p ON p.id=c.project
       WHERE e.user=? AND c.user=e.user AND c.deleted=0 AND coalesce(p.deleted,0)=0
         AND e.submitted IS NOT NULL AND e.import_key IS NULL
       ORDER BY COALESCE(e.graded_at,e.created) DESC,e.rowid DESC LIMIT 40`,
      id,
    ),
  };
}

export function correctionFocus(owner, id) {
  const e = row(
    "SELECT plan FROM exercises WHERE user=? AND id=? AND submitted IS NOT NULL",
    owner,
    id,
  );
  const plan = e && JSON.parse(e.plan);
  if (!plan?.parts?.length) return [];
  return progress(
    plan,
    rows("SELECT * FROM step_entries WHERE exercise=? ORDER BY revision", id),
  )
    .parts.filter((p) => p.status === "wrong")
    .map((p) => ({
      skill: /单位|量纲/.test(p.reason) ? "单位换算" : p.skill,
      step: p.prompt,
      reason: p.reason,
    }));
}
export function studyToday(owner, project = null, now = Date.now()) {
  const candidates = todayCandidates(rows, owner, project, now);
  addPracticeFocus(rows, owner, candidates.filter((r) => !r.unfinished), now);
  const seen = new Set(),
    items = [];
  for (const r of candidates) {
    const group = JSON.stringify([r.project, r.topic]);
    if (seen.has(group)) continue;
    seen.add(group);
    const action = r.unfinished
      ? "resume"
      : r.last_correct
        ? "transfer"
        : "variant";
    const focus = r.coaching;
    items.push({
      id: r.id,
      source: "exercise",
      ...(focus && { practicePrompt: r.practicePrompt, suggestion: focus.suggestion }),
      chat: r.chat,
      project: r.project,
      topic: r.topic,
      note: r.note,
      action,
      title:
        action === "resume"
          ? "接着完成练习"
          : action === "transfer"
            ? "换个情境再验证"
            : r.repeat_correct === 1
              ? "用变式检验理解"
              : "订正这道错题",
      reason:
        action === "resume"
          ? "上次生成的练习还没有提交。"
          : action === "transfer"
            ? "上次已答对，到了独立验证的时间。"
            : r.repeat_correct === 1
              ? "原题已重做答对。试一道条件不同的题，看看能否独立做出来。"
            : focus
              ? "上次需要核对「" + focus.skill + "」。"
              : "最近一次相关作答有误。",
      minutes: action === "transfer" || r.repeat_correct === 1 ? 3 : 2,
      evidence: r.prompt,
      unfinished: r.unfinished ? JSON.parse(r.unfinished) : null,
    });
    if (items.length === 3) break;
  }
  return items;
}

function skillEvidence(owner) {
  return rows(
    `SELECT e.topic, count(*) AS tried, sum(a.status='correct') AS passed,
    sum(a.status='correct' AND a.hinted=0 AND a.grader_version=1 AND NOT EXISTS(SELECT 1 FROM step_entries se WHERE se.exercise=e.id AND se.status!='correct')) AS independent,max(a.at) AS updated
    ${studySources} JOIN exercise_attempts a ON a.exercise=e.id AND a.owner=e.user
    WHERE e.user=? AND e.import_key IS NULL AND a.status IN ('wrong','correct')
      AND a.kind NOT IN ('manual','repeat') AND a.at<=? AND ${permittedSource}
    GROUP BY e.topic ORDER BY updated DESC LIMIT 8`,
    owner,
    Date.now(),
  );
}

// Offer a change in teaching style only after two separate, unassisted attempts.
export function guidanceSuggestions(owner) {
  const attempts = rows(
    `SELECT e.id,e.plan,e.topic,c.project,e.chat,e.message,e.prompt,a.status,a.reason
    ${studySources} JOIN exercise_attempts a ON a.exercise=e.id AND a.owner=e.user
    WHERE e.user=? AND a.at<=? AND ${permittedSource}
      AND e.import_key IS NULL AND NOT EXISTS (SELECT 1 FROM step_entries se WHERE se.exercise=e.id GROUP BY se.part HAVING count(*)>1)
      AND a.kind NOT IN ('manual','repeat') AND a.hinted=0 AND a.grader_version=1 AND a.status IN ('wrong','correct')
    ORDER BY a.at DESC,e.rowid DESC LIMIT 80`,
    owner,
    Date.now(),
  );
  const logs = new Map();
  for (const record of rows(
    "SELECT * FROM step_entries WHERE exercise IN (SELECT value FROM json_each(?)) ORDER BY exercise,revision",
    JSON.stringify(attempts.filter((a) => a.plan).map((a) => a.id)),
  )) {
    if (!logs.has(record.exercise)) logs.set(record.exercise, []);
    logs.get(record.exercise).push(record);
  }
  const observations = [];
  for (const a of attempts) {
    const plan = JSON.parse(a.plan);
    const parts = plan?.parts?.length
      ? progress(plan, logs.get(a.id) ?? []).parts
      : [];
    const items = parts.length
      ? parts.map((p, i) => ({
          status: p.status,
          reason: p.reason,
          method: plan.parts[i].method,
          step: p.prompt,
        }))
      : [
          {
            status: a.status,
            reason: a.reason,
            method: chooseMethod(a.prompt, plan?.method),
            step: a.prompt,
          },
        ];
    const seen = new Set();
    for (const item of items) {
      if (!["wrong", "correct"].includes(item.status)) continue;
      const method =
        item.status === "wrong" && /单位|量纲/.test(item.reason)
          ? "units"
          : item.method;
      if (method === "conditions" || seen.has(method)) continue;
      seen.add(method);
      observations.push({ ...a, ...item, method });
    }
  }
  const decided = new Set(
    rows("SELECT choice FROM study_choices WHERE owner=?", owner).map(
      (r) => r.choice,
    ),
  );
  const groups = new Map(),
    suggestions = [];
  for (const a of observations) {
    const key = createHash("sha256")
      .update(JSON.stringify([a.project, a.topic, a.method]))
      .digest("hex")
      .slice(0, 24);
    if (decided.has(key)) continue;
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.length < 2) group.push(a);
    if (group.length === 2) {
      decided.add(key);
      if (
        group.every((r) => r.status === "wrong") &&
        new Set(group.map((r) => r.prompt.normalize("NFKC").replace(/\s+/g, ""))).size === 2
      )
        suggestions.push({
          key,
          topic: a.topic,
          project: a.project,
          skill: methodLabel(a.method),
          value:
            "学习「" +
            a.topic +
            "」时，请先让我自己完成「" +
            methodLabel(a.method) +
            "」这一步，再给提示。",
          examples: group.map(({ id, chat, message, prompt, step }) => ({
            id,
            chat,
            message,
            prompt,
            step,
          })),
        });
    }
  }
  return suggestions.slice(0, 3);
}
