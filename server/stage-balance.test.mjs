import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { stageLab } from "./stage-tool.mjs";
import { balanceAt } from "./stage-balance.mjs";

const supply = {
  capacity: 24,
  initial: 8,
  until: 16,
  unit: "L",
  timeUnit: "min",
  label: "水量",
  rates: [
    { at: 0, in: 0, out: 4 },
    { at: 4, in: 2, out: 5 },
    { at: 7, in: 11, out: 3 },
    { at: 12, in: 2, out: 6 },
  ],
};
function build(balance) {
  const { input } = stageLab({ title: "水量与供需", balance });
  const scene = stageCompiler(input);
  return { input, at: (elapsed) => scene.frame({ elapsed }) };
}
const channel = (frame, from) => frame.objects.filter((o) => o.refs[0] === from);
const flow = (frame, from, value) => {
  const found = channel(frame, from);
  assert.equal(found.length, 1);
  const o = found[0];
  assert.equal(o.type, value && from !== "Demand" ? "arrow" : "guide");
  assert.ok(o.label.endsWith(" " + value + "L/min"), o.label);
};

test("库存边界区分流出需求、实际流出和溢出，切换时用新流量，累计收支不断开", () => {
  const { input, at } = build(supply);
  assert.equal(input.stops.length, 5);
  assert.ok(input.stops.some((s) => s.set.elapsed === 2 && s.note.includes("已放空")));
  assert.ok(input.stops.some((s) => s.set.elapsed === 10 && s.note.includes("已满")));
  for (const [t, total, demand, discharge, spill, lost, lack] of [
    [1, 4, 4, 4, 0, 0, 0],
    [2, 0, 4, 0, 0, 0, 0],
    [3, 0, 4, 0, 0, 0, 4],
    [4, 0, 5, 2, 0, 0, 8],
    [6, 0, 5, 2, 0, 0, 14],
    [7, 0, 3, 3, 0, 0, 17],
    [9, 16, 3, 3, 0, 0, 17],
    [10, 24, 3, 3, 8, 0, 17],
    [11, 24, 3, 3, 8, 8, 17],
    [12, 24, 6, 6, 0, 16, 17],
    [13, 20, 6, 6, 0, 16, 17],
  ]) {
    const f = at(t);
    flow(f, "Demand", demand);
    flow(f, "O", discharge);
    if (spill) flow(f, "Rim", spill);
    else assert.equal(channel(f, "Rim").length, 0);
    const net = supply.rates.findLast((r) => r.at <= t).in - demand;
    assert.deepEqual(f.measurements, { total, flow: net, room: 24 - total, excess: lost, deficit: lack });
    assert.ok(checkStageFrame(input, { elapsed: t }, f.measurements).checked);
  }
});

test("始终空、始终满和供需平衡时可拖动时间，不给静止的液面绑定拖动", () => {
  for (const [initial, incoming, out, actual, overflow] of [
    [0, 0, 4, 0, 0],
    [0, 2, 5, 2, 0],
    [24, 6, 2, 2, 4],
    [24, 0, 0, 0, 0],
    [12, 3, 3, 3, 0],
  ]) {
    const { input, at } = build({ ...supply, rates: [{ at: 0, in: incoming, out }], initial });
    assert.equal(input.points.find((p) => p.id === "F").drag, undefined);
    assert.equal(input.points.find((p) => p.id === "Cursor").drag, "elapsed");
    assert.ok(at(0).points.Cursor.x < at(15).points.Cursor.x);
    const f = at(5);
    flow(f, "O", actual);
    assert.equal(f.measurements.total, initial);
    assert.equal(f.measurements.excess ?? 0, 5 * overflow);
    assert.equal(f.measurements.deficit ?? 0, 5 * (out - actual));
  }
});

test("触底时刻不提前舍入，切换后不沿用旧流量，复核能检出错误的流出箭头", () => {
  const { input, at } = build({ ...supply, initial: 1, rates: [{ at: 0, in: 0, out: 3 }] });
  const stop = input.stops.find((o) => o.title.includes("放空"));
  assert.equal(stop.set.elapsed, 1 / 3);
  flow(at(1 / 3 - 1e-10), "O", 3);
  flow(at(stop.set.elapsed), "O", 0);
  assert.match(stop.note, /流出需求 3L\/min，实际流出 0L\/min/);
  const bad = structuredClone(input);
  const dry = bad.objects.find((o) => o.from === "O" && o.type === "guide");
  dry.type = "arrow";
  assert.throws(() => scanStage(bad), /实际流出.*不符/);
});

test("六段小数流量与时刻不超表达式预算，跨边界与切换点逐一独立复算", () => {
  const rates = Array.from({ length: 6 }, (_, i) => ({
    at: (i * 10) / 3,
    in: Math.sqrt(123 * i + 7),
    out: Math.sqrt(9 + i * 33),
  }));
  const data = { ...supply, capacity: 46, initial: 3, rates, until: 24 };
  const { at } = build(data);
  for (const segment of rates) {
    for (const t of [segment.at, segment.at + 1e-10, segment.at + 2]) {
      const actual = at(t).measurements;
      for (const [key, value] of Object.entries(balanceAt(data, t)))
        assert.ok(Math.abs((actual[key] ?? 0) - value) < 1e-8);
    }
  }
});
