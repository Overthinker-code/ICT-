import test from "node:test";
import assert from "node:assert/strict";
import { compileIntersections, reviseIntersections, verifyIntersectionsFrame } from "./stage-intersections.mjs";
import { intersectionSolver } from "../labs/stage-intersections-solver.mjs";
import { intersectionDrag, intersectionsStatus } from "../labs/stage-intersections.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { camera, invertPath } from "../labs/stage-layout.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const near = (a, b, scale = Math.abs(b)) =>
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 2e-10 * scale, a + " ≠ " + b);
const variable = (left, right, min = -5, max = 5, value = 0, name = "k") =>
  ({ left, right, parameter: { name, min, max, value } });
const level = variable([1, -2, -3], [0, 0, [0, 1]], -6, 4);
const coordinate = (a, x, y) => { near(a.x, x); near(a.y, y); };

function experiment(raw) {
  const before = structuredClone(raw);
  const input = JSON.parse(JSON.stringify(compileIntersections(raw)));
  assert.deepEqual(raw, before);
  const model = stageCompiler(input);
  const protocol = input.intersections;
  function frame(k = model.defaults.k, probe = model.defaults.probe) {
    const shot = model.frame({ probe, ...(k != null ? { k } : {}) });
    verifyIntersectionsFrame(protocol, shot, input);
    return { ...shot, read: stageReadings(input, shot.measurements) };
  }
  return { input, model, protocol, frame };
}

test("上下拖水平线，解的个数、切点、函数值和读数同步", () => {
  const { input, frame, protocol } = experiment(level);
  assert.deepEqual(protocol.events.map(e => [e.k, e.kind]), [[-4, "tangent"]]);
  assert.deepEqual(protocol.regions.map(s => [s.from, s.to, s.count]), [[-6, -4, 0], [-4, 4, 2]]);
  assert.ok(input.stops.some(s => s.set.k === -4));
  assert.ok(input.points.some(p => p.id === "H" && p.drag === "k"));
  for (let i = 0; i <= 100; i++) {
    const k = -6 + i / 10;
    const { read, points } = frame(k, 1);
    near(points.H.y, k, 6);
    near(read.delta, 4 * (k + 4), 32);
    assert.equal(read.count, k < -4 ? 0 : k === -4 ? 1 : 2);
    if (k < -4) assert.deepEqual(Object.keys(read), ["count", "delta"]);
    else {
      near(read.x1, 1 - Math.sqrt(k + 4), 3);
      near(read.y1, k, 6);
      if (k > -4) near(read.x2, 1 + Math.sqrt(k + 4));
      else {
        coordinate(points.A, 1, -4);
        coordinate(points.L, 1, -4);
        coordinate(points.R, 1, -4);
        assert.ok(!("x2" in read));
      }
    }
  }
  assert.ok(scanStage(input).verification.samples > 200);
});

test("两条二次曲线相切时是差式重根，不误用任一抛物线的顶点", () => {
  const { protocol, frame } = experiment(variable([-1, 2, 4], [1, 0, [0, 1]], -2, 7, 1, "a"));
  assert.equal(protocol.level, null);
  assert.equal(protocol.events[0].k, 4.5);
  const { read, points } = frame(4.5);
  assert.deepEqual(read, { count: 1, delta: 0, x1: .5, y1: 4.75 });
  coordinate(points.A, .5, 4.75);
  assert.equal(frame(4.5 - 1e-12).read.count, 2);
  assert.equal(frame(4.5 + 1e-12).read.count, 0);
  assert.match(intersectionsStatus(protocol, frame(4.5)), /相切/);
});

test("过原点直线的两个无理临界斜率严格相切，相邻参数不被吸成二重根", () => {
  const { frame, protocol } = experiment(variable([1, 0, 2], [0, [0, 1], 0], -5, 5, 0, "m"));
  assert.equal(protocol.events.length, 2);
  for (const [i, { k, approximate }] of protocol.events.entries()) {
    const sign = i ? 1 : -1;
    near(k, sign * Math.sqrt(8));
    assert.equal(approximate, true);
    const { read } = frame(k);
    assert.equal(read.delta, 0);
    near(read.x1, sign * Math.SQRT2);
    assert.equal(read.y1, 4);
    assert.equal(frame(k - sign * 1e-12).read.count, 0);
    assert.equal(frame(k + sign * 1e-12).read.count, 2);
  }
  const lower = experiment(variable([1, [0, 1], 2], [0, 0, 0]));
  for (const e of lower.protocol.events) assert.equal(lower.frame(e.k).read.y1, 0);
});

