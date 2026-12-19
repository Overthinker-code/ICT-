import { randomUUID } from "node:crypto";
import { activityKey, atomic, dashboard, memories, remember, row, rows, run } from "./store.mjs";
import { memorySelection } from "./memory.mjs";

const editable = /^(?:style(:|$)|note(:|$)|guidance:|goal:)/;
const isFlag = (x) => typeof x === "boolean";
const norm = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s。．，,！!]+/g, "");

// A forgotten memory should no longer appear in the source list on any
// answer. The conversation itself and the student's work stay intact.
function forget(owner, keys) {
  const lost = new Set(keys);
  for (const message of rows(
    "SELECT id,recall FROM messages WHERE chat IN (SELECT id FROM chats WHERE user=?) AND recall IS NOT NULL AND recall!='[]'",
    owner,
  )) {
    const refs = JSON.parse(message.recall);
    if (!Array.isArray(refs)) continue;
    const kept = refs.filter((x) => !lost.has(x?.key ?? x));
    if (kept.length !== refs.length)
      run("UPDATE messages SET recall=? WHERE id=?", JSON.stringify(kept), message.id);
  }
  const through = row("SELECT coalesce(max(id),0) AS id FROM messages").id;
  const markers = new Set(lost);
  for (const item of memories(owner)) {
    if (lost.has(item.key) && item.key.startsWith("recent:"))
      markers.add(activityKey(item.project, item.topic || item.value));
  }
  for (const key of markers) {
    run(
      "INSERT INTO forgotten_memories(user,key,through_message) VALUES(?,?,?) ON CONFLICT(user,key) DO UPDATE SET through_message=max(through_message,excluded.through_message)",
      owner,
      key,
      through,
    );
    if (lost.has(key)) run("DELETE FROM memories WHERE user=? AND key=?", owner, key);
  }
}

