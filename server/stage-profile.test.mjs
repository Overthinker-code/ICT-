import test from "node:test";
import assert from "node:assert/strict";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { pitchCurve } from "../labs/stage-profile.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";

function program(kind, knots, at) {
  return stageLab({ title: "分段过程", unit: kind === "lift" ? "mm" : "m", profile: { kind, knots, at } });
}

test("力位移和速度时间的负面积按方向扣除，读数与实体位置分别核验", () => {
  for (const kind of ["force", "velocity"]) {
    const lab = program(
      kind,
      [
        [2, -4],
        [4, 4],
        [6, 4],
        [8, 0],
      ],
      [3, 4, 6, 8],
    );
    const model = stageCompiler(lab.input);
    for (const [progress, value, amount] of [
      [2, -4, 0],
      [3, 0, -2],
      [4, 4, 0],
      [5, 4, 4],
      [6, 4, 8],
      [7, 2, 11],
      [8, 0, 12],
    ]) {
      const shot = model.frame({ progress });
      assert.equal(shot.measurements.level, value);
      assert.equal(shot.measurements.accum, amount);
      assert.equal(shot.points.P.x, kind === "force" ? progress : amount);
      assert.ok(checkStageFrame(lab.input, { progress }, shot.measurements).checked);
    }
    const bad = structuredClone(lab.input);
    bad.values.at(-1).expr = "level";
    assert.throws(() => scanStage(bad), /累计/);
  }
});

test("凸轮闭合且径向节曲线在所有给定折点都与点从动件相接", () => {
  const knots = [
    [0, 2],
    [30, 8],
    [43.3, 5],
    [90, 12],
    [180, 12],
    [270, 2],
    [360, 2],
  ];
  const lab = program("lift", knots, [45, 135, 300]);
  const model = stageCompiler(lab.input);
  for (const [progress, lift] of knots) {
    const {
      points: { C },
      measurements,
    } = model.frame({ progress });
    assert.ok(Math.abs(measurements.level - lift) < 1e-8);
    assert.ok(pitchCurve(lab.input.profile, progress).some((p) => Math.hypot(p.x - C.x, p.y - C.y) < 1e-8));
  }
});

test("分段追问保留时刻，改动后从原始折点重新积分", () => {
  const prior = {
    ...program(
      "force",
      [
        [0, 2],
        [4, 6],
        [8, 6],
      ],
      [2, 4, 8],
    ),
    version: "v1",
    state: { progress: 6 },
  };
  const next = reviseStage(prior, {
    version: "v1",
    profile: {
      knots: [
        [0, 2],
        [4, 6],
        [8, -2],
      ],
    },
  });
  assert.ok(next.html, next.summary);
  assert.equal(next.verified.evidence.initial.read.level, 2);
  assert.equal(next.verified.evidence.initial.read.accum, 24);
  assert.equal(prior.input.profile.source.knots[2][1], 6);
  for (const [kind, knots] of [
    [
      "lift",
      [
        [0, 0],
        [90, 12],
        [360, 1],
      ],
    ],
    [
      "force",
      [
        [1, 1],
        [1, 2],
      ],
    ],
    [
      "velocity",
      [
        [0, 0],
        [1, Infinity],
      ],
    ],
  ]) {
    assert.ok(composeStage({ profile: { kind, knots } }).error);
  }
});
