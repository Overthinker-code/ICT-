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

test("峰值分段保留速度折点和两侧负面积，交给讲解的分段与复算一致", () => {
  const a = composeStage({
    title,
    accumulation: {
      signal: "velocity",
      mode: "signed",
      vertices: [
        [0, -2],
        [2, 0],
        [3, 2],
        [5, -2],
      ],
      width: 3,
    },
  });
  const { decomposition: q } = a.verified.evidence.accumulation;
  assert.deepEqual(q.strips, [
    ["4/3", "2", "−2/3", "0", "−2/9"],
    ["2", "3", "0", "2", "1"],
    ["3", "4", "2", "0", "1"],
    ["4", "13/3", "0", "−2/3", "−1/9"],
  ]);
  assert.deepEqual([q.signed, q.absolute, q.difference], ["5/3", "7/3", "2/3"]);
  assert.match(a.summary, /u = 4\/3/);
  assert.match(a.summary, /路程 7\/3/);
});

test("任意窗口的分段总和等于原折线复算，正负互换时两者之差等于负面积两倍", async () => {
  const { verifiedWindow } = await import("./stage-accumulation.mjs");
  const { windowProof, partLabel } = await import("../labs/stage-accumulation-model.mjs");
  assert.notEqual(partLabel(1 / 3 + 1e-8), "1/3");
  assert.notEqual(partLabel(1e-13), "0");
  for (let k = 1; k <= 31; k++) {
    const vertices = Array.from({ length: 9 }, (_, i) => [(i - 3) / 2, Math.sin(i * k + 1) * 3]);
    for (const mode of ["signed", "absolute"]) {
      const { accumulation: p } = compileAccumulation({ vertices, mode, width: 1 + k / 20 });
      for (let i = 0; i <= 36; i++) {
        const u = p.low + ((p.high - p.low) * i) / 36;
        const z = windowProof(p, u);
        assert.ok(z.cuts.length > 0);
        assert.equal(z.cuts[0].from, u);
        assert.equal(z.cuts.at(-1).to, u + p.width);
        for (const [j, s] of z.cuts.entries()) {
          assert.ok(s.to > s.from && s.left * s.right >= -1e-12);
          if (j > 0) assert.equal(z.cuts[j - 1].to, s.from);
        }
        assert.ok(Math.abs(z.magnitude - z.oriented - 2 * z.negative) < 1e-12);
        assert.equal(verifiedWindow(p, u).strips.length, z.cuts.length);
      }
    }
  }
});

test("端点读数吻合但漏掉内部转折时拒绝展示错误分段", async () => {
  const { verifiedWindow } = await import("./stage-accumulation.mjs");
  const { accumulation: p } = compileAccumulation({
    vertices: [
      [0, -2],
      [1, 3],
      [2, -2],
      [3, 2],
    ],
    width: 2,
    mode: "signed",
  });
  assert.throws(
    () =>
      verifiedWindow(
        {
          ...p,
          nodes: [
            [0, -2],
            [2, -2],
            [3, 2],
          ],
        },
        0,
      ),
    /累计读数/,
  );
});
