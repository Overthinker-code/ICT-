import test from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { checkNarration } from "./narration-check.mjs";

function graph(expr, extra = {}) {
  const r = composeStage(
    {
      title: "测量变化",
      unit: "m",
      driver: "t",
      controls: [{ key: "t", label: "时间", unit: "s", min: 1, max: 5, value: 2 }],
      points: [
        { id: "A", x: 0, y: 0 },
        { id: "B", x: "t", y: "t" },
      ],
      objects: [
        { type: "line", from: "A", to: "B" },
        { type: "ball", at: "B", r: 0.1 },
      ],
      readings: [{ key: "h", label: "液面高度", unit: "m", expr }],
      ...extra,
    },
    undefined,
    "观测变化趋势",
  );
  assert.ok(r.verified, r.summary);
  return r.verified;
}
test("interior reversal refutes a global monotonicity claim despite larger final value", () => {
  const v = graph("9-(t-3.5)^2");
  assert.equal(v.evidence.variation.readings[0].trend, "reversal");
  const x = checkNarration("液面高度单调增加。", v);
  assert.equal(x.conflicts[0].source, "趋势复算");
  assert.ok(x.conflicts[0].set.samples.some(([t]) => t === 3.5));
  for (const statement of [
    "液面高度单调增加吗？",
    "若在一段时间内液面高度单调上升。",
    "液面高度不会单调递增。",
    "前2秒液面高度单调上升。",
    "速度单调递增。",
    "液面高度先升后降。",
  ])
    assert.equal(checkNarration(statement, v).checked, 0, statement);
});
test("check finite increments separately from direction, reject ambiguous or limited references", () => {
  for (const [expr, valid, wrong] of [
    ["t*t", "先慢后快", "先快后慢"],
    ["sqrt(t)", "先快后慢", "先慢后快"],
  ]) {
    const v = graph(expr);
    const statement = (p) => "液面高度" + p + "地持续增大。";
    assert.equal(checkNarration(statement(valid), v).checked, 1);
    assert.equal(checkNarration(statement(valid), v).conflicts.length, 0);
    assert.equal(checkNarration(statement(wrong), v).conflicts.length, 1);
    const uncertain = { ...v, evidence: { ...v.evidence, unchecked: "缺少边界" } };
    assert.equal(checkNarration(statement(wrong), uncertain).checked, 0);
  }
  const v = graph("t*t", {
    readings: [
      { key: "h", label: "液面高度", unit: "m", expr: "t*t" },
      { key: "k", label: "刻度高度", unit: "m", expr: "sqrt(t)" },
    ],
  });
  assert.equal(checkNarration("高度先快后慢地持续增大。", v).checked, 0);
});
