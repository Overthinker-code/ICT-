import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import test from "node:test";

async function address(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
const close = (server) => new Promise((resolve) => server.close(resolve));
const location = (key) => "memory/" + encodeURIComponent(key);
const keys = (records) => records.map((r) => (typeof r === "string" ? r : r.key));
const record = (state, key) => state.memories.find((m) => m.key === key);
const chat = (api, query, options = {}) =>
  api("chat", "POST", { query, labDisplay: "text", tools: [], ...options });
const preview = (api, query, project) => api("memory/preview", "POST", { query, project });

function learner(base) {
  let cookie = "";
  return async (path, method = "GET", body, status = 200) => {
    const response = await fetch(base + "/api/" + path, {
      method,
      signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json", cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    const expected = Array.isArray(status) ? status : [status];
    assert.ok(
      expected.includes(response.status),
      method + " " + path + " 返回 " + response.status + "，预期 " + expected.join("/"),
    );
    return response.status === 204 ? null : response.json();
  };
}
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "learning-records-")),
    dbPath = join(dir, "temporary.sqlite");
  const requests = [],
    held = new Map();
  const workflow = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const data = JSON.parse(JSON.parse(body).inputs.query);
    requests.push({ question: data.question, context: data.learner_context });
    const hold = held.get(data.question);
    if (hold) {
      hold.started();
      await hold.finished;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(
      "data: " +
        JSON.stringify({
          event: "workflow_finished",
          data: { status: { desc: "succeeded" }, outputs: { responseContent: "收到这次学习提问。" } },
        }) +
        "\n\n",
    );
  });
  const upstream = await address(workflow);
  const reserve = createServer(),
    base = await address(reserve);
  await close(reserve);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./index.mjs", import.meta.url))], {
    // Deliberately pass only the loopback test configuration. The service
    // must never inherit credentials, a developer database or a remote tool.
    env: {
      NODE_NO_WARNINGS: "1",
      DB_PATH: dbPath,
      HOST: "127.0.0.1",
      PORT: new URL(base).port,
      MODEL_PROVIDER: "agentarts",
      AGENTARTS_URL: upstream,
      AGENTARTS_KEY: "fixture-only",
      MAAS_ENV_FILE: "",
      MCP_REGISTRY_JSON: "[]",
      MCP_REGISTRY_FILE: "",
      MCP_BUILTINS: "0",
    },
    stdio: ["ignore", "pipe", "ignore"],
  });
  let db;
  t.after(async () => {
    for (const gate of held.values()) gate.release();
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
    workflow.closeAllConnections();
    await close(workflow);
    db?.close();
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("临时学习工作台启动失败");
    }),
  ]);
  db = new DatabaseSync(dbPath);
  async function user() {
    const api = learner(base);
    const { accountKey } = await api("boot");
    return { api, owner: accountKey };
  }
  function pauseAt(query) {
    let started, finish;
    const waiting = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("本地工作流未收到用于竞态验证的提问")), 5000);
      timer.unref();
      started = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    const finished = new Promise((resolve) => {
      finish = resolve;
    });
    const gate = {
      started,
      finished,
      release() {
        finish();
        held.delete(query);
      },
    };
    held.set(query, gate);
    return { waiting, release: gate.release };
  }
  return { db, user, pauseAt, requests };
}

