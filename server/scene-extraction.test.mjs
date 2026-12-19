import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneAffinity, focusedDefinitions, stagePrompt } from "./scene-affinity.mjs";
import { resolveSteps } from "./trace-steps.mjs";
import { composeStage } from "./stage-tool.mjs";

test("长方体的动截面工具只让模型提供棱长和法向方程，不要求模型臆造交点", () => {
  const focus = sceneAffinity("长方体长3宽2高4，截平面 2x−y+0.5z=4 的截面是什么？");
  assert.equal(focus?.protocol, "solid_section");
  const tool = { name: "math_build", server: "math" };
  const definitions = [
    { function: { name: "native", parameters: { type: "object" } } },
    { function: { name: "generic" } },
  ];
  const menu = focusedDefinitions(focus, definitions, new Map([["native", tool]]));
  assert.equal(menu.length, 1);
  assert.equal(menu[0].function.name, "native");
  assert.deepEqual(menu[0].function.parameters.properties.parameters.required, [
    "width",
    "depth",
    "height",
    "nx",
    "ny",
    "nz",
    "offset",
  ]);
  assert.match(stagePrompt(focus), /offset/);
  assert.equal(focusedDefinitions(focus, definitions, new Map()), definitions);
  assert.equal(definitions.length, 2);
  for (const q of [
    "边长 3 的正方体的体积",
    "圆柱的截面 x+y=3",
    "正方体和曲面 x^2+y+z=4 的截面",
    "正方体截面 x+y=3 绕轴旋转后",
  ]) {
    assert.notEqual(sceneAffinity(q)?.method, "math_build");
  }
});
test("时间片轮转对齐明确列序，不把无阻塞当成有阻塞，也不会悄悄改写不一致的输入", () => {
  const q = "单核轮转，时间片为 4ms，任务按到达时间、运行时长写为 J(1,8)、K(3,1)、R(5,3)。无阻塞和切换耗时。";
  const ask = {
    kind: "roundrobin",
    jobs: [
      ["J", 1, 8],
      ["K", 3, 1],
      ["R", 5, 3],
    ],
    quantum: 4,
  };
  const jobs = [
    ["J", 8, 1],
    ["K", 1, 3],
    ["R", 3, 5],
  ];
  assert.equal(sceneAffinity(q)?.kind, "roundrobin");
  assert.deepEqual(resolveSteps(ask, q).jobs, jobs);
  assert.deepEqual(resolveSteps({ ...ask, jobs }, q).jobs, jobs);
  assert.deepEqual(resolveSteps(ask, q.replace("到达时间、运行时长", "运行时长、到达时间")).jobs, ask.jobs);
  for (const more of ["但K会发生阻塞。", "若切换时间为0.05ms呢？", "如果改成双核？"]) {
    assert.notEqual(sceneAffinity(q + more)?.kind, "roundrobin");
    assert.throws(() => resolveSteps(ask, q + more), /只支持单核/);
  }
  assert.throws(() => resolveSteps(ask, q.replace("5,3", "5,4")), /逐项核对/);
});
test("滑动积分的讲解对照保留同值异斜率、过零和原端点高度", () => {
  const sample = (vertices, width, mode) =>
    composeStage({ title: "滑动比较", accumulation: { vertices, width, mode } }).verified.evidence
      .accumulation.comparison;
  const plateau = sample(
    [
      [-2, 0],
      [0, 4],
      [2, 4],
      [4, 0],
    ],
    3,
    "absolute",
  );
  assert.deepEqual(
    plateau.samples.find((r) => r[0] === "−1"),
    ["−1", "2", "2", "4", "2", "11", "11"],
  );
  assert.deepEqual(
    plateau.samples.find((r) => r[0] === "0"),
    ["0", "3", "4", "2", "−2", "11", "11"],
  );
  assert.deepEqual(
    sample(
      [
        [-1, -2],
        [1, 2],
        [4, -2],
      ],
      2,
      "signed",
    ).zeroNodes,
    ["0", "5/2"],
  );
});
