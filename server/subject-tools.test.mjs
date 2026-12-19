import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { presentationMode, toolsForPrompt } from "./subject-tools.mjs";

test("简短译文和口头定义省去内置场景参数，纯文字验算和用户指定工具仍可用", () => {
  const custom = { id:"glossary", builtin:false };
  const enabled = [{ id:"math", builtin:true }, { id:"physics", builtin:true }, custom];
  const context = { enabled, labDisplay:"text", mode:"explain", scope:null, user:{}, files:[], history:[] };
  const q = "给我两句文字说清凸透镜成实像的条件，不要图。";
  assert.deepEqual(toolsForPrompt({ ...context,q }),[custom]);
  assert.deepEqual(toolsForPrompt({ ...context,q:"把这句翻成英文，只给译文。" }),[custom]);
  assert.deepEqual(toolsForPrompt({ ...context,labDisplay:"auto",q:"用一句话解释大模型怎么生成一句话。" }),[custom]);
  assert.equal(toolsForPrompt({ ...context,labDisplay:"auto",q:"只用一句话告诉我光程差怎么计算。" }),enabled);
  for (const override of [
    {q:"只用文字简要说明怎么算折射角"}, {q:"翻成英文并用工具核对"},
    {labDisplay:"canvas"}, {history:[{}]}, {files:[{}]}, {experiment:{}},
    {scope:["physics"]}, {user:{instructions:"先调用数学工具"}}, {mode:"practice"}
  ]) assert.equal(toolsForPrompt({ ...context, q, ...override }),enabled);
});

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

