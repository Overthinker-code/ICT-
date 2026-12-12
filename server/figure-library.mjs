// Shelf membership is independent of the underlying lesson, chat, project
// and measurements. This module never deletes conversation records.
const visible = `FROM chats c JOIN messages m ON m.chat=c.id
  JOIN artifacts a ON a.message=m.id
  LEFT JOIN projects p ON p.id=c.project AND p.user=c.user`;
const owner = `c.user=? AND c.deleted=0 AND c.archived=0
  AND (c.project IS NULL OR (p.user=c.user AND p.archived=0 AND p.deleted=0))
  AND a.html IS NOT NULL AND a.library_purged=0`;
const sources = `LEFT JOIN chat_runs r ON r.reply=m.id AND r.owner=c.user AND r.chat=c.id
  LEFT JOIN messages q ON q.chat=c.id AND q.role='user'
  AND q.id=coalesce(r.question,(SELECT prior.id FROM messages prior
    WHERE prior.chat=m.chat AND prior.role='user' AND prior.id<m.id ORDER BY prior.id DESC LIMIT 1))`;
const title = "coalesce(nullif(a.library_title,''),nullif(a.title,''),'未命名图解')";
const searchText = `lower(${title} || ' ' || coalesce(a.title,'') || ' ' ||
  coalesce(c.title,'') || ' ' || coalesce(p.name,'') || ' ' || coalesce(q.body,'') || ' ' ||
  coalesce(a.tool,'') || ' ' || CASE a.server WHEN 'math' THEN '数学' WHEN 'physics' THEN '物理' ELSE '图解' END)`;
const validId = (id) =>
  typeof id === "string" &&
  id.length > 0 &&
  id.length <= 160 &&
  id.trim() === id &&
  !/[\u0000-\u001f]/.test(id);
const states = {
  trash: "library_removed_at=?",
  restore: "library_removed_at=0",
  purge: "library_purged=1,library_removed_at=0,bookmarked_at=0,library_title=NULL",
};

