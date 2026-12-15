import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { inferenceHandler } from "../runtime/agent-inference.mjs";

test("cloud workspace route pins destination and model, forwards stream and limits", async t => {
  const old = process.env.MAAS_API_KEY;
  process.env.MAAS_API_KEY = "unit-test";
  t.after(() => {
    if (old === undefined) delete process.env.MAAS_API_KEY;
    else process.env.MAAS_API_KEY = old;
  });
  let calls = 0;
  const handler = inferenceHandler(async (url, opts) => {
    calls++;
    assert.equal(url, "https://api.modelarts-maas.com/openai/v1/chat/completions");
    assert.equal(opts.headers.Authorization, "Bearer unit-test");
    const body = JSON.parse(opts.body);
    assert.equal(body.model, "deepseek-v4.1-flash-1017");
    assert.equal(body.reasoning_effort, "max");
    assert.equal(body.max_tokens, 5000);
    assert.equal(body.stream_options.include_usage, true);
    return new Response("data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
  });
  const app = express().use(express.json()).post("/invocations",handler);
  const server = app.listen(0, "127.0.0.1");
  await once(server,"listening");
  t.after(() => server.close());
  const call = opts => fetch("http://127.0.0.1:" + server.address().port + "/invocations", {
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({messages:[{role:"system",content:"tutor"},{role:"user",content:"test"}], effort:"max", stream:true, maxTokens:5000, ...opts}),
  });
  assert.equal((await call({maxTokens:12300})).status,400);
  assert.equal((await call({messages:[]})).status,400);
  const response = await call({model:"other",url:"http://example.invalid"});
  assert.equal(response.status,200);
  assert.match(response.headers.get("content-type"),/event-stream/);
  assert.equal(await response.text(),"data: [DONE]\n\n");
  assert.equal(calls,1);
});

test("model credential is bound to request and sandbox and never sent in plaintext",async()=>{
  const { sandboxKeys, protectedCall } = await import("./agent-envelope.mjs");
  const keys = sandboxKeys(), key = "test-key-".repeat(8);
  let n=0;
  const send=protectedCall(async (_,init)=>{
    const {envelope,...body}=JSON.parse(init.body);
    assert.ok(!init.body.includes(key));
    if(body.operation==="public-key")return Response.json({publicKey:keys.publicKey});
    assert.equal(keys.open(envelope, body),key);
    assert.equal(keys.open(envelope, {...body,message:"changed"}),null);
    n++;
    return new Response("", {status:n===1?409:200});
  },key,"test");
  assert.equal((await send("test",{body:JSON.stringify({message:"test"})})).status,200);
  assert.equal(n,2);
});

test("识别图片、分别画图不应被当成禁止绘图",async()=>{
  const {presentationMode} = await import("./subject-tools.mjs");
  assert.equal(presentationMode("识别图中题目，按给定数据计算，并用光电效应画布演示。"),"canvas");
  assert.equal(presentationMode("识别图中条件，分别画图"),"canvas");
  assert.equal(presentationMode("识别图片"),"auto");
  assert.equal(presentationMode("识别图片，别画图"),"text");
  assert.equal(presentationMode("请不要生成画布演示"),"text");
});
