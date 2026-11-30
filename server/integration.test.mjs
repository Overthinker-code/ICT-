import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import express from "express";
import { previewToolApp } from "../scripts/preview-mcp.mjs";
import { preferredStyle, contextFor, studyTopic } from "./memory.mjs";

test("只记录学习者明确表达的讲解偏好", () => {
  assert.equal(preferredStyle("我希望这次用分步讲解"), null);
  assert.equal(preferredStyle("这次我希望回答简短"), null);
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
  fixture.use(
    previewToolApp({
      onView(view) {
        calls.push(view.summary);
        view.defaults.questionValue = 1;
        view.exercise = { prompt: "输入测试值 2", answer: 2 };
      },
    }),
  );
  fixture.post("/workflow", (req, res) => {
    assert.equal(req.headers.authorization, "Bearer test-workflow-key");
    const q = JSON.parse(req.body.inputs.query);
    inputs.push(q);
    const result = q.question.includes("可评分变式")
      ? {
          user_fields: {
            exercise: { prompt: "新条件：3 加 4 等于几？", answer: 7 },
          },
          responseContent: "请填写数值",
        }
      : q.question.includes("交互") &&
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
    res.type("text/event-stream").end(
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
      MODEL_PROVIDER: "agentarts",
      MAAS_ENV_FILE: "",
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
  const mistakePage = () => a("mistakes?filter=all");
  const root = exercise.id;
  assert.equal((await a("boot")).reviewCounts.pending, 1);
  assert.equal((await mistakePage()).items[0].reference, 2);
  assert.equal((await b("mistakes")).count, 0);
  await b("mistakes/" + root + "/note", "PUT", { text: "跨账号" }, 404);
  await b("chat", "POST", { query: "生成变式", reviewOf: root }, 404);
  await a("mistakes/" + root + "/note", "PUT", { text: " 忘记检查单位 " });
  assert.equal(
    (await a("mistakes?q=" + encodeURIComponent("检查单位"))).items[0].note,
    "忘记检查单位",
  );
  const variant = async () => {
    const r = await a("chat", "POST", {
      query: "换一个条件",
      reviewOf: root,
      project: p.id,
    });
    return r.messages.at(-1).exercises[0].id;
  };
  const v1 = await variant();
  assert.equal((await mistakePage()).items[0].unfinished.id, v1);
  assert.equal((await mistakePage()).items[0].tries, 0);
  const v2 = await variant();
  await a("exercises/" + v2, "POST", { answer: "７" });
  assert.equal((await a("mistakes?filter=done")).count, 1);
  await a("exercises/" + v1, "POST", { answer: "0" });
  assert.equal((await a("mistakes?filter=pending")).count, 1);
  await a("exercises/" + v1, "POST", { answer: "7" });
  assert.equal((await mistakePage()).items[0].tries, 2);
  assert.equal((await mistakePage()).items[0].unfinished, null);
  assert.equal((await mistakePage()).count, 1);
  await a("chat", "POST", { query: "生成变式", reviewOf: v1 }, 404);
  await a("mistakes?page=-1", "GET", undefined, 400);
  await a("mistakes?filter=other", "GET", undefined, 400);
  const configKey = encodeURIComponent("config:fixture/make_view");
  await a("memory/" + configKey, "PATCH", { paused: true });
  assert.equal((await a(artifact)).defaults.size, 18);
  await a(artifact + "/config", "POST", { values: { size: 30 } }, 204);
  await a("memory/" + configKey, "PATCH", { paused: false });
  assert.equal((await a(artifact)).defaults.size, 19);
  await a("memory/style", "PATCH", { paused: true });
  await a("chat", "POST", { query: "继续复习", project: p.id });
  assert.ok(!inputs.at(-1).learner_context.some((m) => m.key === "style"));
  await a("memory/style", "PATCH", { paused: false });
  await a("chat", "POST", { query: "继续复习", project: p.id });
  assert.ok(inputs.at(-1).learner_context.some((m) => m.key === "style"));
  for (const id of ["chats/" + first.id, artifact])
    await b(id, "GET", undefined, 404);
  await b("chats/" + first.id, "PATCH", { project: null }, 404);
  await b("projects/" + p.id, "PATCH", { name: "x" }, 404);
  await b("exercises/" + exercise.id, "POST", { answer: "2" }, 404);
  assert.deepEqual((await b("boot")).memories, []);
  await a("settings", "PUT", { auto: false });
  await a("chat", "POST", { query: "一个普通问题", project: p.id });
  assert.deepEqual(inputs.at(-1).learner_context, []);
  assert.equal((await a(artifact)).defaults.size, 18);
  await a("tools/fixture", "PUT", { enabled: false });
  await a("chat", "POST", { query: "交互请求" });
  assert.equal(calls.length, 1);
  await a("chat", "POST", { query: "模拟失败" }, 502);
  await a("chats/" + first.id, "PATCH", {
    title: "新名字",
    pinned: true,
    archived: true,
  });
  const saved = (await a("boot")).chats.find((c) => c.id === first.id);
  assert.equal(saved.title, "新名字");
  assert.equal(saved.project, p.id);
  assert.equal(saved.archived, 1);
  assert.equal(saved.pinned, 1);
  await a("chats/" + first.id, "PATCH", { archived: false });
  await a("instructions", "PUT", { text: "回答前先提示" });
  await a("memory", "POST", { text: "先给例子" });
  const note = (await a("boot")).memories.find((m) =>
    m.key.startsWith("note:"),
  );
  await b("memory/" + note.key, "PATCH", { text: "其他账号" }, 404);
  await a("memory/" + note.key, "PATCH", { text: "改成图解" });
  await a("chat", "POST", { query: "普通问题", useMemory: false });
  assert.equal(inputs.at(-1).instructions, "回答前先提示");
  assert.deepEqual(inputs.at(-1).learner_context, []);
  assert.equal((await b("boot")).user.instructions, "");
  await a("memory/" + note.key, "DELETE");
  assert.ok(!(await a("boot")).memories.some((m) => m.key === note.key));
  await a("logout", "POST");
  assert.equal((await a("boot")).projects.length, 0);
  await a("auth", "POST", { ...account, mode: "login" });
  assert.equal((await a("boot")).projects[0].name, "自由探索");
});