test("学习记忆通过真实 HTTP 和独立临时库保存、带入回答和遗忘", { timeout: 45000 }, async (t) => {
  const { user, db, pauseAt, requests } = await fixture(t);

  await t.test("作答顺序冲突的预览与实际上下文一致，排除、暂停和恢复后重新选择", async () => {
    const { api, owner } = await user();
    const ask = "先让我独立思考，给我一次作答机会。";
    const direct = "先给出答案，之后再讲原理。";
    const first = (await api("memory", "POST", { text: ask, pinned: true })).changedMemory;
    const second = (await api("memory", "POST", { text: direct })).changedMemory;
    const query = "讲讲这道题的思路。";
    const check = async (want, excluded) => {
      const result = await preview(api, query);
      assert.deepEqual(keys(result.items), [want]);
      const response = await chat(api, query);
      assert.deepEqual(keys(response.messages.at(-1).recall), [want]);
      assert.deepEqual(keys(requests.at(-1).context), [want]);
      assert.ok(!JSON.stringify(requests.at(-1).context).includes(excluded));
      return result;
    };
    const chosen = await check(first, direct);
    assert.equal(chosen.conflicts[0].preferred, first);
    assert.equal(chosen.conflicts[0].other, second);
    assert.equal(chosen.conflicts[0].reason, "置顶偏好优先");
    assert.ok(!JSON.stringify(chosen).includes(direct));
    const muted = await api("memory/preview", "POST", { query, muted: [first] });
    assert.deepEqual(keys(muted.items), [second]);
    assert.equal(muted.conflicts, undefined);
    assert.deepEqual(await preview(api, query), chosen);
    await api(location(first), "PATCH", { accountKey: owner, paused: true, revision: 1 });
    assert.equal((await check(second, ask)).conflicts, undefined);
    await api(location(first), "PATCH", { accountKey: owner, paused: false, revision: 2 });
    assert.equal((await check(first, direct)).conflicts[0].preferredRevision, 3);
  });

  await t.test("账号切换后，旧页面不得预览、修改或删除相同版本的同名偏好", async () => {
    const { api: a, owner: prev } = await user(), { api: b, owner } = await user();
    await chat(a, "以后我喜欢分步讲解。");
    await chat(b, "以后我喜欢图示讲解。");
    const before = record(await b("boot"), "style");
    assert.equal(before.revision, record(await a("boot"), "style").revision);
    assert.equal((await b("memory/style/history")).accountKey, owner);
    const oldTab = { accountKey: prev, revision: before.revision };
    await b("memory/preview", "POST", { ...oldTab, query: "讲解" }, 409);
    await b("memory/style", "PATCH", { ...oldTab, text: "改成公式" }, 409);
    await b("memory/style", "DELETE", oldTab, 409);
    await b("memory/manage", "POST", { ...oldTab, keys: ["style"], action: "pause" }, 409);
    assert.deepEqual(record(await b("boot"), "style"), before);
  });

  await t.test("预览临时排除课题偏好，个人偏好重新参与排序，不修改真实记忆", async () => {
    const { api: a } = await user();
    const project=(await a("projects","POST",{name:"力学"})).id;
    await chat(a,"以后我喜欢图解。");
    await chat(a,"以后我喜欢分步。",{project});
    const state=await a("boot");
    const query="练习一下";
    const muted=["style:"+project];
    const before = await preview(a,query,project);
    assert.deepEqual(keys(before.items),muted);
    const simulated=await a("memory/preview","POST",{query,project,muted});
    assert.deepEqual(keys(simulated.items),["style"]);
    assert.deepEqual(await preview(a,query,project),before);
    assert.deepEqual((await a("boot")).memories,state.memories);
    await a("memory/preview","POST",{query,project,muted:Array(9).fill("a")},400);
  });

  await t.test("两个账号和三个课题分别保存相同措辞，预览与实际交给模型的范围一致", async () => {
    const { api: a } = await user(),
      { api: b } = await user();
    await a("auth", "POST", { mode: "register", name: "临时账号甲", password: randomUUID() });
    await b("auth", "POST", { mode: "register", name: "临时账号乙", password: randomUUID() });
    const pa = (await a("projects", "POST", { name: "解析几何" })).id;
    const pb = (await a("projects", "POST", { name: "力学" })).id;
    const foreign = (await b("projects", "POST", { name: "独立学习" })).id;
    const phrase = "保留坐标轴的方向";
    const global = (await a("memory", "POST", { text: "先给一个例子" })).changedMemory;
    const own = (await a("memory", "POST", { text: phrase, project: pa, kind: "goal", pinned: true }))
      .changedMemory;
    const parallel = (await a("memory", "POST", { text: phrase, project: pb, kind: "goal" })).changedMemory;
    const theirs = (await b("memory", "POST", { text: phrase, project: foreign, kind: "goal" })).changedMemory;
    await a("memory", "POST", { text: "　保留 坐标轴的方向！", project: pa, kind: "goal" }, 409);
    await a("memory", "POST", { text: "越界笔记", project: foreign }, 404);
    await a("memory/preview", "POST", { query: "继续练习", project: foreign }, 404);
    await b(location(own) + "/history", "GET", undefined, 404);
    await b(location(own), "PATCH", { text: "修改记录" }, 404);
    await b(location(own), "DELETE", {}, 404);
    await b(location(theirs), "PATCH", { project: pa }, 404);
    assert.equal(record(await b("boot"), theirs).project, foreign);
    for (const [project, expected] of [
      [null, [global]],
      [pa, [own, global]],
      [pb, [parallel, global]],
    ]) {
      const question = "请帮我梳理这一步";
      const seen = await preview(a, question, project);
      assert.equal(seen.enabled, true);
      assert.deepEqual(keys(seen.items), expected);
      seen.items.forEach((m) => {
        assert.ok(m.why);
        assert.equal(m.revision, 1);
        assert.equal(m.value, undefined);
      });
      const turn = await chat(a, question, { project });
      assert.deepEqual(keys(requests.at(-1).context), expected);
      assert.deepEqual(keys(turn.messages.at(-1).recall), expected);
    }
    assert.deepEqual(keys((await preview(b, "准备下一步", foreign)).items), [theirs]);
    assert.equal(record(await a("boot"), theirs), undefined);
  });

  await t.test("编辑和恢复保存五个真实旧值，陈旧版本、不可恢复版本和同范围重复编辑均不写入", async () => {
    const { api: a } = await user();
    const created = await a("memory", "POST", { text: "版本一", kind: "note" }),
      key = created.changedMemory,
      path = location(key);
    for (let i = 2; i <= 7; i++) {
      const previous = record(await a("boot"), key);
      const after = await a(path, "PATCH", { text: "版本" + i, revision: previous.revision });
      assert.equal(record(after, key).revision, previous.revision + 1);
    }
    const history = await a(path + "/history");
    assert.deepEqual(
      history.versions.map((x) => [x.revision, x.value]),
      [
        [6, "版本6"],
        [5, "版本5"],
        [4, "版本4"],
        [3, "版本3"],
        [2, "版本2"],
      ],
    );
    const current = record(await a("boot"), key);
    await a(path, "PATCH", { text: "延迟保存", revision: current.revision - 1 }, 409);
    await a(path, "DELETE", { revision: current.revision - 1 }, 409);
    await a(path, "PATCH", { restoreRevision: 1, revision: current.revision }, 404);
    const restored = record(await a(path, "PATCH", { restoreRevision: 4, revision: current.revision }), key);
    assert.equal(restored.value, "版本4");
    assert.equal(restored.revision, 8);
    assert.deepEqual(
      (await a(path + "/history")).versions.map((x) => x.revision),
      [7, 6, 5, 4, 3],
    );
    const other = (await a("memory", "POST", { text: "另一条内容" })).changedMemory;
    await a(location(other), "PATCH", { text: " 版 本４！ " }, 409);
    assert.equal(record(await a("boot"), other).value, "另一条内容");
    const project = (await a("projects", "POST", { name: "迁移范围" })).id;
    const local = (await a("memory", "POST", { text: "版本4", project })).changedMemory;
    await a(location(local), "PATCH", { project: null }, 409);
    assert.equal(record(await a("boot"), local).project, project);
    await a(path, "PATCH", { pinned: true });
    assert.deepEqual(
      (await a(path + "/history")).versions.map((x) => x.revision),
      [7, 6, 5, 4, 3],
    );
  });

  await t.test("回答的实际引用、回收站/恢复、历史五条上限与删除后清除旧回答引用", async () => {
    const { api: a, owner: ownerA } = await user(),
      { api: b, owner: ownerB } = await user();
    await chat(a, "以后我喜欢分步讲解。");
    await chat(b, "以后我喜欢分步讲解。");
    const key = "style",
      path = location(key);
    await a(path, "PATCH", { text: "先解释前提，再分步骤" });
    await b(path, "PATCH", { text: "先举例，再分步骤" });
    const project = (await a("projects", "POST", { name: "记录查阅" })).id;
    const turns = [];
    for (let i = 0; i < 6; i++) turns.push(await chat(a, "这次仅解释问题" + i, { project }));
    // Historical databases also stored the plain memory key in the list.
    db.prepare("UPDATE messages SET recall=? WHERE id=?").run(
      JSON.stringify([key]),
      turns[1].messages.at(-1).id,
    );
    const bTurn = await chat(b, "请解释另一个问题");
    const last = turns.at(-1),
      answer = last.messages.at(-1);
    assert.equal(keys(answer.recall).includes(key), true);
    const h = await a(path + "/history");
    assert.deepEqual(
      h.uses.map((x) => x.message),
      turns
        .slice(1)
        .reverse()
        .map((x) => x.messages.at(-1).id),
    );
    assert.equal(h.uses[0].chat, last.id);
    assert.equal(h.uses[0].title, last.state.chats.find((c) => c.id === last.id).title);
    assert.ok(h.uses[0].created > 0);
    assert.deepEqual(
      (await b(path + "/history")).uses.map((x) => x.message),
      [bTurn.messages.at(-1).id],
    );
    await a("chats/" + last.id + "/lifecycle", "POST", { action: "trash" });
    assert.ok(!(await a(path + "/history")).uses.some((x) => x.message === answer.id));
    await a("chats/" + last.id + "/lifecycle", "POST", { action: "restore" });
    assert.ok((await a(path + "/history")).uses.some((x) => x.message === answer.id));
    await a("projects/" + project + "/lifecycle", "POST", { action: "trash", mode: "group" });
    assert.deepEqual((await a(path + "/history")).uses, []);
    await a("projects/" + project + "/lifecycle", "POST", { action: "restore" });
    assert.equal((await a(path + "/history")).uses.length, 5);
    await a(path, "DELETE", { revision: record(await a("boot"), key).revision });
    await a(path + "/history", "GET", undefined, 404);
    for (const turn of turns) {
      const old = await a("chats/" + turn.id);
      assert.equal(old.at(-1).body, turn.messages.at(-1).body);
      assert.ok(old.every((m) => !keys(m.recall).includes(key)));
    }
    assert.ok((await b("chats/" + bTurn.id)).some((m) => keys(m.recall).includes(key)));
    assert.equal((await b(path + "/history")).uses.length, 1);
    const versions = db.prepare("SELECT count(*) AS n FROM memory_versions WHERE user=? AND key=?");
    assert.equal(versions.get(ownerA, key).n, 0);
    assert.equal(versions.get(ownerB, key).n, 1);
  });

  await t.test("批量操作要逐条验证归属，异常整批回滚；同一条记忆只能选择一次", async () => {
    const { api: a } = await user(),
      { api: b } = await user();
    const make = async (api, text) => (await api("memory", "POST", { text })).changedMemory;
    const one = await make(a, "优先观察量纲"),
      two = await make(a, "核对极限情形"),
      other = await make(b, "保留推导");
    const manage = (action, keys, confirm, status = 200) =>
      a("memory/manage", "POST", { action, keys, confirm }, status);
    for (const action of ["pause", "resume", "delete"]) await manage(action, [one, other], true, 404);
    assert.equal(record(await a("boot"), one).paused, 0);
    assert.ok(record(await b("boot"), other));
    for (const invalid of [[], [one, one], [""], Array(101).fill(one)])
      await manage("delete", invalid, true, 400);
    await manage("delete", [one, two], false, 400);
    let changed = await manage("pause", [one, two]);
    assert.equal(record(changed, one).paused, 1);
    assert.equal(record(changed, two).paused, 1);
    assert.deepEqual((await preview(a, "学习准备")).items, []);
    changed = await manage("resume", [one, two]);
    assert.equal(record(changed, one).paused, 0);
    assert.equal(record(changed, two).paused, 0);
    await manage("delete", [one, two], true);
    assert.deepEqual((await a("boot")).memories, []);
    await manage("delete", [one, two], true, 404);
    assert.equal(record(await b("boot"), other).paused, 0);
  });

  await t.test("多次点击创建和同时编辑同一版本，只留下一个成功结果与一条历史", async () => {
    const { api: a } = await user();
    const copies = await Promise.all(
      [1, 2, 3].map(() => a("memory", "POST", { text: "先查看正负方向" }, [200, 409])),
    );
    assert.equal(copies.filter((c) => c.changedMemory).length, 1);
    const saved = await a("boot");
    assert.equal(saved.memories.length, 1);
    const first = saved.memories[0],
      path = location(first.key);
    const edits = await Promise.all(
      ["沿逆时针取正", "沿顺时针取正"].map((text) =>
        a(path, "PATCH", { revision: first.revision, text }, [200, 409]),
      ),
    );
    assert.equal(edits.filter((r) => r.memories).length, 1);
    assert.equal(record(await a("boot"), first.key).revision, first.revision + 1);
    assert.deepEqual(
      (await a(path + "/history")).versions.map((v) => v.value),
      ["先查看正负方向"],
    );
  });

  await t.test("另一标签页把课题放入回收站后，旧列表不能删除已隐藏的记忆", async () => {
    const { api: a } = await user();
    const p = (await a("projects", "POST", { name: "暂时收起的课题" })).id;
    const key = (await a("memory", "POST", { text: "恢复时保留这条观察", project: p })).changedMemory;
    const other = (await a("memory", "POST", { text: "不在回收站的个人偏好" })).changedMemory;
    const revision = record(await a("boot"), key).revision;
    await a("projects/" + p + "/lifecycle", "POST", { action: "trash", mode: "group" });
    assert.equal(record(await a("boot"), key), undefined);
    await a(location(key) + "/history", "GET", undefined, 404);
    await a("memory/manage", "POST", { action: "delete", keys: [other, key], confirm: true }, 404);
    assert.ok(record(await a("boot"), other));
    await a(location(key), "DELETE", { revision }, 404);
    await a("projects/" + p + "/lifecycle", "POST", { action: "restore" });
    assert.ok(record(await a("boot"), key));
    assert.ok(record(await a("boot"), other));
  });

  await t.test("重复点击同一暂停状态不会消耗额外版本或影响另一窗口的有效编辑", async () => {
    const { api: a } = await user();
    const key = (await a("memory", "POST", { text: "保留公式推导" })).changedMemory;
    const path = location(key),
      action = { action: "pause", keys: [key] };
    const one = record(await a("memory/manage", "POST", action), key);
    const two = record(await a("memory/manage", "POST", action), key);
    assert.equal(two.paused, 1);
    assert.equal(two.revision, one.revision);
    const identical = record(await a(path, "PATCH", { paused: true, revision: two.revision }), key);
    assert.equal(identical.revision, one.revision);
    const edited = record(await a(path, "PATCH", { text: "保留单位推导", revision: one.revision }), key);
    assert.equal(edited.value, "保留单位推导");
  });

  await t.test("到期记忆保留在管理区、离开推理上下文，可重新指定有效期；暂停和单轮跳过独立生效", async () => {
    const { api: a, owner } = await user(),
      before = Date.now();
    const created = await a("memory", "POST", { text: "核对变量的单位", ttlDays: 7 }),
      key = created.changedMemory,
      path = location(key);
    const days = 86400000;
    assert.ok(
      record(created, key).expires_at >= before + 7 * days &&
        record(created, key).expires_at <= Date.now() + 7 * days,
    );
    await a("memory", "POST", { text: "无效时长", ttlDays: 6 }, 400);
    await a(path, "PATCH", { ttlDays: 31 }, 400);
    db.prepare("UPDATE memories SET expires_at=? WHERE user=? AND key=?").run(Date.now() - 1000, owner, key);
    assert.ok(record(await a("boot"), key));
    assert.deepEqual((await preview(a, "看看条件")).items, []);
    let turn = await chat(a, "请说说需要核对的条件");
    assert.deepEqual(requests.at(-1).context, []);
    assert.deepEqual(turn.messages.at(-1).recall, []);
    let renewed = record(await a(path, "PATCH", { ttlDays: 30 }), key);
    assert.ok(renewed.expires_at > Date.now() + 29 * days);
    renewed = record(await a(path, "PATCH", { ttlDays: 0 }), key);
    assert.equal(renewed.expires_at, null);
    assert.deepEqual(keys((await preview(a, "看看条件")).items), [key]);
    await a(path, "PATCH", { paused: true });
    assert.deepEqual((await preview(a, "看看条件")).items, []);
    await a(path, "PATCH", { paused: false });
    turn = await chat(a, "只看这一轮", { useMemory: false });
    assert.deepEqual(requests.at(-1).context, []);
    assert.deepEqual(turn.messages.at(-1).recall, []);
    assert.deepEqual(keys((await preview(a, "下一次照常")).items), [key]);
  });

  await t.test("生成期间遗忘已表达的偏好，旧请求不能把它重新学回；以后的新指示仍可保存", async () => {
    const { api: a } = await user(),
      path = location("style");
    await chat(a, "以后我喜欢图解。");
    await a(path, "PATCH", { paused: true });
    await chat(a, "以后我更喜欢分步讲解。");
    assert.equal(record(await a("boot"), "style").value, "图示");
    await a(path, "PATCH", { paused: false });
    const prompt = "以后我偏好分步讲解，简单回答这一点。",
      gate = pauseAt(prompt);
    const pending = chat(a, prompt);
    try {
      await gate.waiting;
      await a(path, "DELETE", {});
    } finally {
      gate.release();
    }
    const ended = await pending;
    assert.equal(record(await a("boot"), "style"), undefined);
    assert.ok(!keys(ended.messages.at(-1).recall).includes("style"));
    assert.doesNotMatch(ended.messages.at(-1).body, /已记住/);
    await chat(a, "以后我喜欢分步讲解。");
    assert.equal(record(await a("boot"), "style").value, "分步");
    assert.deepEqual((await a(path + "/history")).versions, []);
  });

  await t.test("将课题偏好手动转为个人后，原课题不能覆盖它或改变其他课题的讲解偏好", async () => {
    const { api: a } = await user();
    const project = (await a("projects", "POST", { name: "力学" })).id;
    const other = (await a("projects", "POST", { name: "几何" })).id;
    const key = "style:" + project;
    const path = location(key);
    await chat(a, "以后我喜欢图解。", { project });
    const moved = record(await a(path, "PATCH", { project: null }), key);
    assert.equal(moved.project, null);
    assert.equal(moved.value, "图示");
    await chat(a, "以后我喜欢分步讲解。", { project });
    assert.deepEqual(record(await a("boot"), key), moved);
    await chat(a, "继续学习", { project: other });
    assert.equal(requests.at(-1).context.find(m => m.key === key)?.value, "图示");
    await a(path, "PATCH", { paused: true });
    await chat(a, "以后我偏好简洁讲解。", { project });
    assert.equal(record(await a("boot"), key).value, "图示");
    assert.ok(!keys((await preview(a, "下一题", other)).items).includes(key));
    await a(path, "DELETE", {});
    await chat(a, "以后我喜欢分步讲解。", { project });
    const fresh = record(await a("boot"), key);
    assert.equal(fresh.value, "分步");
    assert.equal(fresh.project, project);
    assert.ok(!keys((await preview(a, "下一题", other)).items).includes(key));
  });

  await t.test("主题足迹按知识点隔离，同一主题的暂停不影响其他提问", async () => {
    const { api: a } = await user();
    await chat(a, "我最近在学圆周运动，如何理解？");
    const item = (await a("boot")).memories.find((m) => m.topic === "圆周运动");
    assert.ok(item);
    assert.ok(!item.key.includes(item.topic));
    await a(location(item.key), "PATCH", { paused: true });
    await chat(a, "我最近在学匀速直线运动，如何理解？");
    await chat(a, "我最近在学圆周运动，能举例吗？");
    const items = (await a("boot")).memories.filter((m) => m.key.startsWith("recent:"));
    assert.equal(items.length, 2);
    assert.equal(items.find((m) => m.key === item.key).paused, 1);
    assert.equal(items.find((m) => m.topic === "匀速直线运动").paused, 0);
  });
  await t.test("学习足迹与总开关分别生效，生成期间变化或遗忘不能回写过时记录", async () => {
    const { api: a } = await user(),
      { api: b } = await user();
    for (const invalid of [{}, { auto: 1 }, { trackTopics: 1 }, { auto: true, trackTopics: "false" }])
      await a("settings", "PUT", invalid, 400);
    const settings = (await a("boot")).user;
    assert.deepEqual([settings.auto, settings.trackTopics], [true, true]);
    await a("settings", "PUT", { trackTopics: false });
    await chat(a, "我最近在学双曲线，想先听一句解释。");
    assert.ok(!(await a("boot")).memories.some((m) => m.key.startsWith("recent:")));
    await chat(a, "以后我喜欢图解。");
    assert.equal(record(await a("boot"), "style").value, "图示");
    await a("settings", "PUT", { trackTopics: true });
    await chat(a, "我最近在学平抛运动，如何理解？");
    const tracked = (await a("boot")).memories.find((m) => m.topic === "平抛运动");
    assert.ok(tracked);
    await a(location(tracked.key), "PATCH", { text: "手写活动结果" }, 400);
    assert.equal(record(await a("boot"), tracked.key).revision, tracked.revision);
    await a("settings", "PUT", { auto: false });
    const q = "我最近在学电场，先说大意。";
    await chat(a, q);
    assert.deepEqual(requests.at(-1).context, []);
    assert.deepEqual(await preview(a, q), { enabled: false, items: [] });
    assert.ok(!(await a("boot")).memories.some((m) => m.topic === "电场"));
    assert.equal((await b("boot")).user.auto, true);
    await a("settings", "PUT", { auto: true, trackTopics: true });
    const late = "我最近在学折射定律，为什么会弯折？",
      gate = pauseAt(late);
    const pending = chat(a, late);
    try {
      await gate.waiting;
      await a("settings", "PUT", { trackTopics: false });
      await a(location("style"), "DELETE", {});
    } finally {
      gate.release();
    }
    const reply = await pending;
    assert.ok(!keys(reply.messages.at(-1).recall).includes("style"));
    assert.ok(!(await a("boot")).memories.some((m) => m.topic === "折射定律" || m.key === "style"));
  });
});
