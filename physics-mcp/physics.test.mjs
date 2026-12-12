import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createScenePlayback } from "../shared/scene-playback.mjs";
import { evaluate, physicsApp } from "./service.mjs";

const replay = JSON.parse(readFileSync(new URL("./replays.json", import.meta.url)));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test("圆弧入口使用原题的根式速度，重放和调参使用已保存的数值", () => {
  const captured = evaluate({
    type: "spring_capture_track",
    parameters: { massIncoming: .12, massTarget: .36, massMate: .24, radius: .4, launchSpeed: Math.sqrt(42), stiffness: 100, g: 10 },
    source: { originalText: "滑块以初速度 v₀＝2√21 m/s 从上端进入。" },
  });
  assert.equal(captured.status, "ok");
  near(captured.scene.parameters.launchSpeed, 2 * Math.sqrt(21));
  near(captured.measurements.entrySpeed, 10);
  near(captured.measurements.entrySupport, 31.2);
  const revised = evaluate({ scene: captured.scene, changes: { launchSpeed: 4 } });
  near(revised.measurements.entrySpeed, Math.sqrt(32));
  near(evaluate({ scene: revised.scene, reset: true }).measurements.entrySpeed, 10);
});

test("弹簧释能、离台速度、射程、机械能和零压缩边界", () => {
  const result = evaluate(replay.springLaunch);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.events.map(event => event.label), ["释放", "离台", "落地"]);
  near(result.samples[1].vx, 2);
  near(result.samples[2].x, 2);
  for (const frame of result.samples) {
    near(frame.elastic + frame.kinetic + frame.gravitational, frame.total);
  }
  const still = evaluate({ scene: result.scene, changes: { compression: 0 } });
  assert.equal(still.events.length, 0);
  assert.equal(still.samples[0].vx, 0);
});

test("双缝间距随波长变化，偏振极小值相隔 180°", () => {
  const red = evaluate(replay.doubleSlit);
  const violet = evaluate({ scene: red.scene, changes: { wavelength: 400 } });
  near(red.samples[0].spacing, 1.3);
  near(violet.samples[0].spacing, 0.8);
  const crossed = evaluate(replay.polarization);
  assert.equal(crossed.samples[0].transmitted, 0);
  assert.equal(crossed.samples[0].minimaSpacing, 180);
  near(evaluate({ scene: crossed.scene, changes: { angle: 45 } }).samples[0].transmitted, 5);
  assert.equal(evaluate({ scene: crossed.scene, changes: { intensity: 0 } }).samples[0].minimaSpacing, null);
});

