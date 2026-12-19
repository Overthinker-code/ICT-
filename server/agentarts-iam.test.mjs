import test from "node:test";
import assert from "node:assert/strict";
import { agentArtsFetch } from "./agentarts-iam.mjs";

const url = "https://defaultgw-example.cn-southwest-2.huaweicloud-agentarts.com/runtimes/test-mcp/invocations";
const env = { HUAWEICLOUD_SDK_AK: "example-id", HUAWEICLOUD_SDK_SK: "example-secret" };
test("IAM signature matches the Huawei V11 SDK fixture, preserves MCP headers and refuses redirects", async () => {
  const request = agentArtsFetch(url, {
    env, session: "sample-session", now: () => new Date("2026-12-15T03:00:00Z"),
    send: async (input, init) => {
      assert.equal(input.href, url);
      assert.equal(init.redirect, "error");
      assert.equal(init.headers.get("mcp-session-id"), "mcp-session");
      assert.equal(init.headers.get("authorization").split("Signature=")[1],
        "081b17dbcd6a1e780845c1408246f40253f08a506c9223ceffdcf3e6b5c37a51");
      return new Response("ok");
    },
  });
  const response = await request(url, { method: "POST", headers: { "mcp-session-id": "mcp-session" } });
  assert.equal(await response.text(), "ok");
});
test("IAM signing is bound to a single AgentArts runtime and cannot fall back to OAuth", async () => {
  for (const bad of [url.replace("https:", "http:"), url + "?next=x", url.replace(".com/", ".com.invalid/")])
    assert.throws(() => agentArtsFetch(bad, { env }));
  assert.throws(() => agentArtsFetch(url, { env: {} }));
  let count = 0;
  const request = agentArtsFetch(url, { env, send: async () => { count++; return new Response("", { status: 401 }); } });
  await assert.rejects(request(url.replace("test-mcp", "elsewhere"), { method: "POST" }), /拒绝/);
  assert.equal((await request(url, { method: "GET" })).status, 405);
  await assert.rejects(request(url, { method: "POST" }), /401/);
  assert.equal(count, 1);
});

test("cloud subject catalog keeps local scene IDs, scopes tools and never falls back to local solvers", async t => {
  const { registry, connectTools } = await import("./tools.mjs");
  const { subjectEndpoint } = await import("./subject-tools.mjs");
  const previous = process.env;
  process.env = { ...env, AGENTARTS_MCP_AUTH: "iam" };
  t.after(() => { process.env = previous; });
  assert.throws(registry, /地址/);
  process.env.AGENTARTS_MCP_URL = url;
  const servers = registry();
  assert.deepEqual(servers.map(s => s.id), ["math", "physics"]);
  assert.deepEqual(servers.map(subjectEndpoint), [url, url]);
  const sessions = new Set();
  let lists = 0;
  t.mock.method(globalThis, "fetch", async (target, init) => {
    assert.equal(target.href, url);
    const { id, method } = JSON.parse(init.body);
    assert.match(init.headers.get("authorization"), /^V11-HMAC-SHA256 /);
    if (method === "tools/list") lists++;
    sessions.add(init.headers.get("x-hw-agentarts-session-id"));
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    const result = method === "initialize" ? {
      protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "test", version: "1" },
    } : { tools: ["math_build", "physics_build", "math_revise", "physics_revise"]
      .map(name => ({ name, inputSchema: { type: "object" } })) };
    return Response.json({ id, jsonrpc: "2.0", result });
  });
  const tools = await connectTools(servers);
  try {
    assert.deepEqual(tools.errors, []);
    assert.equal(sessions.size, 1);
    assert.equal(lists, 1);
    assert.equal(tools.menu.length, 4);
    for (const tool of tools.menu) assert(tool.name.startsWith(tool.server + "_"));
  } finally {
    await tools.close();
  }
});

