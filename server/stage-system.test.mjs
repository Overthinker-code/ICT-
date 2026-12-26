import assert from "node:assert/strict";
import test from "node:test";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { relationFrames } from "./scene-relations.mjs";
import { reviewConstruction } from "./scene-review.mjs";
import { sceneAffinity, quantitativeView } from "./scene-affinity.mjs";

const sheet = {
  title: "平动与自转",
  controls: [{ key: "u", label: "支承速度", min: -7, max: 7, value: 1, unit: "m/s" }],
  system: {
    unknowns: ["vel", "spin"],
    rows: [
      { contactY: 0.25, speed: "u" },
      { contactY: -0.25, speed: -3 },
    ],
  },
  points: [
    { id: "O", x: 0, y: 0 },
    { id: "A", x: "vel", y: "spin" },
  ],
  objects: [
    { type: "point", at: "O", label: "轴心" },
    { type: "line", from: "O", to: "A" },
    { type: "point", at: "A", label: "节点" },
  ],
  readings: [
    { key: "V", label: "中心速度", expr: "vel", unit: "m/s" },
    { key: "W", label: "角速度", expr: "spin", unit: "rad/s" },
  ],
};

test("contact rows solve a signed pair under reversed motion and preserve residuals", () => {
  const { input } = stageLab(sheet);
  const m = stageCompiler(input);
  for (let i = -7; i <= 7; i += 0.25) {
    const { V, W } = m.frame({ u: i }).measurements;
    assert.equal(V - 0.25 * W, i);
    assert.equal(V + 0.25 * W, -3);
  }
  input.values.find((r) => r.key === "spin").expr = "2*(systemRhs0-systemRhs1)";
  assert.throws(() => stageCompiler(input).frame({ u: 2 }), /联立约束/);
});

test("scaled pivoting does not infer an extra condition in a rank-deficient system", () => {
  const withRows = (rows) => ({ ...sheet, system: { ...sheet.system, rows } });
  const row = (coefficients, rhs) => ({ coefficients, rhs });
  const { input } = stageLab(withRows([row([0, 0.002], "u"), row([1, 1], 5)]));
  const frame = stageCompiler(input).frame({ u: 2 });
  assert.equal(frame.measurements.W, 1000);
  assert.equal(frame.measurements.V, -995);
  for (const rows of [
    [row([0, 0], 0), row([1, 1], 1)],
    [row([1, 2], 1), row([2, 4], 3)],
    [row([1, 1], "u"), row([1, 1 + 1e-14], 1)],
    [row([1], "u"), row([0, 1], 4)],
    [row([0, 1], "vel"), row([1, 1], 3)],
    [{ contactY: 0, speed: "u", coefficients: [1, 0] }, row([0, 1], 1)],
  ])
    assert.throws(() => stageLab(withRows(rows)));
});

test("linked endpoints are measured at the actual query, not the starting pose", () => {
  const verified = composeStage(sheet).verified;
  const frames = relationFrames(verified, [
    { driver: "u", at: -5 },
    { driver: "u", at: -5 },
    { driver: "u", at: 3 },
  ]);
  assert.equal(frames.length, 2);
  assert.deepEqual(
    frames.map((r) => r.pairs[0].direction),
    ["左上", "下"],
  );
});

test("a semantic reviewer cannot outvote a physical counterexample", async () => {
  const verified = composeStage(sheet).verified;
  verified.stage.objects[1].type = "rod";
  let calls = 0;
  const verdict = await reviewConstruction({
    question: "两点用定长刚性杆连接。",
    verified,
    signal: new AbortController().signal,
    makeTurn: () => async () => {
      calls++;
      return { text: JSON.stringify({ status: "ok", shown: "一致", requested: "一致" }) };
    },
  });
  assert.equal(calls, 0);
  assert.equal(verdict.status, "conflict");
  assert.ok(verdict.constraintFailures > 0);
});
test("drawing intent survives intervening clauses and full-width units without forcing ordinary prose into a lab", () => {
  for (const q of [
    "画出阴影边界。灯高6米，石块高1米。让我拖动金属块。",
    "标出对照样品，起始温度12℃，终温80℃，我想自由拖动它。",
  ])
    assert.ok(sceneAffinity(q)?.interactive);
  for (const q of [
    "列个数据表，A=8 B=7。",
    "画家的作品会让人改变想法，他在2017、2019参展。",
    "不要画图，直接说2倍和3倍。",
  ])
    assert.equal(quantitativeView(q), false);
});

test("control symbols remain local across expressions, drags, unit strings and saved stops", () => {
  const src = {
    title: "实验 e",
    driver: "e",
    controls: [{ key: "e", label: "比例 e", min: 0, max: 1, value: 0.5 }],
    points: [{ id: "O", x: "e+1e-3", y: 0, drag: "e" }],
    objects: [{ type: "point", at: "O", label: "e" }],
    readings: [{ key: "d", expr: "O_x+e", unit: "m" }],
    stops: [{ title: "试验", set: { e: 0.1 } }],
  };
  const { input } = stageLab(src),
    m = stageCompiler(input);
  assert.notEqual(input.driver, "e");
  assert.equal(input.points[0].drag, input.driver);
  assert.equal(input.controls[0].label, "比例 e");
  assert.equal(input.stops[0].set[input.driver], 0.1);
  assert.ok(Math.abs(m.frame(m.defaults).measurements.d - 1.001) < 1e-10);
  assert.equal(src.points[0].x, "e+1e-3");
});