test("真实 MCP HTTP 发现、计算、画布、场景修订和复位", async t => {
  const server = physicsApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const client = new Client({ name: "physics-check", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await new Promise(resolve => server.close(resolve));
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`)));
  assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), ["physics_build", "physics_revise"]);
  const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;

  for (const args of Object.values(replay)) {
    const result = await call("physics_build", args);
    assert.equal(result.status, "ok");
    assert.ok(Buffer.byteLength(result.html) < 3 * 1024 * 1024);
    new Script(result.html.match(/<script>([\s\S]*)<\/script>/)[1]);
  }
  const base = await call("physics_build", replay.polarization);
  const changed = await call("physics_revise", { scene: base.scene, changes: { angle: 270 } });
  assert.equal(changed.samples[0].transmitted, 0);
  assert.equal(changed.html, undefined);
  const reset = await call("physics_revise", { scene: changed.scene, reset: true });
  assert.equal(reset.scene.version, base.scene.version);
  const unclear = await call("physics_build", { ...replay.circuit, source: { uncertainties: ["交叉导线是否相连？"] } });
  assert.match(unclear.summary, /交叉导线是否相连/);
  assert.equal(unclear.html, undefined);
});

test("可见读数最多两位小数，内部保留精度", () => {
  const args = { ...replay.doubleSlit, parameters: { ...replay.doubleSlit.parameters, separation: 0.3 } };
  const result = evaluate(args);
  assert.match(result.summary, /2\.17 mm/);
  near(result.samples[0].spacing, 0.65 / 0.3);
  assert.doesNotMatch(result.summary, /\d+\.\d{3,}/);
});

test("绝热活塞的平衡、回复方向和不可压至零体积", () => {
  const baseline = evaluate(replay.piston);
  const expand = baseline.samples[0];
  near(expand.pressure, 100000 / 1.05 ** 1.4);
  assert.ok(expand.force < 0);
  const compress = evaluate({ scene: baseline.scene, changes: { displacement: -2 } });
  assert.ok(compress.samples[0].force > 0);
  const equilibrium = evaluate({ scene: baseline.scene, changes: { displacement: 0 } });
  assert.equal(Math.abs(equilibrium.samples[0].force), 0);
  const invalid = evaluate({ scene: baseline.scene, changes: { displacement: -40 } });
  assert.equal(invalid.status, "needs_clarification");
});

test("三种重力场景支持默认 9.8、切换到 10 和恢复题设", () => {
  const projectile = { type: "projectile", parameters: { height: 5, vx: 2, vy: 0 } };
  for (const args of [projectile, replay.springLaunch, replay.examRail]) {
    const base = evaluate(args);
    const changed = evaluate({ scene: base.scene, changes: { g: 10 }, output: "canvas" });
    assert.equal(changed.status, "ok");
    assert.equal(changed.scene.parameters.g, 10);
    assert.ok(changed.duration < base.duration);
    assert.match(changed.html, /重力加速度 g/);
    assert.equal(evaluate({ scene: changed.scene, reset: true }).scene.version, base.scene.version);
    assert.equal(evaluate({ scene: base.scene, changes: { g: 0 } }).status, "needs_clarification");
  }
});

test("示例画布的播放、暂停和单步实际更新画面", () => {
  function mountCanvas(args) {
    const createNode = () => ({
      children: [], attributes: {}, textContent: "", value: "",
      append(child) { this.children.push(child); },
      replaceChildren(...children) { this.children = children; },
      add(option) { if (!this.value) this.value = option.value; },
      addEventListener() {},
      setAttribute(key, value) { this.attributes[key] = value; },
      get valueAsNumber() { return Number(this.value); },
      get elements() {
        return { namedItem: name => this.children.flatMap(node => node.children).find(node => node.name === name) };
      },
    });
    const nodes = new Map();
    const get = id => {
      if (!nodes.has(id)) nodes.set(id, createNode());
      return nodes.get(id);
    };
    get("view").value = "position";
    let pending;
    const html = evaluate(args).html;
    new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]).runInNewContext({
      document: { getElementById: get, createElement: createNode, createElementNS: createNode },
      Option: class { constructor(_label, value) { this.value = value; } },
      addEventListener() {}, performance: { now: () => 0 },
      requestAnimationFrame(callback) { pending = callback; return 1; },
      cancelAnimationFrame() { pending = undefined; },
    });
    return { get, advance: now => pending(now) };
  }

  // The double slit now uses Canvas2D instead of SVG. Its playback and drawing
  // commands are exercised by studio/light.test.mjs.
  for (const args of [replay.polarization,replay.circuit,replay.piston,replay.examRail]) {
    const canvas = mountCanvas(args);
    const play = canvas.get("play");
    const clock = canvas.get("clock");
    const chart = canvas.get("chart");
    assert.equal(play.disabled, false, args.type);
    if (args.type === "piston") {
      assert.ok(canvas.get("apparatus").children.some(node => node.textContent.includes("平衡位置")));
      assert.ok(chart.children.some(node => node.attributes["stroke-dasharray"] === "5 4"));
      const curve = canvas.get("piston-curve");
      curve.value = "pressure";
      curve.onchange();
      assert.ok(chart.children.some(node => node.textContent.includes("压强 / kPa")));
    }
    const before = JSON.stringify(chart.children);
    play.onclick();
    canvas.advance(2600);
    assert.notEqual(JSON.stringify(chart.children), before, args.type);
    assert.equal(play.textContent, "暂停");
    play.onclick();
    assert.equal(play.textContent, "播放");
    const prior = clock.textContent;
    canvas.get("step").onclick();
    if (args.type !== "circuit") assert.notEqual(clock.textContent, prior, args.type);
  }
});

test("演示时钟保存关键读数，支持变速继续并限制后台跳帧", () => {
  let now = 0, pending, value = 0, finishes = 0;
  const create = new Script("(" + createScenePlayback + ")").runInNewContext({
    performance: { now: () => now },
    requestAnimationFrame(callback) { pending = callback; return 1; },
    cancelAnimationFrame() { pending = undefined; },
  });
  const playback = create(next => { value = next; }, () => { finishes++; });
  const timeline = [
    { from: 0, to: 1, duration: 100, hold: 80 },
    { from: 1, to: 2, duration: 100 },
  ];
  function advance(ms) {
    now += ms;
    pending(now);
  }
  playback.start(0, timeline, () => 1);
  advance(5000);
  near(value, .64);
  advance(36);
  near(value, 1);
  advance(50);
  near(value, 1);
  advance(30);
  near(value, 1);
  advance(20);
  near(value, 1.2);
  playback.stop();
  assert.equal(pending, undefined);
  playback.start(value, timeline, () => .5);
  for (let i = 0; i < 7; i++) advance(20);
  near(value, 1.9);
  advance(20);
  near(value, 2);
  assert.equal(playback.active, false);
  assert.equal(finishes, 1);
});
