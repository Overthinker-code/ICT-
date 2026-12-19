import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { invertPath } from "../labs/stage-layout.mjs";
import { stageLab } from "./stage-tool.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { compileSpan, verifySpanFrame } from "./stage-span.mjs";

const near = (a, b, eps = 2e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + " ≠ " + b);
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const seen = (shot, type, ref) => shot.objects.some(o => o.type === type && o.refs[0] === ref);

function assembly(raw) {
  const prior = structuredClone(raw);
  const input = JSON.parse(JSON.stringify(compileSpan(raw, "cm")));
  assert.deepEqual(raw, prior);
  const model = stageCompiler(input);
  const frame = (span = model.defaults.span, side = model.defaults.side) => {
    const shot = model.frame({ span, ...(side && { side }) });
    verifySpanFrame(input.span, shot);
    return shot;
  };
  return { input, model, frame };
}

test("等长杆的两个镜像、重合支点、共线边界和过长断开是四种不同状态", () => {
  const { input, frame } = assembly({ lengths: [5, 5], range: [0, 12], initial: 6 });
  assert.equal(input.driver, "span");
  assert.ok(scanStage(input).verification.samples > 128);
  for (const side of [-1, 1]) {
    const s = frame(6, side);
    near(s.points.J.x, 3); near(s.points.J.y, side * 4);
    near(s.points.K.x, 3); near(s.points.K.y, -side * 4);
    near(s.measurements.height, 4); near(s.measurements.area, 12);
    near(s.measurements.foot, 3);
    assert.ok(seen(s, "area", "A") && seen(s, "guide", "J"));
    const origin = frame(0, side);
    assert.equal(origin.measurements.reachable, 1);
    assert.equal(origin.measurements.gap, 0);
    assert.ok(seen(origin, "circle", "A"));
    assert.equal(origin.vars.valid, 0);
    for (const k of ["height", "area", "foot"])
      assert.ok(!Object.hasOwn(stageReadings(input, origin.measurements), k));
    assert.ok(!seen(origin, "area", "A") && !seen(origin, "point", "H"));
    near(origin.points.J.y, side * 5);
    const flat = frame(10, side);
    assert.equal(flat.measurements.reachable, 1);
    assert.equal(flat.vars.valid, 1);
    near(flat.measurements.height, 0); near(flat.measurements.area, 0);
    near(stageReadings(input, flat.measurements).area, 0);
    near(dist(flat.points.J, flat.points.K), 0);
    const apart = frame(12, side);
    assert.equal(apart.measurements.reachable, 0);
    near(apart.measurements.gap, 2);
    const visible = stageReadings(input, apart.measurements);
    assert.ok(!Object.hasOwn(visible, "area"));
    assert.ok(checkStageFrame(input, { span: 12, side }, visible).checked);
    assert.ok(seen(apart, "dimension", "J"));
    assert.ok(!seen(apart, "point", "H") && !seen(apart, "area", "A"));
  }
});

test("不等长时保留两个支点与两段实长，目标太近和太远均取最短缺口", () => {
  for (const [a, b] of [[4, 7], [7, 4], [1, 9], [9, 1]]) {
    const { frame, input, model } = assembly({ lengths: [a, b], range: [0, 14] });
    assert.ok(model.geometric.some(g => g.kind === "meet"));
    const l = Math.abs(a - b), u = a + b;
    assert.deepEqual(input.stops.map(s => s.set.span), [0, l, Math.max(a, b), u, 14]);
    for (let i = 0; i <= 140; i++) {
      const d = i / 10;
      const left = frame(d, 1), right = frame(d, -1), { A, B, J, P } = left.points;
      near(B.x, d); near(dist(A, J), a); near(dist(B, P), b);
      near(dist(J, P), Math.max(0, l - d, d - u));
      near(left.measurements.gap, dist(J, P));
      assert.equal(left.measurements.reachable, Number(d >= l && d <= u));
      near(right.points.J.y, -J.y); near(right.measurements.area, left.measurements.area);
      if (d < l || d > u) {
        const sign = d < l ? Math.sign(a - b) : 1;
        near(J.x, sign * a); near(P.x, d + (d < l ? sign : -1) * b);
      } else {
        const h = Math.sqrt(Math.max(0, (u - d) * (u + d) * (d - l) * (d + l))) / (2 * d);
        near(left.measurements.height, h); near(left.measurements.area, d * h / 2);
      }
    }
  }
});

test("钝角时垂足在延长线上，最大高与最大面积由不同的直角条件确定", () => {
  for (const [a, b] of [[3, 5], [5, 3]]) {
    const { input, frame } = assembly({ lengths: [a, b], range: [2, 8], initial: 4 });
    const low = frame(3);
    assert.ok(a > b ? low.measurements.foot > 3 : low.measurements.foot < 0);
    assert.ok(seen(low, "guide", a > b ? "B" : "A"));
    const tall = frame(4), peak = frame(Math.hypot(a, b));
    near(tall.measurements.height, 3); near(tall.measurements.foot, a > b ? 4 : 0);
    assert.equal(tall.vars.tall, 1);
    assert.equal(seen(tall, "point", "H"), false);
    near(peak.measurements.area, a * b / 2);
    assert.ok(peak.measurements.height < tall.measurements.height);
    assert.ok(tall.measurements.area < peak.measurements.area);
    assert.ok(input.stops.some(s => s.title.includes("面积最大")));
    assert.ok(input.stops.some(s => s.title.includes("最高")));
  }
});

