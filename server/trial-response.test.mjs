import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Exercise the real HTTP boundary and stored conversation, without a model,
// existing accounts, or an original database.
async function offlineApp(t) {
  const dir = await mkdtemp(join(tmpdir(), "huiyu-trial-"));
  const port = createServer();
  port.listen(0, "127.0.0.1");
  await once(port, "listening");
  const number = String(port.address().port);
  await new Promise((resolve) => port.close(resolve));
  const server = spawn(process.execPath, ["server/index.mjs"], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      HOME: dir,
      DB_PATH: join(dir, "test.sqlite"),
      PORT: number,
      HOST: "127.0.0.1",
      MODEL_PROVIDER: "offline",
      MCP_REGISTRY_JSON: "[]",
      MCP_BUILTINS: "1",
      PHYSICS_MCP_PORT: "0",
      MATH_MCP_PORT: "0",
    },
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const ended = once(server, "exit");
      server.kill();
      await ended;
    }
    await rm(dir, { recursive: true, force: true });
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("本地实验服务没有启动");
    }),
  ]);
  const origin = "http://127.0.0.1:" + number;
  return () => {
    let cookie = "";
    return async (path, body, status = 200) => {
      const response = await fetch(origin + "/api/" + path, {
        method: body ? "POST" : "GET",
        headers: { "content-type": "application/json", cookie, origin },
        body: body ? JSON.stringify(body) : undefined,
      });
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      const result = await response.json();
      assert.equal(response.status, status, path + " " + response.status);
      return result;
    };
  };
}

test("带入下一问只按所属画布重算，不采信客户端的读数和结论", async (t) => {
  const client = await offlineApp(t);
  const request = client(),
    other = client();
  await request("boot");
  await other("boot");
  // Simulate tampering at the HTTP boundary, independently of the UI code.
  const forged = {
    measurements: { delta: 7777, freeGap: 7777, area: 7777, standardError: 7777 },
    coaching: { verdict: "correct", finding: "错误注入的结论", next: "假建议" },
  };
  async function setup(query, kind) {
    const chat = await request("chat", { query });
    assert.ok(chat.active);
    const lab = await request("artifacts/" + chat.active);
    assert.equal(lab.tool, kind);
    async function ask(values, trial, extra = {}) {
      const experiment = { ...forged, id: chat.active, values, trial, ...extra };
      const reply = await request("chat", {
        chat: chat.id,
        query: "根据这组读数，我的判断对吗？下一步怎么做？",
        experiment,
      });
      const saved = reply.messages.at(-2).experiment;
      const body = reply.messages.at(-1).body;
      assert.doesNotMatch(body, /7777|错误注入|假建议/);
      assert.doesNotMatch(JSON.stringify(saved.coaching ?? null), /7777|错误注入|假建议/);
      return { saved, body };
    }
    return { ask, lab, id: chat.active };
  }

  const oil = await setup(
    "U 形管里先装水，再往左管倒油，为什么两边液面不齐？给我拖动油层高度和密度，看看水面差怎么变。",
    "liquid",
  );
  const before = oil.lab.defaults;
  const adjusted = { ...before, oilDensity: 600, probeLevel: 17.4 };
  const trial = { kind: "prediction", before, choice: 1, verdict: "correct", finding: "错误注入的结论" };
  const wrong = await oil.ask(adjusted, trial);
  assert.equal(wrong.saved.measurements.freeGap, 4.8);
  assert.equal(wrong.saved.measurements.delta, 7.2);
  assert.equal(wrong.saved.coaching.verdict, "incorrect");
  assert.match(wrong.body, /不变.*增大.*2\.4.*4\.8/);
  const retry = await oil.ask(adjusted, { ...trial, choice: 2 });
  assert.equal(retry.saved.coaching.verdict, "correct");
  assert.match(retry.body, /增大.*一致/);

  // Moving either probe invalidates the old answer, even at the same density.
  const moved = await oil.ask({ ...adjusted, probeLevel: 23.4 }, trial);
  assert.equal(moved.saved.measurements.pressureGap, 235.2);
  assert.equal(moved.saved.coaching.verdict, undefined);
  assert.match(moved.body, /235\.2/);
  assert.doesNotMatch(moved.body, /你选|你的预测/);
  for (const stale of [
    { ...trial, choice: 9 },
    { ...trial, before: { ...before, oilDensity: 1e6 } },
    { ...trial, before: { oilDensity: before.oilDensity } },
  ]) {
    const result = await oil.ask(adjusted, stale);
    assert.equal(result.saved.coaching.verdict, undefined);
  }

  const slice = await setup(
    "用平面切一个正方体，拖动平面，怎样从三角形到六边形？同时看截面的正视图和面积。",
    "slice",
  );
  const base = slice.lab.defaults,
    goal = { kind: "target", before: base, verdict: "reached" };
  const start = await slice.ask(base, goal);
  assert.equal(start.saved.coaching.verdict, "trying");
  assert.match(start.body, /还要增加/);
  const atQuarter = await slice.ask({ ...base, position: 25 }, goal);
  assert.equal(atQuarter.saved.coaching.verdict, "reached");
  assert.ok(Math.abs(atQuarter.saved.measurements.area - (9 * Math.sqrt(3)) / 8) < 1e-9);
  assert.match(atQuarter.body, /1\.9486.*达到目标/);
  const changed = await slice.ask({ ...base, position: 25, tilt: 30 }, goal);
  assert.equal(changed.saved.coaching.verdict, "trying");
  assert.match(changed.body, /方向或尺寸/);

  const clt = await setup("多次扔骰子的平均值为什么越来越像钟形？能调样本量，观察分布吗？", "sampling");
  const source = clt.lab.defaults;
  const enough = await clt.ask({ ...source, sampleSize: 40 }, { kind: "target", before: source });
  assert.equal(enough.saved.coaching.verdict, "reached");
  assert.ok(Math.abs(enough.saved.measurements.standardError - Math.sqrt(35 / 480)) < 1e-9);
  assert.match(enough.body, /0\.27003.*达到目标/);

  // Recalling a measurement must not import a prediction made in another trial.
  const route = "artifacts/" + oil.id + "/readings";
  const reading = { ...forged, id: randomUUID(), values: adjusted, trial };
  await other("artifacts/" + oil.id, undefined, 404);
  await other(route, reading, 404);
  const recorded = await request(route, reading);
  assert.equal(recorded.measurements.freeGap, 4.8);
  assert.equal(recorded.coaching, undefined);
  const historical = await oil.ask(before, trial, { readingIds: [reading.id] });
  assert.equal(historical.saved.coaching, undefined);
  assert.equal(historical.saved.readings[0].measurements.freeGap, 4.8);
  assert.equal(historical.saved.readings[0].coaching, undefined);
});
