import test from "node:test";
import assert from "node:assert/strict";
import { extraKinds, extraCheck } from "./extra-verification.mjs";
import { extraControls, extraLive } from "./extra-probes.mjs";
import { freeSurfaceLesson } from "./free-surface.mjs";
import { rainbowLesson } from "./rainbow.mjs";
import { lunarLesson } from "./lunar.mjs";
import { leafLesson } from "./leaf.mjs";
import { referenceFramesLesson } from "./reference-frames.mjs";
import { dissectionLesson } from "./dissection.mjs";
import { eclipsesLesson } from "./eclipses.mjs";

const scenes = [
  rainbowLesson("太阳高度角为 25° 时，虹顶的高度是几度？"),
  lunarLesson("画出月相进度为 123.5° 时的样子。"),
  leafLesson("弱光下，叶片为什么排出二氧化碳？"),
  referenceFramesLesson("质量65 kg的人站在加速上升的电梯里，加速度为2 m/s²，g=10 m/s²，求秤的示数并演示。"),
  referenceFramesLesson("滚动车轮的轮缘标记点如何画出摆线？"),
  referenceFramesLesson("旋转参考系中从中心沿半径运动的小球为何弯曲？"),
  dissectionLesson("请用拼图证明前 12 个正奇数的和。"),
  dissectionLesson("两条直角边分别为 5 cm 和 12 cm，用拼图证明勾股定理。"),
  eclipsesLesson("为什么不是每个月满月时都会有月食？我想看轨道夹角的影响"),
  freeSurfaceLesson("长度1.6m的水槽向左加速3m/s²，g取10，求水面高度差。"),
  eclipsesLesson("半影月食与月全食有什么区别？"),
];
const check = (kind, p, input = {}) => extraCheck(kind, p, extraLive(kind, input, p).measurements, input);
test("seven subject families, all interactive modes, visible readings and individual corruptions", () => {
  assert.deepEqual(new Set(scenes.map((s) => s.kind)), new Set(extraKinds));
  for (const { kind, defaults, input, quantities } of scenes) {
    const states = extraControls(kind, defaults, input);
    assert.deepEqual(states[0], defaults);
    assert.ok(states.length >= 4);
    for (const p of states) {
      const { measurements: m } = extraLive(kind, input, p);
      assert.ok(extraCheck(kind, p, m, input).checked);
      for (const k of Object.keys(quantities)) {
        assert.ok(Object.hasOwn(m, k), kind + " " + k);
        const malformed = { ...m, [k]: (m[k] ?? 0) + 1 };
        assert.throws(
          () => extraCheck(kind, p, malformed, input),
          (err) => !!err.rule,
          kind + " " + k,
        );
      }
    }
  }
  assert.equal(extraLive("unknown", {}, {}), null);
  assert.deepEqual(extraControls("unknown", {}, {}), []);
  assert.equal(extraCheck("unknown", {}, {}), null);
});
test("shadow geometry distinguishes near misses, grazing Moon and totality", () => {
  const events = new Set();
  for (const p of extraControls("eclipses", scenes.at(-1).defaults, {})) {
    const m = extraLive("eclipses", {}, p).measurements;
    events.add(m.event);
    assert.throws(() => extraCheck("eclipses", p, { ...m, event: m.event ? null : "日食" }), /影锥/);
  }
  assert.deepEqual(events, new Set([null, "日食", "月偏食", "半影月食", "月全食"]));
  for (let i = 0; i <= 3600; i++) {
    check("lunar", { elongation: i / 10 });
    check("eclipses", { elongation: i / 10, node: ((i * 47) % 3600) / 10, inclination: (i % 301) * 0.05 });
  }
});
test("scalar readings alone must not hide a doubled tile or a displaced triangle", () => {
  const odd = { mode: "odd" },
    k = { n: 24, placed: 24 };
  const m = extraLive("dissection", odd, k).measurements;
  m.layers.at(-1)[0] = m.layers.at(-1)[1];
  assert.throws(() => extraCheck("dissection", k, m, odd), /重复/);
  const py = { mode: "pythagoras" };
  for (const [a, b] of [
    [0.1, 50],
    [50, 0.1],
    [50, 50],
    [0.1, 0.1],
    [1.3, 2.6],
  ]) {
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const p = { a, b, p0: u, p2: u, p3: u };
      check("dissection", p, py);
      const m = extraLive("dissection", py, p).measurements;
      m.polygons[2][0][0] += 0.01;
      assert.throws(() => extraCheck("dissection", p, m, py));
    }
  }
});
test("invalid controls fail closed before a learning record can reuse them", () => {
  for (const [index, patch] of [
    [0, { droplets: 2 }],
    [1, { elongation: -1 }],
    [2, { light: 101 }],
    [3, { gravity: 0 }],
    [4, { markRadius: 1.1 }],
    [5, { angularRate: 3 }],
    [6, { placed: 13 }],
    [7, { p2: 1.001 }],
    [8, { node: 361 }],
  ]) {
    const { kind, input, defaults } = scenes[index];
    assert.throws(() => check(kind, { ...defaults, ...patch }, input));
  }
});

test("meter-scale tanks, alternative units, claims, and actual water depth on a dry end", () => {
  for (const [query, width, accel, gap, verdict] of [
    ["一米五长的水槽向左加速2，g=10。", null],
    ["一点五米长的水槽向左加速2，g=10，右端高30厘米吗？", 150, -2, 30, "判断正确"],
    ["开口水槽长1.2米，向右以3m/s²匀加速，g=10。左端会高20cm吗？", 120, 3, 36, "判断不成立"],
    ["水槽宽900毫米，朝左加速3米每秒平方，g取9。", 90, -3, 30],
    ["开口水槽宽30cm，高20cm，水量20%，向右加速6m/s²，g=10。", 30, 6, 12, "露底"],
    ["小车水箱向右加速-2 m/s²，槽长1m。", null],
    ["水槽宽4m，向右加速3m/s²。", null],
  ]) {
    const lab = freeSurfaceLesson(query);
    if (width === null) {
      assert.equal(lab, undefined, query);
      continue;
    }
    assert.equal(lab.defaults.tankWidth, width);
    assert.equal(lab.defaults.tankAccel, accel);
    const m = extraLive(lab.kind, lab.input, lab.defaults).measurements;
    assert.ok(Math.abs(m.depthGap - gap) < 1e-8);
    if (verdict) assert.ok(lab.opening.includes(verdict), lab.opening);
    assert.ok(lab.opening.includes(gap / 100 + " m"), lab.opening);
  }
});
test("surface area conservation and mode validity from cup to meter-scale tank", () => {
  for (const tankWidth of [6, 48, 100, 300])
    for (const tankHeight of [6, 45, 240])
      for (const liquidFill of [10, 50, 90])
        for (const tankAccel of [-30, 0, 0.01, 1, 30])
          for (const slosh of [0, 1])
            check("freeSurface", {
              tankWidth,
              tankHeight,
              liquidFill,
              tankAccel,
              slosh,
              gravity: 9.8,
              progress: 33,
            });
});
