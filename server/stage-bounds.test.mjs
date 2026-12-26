import test from "node:test";
import assert from "node:assert/strict";
import { locateEvents, checkEvents } from "./stage-events.mjs";
import { stageOpening } from "./stage-evidence.mjs";

const driver = { key: "n", label: "档位", min: 2, max: 10, step: 2, discrete: true, unit: "" };
const series = [3, 7, 4, 8, 2];
const model = {
  driver,
  controls: [driver],
  defaults: { n: 2 },
  frame: ({ n }) => ({ measurements: { p: series[n / 2 - 1] } }),
};
const input = (op, target) => ({
  controls: [driver],
  driver: "n",
  readings: [{ key: "p", label: "压强", unit: "Pa" }],
  events: [{ key: "p", op, target }],
});

test("非单调离散阈值逐档重放，严格与非严格比较、首档和跳过等号互不混淆", () => {
  for (const [op, target, want] of [
    ["above", 7, 8],
    ["atLeast", 7, 4],
    ["atMost", 3, 2],
    ["below", 3, 10],
    ["atLeast", 6, 4],
    ["first", 4, 6],
  ]) {
    const q = input(op, target);
    q.stops = locateEvents(q, model);
    assert.equal(q.stops[0].set.n, want);
    assert.equal(q.stops[0].event.target, target);
    assert.ok(checkEvents(q, model).length);
    if (op !== "first") assert.match(stageOpening(q, {}), /首次/);
  }
  assert.throws(() => locateEvents(input("first", 6), model), /精确相等/);
  assert.throws(() => locateEvents(input("above", 8), model), /没有符合/);
  assert.throws(
    () => locateEvents(input("below", 3), { ...model, driver: { ...driver, discrete: false } }),
    /离散参数/,
  );
});

test("回放拒绝伪造的首档、档外坐标和边界调包", () => {
  const q = input("atLeast", 6);
  q.stops = locateEvents(q, model);
  q.stops[0].set.n = 8;
  q.stops[0].event.value = 8;
  assert.throws(() => checkEvents(q, model), /首次档位/);
  q.stops[0].set.n = 3;
  assert.throws(() => checkEvents(q, model), /离散档位/);
  q.stops[0].set.n = 6;
  q.stops[0].event.value = 4;
  assert.throws(() => checkEvents(q, model), /未达到/);
});
