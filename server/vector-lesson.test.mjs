import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { graphLesson } from "./plot-lesson.mjs";
import { evaluateDomain, renderDomain } from "../math-mcp/domains/index.mjs";

function scene(q) {
  const {
    args: { type, parameters, inputs },
    body,
  } = graphLesson(q);
  for (const [, tex] of body.matchAll(/\$([^$]+)\$/g)) katex.renderToString(tex, { throwOnError: true });
  assert.ok(renderDomain(type, parameters, inputs).includes("<canvas"));
  return (changes) => evaluateDomain(type, { ...parameters, ...changes }, inputs).measurements;
}

test("矩阵与坐标同时给出，正角逆时针", () => {
  const q = "将向量 (2,3) 逆时针旋转90°，给出矩阵和结果。";
  const m = scene(q)();
  assert.deepEqual([m.rotatedX, m.rotatedY], [-3, 2]);
  assert.match(graphLesson(q).body, /pmatrix/);
});
test("旋转角带方向，模长不变", () => {
  const m = scene("向量(2,3)绕原点顺时针旋转90度后坐标是多少？");
  assert.deepEqual([m().rotatedX, m().rotatedY], [3, -2]);
  assert.equal(m().norm, m({ angle: 32 }).norm);
});
test("投影可为负，零向量不定义方向", () => {
  const m = scene("求向量u=(2,1),v=(-1,0)的夹角和投影。");
  assert.equal(m().projection, -2);
  assert.equal(m({ vx: 0 }).projection, undefined);
});
test("矩阵按列构建，交换两列翻转定向，行列式为零时图形退化", () => {
  const m = scene("画矩阵[[2,3],[1,-1]]的行列式和面积");
  assert.deepEqual(m(), { det: -5, area: 5, triangle: 2.5 });
  assert.equal(m({ vx: 2, vy: 1 }).area, 0);
  assert.equal(scene("求向量(3,-1)和(2,1)围成的平行四边形面积")().det, 5);
});
test("不代填旋转中心、投影方向或复杂计算", () => {
  for (const q of [
    "向量(1,2)绕(1,1)旋转90度",
    "向量(2,4)旋转后坐标",
    "向量(2,1)和(3,2)的夹角是否为30度",
    "求u=(1,2),v=(3,4),v在u上的投影",
    "求向量(1,2,3)和(3,4,5)的夹角",
    "矩阵[[1,2],[3,4]]的行列式与逆矩阵",
  ])
    assert.equal(graphLesson(q), null, q);
});