test("跨过二次项为零的参数需改判一次方程，判别式不适用", () => {
  const { protocol, frame } = experiment(variable([[0, 1], 2, -1], [0, 1, 0], -1, 2));
  assert.deepEqual(protocol.events.map(e => [e.k, e.kind]), [[-.25, "tangent"], [0, "linear"]]);
  assert.equal(frame(-.5).read.count, 0);
  assert.equal(frame(-.25).read.x1, 2);
  assert.deepEqual(frame(0).read, { count: 1, x1: 1, y1: 1 });
  assert.match(intersectionsStatus(protocol, frame(0)), /一次方程/);
  for (const tiny of [1e-16, -1e-16]) {
    const r = frame(tiny).read;
    assert.equal(r.count, 2);
    near(tiny > 0 ? r.x2 : r.x1, 1);
    assert.ok(!(tiny > 0 ? "x1" in r : "x2" in r));
  }
});

test("三处临界状态分别跟踪退化和两处相切，分区不跨越临界值", () => {
  const { protocol, frame, input } = experiment(variable([[1, 1], [2, -1], 1], [0, 0, -2], -2, 20, 3));
  const events = protocol.events;
  assert.deepEqual(events.map(e => e.kind), ["linear", "tangent", "tangent"]);
  near(events[0].k, -1);
  near(events[1].k, 8 - Math.sqrt(72));
  near(events[2].k, 8 + Math.sqrt(72));
  assert.deepEqual(protocol.regions.map(v => v.count), [2, 2, 0, 2]);
  for (const e of events) {
    assert.ok(input.stops.some(s => s.set.k === e.k));
    assert.equal(frame(e.k).read.count, 1);
    assert.equal(frame(e.k).read.y1, -2);
  }
});

test("同斜率、水平线重合、二次项相消和恒为重根的曲线族", () => {
  const parallel = experiment(variable([0, [0, 1], 2], [0, 3, -2], -2, 6, 3));
  assert.deepEqual(parallel.frame(3).read, { count: 0 });
  assert.deepEqual(parallel.frame(2).read, { count: 1, x1: 4, y1: 10 });
  const rows = experiment(variable([0, 0, -2], [0, 0, [0, 1]]));
  assert.deepEqual(rows.frame(-2).read, { count: -1 });
  assert.match(intersectionsStatus(rows.protocol, rows.frame(-2)), /无穷/);
  assert.deepEqual(rows.frame(0).read, { count: 0 });
  const sameLeading = experiment({ left: [1, 1, 0], right: [1, 2, -.5] });
  assert.deepEqual(sameLeading.frame().read, { count: 1, x1: .5, y1: .75 });
  const allDouble = experiment(variable([[0, 1], [0, -4], [0, 4]], [0, 0, 0]));
  assert.deepEqual(allDouble.frame(0).read, { count: -1 });
  assert.deepEqual(allDouble.frame(-1).read, { count: 1, delta: 0, x1: 2, y1: 0 });
  assert.deepEqual(allDouble.protocol.regions.map(s => s.kind), ["tangent", "tangent"]);
  assert.equal(allDouble.protocol.events.length, 1);
});

test("小数精确判等，有理临界值在事件点按原式求值，端点无虚假区间", () => {
  const curve = variable([.1, .3, .7], [.1, .3, [.6, .3]], 0, 1);
  const { frame, protocol } = experiment(curve);
  assert.equal(protocol.events[0].k, 1 / 3);
  assert.deepEqual(frame(protocol.events[0].k).read, { count: -1 });
  assert.deepEqual(frame(.333333333333).read, { count: 0 });
  const end = experiment(variable([1, 0, 0], [0, 0, [0, 1]], 0, 1));
  assert.equal(end.protocol.regions.length, 1);
  assert.equal(end.protocol.regions[0].closedLeft, false);
  assert.equal(end.frame(0).read.count, 1);
  for (const [c, count] of [[.9999999999999999, 2], [1, 1], [1.0000000000000002, 0]]) {
    const u = experiment({ left: [1, 2, c], right: [0, 0, 0] });
    assert.equal(u.frame().read.count, count);
  }
});

