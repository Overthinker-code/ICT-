import test from "node:test";
import assert from "node:assert/strict";
import { exploration } from "./exploration.mjs";
import { sceneConflict } from "../server/scene-intent.mjs";
import { lessonGuidance } from "../server/lesson-guidance.mjs";
import { cartLesson } from "../server/cart-pendulum.mjs";

test("操作提示只解释单个变量，有效读数重复三轮后改变建议", () => {
  const a = { values: { cartAccel: 0, gravity: 10 }, measurements: { tilt: 0 } };
  const b = { values: { cartAccel: 10, gravity: 10 }, measurements: { tilt: -45 } };
  const fields = { tilt: { label: "偏角", unit: "°" } };
  assert.equal(exploration(a, a, fields), null);
  assert.equal(exploration(a, { ...b, values: { cartAccel: 4, gravity: 9.8 } }, fields), null);
  assert.equal(exploration(a, { ...b, measurements: {} }, fields), null);
  const one = exploration(a, b, fields);
  assert.match(one.finding, /0 ° → -45 °/);
  assert.equal(exploration(a, { ...b, measurements: { tilt: -42.8571 } }, fields).finding, "偏角 · 0 ° → -42.86 °");
  assert.match(exploration(a, b, fields, exploration(b, a, fields, one)).cue, /换一种/);
});

test("题意检查保护车内单摆、轮缘摆线、变压器和比较问题", () => {
  const q = "车厢向右加速10 m/s²，g=10，单摆偏向哪边？";
  assert.equal(cartLesson(q).defaults.cartAccel, 10);
  assert.ok(sceneConflict(q, "referenceFrames"));
  assert.ok(sceneConflict("变压器绕组的匝数", "transformer"));
  assert.equal(sceneConflict("对比变压器和神经网络中的Transformer", "transformer"), undefined);
  assert.equal(sceneConflict("轮缘上的摆线", "referenceFrames"), undefined);
  assert.equal(cartLesson("转弯时车里挂着的单摆偏向哪边？"), undefined);
  assert.equal(cartLesson("车厢竖直加速时单摆向哪边偏？"), undefined);
});

test("本轮要求优先于偏好，特别、分别等词不会被当成否定", () => {
  const memory = [{ kind: "preference", value: "先用具体例子" }];
  for (const q of ["特别讲解", "分别演示"])
    assert.match(lessonGuidance("division", q, memory, "A").answer, /先想一想/);
  for (const q of ["别用例子", "直接给答案"])
    assert.deepEqual(lessonGuidance("division", q, memory, "A"), { answer: "A" });
  assert.deepEqual(lessonGuidance("division", "演示", [], "A"), { answer: "A" });
});
