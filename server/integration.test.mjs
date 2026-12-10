import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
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
  assert.equal(contextFor(data, "上次学到哪里", true, null).length, 0);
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
    const result = q.question.includes("分步样本")
      ? {
          responseContent: "答案是 0.5 J",
          user_fields: {
            topic: "弹簧",
            exercise: {
              prompt: "弹簧分步样本。" + q.question.slice(0, 14),
              answer: "0.5 J",
              steps: [
                {
                  id: "dx",
                  prompt: "静止弹簧求平衡伸长，单位 m。",
                  method: "balance",
                  answer: "0.05 m",
                },
                {
                  id: "energy",
                  prompt: "沿用伸长求弹性势能，单位 J。",
                  method: "energy",
                  answer: "0.5 J",
                  carry: {
                    from: "dx",
                    operation: "square",
                    factor: 200,
                    inputUnit: "m",
                    outputUnit: "J",
                    nonnegative: true,
                  },
                },
              ],
            },
          },
        }
      : q.question.includes("证据样例")
        ? {
            responseContent: "请作答",
            user_fields: {
              topic: "二次函数",
              exercise: {
                prompt: "二次函数 " + q.question.slice(0, 18) + "，求常数项。",
                answer: 2,
              },
            },
          }
        : /可评分变式|可评分的迁移题/.test(q.question)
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
  await t.test("手动收录、跨账号隔离、重做、分层提示、稍后和版本", async () => {
    const c = learner(url),
      d = learner(url);
    await c("boot");
    await d("boot");
    const proj = await c("projects", "POST", { name: "高一物理" });
    const form = {
      requestId: crypto.randomUUID(),
      topic: "平抛运动",
      prompt: "平抛水平位移 6 m、用时 2 s，求速度。",
      submitted: "2 m/s",
      reference: "3 m/s",
      project: proj.id,
    };
    const first = await c("mistakes", "POST", form);
    assert.equal((await c("mistakes", "POST", form)).id, first.id);
    await c("mistakes", "POST", { ...form, prompt: "已更改的题干" }, 409);
    assert.equal(first.state.reviewCounts.total, 1);
    assert.equal(first.state.today[0].id, first.id);
    await d("mistakes/" + first.id + "/history", "GET", undefined, 404);
    const e = await c("mistakes/" + first.id + "/repeat", "POST", {});
    assert.deepEqual(
      await c("mistakes/" + first.id + "/repeat", "POST", {}),
      e,
    );
    const before = await c("chats/" + e.chat);
    assert.equal(
      before.flatMap((m) => m.exercises).find((x) => x.id === e.id).reference,
      null,
    );
    const hint = await c("exercises/" + e.id + "/hint", "POST", { level: 1 });
    const next = await c("exercises/" + e.id + "/hint", "POST", { level: 2 });
    assert.notEqual(hint.hint, next.hint);
    assert.equal(
      (await c("chats/" + e.chat))[0].exercises.find((x) => x.id === e.id).hint,
      next.hint,
    );
    const checks = await Promise.all(
      ["3 m/s", "3 m/s"].map((answer) =>
        c("exercises/" + e.id, "POST", { answer }),
      ),
    );
    assert.ok(checks.every((c) => c.correct));
    assert.equal((await c("mistakes/" + first.id + "/history")).length, 2);
    assert.equal((await c("mistakes?filter=pending")).items[0].repeats, 1);
    assert.deepEqual(
      (await c("mistakes/" + first.id + "/later", "POST", {})).today,
      [],
    );
    const custom = await c("memory", "POST", {
      text: "先画图",
      project: proj.id,
    });
    const key = custom.memories[0].key;
    const changed = await c("memory/" + key, "PATCH", { ttlDays: 7 });
    assert.equal(changed.memories[0].revision, 2);
    assert.ok(changed.memories[0].expires_at > Date.now());
    await d("memory/" + key, "PATCH", { ttlDays: 0 }, 404);
  });
  await t.test("变式、隔日未提示验证和有提示验证分别记账", async () => {
    const c = learner(url);
    await c("boot");
    const { id } = await c("mistakes", "POST", {
      requestId: crypto.randomUUID(),
      topic: "运算",
      prompt: "1+2",
      reference: "3",
      submitted: "4",
    });
    async function practice(kind) {
      const answer = await c("chat", "POST", {
        query: "给我一道练习",
        reviewOf: id,
        reviewKind: kind,
        studyMode: "practice",
      });
      const reply = answer.messages.at(-1);
      assert.ok(!reply.body.includes("7"));
      assert.equal(reply.exercises[0].reference, null);
      return reply.exercises[0].id;
    }
    const due = () => c("mistakes?filter=done").then((b) => b.items[0]);
    const db = new DatabaseSync(join(dir, "store.db"));
    try {
      const variant = await practice("variant");
      await c("exercises/" + variant, "POST", { answer: "7" });
      assert.ok((await due()).review_due > Date.now());
      assert.equal((await due()).verified_at, null);
      const early = await practice("transfer");
      await c("exercises/" + early, "POST", { answer: "7" });
      assert.equal((await due()).verified_at, null);
      const mature = () =>
        db
          .prepare("UPDATE exercises SET review_due=? WHERE id=?")
          .run(Date.now() - 1000, id);
      mature();
      assert.equal((await c("study/today"))[0].action, "transfer");
      const aided = await practice("transfer");
      await c("exercises/" + aided + "/hint", "POST", { level: 1 });
      await c("exercises/" + aided, "POST", { answer: "7" });
      assert.equal((await due()).verified_at, null);
      mature();
      const independent = await practice("transfer");
      await c("exercises/" + independent, "POST", { answer: "7" });
      assert.ok((await due()).verified_at);
      assert.ok((await due()).review_due > Date.now() + 6 * 86400000);
      assert.equal((await c("mistakes/" + id + "/history")).length, 5);
    } finally {
      db.close();
    }
  });
  await t.test("教学偏好需要两次独立证据、本人确认、范围匹配", async () => {
    const c = learner(url),
      d = learner(url);
    await c("boot");
    await d("boot");
    const project = (await c("projects", "POST", { name: "数学课题" })).id;
    for (const term of ["甲", "乙"]) {
      const ans = await c("chat", "POST", {
        query: "二次函数证据样例" + term,
        project,
      });
      await c("exercises/" + ans.messages.at(-1).exercises[0].id, "POST", {
        answer: "-2",
      });
    }
    const packet = await c("boot"),
      suggestion = packet.guidanceSuggestions[0];
    assert.equal(suggestion.examples.length, 2);
    assert.ok(
      !packet.memories.some((m) => m.key.startsWith("guidance:study:")),
    );
    await d(
      "study/guidance/" + suggestion.key,
      "POST",
      { action: "accept" },
      404,
    );
    const accepted = await c("study/guidance/" + suggestion.key, "POST", {
      action: "accept",
    });
    assert.deepEqual(accepted.guidanceSuggestions, []);
    assert.ok(
      accepted.memories.some(
        (m) =>
          m.project === project && m.key === "guidance:study:" + suggestion.key,
      ),
    );
    const recalled = await c("chat", "POST", {
      query: "二次函数的关键条件是什么？",
      project,
    });
    assert.ok(
      inputs.at(-1).learner_context.some((m) => m.value === suggestion.value),
    );
    await c("chat", "POST", { query: "二次函数的关键条件是什么？" });
    assert.ok(
      !inputs.at(-1).learner_context.some((m) => m.value === suggestion.value),
    );
    await c("memory/guidance:study:" + suggestion.key, "DELETE");
    const forgotten = await c("boot");
    assert.equal(forgotten.guidanceSuggestions.length, 0);
    assert.ok(
      (await c("chats/" + recalled.id)).every(
        (message) =>
          !message.recall.some(
            (ref) => ref.key === "guidance:study:" + suggestion.key,
          ),
      ),
    );
  });
  await t.test("只读数画布和 A/B 归属，重复发送使用冻结的测量", async () => {
    const c = learner(url),
      other = learner(url);
    await c("boot");
    await other("boot");
    const first = await c("chat", "POST", { query: "开启测量记录" }),
      id = crypto.randomUUID(),
      db = new DatabaseSync(join(dir, "store.db"));
    try {
      db.prepare(
        "INSERT INTO artifacts(id,message,server,tool,title,topic,html,defaults,summary,measurements,quantities) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        first.messages.at(-1).id,
        "local",
        "spring",
        "弹簧",
        "力学",
        "<p>实验</p>",
        "{}",
        "读数",
        '{"dx":0}',
        '{"dx":{"label":"伸长","unit":"m"}}',
      );
    } finally {
      db.close();
    }
    const path = "artifacts/" + id + "/readings",
      key = crypto.randomUUID();
    const a = await c(path, "POST", { id: key, measurements: { dx: 0 } });
    assert.deepEqual(
      await c(path, "POST", { id: key, measurements: { dx: 0 } }),
      a,
    );
    await c(path, "POST", { id: key, measurements: { dx: 99 } }, 409);
    await other(path, "POST", { id: key, measurements: { dx: 3 } }, 404);
    const b = await c(path, "POST", {
      id: crypto.randomUUID(),
      measurements: { dx: 0.095 },
    });
    assert.equal((await c("artifacts/" + id)).readings.length, 2);
    const prompt = {
      query: "比较两次测量",
      chat: first.id,
      experiment: { id, readingIds: [key, b.id], measurements: { dx: 999 } },
    };
    const reply = await c("chat", "POST", prompt);
    const readings = inputs.at(-1).experiment_parameters.readings;
    assert.deepEqual(
      readings.map((e) => e.measurements.dx),
      [0, 0.095],
    );
    assert.deepEqual(reply.messages.at(-2).experiment.readings, readings);
    await c(
      "chat",
      "POST",
      { ...prompt, experiment: { id, readingIds: [crypto.randomUUID()] } },
      404,
    );
    await c(
      "chat",
      "POST",
      { query: "读数", experiment: { id, readingIds: [key] } },
      400,
    );
    await c("chat", "POST", {
      query: "旧版只读数",
      chat: first.id,
      experiment: { id, measurements: { dx: 0 } },
    });
    assert.deepEqual(inputs.at(-1).experiment_parameters.measurements, {
      dx: 0,
    });
  });
  await t.test(
    "分步题完整入口、修订冲突、错题本、重做和建议只归因到实际失误",
    async () => {
      const c = learner(url),
        other = learner(url);
      await c("boot");
      await other("boot");
      async function ask(label) {
        const r = await c("chat", "POST", {
          query: label + "弹簧分步样本",
          studyMode: "practice",
        });
        const m = r.messages.at(-1),
          e = m.exercises[0];
        assert.ok(!JSON.stringify(m).includes("0.5 J"));
        assert.equal(e.work.parts.length, 2);
        return { id: e.id, chat: r.id };
      }
      for (const label of ["第一次", "第二次"]) {
        const e = await ask(label),
          base = "exercises/" + e.id,
          req = {
            answer: "10 cm",
            requestId: crypto.randomUUID(),
            revision: 0,
          };
        await other(base + "/steps/dx", "POST", req, 404);
        await c(base, "POST", { answer: "0.5 J" }, 409);
        const first = await c(base + "/steps/dx", "POST", req);
        assert.equal(first.revision, 1);
        assert.equal((await c(base + "/steps/dx", "POST", req)).revision, 1);
        await c(base + "/steps/dx", "POST", { ...req, answer: "11 cm" }, 409);
        await c(
          base + "/steps/energy",
          "POST",
          { answer: "2 J", revision: 0, requestId: crypto.randomUUID() },
          409,
        );
        const b = await c(base + "/steps/energy", "POST", {
          answer: "2 J",
          revision: 1,
          requestId: crypto.randomUUID(),
        });
        assert.equal(b.parts[1].status, "carried");
        const final = await c(base, "POST", { revision: 2 });
        assert.equal(final.correct, false);
        assert.equal(final.work.parts[1].reference, "0.5 J");
        if (label === "第一次")
          assert.match(final.state.today[0].reason, /弹簧平衡/);
        else assert.equal(final.state.today[0].action, "resume");
        const log = await c("mistakes/" + e.id + "/history");
        assert.equal(log[0].steps[1].status, "carried");
        const copy = await c("mistakes/" + e.id + "/repeat", "POST", {});
        const fresh = await c("exercises/" + copy.id + "/steps");
        assert.equal(fresh.revision, 0);
        if (label === "第二次") {
          assert.equal(final.state.guidanceSuggestions[0].skill, "弹簧平衡");
          assert.equal(final.state.guidanceSuggestions.length, 1);
        }
      }
    },
  );
});
