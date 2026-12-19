import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, test } from "node:test";
import express from "express";

process.env.DB_PATH = ":memory:";
process.env.MODEL_PROVIDER = "offline";
process.env.MCP_REGISTRY_JSON = "[]";
delete process.env.MCP_REGISTRY_FILE;
delete process.env.HUIYU_AGENT_URL;
const { db, row } = await import("./store.mjs");
const { accountRoutes } = await import("./account-routes.mjs");
const { chatRoutes } = await import("./chat-routes.mjs");

db.exec("INSERT INTO users(id,instructions) VALUES ('first','分步'),('second','简洁')");
const app = express();
app.use(express.json());
// Simulate a shared browser session after a second tab switches accounts.
app.use((req, res, next) => {
  req.user = row("SELECT * FROM users WHERE id='second'");
  next();
});
accountRoutes(app);
chatRoutes(app);
app.use((error, req, res, next) => res.status(error.status || 500).json({ error: error.message }));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => { server.close(); db.close(); });

async function send(path, data, status) {
  const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
    method: path === "instructions" ? "PUT" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  assert.equal(response.status, status);
  if (status === 409) assert.match(result.error, /账号已经切换/);
  return result;
}

test("切号后保存指令应拒绝旧页草稿，同账号和旧客户端仍可保存", async () => {
  const saved = id => row("SELECT instructions FROM users WHERE id=?", id).instructions;
  for (const accountKey of ["first", "", null])
    await send("instructions", { accountKey, text: "先解释单位" }, 409);
  assert.equal(saved("second"), "简洁");
  await send("instructions", { accountKey: "second", text: "先列已知量" }, 200);
  assert.equal(saved("second"), "先列已知量");
  await send("instructions", { text: "先画图" }, 200);
  assert.equal(saved("second"), "先画图");
  assert.equal(saved("first"), "分步");
});

test("切号时两个新对话入口在写入前返回冲突，兼容旧版请求重试", async () => {
  const payload = { query: "请简要说明什么是比值。", requestId: randomUUID(), tools: [] };
  const count = table => row("SELECT count(*) AS n FROM " + table).n;
  for (const path of ["chat/runs", "chat"])
    await send(path, { ...payload, accountKey: "first" }, 409);
  for (const table of ["chats", "messages", "chat_runs"]) assert.equal(count(table), 0);
  const legacy = await send("chat", payload, 200);
  const retry = await send("chat/runs", { ...payload, accountKey: "second" }, 202);
  assert.equal(retry.run.chat, legacy.id);
  await send("chat/runs", { ...payload, accountKey: "first" }, 409);
  assert.equal(count("chats"), 1);
  assert.equal(count("chat_runs"), 1);
  const created = await send("chat", { ...payload, requestId: randomUUID(), accountKey: "second" }, 200);
  const record = row("SELECT owner, options FROM chat_runs WHERE chat=?", created.id);
  assert.equal(record.owner, "second");
  assert.equal(Object.hasOwn(JSON.parse(record.options), "accountKey"), false);
});
