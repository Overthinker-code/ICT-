import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab, buildConceptArtifact, conceptLesson, readConceptScene } from "./concept-lab.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { triangleReadings, trianglePoints } from "../labs/triangle-pair.mjs";
import { fourierReadings, partialSum } from "../labs/fourier-square.mjs";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " ≠ " + b);
const school = "我小学五年级，想用画图弄懂三角形面积为什么要除以2。";
const college = "给我画一个傅里叶级数合成方波的实验";

test("离线提问命中完整课件，步骤、读数与可回放参数配套", () => {
  for (const [q, kind] of [
    [school, "trianglePair"],
    [college, "fourierSquare"],
  ]) {
    const lab = conceptLab(q);
    assert.equal(lab.kind, kind);
    const artifact = buildConceptArtifact(lab);
    assert.deepEqual(readConceptScene(artifact.html).defaults, lab.defaults);
    for (const key of artifact.parameterKeys) assert.ok(artifact.quantities[key].label);
    assert.equal(conceptLesson(lab, "record").steps.length, 4);
    assert.deepEqual(Object.keys(deriveObservation(lab, {})), artifact.measurementKeys);
  }
});

test("拼合后的两片全等且面积各占一半，垂足可落在延长线，改变拼合进度不改变面积", () => {
  const area = ([[x, y], [u, v], [a, b]]) => Math.abs((u - x) * (b - y) - (v - y) * (a - x)) / 2;
  for (const apexRatio of [-40, 0, 35, 100, 140])
    for (const joining of [0, 37, 100]) {
      const model = { triBase: 6.3, triHeight: 4, apexRatio, joining };
      const [one, two] = trianglePoints(model);
      near(area(one), 12.6);
      near(area(two), 12.6);
      near(area(one) + area(two), triangleReadings(model).pairArea);
      for (const i of [1, 2])
        for (const j of [0, 1]) {
          near(one[0][j] + two[0][j], one[i][j] + two[i][j]);
        }
      if (joining === 100) {
        assert.deepEqual(one[1], two[2]);
        assert.deepEqual(one[2], two[1]);
      }
    }
  const numeric = conceptLab("三角形底边长6厘米，高4厘米，求面积。");
  near(deriveObservation(numeric, {}).area, 12);
  near(deriveObservation(numeric, { triBase: 7 }).area, 14);
  assert.equal(deriveObservation(numeric, { triHeight: 0 }), null);
});

test("傅里叶奇次谐波逐项叠加，跳变点及吉布斯首峰与理论值一致", () => {
  const lab = conceptLab("用傅立叶级数前3项合成方波，振幅2");
  const r = deriveObservation(lab, { phasePi: 0.5 });
  near(r.partial, (8 / Math.PI) * (1 - 1 / 3 + 1 / 5));
  assert.equal(r.harmonic, 5);
  for (const n of [1, 2, 6, 17, 51]) {
    for (const x of [-1, 0, 1]) assert.equal(partialSum(n, x, 2), 0);
    near(partialSum(n, 0.28, 3), -partialSum(n, -0.28, 3));
    const peak = 1 / (2 * n);
    for (const sign of [-1, 1]) assert.ok(partialSum(n, peak, 1) > partialSum(n, peak + sign / 5000, 1));
    near(
      fourierReadings({ termCount: n, squareAmplitude: 2, phasePi: peak }).overshoot,
      50 * (partialSum(n, peak, 1) - 1),
    );
  }
  near(+deriveObservation(lab, { termCount: 51 }).overshoot.toFixed(3), 8.951);
  assert.equal(deriveObservation(lab, { termCount: 2.2 }), null);
});

test("不误接不支持的已知条件、反求、其他波形、数值范围或禁止画图的请求", () => {
  for (const q of [
    "底4米，高5米的三角形面积",
    "底-5高3的三角形面积",
    "底15高0的三角形面积",
    "三角形面积24，底6，求高",
    "三边分别3、4、5的三角形面积",
    school + "不要画图",
    "三角形底边长3cm高5mm面积是多少",
  ])
    assert.notEqual(conceptLab(q)?.kind, "trianglePair", q);
  for (const q of [
    "傅里叶级数合成占空比25%的方波",
    "傅里叶变换方波频谱",
    "请用傅里叶前80项合成方波",
    "给我演示傅里叶三角波",
    "方波与锯齿波的傅里叶级数如何比较",
    college + "只用文字",
  ])
    assert.notEqual(conceptLab(q)?.kind, "fourierSquare", q);
});
