import test, { after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import { runEvents } from "../src/api.js";
import { readCompletion } from "./stream.mjs";

process.env.DB_PATH = ":memory:";
process.env.MODEL_PROVIDER = "offline";
process.env.MCP_REGISTRY_JSON = "[]";
const { db, row, run } = await import("./store.mjs");
const { chatRun, launchRun, newRun, publicRun, stopRun, watchRun } = await import("./runs.mjs");
const { chatRoutes } = await import("./chat-routes.mjs");
db.exec("INSERT INTO users(id) VALUES('me')");
const app = express();
app.use(express.json());
app.use((req, res, next) => { req.user = row("SELECT * FROM users WHERE id='me'"); next(); });
chatRoutes(app);
app.use((error, req, res, next) => {
  if (res.headersSent) return res.end(JSON.stringify({ type:"error", message:error.message }) + "\n");
  res.status(error.status || 500).json({ error:error.message });
});
const server = app.listen(0,"127.0.0.1");
await once(server,"listening");
after(() => { server.close(); db.close(); });
const base = "http://127.0.0.1:" + server.address().port;
const post = (body, stream = true) => fetch(base + "/api/chat", {
  method:"POST", headers:{ "content-type":"application/json", accept:stream ? "application/x-ndjson" : "application/json" },
  body:JSON.stringify(body), signal:AbortSignal.timeout(5000),
});
const packets = text => text.trim().split("\n").map(line => JSON.parse(line));
const interrupted = () => Object.assign(Error("上游内部信息"), { code:"MODEL_STREAM_INTERRUPTED" });

function fixture() {
  const chat = randomUUID();
  const body = { query:"观察小车的速度", requestId:randomUUID() };
  run("INSERT INTO chats(id,user,title,created) VALUES (?,'me','演示',?)",chat,Date.now());
  const message = (role,text) => Number(run("INSERT INTO messages(chat,role,body) VALUES (?,?,?)",chat,role,text).lastInsertRowid);
  const entry = newRun({
    chat, owner:"me", question:message("user",body.query), reply:message("assistant",""),
    key:body.requestId, signature:createHash("sha256").update(JSON.stringify(body)).digest("hex"),
    effort:"none", options:{},
  });
  function canvas(emit, html="<svg/>") {
    const id = randomUUID();
    run("INSERT INTO artifacts(id,message,server,tool,title,html) VALUES (?,?,'math','math_build','画布',?)",id,entry.reply,html);
    emit({ type:"tool-end", id:"a", status:"done", view:true, details:{artifact:id} });
    return id;
  }
  async function finish(execute) {
    launchRun(entry,execute);
    const events = [];
    await watchRun({id:entry.id,cursor:0},AbortSignal.timeout(2500),e=>events.push(e));
    assert.equal(events.at(-1).type,"finished");
    return {
      events, result:publicRun(chatRun(entry.id)),
      message:row("SELECT body,can_learn FROM messages WHERE id=?",entry.reply),
    };
  }
  return { entry, body, canvas, finish };
}

test("SSE 失去结束帧时保留已存画布、所有可见段落与可确认的用量，不回传推理与检查点",async()=>{
  const { entry, body, canvas, finish } = fixture();
  let artifact;
  const {events,result,message} = await finish(async({emit,checkpoint})=>{
    emit({type:"model-step", step:1});
    artifact = canvas(emit);
    checkpoint({ observations:[{ private:"私有检查点" }] });
    emit({type:"answer",text:"看初始状态。"});
    emit({type:"model-step", step:2});
    const stream = [{ reasoning_content:"内部推理" }, { content:"速度" }, { content:"增大。" }]
      .map(delta=>"data: " + JSON.stringify({choices:[{delta}]}) + "\n\n").join("");
    try {
      await readCompletion(new Response(stream),emit);
    } catch (error) {
      error.turnUsage = { input:11, output:5, cachedInput:3, requests:1, internal:"私有计量" };
      throw error;
    }
  });
  assert.equal(result.status,"partial");
  assert.ok(result.canContinue);
  assert.deepEqual(result.usage,{input:11,output:5,cachedInput:3,requests:1});
  assert.equal(message.body,"看初始状态。\n\n速度增大。");
  assert.equal(message.can_learn,0);
  assert.deepEqual(events.map(e=>e.seq),events.map((_,i)=>i+1));
  const reply = await post(body);
  const raw = await reply.text();
  assert.doesNotMatch(raw,/私有检查点|内部推理|私有计量|上游内部信息/);
  const frames = packets(raw);
  assert.equal(frames.at(-1).type,"done");
  assert.deepEqual(frames.slice(0,-1),events.slice(0,-1));
  const output = frames.at(-1).result;
  assert.equal(output.active,artifact);
  assert.equal(output.messages.at(-1).body,message.body);
  assert.deepEqual(output.messages.at(-1).run,result);
  // A retry can arrive after a newer conversation turn. It must not reopen a
  // different canvas just because it is now the last one in this chat.
  const later=run("INSERT INTO messages(chat,role,body) VALUES (?,'assistant','后续回答')",entry.chat);
  run("INSERT INTO artifacts(id,message,title,html) VALUES (?,?,?,'<svg/>')",randomUUID(),later.lastInsertRowid,"另一张图");
  assert.equal((await (await post(body,false)).json()).active,artifact);
  assert.equal((await post({...body,query:"改变内容"})).status,409);
  assert.equal(row("SELECT count(*) n FROM chat_runs WHERE chat=?",entry.chat).n,1);
});

test("只生成画布或一帧正文也可继续，已有核验后的正文优先",async()=>{
  for (const kind of ["canvas","prose","checked"]) {
    const {entry,canvas,finish}=fixture();
    const {result,message}=await finish(async({emit,checkpoint})=>{
      checkpoint({observations:[]});
      if (kind==="canvas") canvas(emit);
      else emit({type:"text",text:"收到的一帧"});
      if (kind==="checked") run("UPDATE messages SET body='已经核验' WHERE id=?",entry.reply);
      throw interrupted();
    });
    assert.equal(result.status,"partial");
    assert.ok(result.canContinue);
    assert.equal(message.body,kind==="canvas"?"":kind==="checked"?"已经核验":"收到的一帧");
  }
});

test("无内容、空画布、解析失败和权限错误不会误报部分成功，手动停止仍为 stopped",async()=>{
  for (const kind of ["empty","placeholder","parse","access","stopped"]) {
    const {entry,canvas,finish}=fixture();
    const {result}=await finish(async({emit})=>{
      if (kind!=="empty") canvas(emit,kind==="placeholder"?" ":"<svg/>");
      if (kind==="parse") throw new SyntaxError("无效的工具参数");
      if (kind==="access") throw Object.assign(Error("无权访问"),{status:403});
      if (kind==="stopped") stopRun(entry.id);
      throw interrupted();
    });
    assert.equal(result.status,kind==="stopped"?"stopped":"failed");
    assert.equal(result.canContinue,false);
  }
});

test("旧 NDJSON 保持心跳且不占用 seq，新事件流断线后按游标接续，不重复生成",async t=>{
  const {entry,body}=fixture();
  const hold=Promise.withResolvers();
  const originalInterval=globalThis.setInterval;
  t.mock.method(globalThis,"setInterval",(cb,ms,...args)=>originalInterval(cb,ms===10000?15:ms,...args));
  launchRun(entry,async({emit})=>{
    emit({type:"phase",phase:"planning"});
    await hold.promise;
    emit({type:"text",text:"已保留。"});
    throw interrupted();
  });
  const response=await post(body);
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let raw="";
  try {
    while (!raw.includes('"heartbeat"')) {
      const {value,done}=await reader.read();
      assert.equal(done,false);
      raw+=value;
    }
  } finally { hold.resolve(); }
  while (true) {
    const {value,done}=await reader.read();
    if (done) break;
    raw+=value;
  }
  const frames=packets(raw);
  assert.ok(frames.some(frame=>frame.type==="heartbeat"&&frame.seq===undefined));
  assert.deepEqual(frames.filter(e=>e.seq).map(e=>e.seq),[1,2]);
  assert.equal(frames.at(-1).result.messages.at(-1).run.status,"partial");
  const localFetch=globalThis.fetch;
  t.mock.method(globalThis,"fetch",(path,init)=>localFetch(new URL(path,base),init));
  const resumed=[];
  await runEvents(entry.id,1,AbortSignal.timeout(3000),e=>resumed.push(e));
  assert.deepEqual(resumed.map(e=>[e.seq,e.type]),[[2,"text"],[3,"finished"]]);
  assert.equal(resumed[1].status,"partial");
  assert.equal(row("SELECT count(*) n FROM chat_events WHERE run=?",entry.id).n,3);
});

test("断开的旧观察者不取消生成，相同编号切换到新接口只接回原任务和后续帧",async()=>{
  const {entry,body,canvas}=fixture();
  const pause=Promise.withResolvers();
  let builds=0;
  launchRun(entry,async({emit,checkpoint,signal})=>{
    emit({type:"phase",phase:"planning"});
    await pause.promise;
    signal.throwIfAborted();
    builds++;
    canvas(emit);
    checkpoint({observations:[{has_view:true}]});
    emit({type:"text",text:"已有结论。"});
    throw interrupted();
  });
  const first=await post(body);
  const reader=first.body.pipeThrough(new TextDecoderStream()).getReader();
  let prior="";
  try {
    while (!prior.includes("\n")) {
      const {value,done}=await reader.read();
      assert.equal(done,false);
      prior+=value;
    }
    await reader.cancel();
    const retry=await fetch(base+"/api/chat/runs",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),
    });
    assert.equal(retry.status,202);
    const same=await retry.json();
    assert.equal(same.run.id,entry.id);
    assert.equal(same.run.status,"running");
  } finally { pause.resolve(); }
  const cursor=packets(prior).at(-1).seq;
  const res=await fetch(base+"/api/chat/runs/"+entry.id+"/events?after="+cursor);
  const tail=packets(await res.text());
  assert.deepEqual(tail.map(x=>[x.seq,x.type]),[[2,"tool-end"],[3,"text"],[4,"finished"]]);
  const restored=await (await fetch(base+"/api/chat/runs/by-request/"+body.requestId)).json();
  assert.equal(restored.run.status,"partial");
  assert.ok(restored.run.canContinue);
  assert.equal(restored.messages.at(-1).artifacts[0].id,tail[0].details.artifact);
  assert.equal(restored.messages.at(-1).body,"已有结论。");
  assert.equal(builds,1);
  assert.equal(row("SELECT count(*) n FROM chat_runs WHERE chat=?",entry.chat).n,1);
});

test("未传提交编号的旧 JSON 和 NDJSON 调用仍可正常完成",async()=>{
  const body={query:"只用文字解释速度",labDisplay:"text",tools:[]};
  const json=await (await post(body,false)).json();
  const frames=packets(await (await post(body)).text());
  assert.equal(json.messages.at(-1).run.status,"done");
  assert.equal(frames.at(-1).type,"done");
  assert.equal(frames.at(-1).result.messages.at(-1).run.status,"done");
  assert.notEqual(json.id,frames.at(-1).result.id);
});
