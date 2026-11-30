import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { preferredStyle, contextFor, studyTopic } from "./memory.mjs";

test("只记录学习者明确表达的讲解偏好", () => {
  assert.equal(preferredStyle("我喜欢分步讲解"), "分步");
  assert.equal(preferredStyle("我希望不要用公式"), null);
  assert.equal(preferredStyle("这里的图像是什么意思？"), null);
});
test("话题来自学习者原话，召回时考虑课题、问题和开关", () => {
  const q = "我最近在学平抛运动，想看看轨迹";
  assert.equal(studyTopic(q, null), "平抛运动");
  assert.equal(studyTopic("为什么会这样", "圆周运动"), null);
  const data = [
    {
      key: "recent:question:平抛运动",
      value: "最近问过平抛运动",
      source: q,
      topic: "平抛运动",
      project: "p",
      updated: 1,
    },
  ];
  assert.equal(contextFor(data, "上次学到哪里", true, null).length, 1);
  assert.equal(contextFor(data, "如何画椭圆", true, null).length, 0);
  assert.equal(contextFor(data, "继续", true, "p").length, 1);
  assert.equal(contextFor(data, q, false, "p").length, 0);
});
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
function learner(url) {
  let cookie = "";
  return async (path, method = "GET", data, expected = 200) => {
    const res = await fetch(url + "/api/" + path, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: data && JSON.stringify(data),
    });
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const value = res.status === 204 ? null : await res.json();
    assert.equal(res.status, expected, JSON.stringify(value));
    return value;
  };
}

test("已安装 MCP 的发现、模型选用、画布、账号记忆及课题归属", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "workspace-test-"));
  const calls = [],
    inputs = [];
  const fixture = express();
  fixture.use(express.json());
  fixture.post("/mcp", async (req, res) => {
    const mcp = new McpServer({ name: "fixture", version: "1" });
    mcp.registerTool(
      "make_view",
      {
        description: "显示输入文字并调整字号",
        inputSchema: { label: z.string() },
      },
      ({ label }) => {
        calls.push(label);
        return {
          content: [{ type: "text", text: "画布已生成" }],
          structuredContent: {
            title: "交互回包测试",
            topic: "测试主题",
            summary: label,
            defaults: { size: 14, questionValue: 1 },
            preferenceKeys: ["size"],
            html: '<label>字号<input id="size" type="range" min="10" max="30"></label><output id="value">14</output><script>const s=document.querySelector("input"),v=document.querySelector("output");s.oninput=()=>{v.value=s.value;parent.postMessage({type:"learning:config",values:{size:+s.value}},"*")};onmessage=e=>{if(e.data.type==="learning:init"){s.value=e.data.values.size;v.value=s.value}}</script>',
            exercise: { prompt: "输入测试值 2", answer: 2 },
          },
        };
      },
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      transport.close();
      mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  fixture.post("/workflow", (req, res) => {
    assert.equal(req.headers.authorization, "Bearer test-workflow-key");
    const q = JSON.parse(req.body.inputs.query);
    inputs.push(q);
    const result =
      q.question.includes("交互") &&
      q.available_tools.length &&
      !q.observations.length
        ? {
            user_fields: {
              tool_calls: [
                {
                  server: "fixture",
                  name: "make_view",
                  arguments: { label: q.question },
                },
              ],
            },
          }
        : { responseContent: q.observations[0]?.summary || "普通文字答复" };
    const status = q.question === "模拟失败" ? "failed" : "succeeded";
    res
      .type("text/event-stream")
      .end(
        "data: " +
          JSON.stringify({
            event: "workflow_finished",
            data: { status: { desc: status }, outputs: result },
          }) +
          "\n\n",
      );
  });
  const fixtureServer = createServer(fixture),
    backend = await listen(fixtureServer);
  t.after(async () => {
    fixtureServer.closeAllConnections();
    await new Promise((r) => fixtureServer.close(r));
    await rm(dir, { recursive: true, force: true });
  });
  const reserve = createServer();
  const url = await listen(reserve);
  await new Promise((r) => reserve.close(r));
  const child = spawn(process.execPath, ["server/index.mjs"], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: new URL(url).port,
      DB_PATH: join(dir, "store.db"),
      AGENTARTS_URL: backend + "/workflow",
      AGENTARTS_KEY: "test-workflow-key",
      MCP_REGISTRY_FILE: "",
      MCP_REGISTRY_JSON: JSON.stringify([
        { id: "fixture", title: "联调用工具", url: backend + "/mcp" },
      ]),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const closed = once(child, "exit");
      child.kill();
      await closed;
    }
  });
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("服务提前退出");
    }),
  ]);
  const a = learner(url),
    b = learner(url);
  await a("boot");
  await b("boot");
  const account = { name: "学习者A", password: "test-account-only" };
  await a("auth", "POST", { ...account, mode: "register" });
  const p = await a("projects", "POST", { name: "第一次课题" });
  await a("projects/" + p.id, "PATCH", { name: "自由探索" });
  const first = await a("chat", "POST", {
    query: "以后我更喜欢图解，请帮我交互显示这段话",
  });
  assert.equal(calls.length, 0);
  assert.equal(first.active, null);
  await a("chats/" + first.id, "PATCH", { project: p.id });
  await a("tools/fixture", "PUT", { enabled: true });
  const next = await a("chat", "POST", {
    query: "交互展示第二段文字",
    chat: first.id,
  });
  assert.equal(calls[0], "交互展示第二段文字");
  assert.ok(next.active);
  assert.equal(inputs.at(-1).project, "自由探索");
  assert.equal(inputs.at(-1).history.length, 2);
  assert.ok(inputs.at(-1).learner_context.some((m) => m.value === "图示"));
  const artifact = "artifacts/" + next.active,
    exercise = next.messages.at(-1).exercises[0];
  assert.ok(!Object.hasOwn(exercise, "gold"));
  assert.match((await a(artifact)).html, /input/);
  await a(
    artifact + "/config",
    "POST",
    { values: { size: 19, questionValue: 8 } },
    204,
  );
  assert.deepEqual((await a(artifact)).defaults, {
    size: 19,
    questionValue: 1,
  });
  assert.equal(
    (await a("exercises/" + exercise.id, "POST", { answer: "3" })).correct,
    false,
  );
  assert.equal(
    (await a("exercises/" + exercise.id, "POST", { answer: "2" })).correct,
    false,
  );
  assert.equal((await a("boot")).attempts.length, 1);
  for (const id of ["chats/" + first.id, artifact])
    await b(id, "GET", undefined, 404);
  await b("chats/" + first.id, "PATCH", { project: null }, 404);
  await b("projects/" + p.id, "PATCH", { name: "x" }, 404);
  await b("exercises/" + exercise.id, "POST", { answer: "2" }, 404);
  assert.deepEqual((await b("boot")).memories, []);
  await a("settings", "PUT", { auto: false });
  await a("chat", "POST", { query: "一个普通问题", project: p.id });
  assert.deepEqual(inputs.at(-1).learner_context, []);
  assert.equal((await a(artifact)).defaults.size, 14);
  await a("tools/fixture", "PUT", { enabled: false });
  await a("chat", "POST", { query: "交互请求" });
  assert.equal(calls.length, 1);
  await a("chat", "POST", { query: "模拟失败" }, 502);
  await a("logout", "POST");
  assert.equal((await a("boot")).projects.length, 0);
  await a("auth", "POST", { ...account, mode: "login" });
  assert.equal((await a("boot")).projects[0].name, "自由探索");
});
