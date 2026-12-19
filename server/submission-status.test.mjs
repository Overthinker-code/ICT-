import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";

process.env.DB_PATH = ":memory:";
process.env.MODEL_PROVIDER = "offline";
const { db, row, run } = await import("./store.mjs");
const { chatRoutes } = await import("./chat-routes.mjs");

test("提交核对是只读操作，隔离身份及回收站，未命中不启动新任务", async t => {
  const app = express();
  app.use((req, _, next) => { req.user = { id:req.get("x-owner") }; next(); });
  chatRoutes(app);
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error:err.message }));
  const server = app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => { server.close(); db.close(); });
  db.exec("INSERT INTO users(id) VALUES ('me'),('other')");
  db.exec("INSERT INTO projects(id,user,name) VALUES ('p','me','力学')");
  db.exec("INSERT INTO chats(id,user,title,project) VALUES ('c','me','碰撞','p')");
  db.exec("INSERT INTO messages(id,chat,role,body) VALUES(1,'c','user','如何理解动量？'),(2,'c','assistant','已回答。')");
  const key = "test-submission-id-1";
  run(
    "INSERT INTO chat_runs(id,owner,chat,question,reply,request_key,signature,effort,options,status,created,lease) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    "run","me","c",1,2,key,"never-show-signature","none",'{"internal":"never-show-options"}',"done",Date.now(),0,
  );
  const check = async (owner, requestId, status) => {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/chat/runs/by-request/" + requestId,
      { headers:{ "x-owner":owner } });
    assert.equal(response.status,status);
    assert.match(response.headers.get("cache-control"), /no-store/);
    if (status === 204) return assert.equal(await response.text(),"");
    return response.json();
  };
  const initial = row("SELECT total_changes() n").n;
  const found = await check("me",key,200);
  assert.equal(found.run.id,"run");
  assert.equal(found.run.status,"done");
  assert.equal(found.state.accountKey,"me");
  assert.equal(found.messages[1].body,"已回答。");
  assert.doesNotMatch(JSON.stringify(found),/never-show-signature|never-show-options|test-submission-id-1/);
  await check("other",key,204);
  await check("me","unknown-request-id",204);
  await check("me","invalid",400);
  assert.equal(row("SELECT total_changes() n").n,initial);
  run("UPDATE chats SET deleted=1 WHERE id='c'");
  await check("me",key,204);
  run("UPDATE chats SET deleted=0 WHERE id='c'");
  run("UPDATE projects SET deleted=1 WHERE id='p'");
  await check("me",key,204);
  run("UPDATE projects SET deleted=0 WHERE id='p'");
  run("UPDATE chat_runs SET status='running'");
  assert.equal((await check("me",key,200)).run.status,"running");
  assert.equal(row("SELECT count(*) n FROM chat_runs").n,1);
});