export function mountFigureLibrary(app, { rows, row, run, atomic, bad }) {
  app.get("/api/figures", (req, res) => {
    const trash = req.query.trash === "1",
      saved = !trash && req.query.saved === "1";
    const terms = String(req.query.q ?? "")
      .trim()
      .slice(0, 150)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    const args = [req.user.id];
    const conditions = [owner];
    for (const raw of terms) {
      // Preserve a literal match as well as the normalized form, including
      // math symbols. No LIKE wildcards or user-selected SQL identifiers.
      const values = [...new Set([raw, raw.normalize("NFKC")])];
      conditions.push("(" + values.map(() => "instr(" + searchText + ",lower(?))>0").join(" OR ") + ")");
      args.push(...values);
    }
    const filter = conditions.join(" AND ");
    const counts = row(
      `SELECT count(*) FILTER (WHERE a.library_removed_at=0) AS recent,
      count(*) FILTER (WHERE a.library_removed_at=0 AND a.bookmarked_at>0) AS saved,
      count(*) FILTER (WHERE a.library_removed_at>0) AS trash
      ${visible} ${terms.length ? sources : ""} WHERE ${filter}`,
      ...args,
    );
    const offset = Math.max(0, Math.min(1000000, parseInt(req.query.offset, 10) || 0));
    const limit = Math.max(1, Math.min(24, parseInt(req.query.limit, 10) || 24));
    const status = trash
      ? "a.library_removed_at>0"
      : saved
        ? "a.library_removed_at=0 AND a.bookmarked_at>0"
        : "a.library_removed_at=0";
    const sort = trash ? "a.library_removed_at DESC," : saved ? "a.bookmarked_at DESC," : "";
    // Rank before the search, tab and page filters. Two copies made within
    // the same minute must remain distinguishable across all three views.
    const items = rows(
      `WITH ranks AS (
      SELECT a.id,row_number() OVER copies AS ordinal,
        count(*) OVER (PARTITION BY ${title}) AS siblings
      ${visible} WHERE ${owner}
      WINDOW copies AS (PARTITION BY ${title} ORDER BY m.id,a.rowid)
    )
    SELECT a.id,${title} AS title,a.title AS originalTitle,a.library_title AS alias,
      a.server,a.tool,a.bookmarked_at AS saved,a.message,a.library_removed_at AS removed,
      CASE WHEN json_valid(a.scene) THEN json_extract(a.scene,'$.type') END AS sceneType,
      c.id AS chat,c.title AS chatTitle,p.name AS project,substr(q.body,1,320) AS question,
      coalesce(r.created,c.created) AS created,ranks.ordinal,ranks.siblings,
      (SELECT count(*) FROM experiment_readings er WHERE er.artifact=a.id) AS readings
    ${visible} JOIN ranks ON ranks.id=a.id ${sources}
    WHERE ${filter} AND ${status}
    ORDER BY ${sort}m.id DESC,a.rowid DESC LIMIT ? OFFSET ?`,
      req.user.id,
      ...args,
      limit + 1,
      offset,
    );
    res.json({ items: items.slice(0, limit), more: items.length > limit, counts });
  });

  // Validate the entire batch while holding the write lock. A stale tab,
  // an archived conversation or a foreign id cannot cause partial deletion.
  function owned(uid, ids, trashed, expected) {
    const marks = ids.map(() => "?").join(",");
    const entries = rows(
      `SELECT a.id,a.title,a.library_title AS alias,a.library_removed_at AS removed
      ${visible} WHERE ${owner} AND a.id IN (${marks})`,
      uid,
      ...ids,
    );
    if (entries.length !== ids.length) throw bad(404, "图解不可用，请刷新列表");
    if (entries.some((a) => !!a.removed !== trashed || (expected && expected[ids.indexOf(a.id)] !== a.removed)))
      throw bad(409, "图解状态已经变化，请刷新后再试");
    return entries;
  }
  app.patch("/api/figures/:id", (req, res) => {
    const id = req.params.id,
      raw = req.body?.title;
    if (
      !validId(id) ||
      (raw !== null &&
        (typeof raw !== "string" ||
          !raw.trim() ||
          raw.trim().length > 80 ||
          /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e]/.test(raw)))
    )
      throw bad(400, "请输入 1 到 80 个字符的图解名称");
    const output = atomic(() => {
      const [a] = owned(req.user.id, [id], false);
      if (req.body.expectedTitle !== undefined && req.body.expectedTitle !== a.alias)
        throw bad(409, "名称已经变化，请刷新后再编辑");
      const alias = raw === null || raw.trim() === a.title ? null : raw.trim();
      run("UPDATE artifacts SET library_title=? WHERE id=?", alias, id);
      return { id, title: alias || a.title || "未命名图解", alias };
    });
    res.json(output);
  });
  app.post("/api/figures/manage", (req, res) => {
    const { action, ids, confirm, removed } = req.body ?? {};
    if (
      typeof action !== "string" ||
      !Object.hasOwn(states, action) ||
      !Array.isArray(ids) ||
      ids.length < 1 ||
      ids.length > 24 ||
      !ids.every(validId) ||
      new Set(ids).size !== ids.length
    )
      throw bad(400, "请选择本页的图解");
    if (action === "purge" && confirm !== true) throw bad(400, "请先确认从图解库彻底删除");
    if (
      action !== "trash" &&
      (!Array.isArray(removed) ||
        removed.length !== ids.length ||
        removed.some((n) => !Number.isSafeInteger(n) || n <= 0))
    )
      throw bad(400, "请刷新回收站后重试");
    const result = atomic(() => {
      owned(req.user.id, ids, action !== "trash", action === "trash" ? null : removed);
      const stamp = action === "trash" ? Date.now() : 0;
      run(
        `UPDATE artifacts SET ${states[action]} WHERE id IN (${ids.map(() => "?").join(",")})`,
        ...(action === "trash" ? [stamp] : []),
        ...ids,
      );
      return { ids, action, removed: stamp };
    });
    res.json(result);
  });
}
