import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { scanStage } from "./stage-audit.mjs";
import { compileFlight, verifyFlightFrame } from "./stage-flight.mjs";

const near = (a, b) => assert.ok(Math.abs(a - b) < 2e-9 * Math.max(1, Math.abs(b)), a + " ≠ " + b);
const seen = (shot, type, id) => shot.objects.some(o => o.type === type && o.refs[0] === id);
const base = { kind: "jet", source: 8, outlet: 2, compare: 6, gravity: 10 };
function lab(raw, unit) {
  const before = structuredClone(raw);
  const input = compileFlight(raw, unit);
  assert.deepEqual(raw, before);
  const restored = JSON.parse(JSON.stringify(input));
  const model = stageCompiler(restored);
  const state = (extra = {}) => {
    const shot = model.frame({ ...model.defaults, ...extra });
    verifyFlightFrame(restored.flight, shot);
    return shot;
  };
  return { input, model, state };
}

test("恒水头与静止释放共用能量条件，成对出口射程相等但落地时间不同", () => {
  for (const kind of ["jet", "slide"]) {
    const { input, state } = lab({ ...base, kind });
    assert.equal(input.driver, "p");
    assert.ok(scanStage(input).verification.samples > 200);
    const active = state();
    assert.equal(seen(active, "tank", "Tank"), kind === "jet");
    if (kind === "slide") {
      for (const id of ["E", "F"]) {
        const lip = active.objects.find(o => o.type === "line" && o.refs[1] === id);
        near(lip.nodes[0].y, lip.nodes[1].y);
      }
    }
    assert.ok(active.objects.some(o => o.label === "共同落点"));
    const m = active.measurements;
    near(m.head, 6); near(m.head2, 2);
    near(m.reach, 4 * Math.sqrt(3)); near(m.reach, m.reach2);
    near(m.speed, Math.sqrt(120)); near(m.speed2, Math.sqrt(40));
    assert.ok(m.duration < m.duration2);
    for (let p = 0; p <= 100; p++) {
      const { points: { P, Q, U, V }, measurements: now } = state({ p });
      const t = p / 100 * Math.sqrt(12 / 10), first = Math.min(t, Math.sqrt(4 / 10));
      near(now.elapsed, t);
      near(P.x, first * Math.sqrt(120)); near(P.y, 2 - 5 * first ** 2);
      near(Q.x, t * Math.sqrt(40)); near(Q.y, 6 - 5 * t ** 2);
      near(U.x ** 2, 24 * (2 - U.y)); near(V.x ** 2, 8 * (6 - V.y));
    }
    const middle = state({ p: 70 });
    near(middle.points.P.y, 0); assert.ok(middle.points.Q.y > 0);
  }
});

test("固定源高度时互补对称，半高唯一最远，贴地或零水头不画虚假下落", () => {
  for (const kind of ["jet", "slide"]) {
    const { input, state } = lab({ kind, source: 12 });
    assert.ok(input.flight.example);
    assert.equal(input.controls.find(c => c.key === "h").value, 4);
    assert.match(input.stops[0].note, /示例/);
    assert.ok(input.stops.some(s => s.set.h === 6));
    for (let i = 0; i <= 80; i++) {
      const h = 12 * i / 80;
      const a = state({ h }), b = state({ h: 12 - h });
      near(a.measurements.reach, b.measurements.reach);
      near(a.measurements.reach ** 2 + 4 * (h - 6) ** 2, 144);
      if (i === 40) near(a.measurements.reach, 12);
      else assert.ok(a.measurements.reach < 12);
      if (!i || i === 80) {
        near(a.measurements.duration, 0);
        near(a.measurements.reach, 0);
        near(a.points.P.y, h);
        assert.equal(seen(a, "ball", "P"), false);
        assert.equal(seen(a, "trail", "U"), false);
        assert.equal(seen(a, "point", "L"), false);
        assert.equal(a.measurements.speed > 0, !i);
      }
    }
  }
});

