import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";
import express from "express";
import { mountFigureLibrary } from "./figure-library.mjs";

async function fixture(t) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE projects(id TEXT PRIMARY KEY,user TEXT,name TEXT,deleted INTEGER DEFAULT 0,archived INTEGER DEFAULT 0);
    CREATE TABLE chats(id TEXT PRIMARY KEY,user TEXT,project TEXT,title TEXT,created INTEGER,deleted INTEGER DEFAULT 0,archived INTEGER DEFAULT 0);
    CREATE TABLE messages(id INTEGER PRIMARY KEY,chat TEXT,role TEXT,body TEXT);
    CREATE TABLE artifacts(id TEXT PRIMARY KEY,message INTEGER,server TEXT,tool TEXT,title TEXT,html TEXT,scene TEXT,
      bookmarked_at INTEGER DEFAULT 0,library_title TEXT,library_removed_at INTEGER DEFAULT 0,library_purged INTEGER DEFAULT 0);
    CREATE TABLE chat_runs(chat TEXT,question INTEGER,reply INTEGER,owner TEXT,created INTEGER);
    CREATE TABLE experiment_readings(artifact TEXT,snapshot TEXT);
    INSERT INTO projects(id,user,name) VALUES ('p','reader','曲线研究');
    INSERT INTO chats(id,user,project,title,created) VALUES
      ('first','reader','p','曲面和向量',100),('second','reader',NULL,'折射规律',200),
      ('hidden','reader',NULL,'历史',100),('other','someone',NULL,'另一账号',100);
    UPDATE chats SET archived=1 WHERE id='hidden';
    INSERT INTO messages VALUES
      (1,'first','user','能不能用蓝色表明导数？'),(2,'first','assistant','说明'),
      (3,'first','user','把尺度换成 0.5'),(4,'first','assistant','变化后的图'),
      (5,'second','user','描绘水下的圆窗'),(6,'second','assistant','折射与临界角'),
      (7,'other','user','只属于另一个人的题'),(8,'other','assistant','解答'),
      (9,'hidden','assistant','已归档');
    INSERT INTO artifacts(id,message,title,server,tool,html,scene,bookmarked_at) VALUES
      ('a',2,'变化率','visual','curve','<h1>first</h1>','{"type":"curve"}',81),
      ('b',4,'变化率','visual','curve','<h1>second</h1>','{}',0),
      ('c',6,'水下圆窗','physics','optics','<h1>window</h1>','{}',78),
      ('no-preview',6,'只有数值','math','scalar',NULL,'{}',0),
      ('foreign',8,'变化率','visual','curve','<h1>not available</h1>','{}',72),
      ('archived',9,'已归档','visual','curve','<h1>history</h1>','{}',0);
    INSERT INTO chat_runs VALUES ('first',1,2,'reader',110),('first',3,4,'reader',120);
    INSERT INTO experiment_readings VALUES ('a','{"value":85}');
  `);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const rows = (sql, ...args) => db.prepare(sql).all(...args);
  const row = (sql, ...args) => db.prepare(sql).get(...args);
  const atomic = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: req.headers["x-actor"] || "reader" };
    next();
  });
  mountFigureLibrary(app, {
    run,
    rows,
    row,
    atomic,
    bad: (status, message) => Object.assign(Error(message), { status }),
  });
  app.use((e, req, res, next) => {
    res.status(e.status || 500).json({ error: e.message });
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
  });
  async function api(path = "", payload, status = 200, actor = "reader") {
    const res = await fetch("http://127.0.0.1:" + server.address().port + "/api/figures" + path, {
      method: payload ? (path === "/manage" ? "POST" : "PATCH") : "GET",
      headers: { "content-type": "application/json", "x-actor": actor },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result).slice(0, 180));
    return result;
  }
  return { api, run, rows, row, manage: (body, status = 200) => api("/manage", body, status) };
}

test("图解检索、课题筛选、同名次序和旧对话不含聊天正文或画布源码", async (t) => {
  const { api, run } = await fixture(t);
  const result = await api();
  assert.deepEqual(result.counts, { recent: 3, saved: 2, trash: 0 });
  assert.deepEqual(
    result.items.map((x) => [x.id, x.ordinal, x.siblings]),
    [
      ["c", 1, 1],
      ["b", 2, 2],
      ["a", 1, 2],
    ],
  );
  assert.equal(result.items[0].question, "描绘水下的圆窗");
  assert.equal(result.items[1].created, 120);
  assert.equal(result.items[2].readings, 1);
  assert.equal(result.items[2].sceneType, "curve");
  assert.ok(result.items.every((item) => !Object.hasOwn(item, "scene") && !Object.hasOwn(item, "html")));
  assert.equal((await api("?q=曲线研究%20向量%20导数")).items[0].id, "a");
  assert.equal((await api("?q=％")).items.length, 0);
  assert.equal((await api("?q=只属于")).items.length, 0);
  assert.equal((await api("?saved=1")).items[0].siblings, 2);
  assert.equal((await api("?limit=2")).more, true);
  assert.deepEqual(
    (await api("?limit=2&offset=2")).items.map((x) => x.id),
    ["a"],
  );
  run("UPDATE projects SET archived=1 WHERE id='p'");
  assert.deepEqual(
    (await api()).items.map((x) => x.id),
    ["c"],
  );
  await api("/a", { title: "unreachable" }, 404);
});

test("名称只在图解库中覆盖，可恢复，搜索仍认识原名；并发编辑会提示刷新", async (t) => {
  const { api, row } = await fixture(t);
  await api("/a", { title: "  " }, 400);
  await api("/a", { title: "\u0000X" }, 400);
  await api("/a", { title: "字".repeat(81) }, 400);
  await api("/foreign", { title: "试图越权" }, 404);
  await api("/no-preview", { title: "试图修改" }, 404);
  await api("/a", { title: "  一阶导数  ", expectedTitle: null });
  assert.equal((await api("?q=一阶")).items[0].title, "一阶导数");
  assert.equal((await api("?q=变化率")).items.length, 2);
  assert.equal(row("SELECT title FROM artifacts WHERE id='a'").title, "变化率");
  assert.equal(row("SELECT title FROM chats WHERE id='first'").title, "曲面和向量");
  await api("/a", { title: "别名", expectedTitle: null }, 409);
  await api("/a", { title: null, expectedTitle: "一阶导数" });
  assert.equal((await api("?q=一阶")).items.length, 0);
});

test("独立回收、恢复和清理只改库记录，原对话、画布、测量及同题其他生成均保留", async (t) => {
  const { api, manage, row, rows } = await fixture(t);
  await api("/a", { title: "新命名" });
  const before = rows("SELECT id,message,title,html,scene FROM artifacts");
  const messages = rows("SELECT * FROM messages");
  const first = await manage({ action: "trash", ids: ["a"] });
  assert.ok(first.removed > 0);
  assert.deepEqual((await api()).counts, { recent: 2, saved: 1, trash: 1 });
  const trash = await api("?trash=1&q=新命名");
  assert.equal(trash.items[0].saved, 81);
  assert.equal(trash.items[0].removed, first.removed);
  await api("/a", { title: "回收中" }, 409);
  await manage({ action: "restore", ids: ["a"], removed: [first.removed] });
  const recovered = (await api("?saved=1")).items[0];
  assert.equal(recovered.title, "新命名");
  assert.equal(recovered.saved, 81);
  const next = await manage({ action: "trash", ids: ["a"] });
  const del = { action: "purge", ids: ["a"], removed: [next.removed] };
  await manage(del, 400);
  await manage({ ...del, confirm: true, removed: [next.removed + 1] }, 409);
  await manage({ ...del, confirm: true });
  assert.deepEqual((await api()).counts, { recent: 2, saved: 1, trash: 0 });
  assert.equal(row("SELECT bookmarked_at FROM artifacts WHERE id='a'").bookmarked_at, 0);
  assert.equal(row("SELECT library_title FROM artifacts WHERE id='a'").library_title, null);
  assert.deepEqual(rows("SELECT id,message,title,html,scene FROM artifacts"), before);
  assert.deepEqual(rows("SELECT * FROM messages"), messages);
  assert.equal(row("SELECT count(*) AS n FROM experiment_readings WHERE artifact='a'").n, 1);
  await manage({ action: "restore", ids: ["a"], removed: [next.removed] }, 404);
});

test("批量操作拒绝跨用户和已变化的条目，不允许从生成列表直接永久删除", async (t) => {
  const { api, manage } = await fixture(t);
  for (const ids of [[], ["a", "a"], ["a", 123], Array.from({ length: 25 }, (_, i) => String(i))])
    await manage({ action: "trash", ids }, 400);
  await manage({ action: "delete", ids: ["a"] }, 400);
  await manage({ action: "trash", ids: ["a", "foreign"] }, 404);
  await manage({ action: "trash", ids: ["a", "archived"] }, 404);
  await manage({ action: "purge", ids: ["a"], confirm: true, removed: [20] }, 409);
  assert.equal((await api("?trash=1")).items.length, 0);
  const { removed } = await manage({ action: "trash", ids: ["a", "c"] });
  assert.equal((await api("?saved=1")).items.length, 0);
  await manage({ action: "restore", ids: ["a", "c"] }, 400);
  await manage({ action: "restore", ids: ["a"], removed: [removed] });
  await manage({ action: "purge", ids: ["a", "c"], confirm: true, removed: [removed, removed] }, 409);
  assert.equal((await api("?trash=1")).items[0].id, "c");
  assert.equal((await api("", null, 200, "someone")).items[0].id, "foreign");
});