test("相差多个数量级的两根保持小根精度，图外大根仍留在证据中", () => {
  for (const a of [1, 1e-16, 1e-24]) {
    const { protocol, frame, input } = experiment({ left: [a, -1e8, 1], right: [0, 0, 0] });
    const { points, count } = protocol.initialSummary;
    assert.equal(count, 2);
    near(points[0].x, 1e-8);
    near(points[1].x, 1e8 / a);
    assert.equal(points[0].y, 0);
    assert.equal(points[1].y, 0);
    assert.ok(protocol.plot.x1 < 100);
    assert.match(protocol.opening, /图外/);
    const shot = frame();
    assert.ok(!shot.objects.some(o => o.refs[0] === "B"));
    assert.ok(!("delta" in shot.read));
    assert.equal("x2" in shot.read, a === 1);
    const viaRoot = frame(undefined, points[0].x);
    assert.equal(viaRoot.points.L.y, viaRoot.points.R.y);
    assert.ok(scanStage(input).verification.samples > 100);
  }
});

test("在不同公共二次背景上穷举 729 个差式，固定场景与整数解析法一致", () => {
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) {
    const source = { left: [a + 2, b + 1, c - 3], right: [2, 1, -3] };
    const result = intersectionSolver(source).solve();
    const d = b * b - 4 * a * c;
    const expected = a ? d < 0 ? 0 : d === 0 ? 1 : 2 : b ? 1 : c ? 0 : -1;
    assert.equal(result.count, expected);
    if (a) near(result.delta, d);
    else assert.ok(!("delta" in result));
    const roots = a && d >= 0 ? [...new Set([(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)])]
      .sort((x, y) => x - y) : !a && b ? [-c / b] : [];
    for (const [i, x] of roots.entries()) {
      near(result.points[i].x, x, 5);
      near(result.points[i].y, 2 * x * x + x - 3, 40);
    }
  }
});

test("参数与水平线均能吸附临界值，负方向、探针和坐标比例保持一致", () => {
  const { protocol, model, input } = experiment(level);
  const { bounds } = scanStage(input);
  const view = camera(bounds, 820, 420);
  const drag = (id, x, y) => invertPath(model, model.defaults, input.points.find(q => q.id === id), { x, y }, view.scale);
  assert.equal(drag("H", 0, -3.99), -4);
  const shot = model.frame({ probe: 0, k: -4 });
  assert.equal(drag("K", shot.points.K.x + .01, shot.points.K.y), -4);
  assert.equal(drag("P", -1.01, 0), -1);
  assert.equal(drag("H", 0, -50), -6);
  const a = view.screen({ x: 0, y: 0 }), b = view.screen({ x: 1, y: 1 });
  near(b.x - a.x, a.y - b.y);
  const reversed = experiment(variable([0, 0, [5, -2]], [1, 0, 1]));
  assert.equal(intersectionDrag(reversed.protocol, reversed.model.defaults, "H", { x: 0, y: 1.02 }, 60), 2);
  assert.equal(protocol.level.side, "right");
});

test("回放拒绝伪造交点、错误切点或向无交点与重合场景填入占位数", () => {
  const { protocol, input, frame } = experiment(level);
  const wrong = frame();
  wrong.measurements.x1 += .01;
  assert.throws(() => verifyIntersectionsFrame(protocol, wrong), /代回/);
  const fake = frame(-4);
  fake.points.A.y += .5;
  assert.throws(() => verifyIntersectionsFrame(protocol, fake), /代回/);
  const empty = frame(-6), state = { k: -6, probe: protocol.probe };
  checkStageFrame(input, state, empty.read);
  assert.throws(() => checkStageFrame(input, state, { ...empty.read, x1: 0 }), /只能记录/);
  const valid = frame();
  protocol.events[0].k = -2;
  assert.throws(() => verifyIntersectionsFrame(protocol, valid), /临界/);
});