test("改变源高度只改变供能落差，两条抛物线按同一时间推进", () => {
  const { input, model, state } = lab({ ...base, sourceRange: [6, 11] });
  assert.equal(input.points.find(p => p.id === "S").drag, "H");
  assert.ok(!input.points.find(p => p.id === "E").drag);
  const ref = state();
  for (const H of [6, 6.1, 8, 10.7, 11]) {
    const current = state({ H });
    near(current.points.S.y, H); near(current.points.E.y, 2); near(current.points.F.y, 6);
    near(current.measurements.duration, ref.measurements.duration);
    near(current.measurements.reach, 2 * Math.sqrt(2 * (H - 2)));
    near(current.measurements.reach2, 2 * Math.sqrt(6 * (H - 6)));
    const tank = current.objects.find(o => o.type === "tank");
    near(tank.h * tank.fill, H);
    assert.equal(seen(current, "trail", "V"), H !== 6);
  }
  assert.throws(() => model.frame({ H: 5.9, p: 50 }), /操作范围/);
});

test("变换长度与重力单位后保持射程几何关系，速度和飞行时间按平方根变化", () => {
  const ref = lab(base).state({ p: 60 });
  for (const [unit, scale] of [["m", 1], ["厘米", 100], ["mm", 1000], ["ft", 1 / .3048]]) {
    for (const gravity of [1.62, 9.80665, 20]) {
      const { state } = lab({ ...base, source: 8 * scale, outlet: 2 * scale, compare: 6 * scale, gravity }, unit);
      const shot = state({ p: 60 }), ratio = Math.sqrt(gravity / base.gravity);
      near(shot.measurements.speed, ref.measurements.speed * ratio);
      near(shot.measurements.duration, ref.measurements.duration / ratio);
      near(shot.measurements.reach, ref.measurements.reach * scale);
      for (const id of ["S", "E", "F", "P", "Q", "L", "M"]) for (const k of ["x", "y"])
        near(shot.points[id][k], ref.points[id][k] * scale);
    }
  }
});

test("初值无飞行时仍能改高度，重新出现的轨迹逐点满足抛物关系", () => {
  for (const kind of ["jet", "slide"]) for (const raw of [
    { source: 8, outlet: 0 }, { source: 8, outlet: 8, compare: 0 },
    { source: 8, outlet: 8, sourceRange: [8, 12] },
  ]) {
    const { input, state } = lab({ kind, ...raw });
    assert.equal(input.driver, raw.sourceRange ? "H" : "h");
    assert.ok(scanStage(input).verification.checked);
    const shot = state(raw.sourceRange ? { H: 10 } : { h: 3 });
    assert.ok(seen(shot, "ball", "P"));
    for (let j = 1; j < 16; j++) {
      const { x, y } = shot.points["U" + j];
      near(x ** 2, 4 * shot.measurements.head * (shot.vars.h - y));
    }
  }
});

test("不接受负水头、越过源高度的出口、未知单位或自行声称已验证的结果", () => {
  for (const bad of [
    { kind: "unknown" }, { source: 0 }, { source: Infinity }, { outlet: -1 }, { outlet: 9 },
    { compare: 10 }, { gravity: 0 }, { gravity: "9.8" }, { sourceRange: [5, 8] },
    { sourceRange: [6, 7] }, { sourceRange: [9, 9] }, { sourceRange: null },
    { verified: true }, { reach: 100 }, { speed: 2 }, { slope: .5 },
  ]) assert.throws(() => compileFlight({ ...base, ...bad }));
  assert.throws(() => compileFlight(base, "kg"), /长度单位/);
});

test("复核实际水位、出口、落点、轨迹、时间和关键绘图物件，拒绝回放篡改", () => {
  const { input, state } = lab(base);
  for (const change of [
    a => a.measurements.reach++, a => a.measurements.elapsed++, a => a.measurements.speed *= -1,
    a => a.measurements.duration2++, a => a.points.E.y++, a => a.points.L.x++,
    a => a.points.U.y++, a => a.points.V2.x++, a => a.points.Q.y++,
    a => a.objects.find(o => o.type === "tank").fill /= 2,
    a => a.objects.find(o => o.type === "trail").nodes[0] = { x: 0, y: 0 },
    a => a.objects.splice(a.objects.findIndex(o => o.type === "trail"), 1),
    a => a.objects.push(a.objects[0]),
  ]) {
    const frame = structuredClone(state());
    change(frame);
    assert.throws(() => verifyFlightFrame(input.flight, frame));
  }
  const next = state();
  input.flight.source.gravity = 12;
  assert.throws(() => verifyFlightFrame(input.flight, next), /装配信息/);
});
