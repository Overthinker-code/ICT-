import { row, rows, run, atomic, prefs, dashboard } from "./store.mjs";
import { collectOrphans, fail } from "./materials.mjs";
import { connectTools, registry } from "./tools.mjs";
import { supportsEffort } from "./model.mjs";

function purgeChat(id) {
  const files = rows(
    "SELECT material FROM message_materials WHERE message IN(SELECT id FROM messages WHERE chat=?)",
    id,
  ).map((x) => x.material);
  run(
    "UPDATE exercises SET review_of=NULL,detached_variant=1 WHERE review_of IN(SELECT id FROM exercises WHERE chat=?)",
    id,
  );
  run("DELETE FROM exercises WHERE chat=?", id);
  run(
    "DELETE FROM artifacts WHERE message IN(SELECT id FROM messages WHERE chat=?)",
    id,
  );
  run("DELETE FROM memories WHERE origin_chat=? AND source!='本人纠正'", id);
  run(
    "UPDATE memories SET origin_chat=NULL,origin_message=NULL WHERE origin_chat=?",
    id,
  );
  run("DELETE FROM messages WHERE chat=?", id);
  run("DELETE FROM chats WHERE id=?", id);
  return files;
}
export function workspaceRoutes(app) {
  app.put("/api/preferences", (req, res) => {
    const p = prefs(req.user.id),
      v = req.body;
    const options = {
      saving: ["auto", "ask", "chat"],
      effort: supportsEffort ? ["none", "low", "high", "max"] : ["none"],
      shortcut: ["enter", "mod-enter"],readingSize:["standard","large"],studyMode:["explain","hint","practice"],
    };
    for (const [k, x] of Object.entries(v)) {
      const valid =
        options[k]?.includes(x) ||
        (k === "quota" && Number.isInteger(x) && x >= 1 && x <= 1024) ||
        (k === "weeklyDays" && Number.isInteger(x) && x >= 0 && x <= 7) ||
        (k === "reduceMotion" && typeof x === "boolean");
      if (!valid) throw fail(400, "请检查设置值");
      p[k] = x;
    }
    run(
      "UPDATE users SET preferences=? WHERE id=?",
      JSON.stringify(p),
      req.user.id,
    );
    res.json(dashboard(req.user.id));
  });
  app.get("/api/storage/drafts", (req, res) => {
    const user = req.user.id;
    const drafts = rows(
      "SELECT id,name,size FROM materials WHERE user=? AND NOT EXISTS(SELECT 1 FROM message_materials WHERE material=materials.id) AND NOT EXISTS(SELECT 1 FROM project_materials WHERE material=materials.id) ORDER BY created DESC",
      user,
    );
    if (req.query.summary !== "1") return res.json(drafts);
    // A file may belong to multiple projects. Count it once in the account,
    // including the recycle bin, but only show projects that can be opened.
    const storage = row("SELECT coalesce(sum(size),0) bytes,count(*) files FROM materials WHERE user=?", user);
    const projects = rows(
      `SELECT p.id,p.name,sum(m.size) bytes
       FROM projects p JOIN project_materials pm ON pm.project=p.id
       JOIN materials m ON m.id=pm.material AND m.user=p.user
       WHERE p.user=? AND p.deleted=0 GROUP BY p.id ORDER BY p.created DESC`,
      user,
    );
    res.json({ accountKey: user, drafts, storage, projects });
  });
  app.delete("/api/storage/drafts/:id", (req, res) => {
    if (req.body?.confirm !== true) throw fail(400, "请先确认清理");
    collectOrphans(req.user.id, [req.params.id]);
    res.json(dashboard(req.user.id));
  });
  for (const table of ["projects", "chats"]) {
    app.post("/api/" + table + "/:id/lifecycle", (req, res) => {
      const { id } = req.params,
        { action, mode, confirm } = req.body,
        user = req.user.id;
      const x = row(
        "SELECT * FROM " + table + " WHERE user=? AND id=?",
        user,
        id,
      );
      if (!x) throw fail(404, "项目不存在");
      atomic(() => {
        if (["trash", "purge"].includes(action)) {
          const active =
            table === "chats"
              ? row(
                  "SELECT 1 FROM chat_runs WHERE status='running' AND chat=?",
                  id,
                )
              : row(
                  "SELECT 1 FROM chat_runs r JOIN chats c ON c.id=r.chat WHERE r.status='running' AND c.project=?",
                  id,
                );
          if (active) throw fail(409, "请先停止正在生成的对话");
        }
        if (action === "trash" && !x.deleted) {
          if (table === "projects") {
            if (!["keep", "group"].includes(mode))
              throw fail(400, "请选择如何处理课题内的对话");
            if (mode === "keep")
              run("UPDATE chats SET project=NULL WHERE project=?", id);
          }
          run("UPDATE " + table + " SET deleted=? WHERE id=?", Date.now(), id);
        } else if (action === "restore" && x.deleted) {
          run("UPDATE " + table + " SET deleted=0 WHERE id=?", id);
        } else if (action === "purge" && x.deleted && confirm === true) {
          let files = [];
          if (table === "projects") {
            files = rows(
              "SELECT material FROM project_materials WHERE project=?",
              id,
            ).map((x) => x.material);
            for (const c of rows("SELECT id FROM chats WHERE project=?", id))
              files.push(...purgeChat(c.id));
            run("DELETE FROM memories WHERE project=? AND user=?", id, user);
            run("DELETE FROM projects WHERE id=?", id);
          } else files = purgeChat(id);
          collectOrphans(user, files);
        } else throw fail(400, "当前状态不支持这项操作");
      });
      res.json(dashboard(user));
    });
  }
  app.get("/api/tools/:id/status", async (req, res) => {
    const s = registry().find((s) => s.id === req.params.id);
    if (!s) throw fail(404, "工具不存在");
    const clients = await connectTools([s]);
    try {
      res.json({
        connected: !clients.errors.length,
        functions: clients.menu.map((t) => t.name),
      });
    } finally {
      await clients.close();
    }
  });
  app.post("/api/tools/:id/sample", async (req, res) => {
    const s = registry().find((s) => s.id === req.params.id);
    if (!s) throw fail(404, "工具不存在");
    const index = req.body?.example;
    if (index !== undefined && (!Number.isInteger(index) || !s.samples?.[index]))
      throw fail(400, "示例不存在");
    const clients = await connectTools([s]);
    try {
      const sample =
        (index === undefined ? s.sample : s.samples[index]) ||
        (clients.menu.some((t) => t.name === "make_view")
          ? {
              tool: "make_view",
              arguments: { label: "改变字号，比较同一段学习笔记的可读性。" },
            }
          : null);
      if (!sample?.tool || !clients.menu.some((t) => t.name === sample.tool))
        throw fail(
          422,
          clients.errors.length ? "服务未连接" : "这个工具还没有配置可试玩示例",
        );
      const result = await clients.call({
        server: s.id,
        name: sample.tool,
        arguments: sample.arguments || {},
      });
      if (!result.html) throw fail(422, "示例没有返回可交互的画布");
      res.json({ ...result, preferenceKeys: [] });
    } finally {
      await clients.close();
    }
  });
}