test("生成、导入和修改共享原始函数，保留参数与探针，重新求临界值", () => {
  const initial = composeStage({ title: "水平线交点", intersections: level });
  const scene = readConceptScene(initial.html);
  const before = JSON.stringify(scene);
  const prior = { ...scene, state: { k: -1, probe: 2 }, version: initial.scene.version };
  const edit = { version: prior.version, intersections: { left: [1, -2, -1] } };
  const updated = reviseStage(prior, edit, "保留水平线，改变抛物线");
  assert.equal(updated.error, undefined, updated.summary);
  assert.deepEqual(updated.defaults, prior.state);
  assert.deepEqual(updated.verified.evidence.intersections.events.map(e => e.k), [-2]);
  assert.equal(initial.verified.evidence.intersections.events[0].k, -4);
  assert.equal(JSON.stringify(scene), before);
  const restored = readConceptScene(updated.html);
  const checked = scanStage(restored.input, restored.defaults);
  assert.ok(checked.verification.samples > 200);
  const fixed = reviseIntersections(scene.input.intersections, { right: [0, 0, 1] }, prior.state);
  assert.ok(!fixed.parameter);
  assert.ok(reviseStage(prior, { ...edit, version: "wrong" }).error);
});

test("只接受原函数与有界参数，不允许携带答案、脚本或无作用控制", () => {
  for (const raw of [
    { left: [1, 2], right: [0, 1, 0] }, { ...level, roots: [1] }, { ...level, events: [] },
    { ...level, left: ["k", 2, 3] }, { ...level, left: [1, NaN, 3] },
    { ...level, left: [[1, 2, 3], 0, 0] }, { ...level, parameter: undefined },
    { ...level, parameter: { name: "x", min: 0, max: 1 } },
    { ...level, parameter: { min: 1, max: 0 } }, { ...level, parameter: { min: 0, max: 1, value: 3 } },
    { ...level, right: [0, 0, 0] }, { ...level, probe: 1e8 },
  ]) assert.throws(() => compileIntersections(raw));
  assert.throws(() => stageLab({ intersections: level, motion: { x: "t", y: "t" } }), /只选/);
});

test("远离原点的近邻交点仍在主图内，平移坐标不改变相交类型", () => {
  for (const h of [-100, 100]) {
    const { protocol, frame } = experiment({ left: [1, -2 * h, h ** 2], right: [0, 0, 1] });
    assert.ok(protocol.plot.x0 < h - 1 && protocol.plot.x1 > h + 1);
    assert.ok(protocol.plot.x1 - protocol.plot.x0 < 30);
    const shot = frame();
    assert.equal(shot.read.count, 2);
    coordinate(shot.points.A, h - 1, 1);
    coordinate(shot.points.B, h + 1, 1);
  }
});

test("改变公共背景和对称轴，独立复核 55 个族在临界点两侧的坐标", () => {
  for (let h = -5; h <= 5; h++) for (let a = -2; a <= 2; a++) {
    const { protocol, frame } = experiment(variable([a + 1, 1 - 2 * h, h * h + 1], [a, 1, [1, 1]]));
    assert.deepEqual(protocol.events.map(e => e.k), [0]);
    assert.equal(frame(-1).read.count, 0);
    assert.equal(frame(0).read.x1, h);
    for (const k of [.25, 2, 4]) {
      const { read } = frame(k);
      const x1 = h - Math.sqrt(k), x2 = h + Math.sqrt(k);
      near(read.x1, x1, 8);
      near(read.x2, x2, 8);
      near(read.y1, a * x1 * x1 + x1 + 1 + k, 120);
      near(read.y2, a * x2 * x2 + x2 + 1 + k, 120);
    }
  }
});

test("微小区间也能判别，两个不可分辨的临界值不伪造为一个", () => {
  const { input, frame } = experiment(variable([1, 0, 0], [0, 0, [0, 1]], -1e-18, 1e-18));
  const above = frame(1e-20).read;
  near(above.x1, -1e-10);
  assert.throws(() => checkStageFrame(input, { k: 1e-20, probe: input.intersections.probe },
    { ...above, delta: 0 }), /判别式的符号/);
  assert.equal(frame(-1e-20).read.count, 0);
  assert.equal(frame(0).read.count, 1);
  near(frame(2e-240).read.x2, Math.SQRT2 * 1e-120);
  assert.ok(scanStage(input).verification.samples > 100);
  assert.throws(() => compileIntersections(variable([[-1, 1], 1e-10, 1], [0, 0, 0])), /临界参数过近/);
});
