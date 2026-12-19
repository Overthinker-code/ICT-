import test from "node:test";
import assert from "node:assert/strict";
import { compileField, verifyFieldFrame, reviseField } from "./stage-field.mjs";
import { axisZeros } from "./stage-field-roots.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { snapFieldProbe, fieldStatus } from "../labs/stage-field.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const charges = (...pairs) => ({ kind: "charges", sources: pairs.map(([x, q, y = 0]) => ({ x, y, q })) });
const wires = (...pairs) => ({ kind: "wires", sources: pairs.map(([x, current, y = 0]) => ({ x, y, current })) });
const near = (a, b, eps = 2e-10) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + " ≠ " + b);
const arrows = (shot) => shot.objects.filter(o => o.type === "arrow").map(o => o.refs[1]);
const pair = charges([0, 4], [3, -1]);

function experiment(source, unit = "m") {
  const before = structuredClone(source);
  const input = JSON.parse(JSON.stringify(compileField(source, unit)));
  assert.deepEqual(source, before);
  const model = stageCompiler(input);
  const frame = (px = model.defaults.px, py = model.defaults.py) => {
    const shot = model.frame({ px, py });
    verifyFieldFrame(input.field, shot, input);
    return shot;
  };
  return { input, frame };
}

test("异号电荷之间同向，外侧抵消，横向拖动与离轴拖动不混淆", () => {
  const { input, frame } = experiment(pair);
  assert.deepEqual(input.field.roots, [6]);
  assert.equal(input.field.complete, true);
  assert.equal(input.field.fieldUnit, "kq/m²");
  assert.ok(input.stops.some(s => s.set.px === 6 && s.set.py === 0));
  assert.equal(input.points[0].drag, "px");
  assert.equal(input.points[0].dragY, "py");
  for (let i = 1; i < 100; i++) {
    const u = i * .03, shot = frame(u);
    near(shot.measurements.sumX, 4 / u ** 2 + 1 / (3 - u) ** 2);
    assert.ok(shot.points.V1.x > u && shot.points.V2.x > u && shot.points.Net.x > u);
  }
  const shot = frame(6);
  assert.deepEqual(arrows(shot), ["V1", "V2"]);
  near(shot.measurements.vx1, 1 / 9);
  near(shot.measurements.vx2, -1 / 9);
  near(shot.points.V1.x - 6, 6 - shot.points.V2.x);
  assert.equal(shot.measurements.strength, 0);
  assert.match(fieldStatus(input.field, shot), /等大反向/);
  assert.ok(frame(6, .1).measurements.strength > 0);
  assert.ok(frame(5.99).measurements.sumX < 0);
  assert.ok(frame(6.01).measurements.sumX > 0);
  assert.deepEqual(experiment(charges([3, -4], [0, 1])).input.field.roots, [-3]);
  assert.deepEqual(experiment(charges([.04, -.04], [.01, .01])).input.field.roots, [-.02]);
});

test("两源解析解覆盖交换、负坐标、同号、反号、等大和不等大", () => {
  for (const [x, y] of [[-7, 3], [-6.25, -4.75], [.025, .45]]) {
    for (const a of [-9, -4, -1, 1, 4, 9]) for (const b of [-9, -4, -1, 1, 4, 9]) {
      for (const type of [charges, wires]) {
        const field = type([y, b, 2], [x, a, 2]);
        const got = axisZeros(field);
        assert.equal(got.axisY, 2);
        assert.equal(got.complete, true);
        const [s, t] = type === charges ?
          [Math.sqrt(Math.abs(a)), Math.sign(a * b) * Math.sqrt(Math.abs(b))] : [a, b];
        if (s + t === 0) assert.deepEqual(got.roots, []);
        else {
          assert.equal(got.roots.length, 1);
          near(got.roots[0], (s * y + t * x) / (s + t));
        }
      }
    }
  }
});

test("重根只记一次，微扰分裂为两根或消失，远端根不会被画面截断", () => {
  const source = n => charges([-1, 1], [-2, -16], [-3, n]);
  const tangent = experiment(source(27));
  assert.deepEqual(tangent.input.field.roots, [0]);
  assert.ok(tangent.frame(-.001).measurements.sumX > 0);
  assert.equal(tangent.frame(0).measurements.strength, 0);
  assert.ok(tangent.frame(.001).measurements.sumX > 0);
  const split = axisZeros(source(27 - 1e-8));
  assert.ok(split.complete && split.roots.length === 2 && split.roots[0] < 0 && split.roots[1] > 0);
  assert.deepEqual(axisZeros(source(27 + 1e-8)).roots, []);
  assert.deepEqual(axisZeros(wires([-1, 1], [-2, -8], [-3, 9])).roots, [0]);
  const far = experiment(charges([0, 1], [3, -1.000000001])).input.field;
  assert.ok(far.complete && far.roots.length === 1 && far.roots[0] < -5e9);
  assert.deepEqual(far.local, []);
  assert.match(far.law, /范围外/);
});