test("console endpoint is signed and cannot redirect credentials through query parameters", async () => {
  const signatures = new Set();
  for (const suffix of ["", "?endpoint=Latest", "?endpoint=review-1"]) {
    const target = url + suffix;
    const send = async (input, init) => {
      assert.equal(input.href, target.replace("?endpoint=Latest", ""));
      signatures.add(init.headers.get("authorization"));
      return new Response("ok");
    };
    const request = agentArtsFetch(target, { env, session: "same", now: () => new Date(0), send });
    await request(target, { method: "POST" });
    await assert.rejects(request(target + "&other=1", { method: "POST" }), /拒绝/);
  }
  assert.equal(signatures.size, 2);
  for (const query of ["endpoint=", "endpoint=a&endpoint=b", "endpoint=a&next=x", "endpoint=%2F"]) {
    assert.throws(() => agentArtsFetch(url + "?" + query, { env }));
  }
});

test("SDK model endpoint signs the model request separately from MCP", async t => {
  const previous = process.env;
  const endpoint = url.replace("test-mcp", "test-tutor") + "?endpoint=Latest";
  process.env = { ...env, MODEL_PROVIDER: "agentarts-sdk", AGENTARTS_RUNTIME_AUTH: "iam",
    AGENTARTS_RUNTIME_URL: endpoint, AGENTARTS_MCP_URL: url };
  t.after(() => { process.env = previous; });
  const { maasTurn } = await import("./model.mjs?iam-model");
  const turn = maasTurn({ query: "验证", sessionId: "student-session", tools: [], memory: [], history: [] },
    async (target, init) => {
      assert.equal(target.href, endpoint.split("?")[0]);
      assert.match(init.headers.get("authorization"), /^V11-HMAC-SHA256 /);
      assert.equal(init.headers.get("x-hw-agentarts-session-id"), "student-session");
      assert.equal(JSON.parse(init.body).messages.at(-1).role, "user");
      return Response.json({ choices: [{ message: { content: "通过" }, finish_reason: "stop" }] });
    });
  assert.equal((await turn([])).text, "通过");
});

test("only definitions can be reused; invocation and authentication are per turn", async t=>{
 const {registry,connectTools}=await import("./tools.mjs");
 const previous=process.env;
 process.env={...env,AGENTARTS_MCP_AUTH:"iam",AGENTARTS_MCP_URL:url+"?endpoint=metadata-test"};
 t.after(()=>{process.env=previous});
 const sessions=new Set(),calls=[];
 let lists=0,started=0;
 t.mock.method(globalThis,"fetch",async(target,init)=>{
  const {id,method,params}=JSON.parse(init.body);
  assert.match(init.headers.get("authorization"), /^V11-HMAC-SHA256 /);
  sessions.add(init.headers.get("x-hw-agentarts-session-id"));
  if(method==="notifications/initialized")return new Response(null,{status:202});
  if(method==="initialize")started++;
  if(method==="tools/list")lists++;
  if(method==="tools/call")calls.push(params.arguments);
  const result=method==="initialize" ? {
    protocolVersion:"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"test",version:"1"}
  }:method==="tools/call"?{content:[{type:"text",text:"ok"}]}:{
    tools:["math_build","physics_build","foreign_code"].map(name=>({name,inputSchema:{type:"object"}}))
  };
  return Response.json({id,jsonrpc:"2.0",result});
 });
 const open=(servers=registry(),reuseDefinitions=true)=>connectTools(servers,undefined,{reuseDefinitions});
 const warm=await open();
 assert.equal(warm.menu.length,2);warm.menu[0].inputSchema.type="broken";await warm.close();
 const draft=await open();assert.equal(draft.menu[0].inputSchema.type,"object");await draft.close();
 assert.equal(started,1);
 for(const n of [1,2]){
   const t=await open(registry().filter(x=>x.id==="math"));
   assert.deepEqual(t.menu.map(x=>x.name),["math_build"]);
   assert.deepEqual(t.errors,[]);
   await assert.rejects(t.call({server:"physics",name:"physics_build",arguments:{}}),/未启用/);
   await t.call({server:"math",name:"math_build",arguments:{n}});
   await t.close();
 }
 assert.equal(started,3);assert.equal(sessions.size,3);assert.equal(lists,1);
 assert.deepEqual(calls,[{n:1},{n:2}]);
 process.env.HUAWEICLOUD_SDK_SECURITY_TOKEN="temporary";
 await (await open()).close();assert.equal(lists,2);
 await (await open(registry(),false)).close();assert.equal(lists,3);
 delete process.env.HUAWEICLOUD_SDK_SK;
 const unready=await open();assert.deepEqual(unready.menu,[]);assert.equal(unready.errors.length,2);await unready.close();
});
