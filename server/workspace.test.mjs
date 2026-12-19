import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
function client(base) {
  let cookie = "";
  async function request(route, method = "GET", data, status = 200) {
    const binary = Buffer.isBuffer(data);
    const res = await fetch(base + "/api/" + route, {
      method,
      headers: {
        cookie,
        "content-type": binary
          ? "application/octet-stream"
          : "application/json",
      },
      body: binary ? data : JSON.stringify(data),
    });
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const raw = await res.text();
    assert.equal(res.status, status, route + " " + raw.slice(0, 260));
    if (raw && res.headers.get("content-type")?.includes("json"))
      return JSON.parse(raw);
    return raw;
  }
  return request;
}
test("资料、课题与回收站的完整生命周期", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "huiyu-library-")),
    file = path.join(dir, "db");
  const seen = [];
  const model = createServer(async (req, res) => {
    let raw = "";
    for await (const part of req) raw += part;
    const message = JSON.parse(raw).messages.at(-1).content;
    let data = {};
    try {
      data = JSON.parse(message);
    } catch {}
    seen.push(data);
    const refs = data.source_passages || [];
    const answer =
      refs.map((r) => r.excerpt + "【" + r.key + "】").join("\n") || "资料不足";
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: answer }, finish_reason: "stop" }],
      }),
    );
  });
  const upstream = await listen(model),
    reserve = createServer(),
    url = await listen(reserve);
  await new Promise((r) => reserve.close(r));
  const proc = spawn(process.execPath, ["server/index.mjs"], {
    env: {
      ...process.env,
      DB_PATH: file,
      PORT: new URL(url).port,
      MODEL_PROVIDER: "maas",
      MAAS_BASE_URL: upstream,
      MAAS_ENV_FILE: "",
      MAAS_API_KEY: "local-test",
      MCP_REGISTRY_JSON: "[]",
      MCP_REGISTRY_FILE: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let db;
  t.after(async () => {
    db?.close();
    proc.kill();
    model.closeAllConnections();
    await new Promise((r) => model.close(r));
    await once(proc, "exit").catch(() => {});
    await rm(dir, { recursive: true, force: true });
  });
  await once(proc.stdout, "data");
  db = new DatabaseSync(file);
  const a = client(url),
    b = client(url);
  await a("boot");
  await b("boot");
  const p = (await a("projects", "POST", { name: "电学" })).id;
  const upload = (c, name, text, status) =>
    c(
      "materials?name=" + encodeURIComponent(name),
      "POST",
      Buffer.from(text),
      status,
    );
  const [handout, copy] = await Promise.all([
    upload(a, "讲义.md", "装置 BLUE 的系数是 137"),
    upload(a, "讲义.md", "装置 BLUE 的系数是 137"),
  ]);
  const key = await upload(a, "参考答案.md", "装置 BLUE 的系数是 251");
  assert.equal(handout.id, copy.id);
  const send = (params, status = 200) =>
    a("chat", "POST", { query: "BLUE 系数", ...params }, status);
  const life = (kind, id, action, mode, confirm, status) =>
    a(
      kind + "/" + id + "/lifecycle",
      "POST",
      { action, mode, confirm },
      status,
    );
  let chat, msg;
  const inventory = "storage/drafts?summary=1";
  await t.test("存储概览按用户核算去重用量，旧版草稿列表仍为数组", async () => {
    const drafts = await a("storage/drafts");
    const summary = await a(inventory);
    assert.ok(Array.isArray(drafts));
    assert.deepEqual(summary.drafts, drafts);
    assert.deepEqual(summary.storage, { files: 2, bytes: handout.size + key.size });
    assert.equal(summary.accountKey, (await a("boot")).accountKey);
    assert.deepEqual(summary.projects, []);
    const other = await b(inventory);
    assert.notEqual(other.accountKey, summary.accountKey);
    assert.deepEqual(other.storage, { files: 0, bytes: 0 });
    assert.deepEqual(other.drafts, []);
    assert.deepEqual(other.projects, []);
  });
  await t.test("课题来源、引用、独立对话与账号边界", async () => {
    let r = await send({
      project: p,
      files: [handout.id, key.id],
      exclude: [key.id],
    });
    chat = r.id;
    msg = r.messages.at(-1).id;
    assert.deepEqual(
      r.messages.at(-1).citations.map((c) => c.id),
      [handout.id],
    );
    assert.equal((await a("projects/" + p + "/materials")).length, 2);
    await send({
      project: p,
      query: "只看讲义，先别看参考答案。BLUE 的系数是多少？",
    });
    assert.deepEqual(
      seen.at(-1).source_catalog.map((x) => x.id),
      [handout.id],
    );
    await send({ project: p });
    assert.equal(seen.at(-1).source_catalog.length, 2);
    await send({});
    assert.equal(seen.at(-1).source_catalog, undefined);
    await b("materials/" + key.id, "GET", undefined, 404);
    await b("projects/" + p + "/materials", "GET", undefined, 404);
    await b("chat", "POST", { query: "BLUE", files: [key.id] }, 404);
    await a(
      "projects/" + p + "/materials/" + handout.id,
      "DELETE",
      undefined,
      204,
    );
    assert.equal(
      await a("materials/" + handout.id + "/page/1"),
      "装置 BLUE 的系数是 137",
    );
    await a(
      "projects/" + p + "/materials/" + handout.id,
      "PUT",
      undefined,
      204,
    );
  });
  await t.test(
    "文件格式和数量、账号限额、课题满额回退、失败可重试",
    async () => {
      await upload(a, "错误.pdf", "broken", 422);
      await send({ project: p, files: Array(6).fill(key.id) }, 400);
      await upload(a, "huge.md", Buffer.alloc(20 * 1048576 + 1, 65), 413);
      await a("preferences", "PUT", { quota: 1 });
      await upload(a, "long.txt", Buffer.alloc(1048576, 65), 409);
      const manual = await upload(a, "笔记.txt", "新的学习笔记");
      db.prepare("UPDATE materials SET size=? WHERE id=?").run(
        200 * 1048576,
        key.id,
      );
      await send({ project: p, files: [manual.id] }, 409);
      const r = await send({ project: p, files: [manual.id], saving: "chat" });
      assert.equal(r.messages[0].files[0].id, manual.id);
      assert.ok(
        !(await a("projects/" + p + "/materials")).some(
          (f) => f.id === manual.id,
        ),
      );
      db.prepare("UPDATE materials SET size=? WHERE id=?").run(
        key.size,
        key.id,
      );
      await a("preferences", "PUT", {
        saving: "ask",
        shortcut: "mod-enter",
        reduceMotion: true,
      });
      await send({ project: p, files: [manual.id] }, 400);
      assert.equal((await a("boot")).preferences.shortcut, "mod-enter");
    },
  );
  await t.test("重复归入或移出同份文件后，课题容量与实际占用分别核对", async () => {
    const next = (await a("projects", "POST", { name: "共用讲义" })).id;
    const route = "projects/" + next + "/materials/" + handout.id;
    const before = await a(inventory);
    assert.deepEqual(before.projects, [{ id: p, name: "电学", bytes: handout.size + key.size }]);
    assert.deepEqual(before.storage, (await a("boot")).storage);
    for (let i = 0; i < 2; i++) await a(route, "PUT", undefined, 204);
    const shared = await a(inventory);
    assert.deepEqual(shared.storage, before.storage);
    assert.deepEqual(shared.projects.find(x => x.id === next), { id: next, name: "共用讲义", bytes: handout.size });
    assert.deepEqual((await b(inventory)).projects, []);
    await a(route, "DELETE", undefined, 204);
    assert.deepEqual(await a(inventory), before);
  });
  await t.test("整组回收保留错因和容量，恢复资料、记忆与跳转", async () => {
    const uid = db.prepare("SELECT user FROM chats WHERE id=?").get(chat).user;
    db.prepare(
      "INSERT INTO exercises(id,user,chat,message,topic,prompt,gold,submitted,correct,created,mistake_note) VALUES(?,?,?,?,?,?,?,?,0,?,?)",
    ).run(
      randomUUID(),
      uid,
      chat,
      msg,
      "电学",
      "求系数",
      "137",
      "4",
      Date.now(),
      "看错单位",
    );
    db.prepare(
      "INSERT INTO memories(user,key,value,source,project,updated) VALUES(?,?,?,?,?,?)",
    ).run(uid, "fixture", "实验记忆", "测试", p, Date.now());
    const before = await a("boot");
    await a("projects/" + p, "PATCH", { archived: true });
    await a("projects/" + p, "PATCH", { archived: false });
    await life("projects", p, "trash", undefined, undefined, 400);
    const trashed = await life("projects", p, "trash", "group");
    assert.deepEqual(trashed.storage, before.storage);
    assert.deepEqual((await a(inventory)).storage, before.storage);
    assert.deepEqual((await a(inventory)).projects, []);
    assert.ok(!trashed.memories.some((m) => m.key === "fixture"));
    const item = (await a("mistakes")).items[0];
    assert.equal(item.note, "看错单位");
    assert.equal(item.recycled, 1);
    await a("chats/" + chat, "GET", undefined, 404);
    await life("projects", p, "restore");
    assert.equal((await a(inventory)).projects[0].id, p);
    assert.equal((await a("mistakes")).items[0].recycled, 0);
    assert.equal((await a("projects/" + p + "/materials")).length, 2);
    assert.ok((await a("boot")).memories.some((m) => m.key === "fixture"));
    await life("chats", chat, "trash");
    await life("projects", p, "trash", "group");
    await life("projects", p, "restore");
    await a("chats/" + chat, "GET", undefined, 404);
    await life("chats", chat, "restore");
  });
  await t.test("保留对话时历史引用可读，永久清理须二次确认", async () => {
    await life("projects", p, "trash", "keep");
    assert.equal(
      (await a("boot")).chats.find((c) => c.id === chat).project,
      null,
    );
    assert.equal((await a("mistakes")).items[0].recycled, 0);
    await life("projects", p, "purge", undefined, false, 400);
    await life("projects", p, "purge", undefined, true);
    assert.equal((await a("chats/" + chat)).at(-1).citations[0].id, handout.id);
    assert.ok((await a("materials/" + handout.id + "/page/1")).includes("137"));
    await life("chats", chat, "trash");
    await life("chats", chat, "purge", undefined, true);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  });
});