test("五源同号，每个开区间恰有一个零点，次序打乱同时反号不改变根", () => {
  const original = [[-8, 1], [-2, 2], [2, 1], [4, 9], [7, 3]];
  const list = [...original].reverse().map(([x, q]) => [x, -q]);
  for (const type of [charges, wires]) {
    const { input, frame } = experiment(type(...list));
    assert.ok(input.field.complete);
    assert.deepEqual(input.field.roots, axisZeros(type(...original)).roots);
    assert.equal(input.field.roots.length, 4);
    input.field.roots.forEach((x, i) => {
      assert.ok(x > original[i][0] && x < original[i + 1][0]);
      const shot = frame(x);
      assert.equal(shot.measurements.strength, 0);
      assert.ok(Math.hypot(shot.vars.rawX, shot.vars.rawY) < 1e-10 * shot.vars.total);
      assert.equal(arrows(shot).length, 5);
    });
    assert.ok(scanStage(input).verification.samples > 200);
  }
});

test("右手定则四方与斜向复算，电流反向后每支磁场箭头反向", () => {
  for (const sign of [1, -1]) {
    const source = wires([-2, sign, -1]);
    const { input, frame } = experiment(source, "");
    assert.equal(input.field.fieldUnit, "μ₀I/(2πℓ)");
    assert.match(input.field.opening, sign > 0 ? /右侧的磁场向上/ : /右侧的磁场向下/);
    for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1], [.4, .3], [-.4, -.9]]) {
      const shot = frame(-2 + u, -1 + v);
      const { sumX, sumY, strength } = shot.measurements;
      near(strength, 1 / Math.hypot(u, v));
      near(u * sumX + v * sumY, 0);
      near(u * sumY - v * sumX, sign);
      const { P, Net } = shot.points;
      near(u * (Net.x - P.x) + v * (Net.y - P.y), 0);
      assert.ok(sign * (u * (Net.y - P.y) - v * (Net.x - P.x)) > 0);
      assert.deepEqual(arrows(shot), ["Net"]);
    }
    assert.match(fieldStatus(input.field, frame()), sign > 0 ? /逆时针.*向上/ : /顺时针.*向下/);
  }
  const upper = experiment({ ...wires([1, 1]), probe: [1, 3] }, "");
  assert.match(upper.input.field.opening, /上方的磁场向左/);
});

test("真空量纲、距离换算、反平方与反比例，未给大小时保留相对单位", () => {
  for (const [symbol, q] of [["nC", 1000], ["μC", 1], ["C", 1e-6]]) {
    const { input, frame } = experiment({ ...charges([0, q]), chargeUnit: symbol, probe: [100, 0] }, "厘米");
    assert.equal(input.field.fieldUnit, "N/C");
    near(frame().measurements.sumX, 9000);
    near(frame(-50).measurements.sumX, -36000);
    near(frame(0, 50).measurements.sumY, 36000);
  }
  const wire = experiment({ ...wires([0, -3]), currentUnit: "A", probe: [20, 0] }, "cm");
  assert.equal(wire.input.field.fieldUnit, "μT");
  near(wire.frame().measurements.sumY, -3);
  near(wire.frame(10).measurements.strength, 6);
  assert.equal(experiment(charges([4, -2]), "").input.field.fieldUnit, "kq/ℓ²");
});

test("非同轴三源逐帧复算二维矢量和，不把某一投影为零误报成平面全部零点", () => {
  for (const type of [charges, wires]) {
    const s = type([-2, 4, 1], [1, -.5, -1], [.3, 2, .4]);
    const { input, frame } = experiment(s);
    assert.equal(input.field.axisY, null);
    assert.equal(input.field.complete, false);
    assert.deepEqual(input.field.roots, []);
    for (let i = 0; i <= 128; i++) {
      const x = 1.5 * Math.sin(i) - .5, y = 1.4 * Math.cos(i);
      const shot = frame(x, y);
      let h = 0, v = 0;
      for (const a of s.sources) {
        const dx = x - a.x, dy = y - a.y, r = Math.hypot(dx, dy);
        const theta = Math.atan2(dy, dx) + (type === wires ? Math.PI / 2 : 0);
        const magnitude = type === charges ? a.q / r ** 2 : a.current / r;
        h += magnitude * Math.cos(theta);
        v += magnitude * Math.sin(theta);
      }
      near(shot.measurements.sumX, h);
      near(shot.measurements.sumY, v);
      near(shot.measurements.strength, Math.hypot(h, v));
    }
  }
});

