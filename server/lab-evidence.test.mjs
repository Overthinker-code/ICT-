import test from "node:test";
import assert from "node:assert/strict";
import { offline } from "../benchmarks/measure.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:net";
import { assessment } from "./lab-assessment.mjs";

const scenario = (name, run) =>
  test(name, () =>
    offline("D", async (base, file) => {
      function client() {
        let cookie = "";
        return async (path, data, method = data ? "POST" : "GET", expected = 200) => {
          const r = await fetch(base + "/api/" + path, {
            method,
            headers: { cookie, "Content-Type": "application/json" },
            body: JSON.stringify(data),
          });
          if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
          const result = r.status !== 204 ? await r.json() : null;
          assert.equal(r.status, expected, path + " " + (result?.error ?? ""));
          return result;
        };
      }

      const api = client();
      await api("boot");
      async function open(query, opts = {}) {
        const chat = await api("chat", { query, labDisplay: "canvas", ...opts });
        const { id } = chat.messages.at(-1).artifacts[0];
        const a = await api("artifacts/" + id);
        assert.ok(a.canVerify, query);
        const path = "artifacts/" + id + "/check";
        const check = (attempt, values = a.defaults, status) =>
          api(
            path,
            { values, measurements: { intensity: 1000, vertices: 99, raceTime: 99 }, attempt },
            "POST",
            status,
          );
        return { a, chat, check, path };
      }
      const db = new DatabaseSync(file);
      try {
        await run({ client, api, open, db });
      } finally {
        db.close();
      }
    }),
  );

function answer({ question: q, version, save }, right, basis, hinted = false) {
  return {
    id: crypto.randomUUID(),
    version,
    save,
    index: q.index,
    previous: q.previous,
    skill: q.skill,
    hinted,
    choice: q.choices.indexOf(right),
    reason: q.reasons.findIndex((x) => x.includes(basis)),
  };
}

scenario(
  "同一画布的光学实验独立跟踪，服务端复算、幂等、隔日迁移和清除",
  async ({ api, client, open, db }) => {
    const { a, check, path, chat } = await open("双缝实验");
    const q = await check();
    assert.equal(q.reading.measurements.intensity, 1);
    assert.deepEqual(await api("lab-history"), []);
    const wrong = answer(q, "一样亮", "就只剩");
    const first = await check(wrong);
    assert.equal(first.event.status, "wrong");
    assert.deepEqual(
      first.event.comparisons.map((x) => x.measurements.intensity),
      [0.5, 0.25, 1],
    );
    assert.deepEqual(await check(wrong), first);
    const follow = await api("chat", {
      chat: chat.id,
      query: "我刚才的判断哪里错了？",
      experiment: { id: a.id, values: a.defaults },
    });
    assert.match(follow.messages.at(-1).body, /一样亮.*只剩一路/s);
    await check({ ...wrong, id: crypto.randomUUID() }, undefined, 409);
    await check(undefined, { ...a.defaults, separation: -1 }, 422);
    const other = client();
    await other("boot");
    await other(path, { values: a.defaults }, "POST", 404);
    assert.deepEqual(await other("lab-history"), []);
    const panel = { ...a.defaults, panel: 2 };
    const photo = await check(undefined, panel);
    assert.equal(photo.question.skill, "光电效应");
    await check(answer(photo, "加倍", "更多光子"), panel);
    assert.equal((await api("adaptive")).items.length, 2);
    const next = await check();
    assert.equal(next.question.index, 1);
    const corrected = await check(answer(next, "变成两倍", "振幅", true));
    assert.equal(corrected.event.reason, "提示后完成");
    assert.equal((await api("adaptive")).items.length, 1);
    db.prepare("UPDATE lab_events SET payload=json_set(payload,'$.due',1,'$.at',?) WHERE id=?").run(
      Date.now() - 86400001,
      corrected.event.id,
    );
    assert.equal((await api("adaptive")).items.length, 2);
    const delayed = await check();
    assert.equal(delayed.question.delayed, true);
    const { event } = await check(answer(delayed, "2.25 → 1.25", "振幅比"));
    assert.equal(event.verified, true);
    assert.equal(event.due - event.at, 7 * 86400000);
    await api("settings", { auto: false }, "PUT");
    assert.deepEqual(await api("lab-history"), []);
    assert.equal((await check()).save, false);
    await api("settings", { auto: true }, "PUT");
    assert.equal((await api("lab-history")).length, 4);
    await api("lab-history/" + a.id, undefined, "DELETE", 204);
    assert.deepEqual(await api("lab-history"), []);
    assert.equal((await api("adaptive")).items.length, 0);
    assert.equal((await api("artifacts/" + a.id)).id, a.id);
  },
);

