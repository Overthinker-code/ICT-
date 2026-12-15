import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { conceptLab, conceptLesson, buildConceptArtifact } from "./concept-lab.mjs";
import { curveAreaLesson } from "./curve-area.mjs";
import { curveAreaReadings } from "../labs/curve-area.mjs";
import { deriveObservation } from "./scene-observation.mjs";

const original = "在同一个坐标系画 y=x² 和 y=2x，并把围成的部分涂色，求面积。";
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10 * Math.max(1, Math.abs(b)), a + " ≠ " + b);
test("上下曲线顺序由解析式决定，正文、画布、读数共用交点和定积分", () => {
  for (const q of [
    original,
    "求 y=2x 与 y=x^2 围成的面积，画出阴影。",
    "给 f(x)=x² 和 g(x)=2*x 之间的区域涂色并求面积",
  ]) {
    const lab = conceptLab(q);
    assert.equal(lab?.kind, "curveArea", q);
    assert.deepEqual(lab.input.upper, [0, 2, 0]);
    assert.deepEqual(lab.input.lower, [1, 0, 0]);
    assert.match(lab.opening, /\\frac\{4\}\{3\}/);
    const artifact = buildConceptArtifact(lab);
    assert.equal(artifact.scene.type, "curveArea");
    assert.ok(artifact.quantities.probePercent?.label);
    assert.deepEqual(
      conceptLesson(lab, "area").steps.map((x) => x.actions[0].key),
      ["intersections", "height", "area"],
    );
    const obs = deriveObservation(lab, { sweep: 50, probePercent: 25 });
    near(obs.area, 4 / 3);
    near(obs.painted, 2 / 3);
    near(obs.probeX, 0.5);
    near(obs.gap, 0.75);
  }
});
test("分数、负根、两个抛物线、无理交点都能按当前进度累积，端点间距为零", () => {
  for (const [polys, area] of [
    ["y=x²与y=2", (8 * Math.SQRT2) / 3],
    ["y=4-x²与y=x²-4", 64 / 3],
    ["y=x²/2与y=2", 16 / 3],
    ["y=(x+3)^2 与 y=1", 4 / 3],
  ]) {
    const lab = curveAreaLesson(polys + "围成的面积");
    assert.ok(lab, polys);
    let previous = -1;
    for (let i = 0; i <= 100; i++) {
      const obs = curveAreaReadings({ sweep: i, probePercent: i }, lab.input);
      near(obs.area, area);
      if (i === 0 || i === 100) near(obs.gap, 0);
      assert.ok(obs.painted > previous);
      previous = obs.painted;
    }
    near(previous, area);
    for (const [, math] of [lab.opening, ...lab.steps.map((r) => r[2])].join("").matchAll(/\$([^$]+)\$/g))
      katex.renderToString(math, { throwOnError: true });
  }
});
test("不可围合、第三条边界、指定区间、非多项式与超界输入交还给其他路径", () => {
  for (const curves of [
    "y=x² 和 y=0",
    "y=x² 和 y=-1",
    "y=x 和 y=2x",
    "y=x³ 和 y=x",
    "y=x² 和 y=sin(x)",
    "y=x² 和 y=2x+1/x",
    "y=x² 与 y=2x 和 x轴",
    "y=x² 和 y=2x 在 [0,1]",
    "y=x² 和 y=2x 还有 y=1",
    "y=x² 和 y=20001x",
    "y=x² 和 y=2x 绕轴旋转",
    "y=1e-5x² 和 y=x",
    "y=x² 和 y=2x+a",
  ]) {
    assert.equal(curveAreaLesson("画出" + curves + "围成的面积"), undefined, curves);
  }
});