test("奇点只发送不可读状态，不画假箭头，不允许把数值占位记录成零", () => {
  for (const source of [pair, wires([0, -4], [3, 1])]) {
    const { input, frame } = experiment(source);
    for (const s of source.sources) {
      const state = { px: s.x, py: s.y };
      const shot = frame(state.px, state.py);
      assert.deepEqual(arrows(shot), []);
      assert.match(fieldStatus(input.field, shot), /无定义/);
      assert.deepEqual(stageReadings(input, shot.measurements), { defined: 0 });
      checkStageFrame(input, state, { defined: 0 });
      assert.throws(() => checkStageFrame(input, state, { defined: 0, strength: 0 }), /不能记录为零/);
      assert.equal(frame(s.x + .5 * input.field.guard, s.y).measurements.defined, 0);
      assert.equal(frame(s.x + 2 * input.field.guard, s.y).measurements.defined, 1);
    }
    const artifact = composeStage({ field: { ...source, probe: [0, 0] } });
    assert.deepEqual(Object.keys(artifact.verified.values), ["defined"]);
    assert.deepEqual(artifact.verified.evidence.initial.read, { defined: 0 });
  }
});

test("鼠标吸附到轴、场源和已核实的抵消点，普通位置仍可自由拖动", () => {
  const { input } = experiment(pair);
  const drag = (x, y) => snapFieldProbe(input.field, { x, y }, 60);
  assert.deepEqual(drag(5.95, .06), { px: 6, py: 0 });
  assert.deepEqual(drag(2.95, -.08), { px: 3, py: 0 });
  assert.deepEqual(drag(1.5, .02), { px: 1.5, py: 0 });
  assert.deepEqual(drag(1.4, .6), { px: 1.4, py: .6 });
  assert.deepEqual(drag(3.04, .55), { px: 3, py: .55 });
});

test("拒绝一侧反向、伪造零点、改量纲、错置箭头与在奇点保留方向", () => {
  const { input, frame } = experiment(pair);
  const field = input.field;
  const bad = frame();
  bad.vars.vx2 *= -1;
  assert.throws(() => verifyFieldFrame(field, bad), /分场/);
  const swapped = frame();
  swapped.points.Net.x = 2 * swapped.points.P.x - swapped.points.Net.x;
  assert.throws(() => verifyFieldFrame(field, swapped), /箭头/);
  const atPole = frame(0);
  atPole.objects.push(frame().objects.find(o => o.type === "arrow"));
  assert.throws(() => verifyFieldFrame(field, atPole), /场源处/);
  const valid = frame();
  const sample = structuredClone(input);
  sample.readings[0].unit = "T";
  assert.throws(() => verifyFieldFrame(field, valid, sample), /单位/);
  field.roots.length = 0;
  assert.throws(() => verifyFieldFrame(field, valid), /零点/);
});

test("编辑沿用已移动探针，重新推导场、证据和零点，保留历史图", () => {
  const artifact = composeStage({ title: "点电荷", unit: "m", field: pair });
  const scene = readConceptScene(artifact.html);
  const saved = JSON.stringify(scene);
  const prior = { ...scene, state: { px: 4, py: .1 }, version: artifact.scene.version };
  const change = { version: prior.version, field: { sources: charges([0, 1], [3, -4]).sources } };
  const next = reviseStage(prior, change, "对调两电荷的大小");
  assert.equal(next.error, undefined, next.summary);
  assert.deepEqual(next.defaults, prior.state);
  assert.deepEqual(next.verified.evidence.field, { axisY: 0, roots: [-3], complete: true });
  assert.deepEqual(artifact.verified.evidence.field.roots, [6]);
  assert.equal(JSON.stringify(scene), saved);
  assert.deepEqual(reviseField(scene.input.field, { probe: [1, 1] }, prior.state).probe, [1, 1]);
  assert.ok(reviseStage(prior, { ...change, version: "older" }).error);
  assert.ok(reviseStage(prior, { version: prior.version, field: { kind: "wires" } }).error);
  assert.ok(scanStage(readConceptScene(next.html).input).verification.samples > 200);
});

test("只接受带符号原始场源，单位混用、重叠、伪造答案与不合法输入均拒绝", () => {
  for (const bad of [
    {}, { ...pair, roots: [6] }, { ...pair, complete: true }, { ...pair, currentUnit: "I" },
    { ...pair, probe: [0] }, { ...pair, probe: [NaN, 0] }, { ...pair, chargeUnit: "A" },
    { kind: "wires", sources: [{ x: 0, q: 1 }] }, wires([0, 0]), charges([0, NaN]), charges(),
    charges([1, 1], [1, -1]), charges([1, 1], [2, -1], [3, 1], [4, 1], [5, 1], [6, 1]),
    { kind: "charges", sources: [{ x: 0, q: 1, y: null }] },
  ]) assert.throws(() => compileField(bad, "m"));
  assert.throws(() => compileField({ ...pair, chargeUnit: "μC" }), /距离单位/);
  assert.throws(() => compileField(pair, "ms"), /距离/);
  assert.throws(() => stageLab({ field: pair, motion: { x: "t", y: "0" } }), /只选/);
});
