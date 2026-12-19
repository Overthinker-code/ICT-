import assert from "node:assert/strict";
import test from "node:test";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { sliceGraph, levelDrag, graphPosition } from "../labs/stage-levels.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { checkStageFrame } from "./stage-audit.mjs";

const paths = [
  {
    vertices: [
      [-4, -2],
      [0, 2],
    ],
    include: [true, false],
  },
  {
    vertices: [
      [0, 1],
      [2, -1],
      [5, 2],
    ],
    include: [false, false],
  },
];
const title = "折线与孤立值";
const levels = { paths, isolated: [[0, -3]], height: 1, probe: 0, target: 3 };

test("分段折线按全体临界值划分区间，空心端点并不排除其他线段的交点", () => {
  const s = composeStage({ title, levels });
  assert.equal(s.verified.verification.checked, true);
  const { initial, levels: events } = s.verified.evidence;
  assert.deepEqual(initial.hits, [-1, 4]);
  assert.equal(initial.probe, -3);
  assert.deepEqual(
    events.filter((e) => e.count === 3),
    [{ range: "(−1, 1)", count: 3 }],
  );
  assert.deepEqual(
    events.map((e) => e.count),
    [0, 1, 0, 1, 1, 2, 3, 2, 2, 0, 0],
  );
  assert.equal(s.verified.values.fvalue.value, -3);
  assert.equal(s.verified.stage.levels.target, 3);
});

test("同一折点只计一次，开区间上水平段有无穷多解，单点值独立于两条邻边", () => {
  const { input } = stageLab({
    title,
    levels: {
      paths: [
        {
          vertices: [
            [-1, 4],
            [1, 4],
          ],
          include: [false, false],
        },
        {
          vertices: [
            [1, 2],
            [2, 5],
            [3, 2],
          ],
          include: [false, true],
        },
        {
          vertices: [
            [3, 2],
            [4, 1],
          ],
        },
      ],
      isolated: [[1, 5]],
      height: 5,
      probe: 1,
    },
  });
  const p = input.levels;
  assert.equal(sliceGraph(p, 4, 0).count, -1);
  assert.equal(sliceGraph(p, 4, 0).probe, 4);
  assert.deepEqual(sliceGraph(p, 2, 1).hits, [3]);
  assert.deepEqual(sliceGraph(p, 5, 1).hits, [1, 2]);
  assert.equal(sliceGraph(p, 5, -1).probe, null);
  assert.equal(sliceGraph(p, 5, 1).probe, 5);
  assert.equal(sliceGraph(p, 4.00000001, 1).count, 2);
  assert.equal(levelDrag(p, "Slice", graphPosition(p, 1, 4.006), 60), 4);
  assert.equal(levelDrag(p, "ReadX", graphPosition(p, 3.01, 2.5), 60), 3);
});

test("没有定义的探针不得向讲解或复测提交零值，审计可拦截改写交点数", () => {
  const { input, defaults } = stageLab({ title, levels: { ...levels, isolated: [] } });
  const raw = stageCompiler(input).frame(defaults);
  const visible = stageReadings(input, raw.measurements);
  assert.equal(visible.defined, 0);
  assert.equal(visible.fvalue, undefined);
  assert.equal(checkStageFrame(input, defaults, visible).checked, true);
  assert.throws(() => checkStageFrame(input, defaults, { ...visible, fvalue: 0 }), /探针/);
  assert.throws(() => checkStageFrame(input, defaults, { ...visible, count: 0 }), /交点数/);
});

test("局部修改保留另一把探针，仅替换依据已改变的条件", () => {
  const old = { ...stageLab({ title, levels }), state: { height: -2, abscissa: 2 }, version: "v" };
  const edit = reviseStage(old, { version: "v", levels: { height: 0 } });
  assert.equal(edit.verified.evidence.initial.read.level, 0);
  assert.equal(edit.verified.evidence.initial.probe, -1);
  const bad = reviseStage(old, { version: "v", levels: { isolated: [[2, 3]] } });
  assert.equal(bad.repairCanvas, true);
  assert.equal(old.input.levels.source.height, 1);
});

test("拒绝竖边、重叠区间、同一横坐标多个值、隐含输入与非法端点标记", () => {
  for (const invalid of [
    {
      paths: [
        {
          vertices: [
            [0, 2],
            [0, 3],
          ],
        },
      ],
    },
    {
      paths: [
        ...paths,
        {
          vertices: [
            [1, 5],
            [9, 5],
          ],
        },
      ],
    },
    {
      paths,
      isolated: [
        [0, 0],
        [0, -1],
      ],
    },
    { paths, isolated: [[-2, 3]] },
    { paths, height: "1" },
    { paths: [{ ...paths[0], include: [1, 0] }] },
    { paths, answer: 42 },
  ])
    assert.equal(composeStage({ title, levels: invalid }).error, true);
});

test("位置与高度可平移、反转、缩放，连同比例和端点规则重新校验", () => {
  for (const a of [-3, -0.7, 0.5, 2, 15])
    for (const b of [-6, 0, 3.5]) {
      const lift = (y) => a * y + b;
      const move = (x) => x * 0.5 - 12;
      const point = ([x, y]) => [move(x), lift(y)];
      const { input } = stageLab({
        title,
        levels: {
          paths: paths.map((p) => ({ ...p, vertices: p.vertices.map(point) })),
          isolated: levels.isolated.map(point),
          height: lift(1),
          probe: move(0),
        },
      });
      const p = input.levels;
      for (const [k, count] of [
        [-4, 0],
        [-3, 1],
        [-2, 1],
        [-1, 2],
        [0, 3],
        [1, 2],
        [1.5, 2],
        [2, 0],
      ]) {
        assert.equal(sliceGraph(p, lift(k), move(1)).count, count);
      }
    }
});