test("尺度、左右互换与极窄限位不改变可达性和有向垂足", () => {
  for (const scale of [.001, 2.75, 1e4]) {
    const { frame } = assembly({ lengths: [3 * scale, 8 * scale], range: [0, 14 * scale] });
    const { frame: swapped } = assembly({ lengths: [8, 3], range: [0, 14] });
    for (const t of [0, 4.9999, 5, 5.0001, 8, 10.9999, 11, 11.0001, 13]) {
      const a = frame(t * scale).measurements, b = swapped(t).measurements;
      assert.equal(a.reachable, b.reachable);
      near(a.gap / scale, b.gap); near(a.height / scale, b.height);
      near(a.area / scale ** 2, b.area);
      if (a.reachable) near(a.foot / scale + b.foot, t);
    }
  }
  assert.equal(assembly({ lengths: [.1, .2], range: [0, .5] }).frame(.3).measurements.height, 0);
  const { frame } = assembly({ lengths: [1, 1 + Number.EPSILON], range: [0, 3] });
  assert.equal(frame(0).measurements.reachable, 0);
  near(frame(1e-8).measurements.height, 1);
  const tiny = assembly({ lengths: [15, 9], range: [6.00001, 6.2] });
  assert.ok(tiny.frame(6.00001).measurements.height > 0);
  assert.ok(scanStage(tiny.input).verification.samples >= 128);
});

test("近似等长的小数作差不会把精确下界变成假缺口或假高度", () => {
  for (const [a, b, d] of [[.1, .1001, .0001], [.1234567, .1234566, 1e-7], [100.0001, 100, .0001]]) {
    const { input, frame } = assembly({ lengths: [a, b], initial: d });
    const { measurements: m } = frame();
    assert.equal(m.reachable, 1); assert.equal(m.gap, 0); assert.equal(m.height, 0);
    assert.equal(input.stops.filter(s => s.title.includes("下界")).length, 1);
    assert.equal(frame(d * .999).measurements.reachable, 0);
    assert.ok(frame(d * 1.001).measurements.height > 0);
  }
});

test("区间完全越界也可拖动，不提供不会改变画面的镜像控件", () => {
  for (const range of [[0, 2], [12, 20], [0, 3], [11, 12]]) {
    const { input, frame, model } = assembly({ lengths: [4, 7], range });
    assert.equal(model.controls.length, 1);
    assert.ok(scanStage(input).verification.samples >= 128);
    near(frame(range[0]).points.B.x, range[0]);
    assert.ok(input.stops.every(k => k.set.span >= range[0] && k.set.span <= range[1]));
    assert.ok(input.stops.length >= 2 && input.stops.length <= 5);
  }
});

test("拖动仅改变跨距，自动吸附两个可达边界；同一状态可交给入口独立回放", () => {
  const { input, defaults } = stageLab({ title: "桥架", unit: "m", span: { lengths: [4, 7],
    range: [1, 14], initial: 5, side: -1 } });
  assert.equal(input.linkage, undefined);
  const model = stageCompiler(input), B = input.points.find(p => p.id === "B");
  for (const [x, d] of [[-3, 1], [3.02, 3], [5.25, 5.25], [10.99, 11], [19, 14]]) {
    const span = invertPath(model, defaults, B, { x, y: -77 }, 50);
    near(span, d);
    const state = { ...defaults, span };
    assert.ok(checkStageFrame(input, state, model.frame(state).measurements).checked);
  }
});

test("拒绝非法或未经请求的输入，改写内部杆件、分支、缺口和读数都会被识别", () => {
  const good = { lengths: [3, 5], range: [0, 10] };
  for (const invalid of [{ lengths: [0, 1] }, { lengths: [-1, 1] }, { lengths: [3] }, { side: 0 },
    { range: [5, 2] }, { range: [1, 1] }, { range: [-1, 2] }, { initial: 12 }, { verified: true }])
    assert.throws(() => compileSpan({ ...good, ...invalid }), { rule: "span" });
  const { input, frame } = assembly(good);
  for (const d of [0, 1, 2, 4, 5, 8, 10]) {
    for (const mutate of [
      s => { s.points.P.x += .1; }, s => { s.points.H.y += .2; },
      s => { s.points.K.x += 1; }, s => { s.points.B.x += 1; },
      s => { s.objects.pop(); }, s => { s.objects[0].nodes[0] = { x: 91, y: 3 }; },
      ...Object.keys(frame(d).measurements).map(k => s => { s.measurements[k] += 1; }),
    ]) {
      const shot = frame(d);
      mutate(shot);
      assert.throws(() => verifySpanFrame(input.span, shot));
    }
  }
  const shot = frame(5);
  shot.vars.side *= -1;
  assert.throws(() => verifySpanFrame(input.span, shot), /镜像/);
});
