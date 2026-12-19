import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";

function transit(duration = 2.5, end = "11/3") {
  return {
    controls: [{ key: "time", unit: "s", label: "时间", min: 0, max: duration, step: 0.01, value: 0 }],
    values: [
      { key: "left", expr: "sqrt(4)" },
      { key: "right", expr: end },
      { key: "x", expr: "3*min(left,time)" },
      { key: "y", expr: "clamp(time,0,right)" },
    ],
    readings: [
      { key: "left", label: "甲停止时刻", expr: "left", unit: "秒" },
      { key: "right", label: "乙停止时刻", expr: "right", unit: "s" },
      { key: "y", label: "乙进度", expr: "y", unit: "m" },
    ],
    points: [
      { id: "A", x: "x", y: 0 },
      { id: "B", x: "y", y: 1 },
    ],
    objects: [
      { type: "ball", at: "A", label: "甲" },
      { type: "ball", at: "B", label: "乙" },
    ],
  };
}
test("time limits come from both evaluated bounds, even off-grid, and never mutate the authored scene", () => {
  const raw = transit();
  const { input } = stageLab(raw);
  assert.equal(raw.controls[0].max, 2.5);
  assert.equal(input.controls[0].max, 11 / 3);
  assert.deepEqual(
    input.stops.map((s) => s.set.time),
    [0, 2, 11 / 3],
  );
  const m = stageCompiler(input);
  for (const { set } of input.stops) {
    const { A, B } = m.frame(set).points;
    assert.equal(A.x, 3 * Math.min(set.time, 2));
    assert.equal(B.x, Math.min(set.time, 11 / 3));
  }
});
test("do not infer time limits from user windows, authored timelines, non-clock bounds or variable endpoints", () => {
  for (const [raw, q] of [
    [transit(), "只看前 2.5 秒"],
    [transit(2.5, "3+sin(time)"), ""],
    [transit(2.5, 999), ""],
    [{ ...transit(), stops: [{ title: "比较", set: { time: 1 } }] }, ""],
  ]) {
    assert.equal(stageLab(raw, undefined, q).input.controls[0].max, 2.5);
  }
  const raw = transit();
  raw.readings[1].unit = "m";
  assert.equal(stageLab(raw).input.controls[0].max, 2.5);
});
test("the horizontal epoch is not a vertical unit, but correct measured units are preserved", () => {
  for (const [yLabel, unit, expected] of [
    ["损失", "轮", undefined],
    ["正确率", "%", "%"],
    ["耗时", "ms", "ms"],
    ["延迟", "轮", "轮"],
  ]) {
    const trends = {
      series: [
        { label: "甲", values: [3, 2] },
        { label: "乙", values: [2, 1] },
      ],
      unit,
      xLabel: "轮次",
      yLabel,
    };
    const { input } = stageLab({ trends });
    assert.equal(input.trends.source.unit, expected);
    assert.equal(trends.unit, unit);
  }
});
