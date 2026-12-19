import test from "node:test";
import assert from "node:assert/strict";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { compileAccumulation, verifyAccumulation } from "./stage-accumulation.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
const title = "移动一个固定宽度的区间";
const sample = {
  vertices: [
    [0, 0],
    [3, 3],
    [6, 0],
  ],
  width: 2,
  mode: "absolute",
};
const plot = (accumulation) => stageLab({ title, accumulation });
test("窗口端点落在同一直线和跨越峰顶时，面积及变化率连续，左右端点不丢失", () => {
  const a = composeStage({ title, accumulation: sample });
  const { minimum, maximum, events } = a.verified.evidence.accumulation;
  assert.deepEqual(events, [0, 1, 3, 4]);
  assert.deepEqual(minimum, {
    value: 2,
    intervals: [
      [0, 0],
      [4, 4],
    ],
  });
  assert.deepEqual(maximum, { value: 5, intervals: [[2, 2]] });
  const m = stageCompiler(plot(sample).input);
  for (let i = 0; i <= 80; i++) {
    const start = i / 20,
      r = m.frame({ start }).measurements;
    const d = Math.abs(start - 2);
    assert.ok(Math.abs(r.integral - (d >= 1 ? 6 - 2 * d : 5 - d * d)) < 1e-10);
    assert.ok(Math.abs(r.rate - Math.min(2, Math.max(-2, 4 - 2 * start))) < 1e-10);
    assert.ok(checkStageFrame(m.input, { start }, r).checked);
  }
});
test("离开零轴的面积、符号积分、所有最优区间与平坦区段分别表示", () => {
  const data = {
    vertices: [
      [-3, -3],
      [3, 3],
    ],
    width: 2,
  };
  const run = (mode) => plot({ ...data, mode }).input.accumulation;
  assert.deepEqual(run("signed").minimum, { value: -4, intervals: [[-3, -3]] });
  assert.deepEqual(run("absolute").minimum, { value: 1, intervals: [[-1, -1]] });
  assert.deepEqual(run("absolute").maximum, {
    value: 4,
    intervals: [
      [-3, -3],
      [1, 1],
    ],
  });
  const constant = plot({
    ...sample,
    vertices: [
      [0, 1],
      [4, 1],
      [5, 0],
      [6, 1],
      [9, 1],
    ],
  }).input.accumulation;
  assert.deepEqual(constant.maximum, {
    value: 2,
    intervals: [
      [0, 2],
      [6, 7],
    ],
  });
  assert.deepEqual(constant.minimum, { value: 1, intervals: [[4, 4]] });
  const floor = plot({
    ...data,
    mode: "signed",
    vertices: [
      [-5, 0],
      [2, 0],
    ],
  });
  assert.deepEqual(floor.input.accumulation.minimum.intervals, [[-5, 0]]);
});
test("按原始折线直接积分核验带符号梯形和过零三角形，随机切点不超出候选极值范围", () => {
  let seed = 81373;
  const draw = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 140; i++) {
    const vertices = Array.from({ length: 9 }, (_, j) => [j * 0.5 - 4, Math.round((draw() - 0.5) * 100) / 8]);
    const input = compileAccumulation({
      vertices,
      width: draw() * 3 + 0.01,
      mode: i % 2 ? "absolute" : "signed",
    });
    const m = stageCompiler(input),
      p = input.accumulation;
    for (const start of [
      ...p.events,
      ...p.maximum.intervals.flat(),
      ...p.minimum.intervals.flat(),
      ...Array.from({ length: 65 }, (_, j) => (j === 64 ? p.high : p.low + ((p.high - p.low) * j) / 64)),
    ])
      verifyAccumulation(p, m.frame({ start }));
  }
});
test("只改宽度会保留当前值或拉回最近边界。拒收越界、离散断点、伪造极值和伪造读数", () => {
  const original = { ...plot(sample), state: { start: 3.1 }, version: "q" };
  const change = (width) =>
    reviseStage(original, { version: "q", accumulation: { width } }).verified.evidence.initial.read;
  assert.ok(Math.abs(change(2.9).right) < 1e-9);
  assert.equal(change(4).right, 0);
  for (const edit of [
    { width: 0 },
    {
      vertices: [
        [1, 0],
        [1, 2],
        [4, 1],
      ],
    },
    { range: [-0.1, 3] },
    { start: 4.1 },
    { width: 6 },
    { maximum: 10 },
    { mode: "unknown" },
    { mode: undefined },
  ]) {
    assert.throws(() => plot({ ...sample, ...edit }));
  }
  const m = stageCompiler(original.input),
    frame = m.frame();
  frame.measurements.integral++;
  assert.throws(() => verifyAccumulation(original.input.accumulation, frame));
  const q = "折线顶点 (-1,2),(2,-1),(5,0)，平移一个宽度 1 的窗口，定积分如何变化？";
  assert.equal(sceneAffinity(q)?.protocol, "accumulation");
  for (const extra of ["中间改为抛物线", "其实有一个跳跃", "仅用文字，不用画图"]) {
    assert.notEqual(sceneAffinity(q + extra)?.protocol, "accumulation");
  }
});

test("跨折点时两端均以左界为自变量，重新代入最优位置与区间两侧作核对", () => {
  const artifact = composeStage({ title, accumulation: sample });
  const { maximum, derivative, peak } = artifact.verified.evidence.accumulation;
  assert.deepEqual(
    derivative.map((r) => r.rightMinusLeft),
    ["2", "−2u + 4", "−2"],
  );
  assert.equal(derivative[1].right, "−u + 4");
  assert.equal(peak.areaNow, 5);
  assert.equal(peak.marginal, 0);
  assert.deepEqual(maximum.intervals, [[2, 2]]);
  assert.match(artifact.summary, /最大为 5/);
});
test("逐段导数积分与直接裁剪面积在非对称斜率、过零、平台端点一致", () => {
  const vertices = [
    [-2, 3],
    [-1, 3],
    [1, -1],
    [2, 1],
    [4, 3],
  ];
  for (const mode of ["absolute", "signed"]) {
    const built = compileAccumulation({ vertices, width: 1.5, mode });
    const m = stageCompiler(built);
    for (const {
      from,
      to,
      derivative: [s, b],
    } of built.accumulation.pieces) {
      for (const fraction of [0.1, 0.5, 0.9]) {
        const start = from + (to - from) * fraction;
        const r = m.frame({ start }).measurements;
        assert.ok(Math.abs(s * start + b - r.rate) < 1e-10);
      }
    }
  }
});
