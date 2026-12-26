import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { balanceAt, verifyBalance } from "./stage-balance.mjs";
import { stageLab } from "./stage-tool.mjs";

const ramp = {
  capacity: 3,
  initial: 1,
  unit: "L",
  timeUnit: "min",
  label: "存量",
  interpolation: "linear",
  rates: [
    { at: 0, in: 0, out: 4 },
    { at: 4, in: 4, out: 0 },
  ],
};
const close = (a, b, message = "") =>
  assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), message + " " + a + " ≠ " + b);
function build(data, prior) {
  const { input } = stageLab({ balance: data }, prior);
  const model = stageCompiler(JSON.parse(JSON.stringify(input)));
  function at(elapsed) {
    const frame = model.frame({ elapsed });
    verifyBalance(input.balance, frame);
    return frame;
  }
  return { input, at };
}

test("同一斜坡内先触底再满载，分开核算两侧面积，实际流出受供给限制", () => {
  // Net rate 2t−4. The areas before and after t=2 cancel, yet the
  // reservoir starts at 1, empties, then ends full with both types of loss.
  const { input, at } = build(ramp);
  const events = input.balance.events;
  assert.deepEqual(
    events.map((e) => e.kind),
    ["放空", "供需平衡", "满载"],
  );
  close(events[0].time, 2 - Math.sqrt(3));
  close(events[1].time, 2);
  close(events[2].time, 2 + Math.sqrt(3));
  for (const [t, total, lack, lost, out, spill] of [
    [0, 1, 0, 0, 4, 0],
    [1, 0, 2, 0, 1, 0],
    [2, 0, 3, 0, 2, 0],
    [3, 1, 3, 0, 1, 0],
    [4, 3, 3, 1, 0, 4],
  ]) {
    const f = at(t);
    const expected = {
      total,
      deficit: lack,
      excess: lost,
      discharge: out,
      spill,
      incoming: t,
      demand: 4 - t,
      flow: 2 * t - 4,
    };
    for (const [k, v] of Object.entries(expected)) close(f.measurements[k], v, k);
    assert.ok(checkStageFrame(input, { elapsed: t }, f.measurements).checked);
  }
  close(at(events[0].time - 1e-9).measurements.discharge, 4 - events[0].time + 1e-9);
  close(at(events[0].time).measurements.discharge, events[0].time);
  close(at(events[2].time - 1e-9).measurements.spill, 0);
  close(at(events[2].time).measurements.spill, 2 * Math.sqrt(3));
  assert.match(at(1).objects.find((o) => o.refs[0] === "O").label, /实际流出 = 1 L\/min/);
  assert.equal(at(4).objects.find((o) => o.refs[0] === "O").type, "guide");
});

test("线性功率折点保留，供需平衡时刻与储能饱和时刻分开，瞬时功率有别于累计量", () => {
  const { input, at } = build({
    ...ramp,
    unit: "kWh",
    timeUnit: "h",
    rateUnit: "kW",
    capacity: 2,
    rates: [
      { at: 0, in: 0, out: 2 },
      { at: 3, in: 4, out: 2 },
      { at: 6, in: 0, out: 2 },
    ],
  });
  const unit = (key) => input.readings.find((r) => r.key === key).unit;
  for (const key of ["incoming", "demand", "discharge", "spill", "flow"]) assert.equal(unit(key), "kW");
  for (const key of ["deficit", "excess", "total"]) assert.equal(unit(key), "kWh");
  assert.deepEqual(
    input.balance.events.filter((e) => e.kind === "供需平衡").map((e) => e.time),
    [1.5, 4.5],
  );
  for (const [t, level, lost] of [
    [6, 0.5, 1],
    [1.5, 0, 0],
    [4.5, 2, 1],
    [3, 1.5, 0],
    [5.65, 1.1183333333333334, 1],
  ]) {
    const f = at(t);
    close(f.measurements.total, level);
    close(f.measurements.deficit, 0.5);
    close(f.measurements.excess, lost);
    close(f.objects.find((o) => o.type === "tank").fill, level / 2);
  }
});