export function mountLearningRecords(app, { bad, str, ownedProject }) {
  // A stale tab can outlive a login change. Common keys such as "style"
  // can exist in both accounts with the same numeric revision.
  app.use("/api/memory", (req, res, next) => {
    if (req.body?.accountKey !== undefined && req.body.accountKey !== req.user.id)
      throw bad(409, "账号已经切换，请重新打开学习记忆");
    next();
  });
  function existing(owner, key, revision) {
    const current = row(
      `SELECT * FROM memories m WHERE user=? AND key=?
       AND NOT EXISTS (SELECT 1 FROM chats WHERE id=m.origin_chat AND deleted>0)
       AND NOT EXISTS (SELECT 1 FROM projects WHERE id=m.project AND deleted>0)`,
      owner,
      key,
    );
    if (!current) throw bad(404, "这条记忆已经不存在");
    if (revision !== undefined && revision !== current.revision)
      throw bad(409, "这条记忆已经更新，请刷新后再修改");
    return current;
  }
  function validProject(owner, value) {
    if (value != null && typeof value !== "string") throw bad(400, "请选择适用的课题");
    return ownedProject(owner, value ?? null)?.id ?? null;
  }
  function expiry(days) {
    if (![0, 7, 30].includes(days)) throw bad(400, "请选择有效期限");
    return days ? Date.now() + days * 86400000 : null;
  }
  function checkDuplicate(owner, key, text, project) {
    const kind = key.split(":")[0];
    if (!["note", "goal"].includes(kind)) return;
    const normalized = norm(text);
    const same = memories(owner).find(
      (m) =>
        m.key !== key && m.project === project && m.key.startsWith(kind + ":") && norm(m.value) === normalized,
    );
    if (same) throw bad(409, "同一范围已有这条记忆，可以直接编辑或恢复使用");
  }

  app.post("/api/memory/preview", (req, res) => {
    const { id, auto } = req.user;
    const text = str(req.body?.query, 1000);
    const project = validProject(id, req.body.project);
    // Simulate a pause against this account's records only. Re-rank so a
    // previously shadowed preference can become visible in the comparison.
    const muted = req.body.muted ?? [];
    if (!Array.isArray(muted) || muted.length > 8 || muted.some(k => typeof k !== "string" || !k || k.length > 500))
      throw bad(400, "请选择要排除的记忆，最多 8 条");
    const eligible = memories(id).filter(m => !muted.includes(m.key));
    const { items, conflicts } = memorySelection(eligible, text, auto, project);
    res.json({
      enabled: !!auto,
      ...(conflicts.length && { conflicts }),
      items: items.map(({ key, why, revision }) => ({
        key,
        why,
        revision,
      })),
    });
  });

  app.get("/api/memory/:key/history", (req, res) => {
    const owner = req.user.id,
      key = req.params.key;
    if (!memories(owner).some((m) => m.key === key)) throw bad(404, "找不到这条记忆");
    const versions = rows(
      "SELECT revision,value,updated FROM memory_versions WHERE user=? AND key=? ORDER BY revision DESC LIMIT 5",
      owner,
      key,
    );
    const uses = rows(
      "SELECT m.chat,m.id AS message,c.title,r.created,substr(q.body,1,100) AS question FROM messages m JOIN chats c ON c.id=m.chat " +
        "LEFT JOIN projects p ON p.id=c.project LEFT JOIN chat_runs r ON r.reply=m.id AND r.owner=c.user " +
        "LEFT JOIN messages q ON q.id=r.question AND q.chat=c.id " +
        "WHERE c.user=? AND c.deleted=0 AND COALESCE(p.deleted,0)=0 AND m.recall IS NOT NULL AND m.recall!='[]' " +
        "AND EXISTS (SELECT 1 FROM json_each(m.recall) ref WHERE CASE WHEN ref.type='object' THEN json_extract(ref.value,'$.key') ELSE ref.value END=?) " +
        "ORDER BY m.id DESC LIMIT 5",
      owner,
      key,
    );
    res.json({ accountKey: owner, versions, uses });
  });

  app.post("/api/memory", (req, res) => {
    const owner = req.user.id;
    const { text: raw, kind = "note", project: scope, ttlDays = 0, pinned = false } = req.body ?? {};
    if (!["note", "goal"].includes(kind) || !isFlag(pinned)) throw bad(400, "请检查记忆类别和置顶选项");
    const text = str(raw, 200),
      project = validProject(owner, scope),
      key = kind + ":" + randomUUID(),
      expires = expiry(ttlDays);
    atomic(() => {
      checkDuplicate(owner, key, text, project);
      remember(owner, key, text, "本人添加", null, project);
      run(
        "UPDATE memories SET pinned=?,expires_at=?,scope_locked=1 WHERE user=? AND key=?",
        +pinned,
        expires,
        owner,
        key,
      );
    });
    res.json({ ...dashboard(owner), changedMemory: key });
  });

  app.patch("/api/memory/:key", (req, res) => {
    const owner = req.user.id,
      key = req.params.key,
      b = req.body ?? {};
    const editText = Object.hasOwn(b, "text"),
      restore = Object.hasOwn(b, "restoreRevision");
    const changeScope = Object.hasOwn(b, "project"),
      setTime = Object.hasOwn(b, "ttlDays");
    const changeValue = editText || restore || changeScope || setTime;
    const pin = Object.hasOwn(b, "pinned"),
      pause = Object.hasOwn(b, "paused");
    if (
      (!changeValue && !pin && !pause) ||
      (editText && restore) ||
      (pause && (!isFlag(b.paused) || changeValue || pin)) ||
      (pin && !isFlag(b.pinned))
    )
      throw bad(400, "无效的记忆设置");
    atomic(() => {
      const m = existing(owner, key, b.revision);
      if (changeValue && !editable.test(key)) throw bad(400, "学习足迹与画布设置由实际活动产生，可暂停或删除");
      if (restore && !Number.isSafeInteger(b.restoreRevision)) throw bad(400, "请选择历史版本");
      let value = m.value;
      if (editText) value = str(b.text, 200);
      if (restore) {
        const version = row(
          "SELECT value FROM memory_versions WHERE user=? AND key=? AND revision=?",
          owner,
          key,
          b.restoreRevision,
        );
        if (!version) throw bad(404, "此历史版本已不在保留范围");
        value = version.value;
      }
      const project = changeScope ? validProject(owner, b.project) : m.project;
      const expires = setTime ? expiry(b.ttlDays) : m.expires_at;
      if (editText || restore || changeScope) checkDuplicate(owner, key, value, project);
      const changed = m.value !== value;
      const contentChanged = changed || project !== m.project || expires !== m.expires_at;
      if (!contentChanged && (!pin || +b.pinned === m.pinned) && (!pause || +b.paused === m.paused)) return;
      run(
        "UPDATE memories SET value=?,source=?,scope_locked=?,project=?,expires_at=?,paused=?,pinned=?,revision=revision+1,updated=? WHERE user=? AND key=?",
        value,
        changed ? "本人纠正" : m.source,
        changeScope || setTime ? 1 : m.scope_locked,
        project,
        expires,
        pause ? +b.paused : m.paused,
        pin ? +b.pinned : m.pinned,
        contentChanged ? Date.now() : m.updated,
        owner,
        key,
      );
    });
    res.json(dashboard(owner));
  });

  app.post("/api/memory/manage", (req, res) => {
    const { keys, action, confirm, revisions } = req.body ?? {},
      owner = req.user.id;
    if (
      !Array.isArray(keys) ||
      !keys.length ||
      keys.length > 100 ||
      new Set(keys).size !== keys.length ||
      keys.some((k) => typeof k !== "string" || !k.length) ||
      !["pause", "resume", "delete"].includes(action) ||
      (revisions !== undefined &&
        (!Array.isArray(revisions) ||
          revisions.length !== keys.length ||
          !revisions.every(Number.isSafeInteger))) ||
      (action === "delete" && confirm !== true)
    )
      throw bad(400, "请选择记忆并确认操作");
    atomic(() => {
      keys.forEach((key, i) => existing(owner, key, revisions?.[i]));
      if (action === "delete") forget(owner, keys);
      else
        for (const key of keys)
          run(
            "UPDATE memories SET paused=?,revision=revision+1 WHERE user=? AND key=? AND paused!=?",
            +(action === "pause"),
            owner,
            key,
            +(action === "pause"),
          );
    });
    res.json(dashboard(owner));
  });
  app.delete("/api/memory/:key", (req, res) => {
    const owner = req.user.id;
    atomic(() => {
      existing(owner, req.params.key, req.body?.revision);
      forget(owner, [req.params.key]);
    });
    res.json(dashboard(owner));
  });
}
