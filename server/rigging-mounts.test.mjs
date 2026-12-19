import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler, pulleyMotion } from "../labs/stage-model.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { riggingVerifier } from "./stage-rigging.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";

const source = { rates: [2, 3, 4, 6], gaps: [1.25, 0, 0.75, 1], stroke: 3 };
const prior = () => ({
  ...stageLab({ unit: "cm", springBed: structuredClone(source) }),
  version: "start", state: { d: 1.5 },
});
const adjust = (old, gaps, question) =>
  reviseStage(old, { version: old.version, springBed: { gaps } }, question);
const restore = artifact => {
  assert.ok(artifact.html, artifact.summary);
  const html = refreshConceptView(conceptSource(artifact.html));
  const scene = readConceptScene(html);
  assert.ok(scene, "装配须能保留原连接关系回放");
  assert.equal(conceptSource(html), conceptSource(artifact.html));
  return scene;
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + " ≠ " + b);
const unloaded = scene => stageCompiler(scene.input).frame({ d: 0 }).points;
const freeLength = (points, i) => points["top" + i].y - points["base" + i].y;

test("移动单根弹簧底座后，垫块、自由长度和弹力在多次修订与回放中一致", () => {
  const p = prior();
  const first = restore(adjust(p, [0.5, 0, 0.75, 1], "把最左弹簧的底端抬高7.5毫米。"));
  const second = restore(adjust({ ...first, version: "v2", state: { d: 2.4 } }, [0.5, 0, 0.25, 1],
    "第三根弹簧的支座上移5 mm，压板仍保持水平。"));
  const clear = restore(adjust({ ...second, version: "v3", state: { d: 2.4 } }, [1.25, 0, 0.25, 1],
    "第一根的底座降低0.75厘米。"));
  const old = unloaded(p);
  for (const [scene, pads] of [
    [first, [0.75, 0, 0, 0]], [second, [0.75, 0, 0.5, 0]], [clear, [0, 0, 0.5, 0]],
  ]) {
    const model = stageCompiler(scene.input), initial = unloaded(scene);
    assert.deepEqual(scene.input.rigging.law.supports.map(s => s.baseRise), pads);
    for (let i = 0; i < pads.length; i++) {
      near(freeLength(initial, i), freeLength(old, i));
      near(initial["base" + i].y, pads[i]);
    }
    for (const d of [0, 0.1, 0.25, 0.5, 1.4, 3]) {
      const frame = model.frame({ d });
      const shims = frame.objects.filter(o => o.type === "block");
      assert.equal(shims.length, pads.filter(Boolean).length);
      let sum = 0;
      for (const [i, h] of pads.entries()) {
        const foot = frame.points["base" + i], cap = frame.points["top" + i];
        near(foot.y, h);
        near(cap.y, Math.min(frame.points.L.y, old["top" + i].y + h));
        if (h) {
          const shim = shims.find(o => o.nodes[0].x === foot.x);
          near(shim.nodes[0].y + shim.h / 2, foot.y);
          near(shim.nodes[0].y - shim.h / 2, 0);
        }
        const expected = source.rates[i] * Math.max(0, d - source.gaps[i] + h);
        near(frame.measurements["meter" + i], expected);
        sum += expected;
      }
      near(frame.measurements.sum, sum);
    }
  }
  assert.deepEqual(p.input.rigging.spec.springBed, source);
  assert.equal(second.defaults.d, 2.4);
});

test("只有间隙变化不能推定垫块。错误位置、量纲或图元改动不得通过", () => {
  const p = prior();
  const gaps = [1.25, 0, 0.75, 0.5];
  for (const question of ["只改变最右弹簧的空隙。", "不抬高右边底座0.5cm，改用更长的弹簧。"]) {
    const lab = restore(adjust(p, gaps, question));
    assert.equal(unloaded(lab).base3.y, 0);
    assert.ok(!lab.input.objects.some(o => o.type === "block"));
  }
  for (const question of ["垫高左边底座0.5 cm", "最右边底座上移0.5 mm"])
    assert.equal(adjust(p, gaps, question).error, true);
  const lab = restore(adjust(p, gaps, "把右簧的底座抬高5毫米。"));
  const checker = riggingVerifier(lab.input), model = stageCompiler(lab.input);
  for (const corrupt of [
    s => { s.points.base3.y = 0; },
    s => { s.objects.find(o => o.type === "block").h *= 1.1; },
    s => { s.objects.find(o => o.type === "block").nodes[0].y -= 0.1; },
    s => { s.objects.find(o => o.type === "block").label = "垫高 2 cm"; },
    s => { s.objects = s.objects.filter(o => o.type !== "track"); },
  ]) {
    const shot = model.frame({ d: 2 });
    corrupt(shot);
    assert.throws(() => checker.inspect(shot));
  }
});

test("滑轮转向、回到起点时只清理浮点抵消误差，保留相邻时刻的方向和微小真值", () => {
  for (const [leftKg, rightKg, gravity, rightDownSpeed] of [
    [2, 5, 9.81, -1], [7, 3, 8.2, 2], [4, 6, 9.7, -0.12],
  ]) {
    const { input } = restore(composeStage({ hoist: { leftKg, rightKg, gravity, rightDownSpeed, duration: 3 } }));
    const model = stageCompiler(input);
    const { turnAtSeconds: t, returnAtSeconds: back } = input.rigging.law;
    assert.ok(t > 0 && back > t);
    assert.equal(model.frame({ time: 0 }).measurements.rightPosition, 0);
    assert.equal(model.frame({ time: t }).measurements.rightSpeed, 0);
    assert.equal(model.frame({ time: back }).measurements.rightPosition, 0);
    for (const side of [-1, 1]) {
      const frame = model.frame({ time: t * (1 + 1e-11 * side) });
      assert.equal(Math.sign(frame.measurements.rightSpeed), side * Math.sign(rightKg - leftKg));
    }
  }
  const { input } = stageLab({ hoist: { leftKg: 2, rightKg: 4, gravity: 9.81, rightDownSpeed: 1e-13, duration: 1 } });
  const model = stageCompiler(input);
  assert.equal(model.frame({ time: 0 }).measurements.rightSpeed, 1e-13);
  assert.ok(model.frame({ time: 1e-13 }).measurements.rightPosition > 0);
});

test("旧式直接相加的速率和位移只在真实零事件清除尾差", () => {
  const { input } = stageLab({ hoist: { leftKg: 7, rightKg: 11, gravity: 9.6, rightDownSpeed: -2, duration: 4 } });
  // Recreate legacy formulas and check a replay in metres. A corrupted
  // nonzero reading must still be exposed to the independent checker.
  input.values.find(row => row.key === "vel").expr = "-2+acc*time";
  input.values.find(row => row.key === "dy").expr = "-2*time+acc*time^2/2";
  const law = input.rigging.law;
  const model = stageCompiler(input);
  const t = law.turnAtSeconds;
  assert.equal(model.frame({ time: t }).measurements.rightSpeed, 0);
  assert.equal(model.frame({ time: 2 * t }).measurements.rightPosition, 0);
  assert.equal(pulleyMotion(law, t).speed, 0);
  assert.ok(pulleyMotion(law, t - 1e-12).speed < 0);
  assert.ok(pulleyMotion(law, t + 1e-12).speed > 0);
  assert.equal(pulleyMotion(law, 1e-15).origin, false);
  input.values.find(row => row.key === "vel").expr = "0.0001";
  assert.equal(stageCompiler(input).frame({ time: t }).measurements.rightSpeed, 0.0001);
});