test("供需均匀并行变化与静止液位可共存，时间游标应能拖动", () => {
  const { input, at } = build({
    ...ramp,
    rates: [
      { at: 0, in: 0, out: 0 },
      { at: 3, in: 6, out: 6 },
    ],
  });
  assert.equal(input.points.find((p) => p.id === "Cursor").drag, "elapsed");
  for (const t of [0, 0.5, 1.25, 3]) {
    const r = at(t).measurements;
    close(r.total, 1);
    close(r.flow, 0);
    close(r.discharge, 2 * t);
    close(r.deficit + r.excess, 0);
  }
});

test("题设明确流量斜坡时拒绝阶梯替代、缺终点及单位冲突，保留恒定流量造成的线性液位", () => {
  const step = { ...ramp, interpolation: "step", until: 6 };
  const q = "水池的入水流量从零线性升高，再缓慢减少。";
  assert.throws(() => stageLab({ balance: step }, null, q), /阶梯/);
  assert.throws(() => stageLab({ balance: { ...step, interpolation: undefined } }, null, q), /阶梯/);
  assert.doesNotThrow(() => stageLab({ balance: step }, null, "用恒定流量注入，液位线性升高。"));
  for (const update of [
    { until: 5 },
    { until: 2 },
    { rateUnit: "L/h" },
    { interpolation: "unknown" },
    { linear: true },
    { rates: [{ at: 0, in: 1, out: 0 }] },
    {
      rates: [
        { at: 0, in: 0, out: 1 },
        { at: 1, in: 1, out: -1 },
      ],
    },
    {
      rates: [
        { at: 0, in: 0, out: 0, slope: 1 },
        { at: 2, in: 2, out: 0 },
      ],
    },
  ])
    assert.throws(() => stageLab({ balance: { ...ramp, ...update } }));
});

test("同图修订保留各自的插值方式，不能从有限的旧折线外推新时间", () => {
  const step = { ...ramp, interpolation: "step", until: 6 };
  const { input } = build(step);
  const next = build(ramp, { input });
  close(next.at(3).measurements.total, 1);
  close(next.at(3).measurements.prior, 0);
  const a = build({ ...ramp, initial: 0 }, { input: next.input });
  close(a.at(0).measurements.prior, 1);
  close(a.at(0).measurements.total, 0);
  const b = build(step, { input: next.input });
  assert.equal(b.input.balance.previous, null);
});

test("改写编译后速率、损失或时间标记不能骗过按原始折点复算的验收", () => {
  const { input } = build(ramp);
  for (const change of [
    (data) => (data.balance.curves.current[0].q0 = -3),
    (data) => (data.balance.curves.current[0].hit = 1),
    (data) => (data.balance.curves.current[1].deficit += 0.5),
    (data) => (data.objects.find((o) => o.from === "Rim").readout = "demand"),
    (data) => (data.objects.find((o) => o.type === "tank").fill = "0.5"),
  ]) {
    const bad = structuredClone(input);
    change(bad);
    assert.throws(() => scanStage(bad), /累计收支|图示/);
  }
});

test("不规则折点多次反向与反向拖动，逐帧独立验证收支和累计损失", () => {
  let seed = 4179;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let trial = 0; trial < 8; trial++) {
    let atTime = 0;
    const rates = Array.from({ length: 24 }, (_, i) => ({
      at: i ? (atTime += 0.1 + rand() * 2) : 0,
      in: rand() * 12,
      out: rand() * 12,
    }));
    const raw = { ...ramp, rates, initial: rand() * ramp.capacity };
    const { input, at } = build(raw);
    for (const t of [
      ...rates.map((r) => r.at),
      ...input.balance.events.map((e) => e.time),
      ...Array.from({ length: 45 }, () => rand() * atTime),
    ]) {
      const { measurements: r } = at(t);
      const ref = balanceAt(raw, t);
      for (const [key, n] of Object.entries(ref)) close(r[key], n, key);
      close(r.demand + r.flow, r.incoming);
      assert.ok(r.total >= 0 && r.total <= ramp.capacity);
      assert.ok(r.discharge >= 0 && r.discharge <= r.demand + 1e-9);
    }
  }
});