function learner(base) {
  let cookie = "";
  return async (path, method = "GET", body, status = 200) => {
    const res = await fetch(base + "/api/" + path, { method,
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.headers.has("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
    const raw = await res.text();
    assert.equal(res.status, status, path + " " + raw.slice(0, 160));
    return raw && res.headers.get("content-type")?.includes("json") ? JSON.parse(raw) : raw;
  };
}

test("自然语言和面板里的实验展示选择", () => {
  assert.equal(presentationMode("只推公式，不要图"), "text");
  assert.equal(presentationMode("想自己调参比较两种轨迹"), "canvas");
  assert.equal(presentationMode("生成可调摩擦、可回看两次碰撞的互动轨迹，按小问给出推导。"), "canvas");
  assert.equal(presentationMode("别生成互动轨迹"), "text");
  assert.equal(presentationMode("用可交互图像讲讲累积量"), "canvas");
  assert.equal(presentationMode("用可视化弄懂水平切线"), "canvas");
  assert.equal(presentationMode("在同一个可以操作的画布上讲基本定理"), "canvas");
  assert.equal(presentationMode("别用可交互图像"), "text");
  assert.equal(presentationMode("把这道题可视化一下"), "canvas");
  assert.equal(presentationMode("请用可视化讲解一下微积分的基本原理。"), "canvas");
  assert.equal(presentationMode("请识别并生成可交互的实验画布。"), "canvas");
  assert.equal(presentationMode("按题设生成可以直接拖着粒子沿轨迹回看的电磁场画布，展示静止释放。"), "canvas");
  assert.equal(presentationMode("交互画布优先完整重建第（3）问。"), "canvas");
  assert.equal(presentationMode("求出确定的电流", "text"), "text");
  assert.equal(presentationMode("两个量有什么关系"), "auto");
});

test("真实 MCP 发现、原题版本、测量引用与账号边界", async (t) => {
  const temp = await mkdtemp(path.join(tmpdir(), "huiyu-subjects-"));
  const calls = [];
  let nextCall;
  const workflow = createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const input = JSON.parse(JSON.parse(Buffer.concat(chunks)).inputs.query);
    calls.push(input);
    const outputs = input.observations.length
      ? { responseContent: input.observations[0].summary }
      : { responseContent: "", user_fields: { tool_calls: [nextCall] } };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end("data: " + JSON.stringify({ event: "workflow_finished",
      data: { status: { desc: "succeeded" }, outputs } }) + "\n\n");
  });
  const upstream = await listen(workflow);
  const reserve = createServer();
  const base = await listen(reserve);
  await new Promise((r) => reserve.close(r));
  const server = spawn(process.execPath, ["server/index.mjs"], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, DB_PATH: path.join(temp, "db"), HOST: "127.0.0.1",
      PORT: new URL(base).port, MODEL_PROVIDER: "agentarts", AGENTARTS_URL: upstream,
      AGENTARTS_KEY: "workflow-test", MAAS_ENV_FILE: "", MCP_REGISTRY_JSON: "[]", MCP_REGISTRY_FILE: "",
      MCP_BUILTINS: "1", PHYSICS_MCP_PORT: "0", MATH_MCP_PORT: "0" },
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exit = once(server, "exit"); server.kill(); await exit;
    }
    workflow.closeAllConnections();
    await new Promise((r) => workflow.close(r));
    await rm(temp, { recursive: true, force: true });
  });
  await Promise.race([once(server.stdout, "data"), once(server, "exit").then(() => {
    throw Error("测试工作台未启动");
  })]);
  const a = learner(base), other = learner(base);
  const boot = await a("boot");
  await other("boot");
  const week=async request=>(await request("study/week")).days;
  assert.equal((await week(a)).length,7);
  assert.ok((await week(a)).every(d=>d.questions===0 && d.attempts===0));
  assert.equal((await a("preferences","PUT",{weeklyDays:4})).preferences.weeklyDays,4);
  await a("preferences","PUT",{weeklyDays:8},400);
  await a("preferences","PUT",{weeklyDays:2.5},400);
  assert.equal((await other("boot")).preferences.weeklyDays,0);
  assert.deepEqual(boot.tools.map((s) => [s.id, s.installed]), [["math", true], ["physics", true]]);
  const [math, status] = await Promise.all([a("tools/math/sample", "POST", {}),
    a("tools/physics/status")]);
  assert.ok(math.html && math.scene?.version);
  assert.deepEqual(status.functions, ["physics_build", "physics_revise"]);

  const source = { reference: "team-exercise", question: "弹簧题 A", page: 1 };
  nextCall = { server: "physics", name: "physics_build", arguments: {
    type: "spring_launch", parameters: { mass: 1, stiffness: 100, compression: .2, height: 4.9 },
    output: "canvas", source } };
  const text = await a("chat", "POST", { query: "只讲解，用工具核对射程" });
  assert.equal(text.active, null);
  assert.deepEqual(text.messages.at(-1).artifacts, []);
  const baseRef = calls.at(-1).observations[0].sceneRef;
  assert.ok(baseRef);
  const schema = calls.at(-1).available_tools.find((s) => s.name === "physics_revise").inputSchema;
  assert.ok(schema.properties.sceneRef && !schema.properties.scene);

  nextCall = { server: "physics", name: "physics_revise", arguments: { changes: { compression: .3 } } };
  const changed = await a("chat", "POST", { chat: text.id, query: "把压缩量改为 0.30 m，画出来" });
  assert.ok(changed.active);
  const figure = await a("artifacts/" + changed.active);
  assert.equal(figure.defaults.compression, .3);
  assert.equal(figure.defaults.height, 4.9);
  assert.equal(figure.source.question, source.question);
  assert.equal(figure.previous.id, baseRef);
  assert.equal(figure.previous.visible, false);
  assert.deepEqual(figure.previous.changes, [{ key: "compression", before: .2, after: .3 }]);
  assert.equal(figure.measurements.firstRange, 3);

  // The learner adjusted one slider before asking to change a second condition.
  nextCall.arguments = { changes: { stiffness: 400 }, sceneRef: changed.active };
  const adjusted = await a("chat", "POST", { chat: text.id, query: "只改劲度系数", labDisplay: "canvas",
    experiment: { id: changed.active, values: { compression: .25 }, measurements: {} } });
  const adjustedFigure = await a("artifacts/" + adjusted.active);
  assert.equal(adjustedFigure.defaults.compression, .25);
  assert.equal(adjustedFigure.measurements.firstRange, 5);
  assert.equal(adjustedFigure.previous.visible, true);
  await other("artifacts/" + adjusted.active, "GET", undefined, 404);
  const savePath="artifacts/"+adjusted.active+"/bookmark";
  await other(savePath,"PUT",{saved:true},404);
  await a(savePath,"PUT",{saved:"yes"},400);
  const favorite=await a(savePath,"PUT",{saved:true});
  assert.ok(favorite.saved);
  assert.equal((await a(savePath,"PUT",{saved:true})).saved,favorite.saved);
  const library=await a("figures?saved=1");
  assert.deepEqual(library.items.map(item=>item.id),[adjusted.active]);
  assert.equal(library.items[0].chat,text.id);
  assert.equal(Object.hasOwn(library.items[0],"html"),false);
  assert.equal((await other("figures?saved=1")).items.length,0);
  assert.equal((await a("figures?saved=1&q=notmatching")).items.length,0);
  await a("chats/"+text.id,"PATCH",{archived:true});
  assert.equal((await a("figures?saved=1")).items.length,0);
  await a("chats/"+text.id,"PATCH",{archived:false});
  assert.equal((await a("figures?saved=1")).items.length,1);
  await a(savePath,"PUT",{saved:false});
  assert.equal((await a("figures?saved=1")).items.length,0);

  nextCall.arguments = { sceneRef: adjusted.active, changes: { height: .2 } };
  const separate = await other("chat", "POST", { query: "继续上一版", labDisplay: "canvas" });
  assert.equal(separate.active, null);
  assert.match(separate.messages.at(-1).body, /没有匹配的实验/);
  const anotherChat = await a("chat", "POST", { query: "继续上一版", labDisplay: "canvas" });
  assert.equal(anotherChat.active, null);

  nextCall.arguments = { reset: true };
  const reset = await a("chat", "POST", { chat: text.id, query: "恢复原题", labDisplay: "canvas" });
  const restored = await a("artifacts/" + reset.active);
  assert.equal(restored.defaults.compression, .2);
  assert.equal(restored.measurements.firstRange, 2);
  const spring=await a("chat","POST",{query:"A 质量 m=0.5 kg，在光滑水平面，B 与轻质弹簧连接，v0=6 m/s，t=0.1s 两块共速，v1=5m/s，xA=0.18m。0.2s 时分离。A 经过粗糙斜面返回再次碰撞，两次最高点相同，sin37°=0.6。画出压缩、反弹和再次碰撞的过程。"});
  assert.ok(spring.active);
  const returned=await a("artifacts/"+spring.active);
  assert.ok(Math.abs(returned.measurements.exactCompression-.384)<1e-8);
  assert.ok(Math.abs(returned.measurements.firstSpringEnergy-7.5)<1e-8);
  assert.ok(returned.lesson.some(step=>step.actions.some(action=>action.label==="第二次接触")));
  assert.ok((await week(a)).at(-1).questions>=3);
  assert.equal((await week(other)).at(-1).questions,1);
  const light=await a("chat","POST",{query:"给我展示一下光的波粒二象性。"});
  const bench=await a("artifacts/"+light.active);
  assert.match(bench.html,/data-light-lab/);
  assert.deepEqual(bench.lesson.map(s=>s.actions[0].key),["slits","hits","marker","eject","stop"]);
  const capture={id:"evidence-light-01234",values:{...bench.defaults,panel:2,frequency:7,work:2,reverse:1.4},
    measurements:{energy:999,collected:1}};
  const captured=await a("artifacts/"+light.active+"/readings","POST",capture);
  assert.equal(captured.values.separation,undefined);
  assert.equal(captured.measurements.collected,0);
  assert.ok(Math.abs(captured.measurements.energy-.8949674)<1e-6);
  await other("artifacts/"+light.active+"/readings","POST",capture,404);
  await a("tools/physics", "PUT", { enabled: false });
  assert.equal((await a("boot")).tools.find((s) => s.id === "physics").installed, false);
});

test("口语化的拒绝配图高于默认画布，指代上图不触发拒绝",()=>{
  for(const q of ["别加图片，用文字说。","别再给我上一张图。","先不上图，直接说明理由。","不需要贴图。","不用插图，写成一段。"])
    assert.equal(presentationMode(q,"canvas"),"text",q);
  for(const q of ["识别上图，生成可交互的实验","别只给我文字，请画图","请区分上图的两种情况"])
    assert.equal(presentationMode(q,"canvas"),"canvas",q);
});

