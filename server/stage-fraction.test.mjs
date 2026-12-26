import test from "node:test";
import assert from "node:assert/strict";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { inspectAreas, measuredRegions } from "./stage-witness.mjs";

const whole = { type: "rect", shape: "whole", x: 0, y: 0, w: 4, h: 3 };
const part = {
  type: "area",
  shape: "part",
  vertices: [
    [0, 0],
    ["u", 0],
    ["u", 3],
    [0, 3],
  ],
};
const share = { key: "share", label: "局部占比", region: "part", fractionOf: "whole" };
const args = {
  title: "区域占比",
  unit: "cm",
  controls: [{ key: "u", min: 0, max: 4, value: 2 }],
  objects: [whole, part],
  readings: [share, { ...share, key: "pct", label: "占比百分数", unit: "%" }],
};

test("直接测量可见图形，正反向轮廓均支持零面积和完全覆盖", () => {
  for (const base of [
    whole,
    {
      type: "area",
      shape: "whole",
      vertices: [
        [0, 0],
        [0, 3],
        [4, 3],
        [4, 0],
      ],
    },
  ]) {
    const { input } = stageLab({ ...args, objects: [base, part] });
    const model = stageCompiler(input);
    for (const u of [0, 1.125, 2, 4]) {
      const f = model.frame({ u });
      assert.equal(f.measurements.share, u / 4);
      assert.equal(f.measurements.pct, u * 25);
      assert.ok(checkStageFrame(input, { u }, f.measurements).checked);
      assert.throws(() => inspectAreas(measuredRegions(input), f.points, { ...f.vars, pct: 80 }), /面积之比/);
    }
  }
});

test("拒绝错误量纲、手写公式、错误区域以及越界和自交", () => {
  for (const patch of [
    { unit: "cm²" },
    { expr: "u/4" },
    { fractionOf: "part" },
    { fractionOf: "ghost" },
    { region: undefined },
  ])
    assert.throws(() => stageLab({ ...args, readings: [{ ...share, ...patch }] }));
  for (const objects of [
    [{ ...whole, show: "1" }, part],
    [{ ...whole, w: "u" }, part],
    [
      {
        type: "area",
        shape: "whole",
        vertices: [
          [0, 0],
          [4, 0],
          [3, 1],
          [4, 3],
          [0, 3],
        ],
      },
      part,
    ],
    [
      whole,
      {
        ...part,
        vertices: [
          [0, 0],
          ["u+1", 0],
          [0, 1],
        ],
      },
    ],
    [
      whole,
      {
        ...part,
        vertices: [
          [0, 0],
          ["u", 3],
          ["u", 0],
          [0, 3],
        ],
      },
    ],
  ])
    assert.throws(() => stageLab({ ...args, objects }));
});

test("切换为单个区域面积时去掉占比绑定并保留拖动值", () => {
  const artifact = composeStage(args);
  assert.ok(artifact.html, artifact.summary);
  const prior = { ...readConceptScene(artifact.html), version: artifact.scene.version, state: { u: 3 } };
  const edited = reviseStage(
    prior,
    { version: prior.version, readings: [{ key: "pct", region: "part", unit: "cm²" }] },
    "显示实际面积",
  );
  assert.equal(edited.verified.values.pct.value, 9);
});

test("整体和部分同时运动，允许凹形部分及大坐标平移", () => {
  const x = 10000,
    y = 5300;
  const moving = { ...whole, x, y, w: "4+u" };
  const filled = {
    ...part,
    vertices: [
      [x, y],
      ["10004+u", y],
      ["10004+u", y + 3],
      [x + 2, y + 1],
      [x, y + 3],
    ],
  };
  const { input } = stageLab({ ...args, objects: [moving, filled] });
  const model = stageCompiler(input);
  for (const u of [0, 1.75, 3.125, 4]) {
    const f = model.frame({ u });
    assert.ok(Math.abs(f.measurements.share - 2 / 3) < 1e-10);
    inspectAreas(measuredRegions(input), f.points, f.vars);
  }
});

test("重放拒绝把占比读数绑定到不相干的顶点或隐藏分母", () => {
  const { input } = stageLab(args);
  const fake = structuredClone(input);
  fake.readings[0].area = fake.objects[0].points;
  assert.throws(() => stageCompiler(fake), /面积占比/);
  assert.throws(() => measuredRegions(fake), /面积占比/);
  const hidden = structuredClone(input);
  hidden.objects[0].show = "0";
  assert.throws(() => measuredRegions(hidden), /面积占比/);
  assert.throws(() => stageCompiler(hidden), /可见/);
});