scenario("截面、滚动、积分和跨学科画布的实测回放与临时会话隔离", async ({ api, open }) => {
  const section = await open("长方体ABCD-A1B1C1D1，长6宽4高2，过AB、BC、C1D1的中点作截面，求面积。");
  const q = await section.check();
  assert.equal(q.reading.measurements.vertices, 6);
  const record = await section.check(answer(q, "4 倍", "只有截面"));
  assert.equal(record.event.status, "pending");
  assert.equal(record.event.comparisons[0].measurements.sectionArea, 84);
  const race = await open("圆盘和圆环从同一斜面静止释放，纯滚动谁先到？", { useMemory: false });
  const raceQ = await race.check();
  const trial = await race.check(answer(raceQ, "3 m", "位移比"));
  assert.equal(trial.event.status, "correct");
  assert.equal(trial.save, false);
  assert.ok(Math.abs(trial.event.comparisons[1].measurements.distanceGap - 1) < 1e-8);
  assert.equal((await api("lab-history")).length, 1);
  await api("chats/" + section.chat.id + "/lifecycle", { action: "trash" });
  assert.equal((await api("adaptive")).items.length, 0);
  assert.deepEqual(await api("lab-history"), []);
  for (const text of [
    "用黎曼和演示定积分 ∫₀¹ x² dx",
    "演示冒泡排序",
    "氢氧化钠逐滴加入盐酸，怎么理解中和？",
    "演示有丝分裂",
    "讲解一下 transformer 和 attention",
  ]) {
    const lab = await open(text);
    const verified = await lab.check();
    assert.ok(verified.verification?.checked, text);
  }
});

scenario("单变量预测按当前参数复算，拒绝旧题覆盖和篡改，重试只记一次", async ({ api, open, db }) => {
  const { check, a } = await open("匀加速小车上悬挂单摆，摆线向哪边偏？");
  const q = await check();
  assert.ok(q.reading.measurements.tilt < 0);
  const attempt = { ...answer(q, "变大", "平衡时"), fingerprint: q.question.fingerprint };
  await check({ ...attempt, fingerprint: "bad" }, a.defaults, 409);
  await check(attempt, { ...a.defaults, cartAccel: 8 }, 409);
  await check(attempt, { ...a.defaults, cartAccel: "4" }, 422);
  const result = await check(attempt);
  assert.equal(result.event.status, "correct");
  assert.equal(result.event.verified, false);
  assert.ok(result.event.comparisons[0].measurements.tilt > 0);
  assert.deepEqual(await check(attempt), result);
  assert.equal((await api("lab-history")).length, 1);
  const immediate = await check();
  assert.notEqual(immediate.question.prompt, q.question.prompt);
  assert.equal(immediate.question.delayed, false);
  db.prepare("UPDATE lab_events SET payload=json_set(payload,'$.due',1,'$.at',?) WHERE id=?").run(
    Date.now() - 86400001,
    result.event.id,
  );
  const delayed = await check();
  assert.equal(delayed.question.delayed, true);
  const response = { ...answer(delayed, "变大", "平衡时"), fingerprint: delayed.question.fingerprint };
  await check({ ...response, fingerprint: immediate.question.fingerprint }, a.defaults, 409);
  assert.equal((await check(response)).event.verified, true);
});

scenario("当前积分、坡长和光子能量改变复核题与答案", async ({ open }) => {
  for (const [text, prompt, choice, basis] of [
    ["我在学定积分，画一下 y=x 在 -3 到 2 的正负面积", "-2.5", "2.5", "每个有向"],
    ["圆盘和圆环从同一斜面静止释放，纯滚动，斜面长8米，谁先到？", "8 m", "6 m", "位移比"],
    [
      "光电效应，金属逸出功是 2.5 eV，用光子能量 2 eV 的光照，光强提高十倍会怎样？",
      "2.5",
      "不能",
      "低于逸出功",
    ],
  ]) {
    const { check } = await open(text),
      q = await check();
    assert.ok(q.question.prompt.includes(prompt), q.question.prompt);
    assert.ok(q.question.fingerprint);
    const attempt = { ...answer(q, choice, basis), fingerprint: q.question.fingerprint };
    assert.equal((await check(attempt)).event.status, "correct");
  }
});
