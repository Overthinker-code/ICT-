import assert from "node:assert/strict";
import test from "node:test";
import { stageLab, composeStage } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { quotientValue } from "../labs/stage-quotient-model.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { compileQuotient } from "./stage-quotient.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";

const title = "观察原定义域";
const raw = { numerator: [3, 2, -1], denominator: [3, -1] };
test("能整除时保留原定义域，分母的零点不计入横轴截点", () => {
  const { input, defaults } = stageLab({ title, quotient: raw });
  const { quotient: p } = input;
  assert.deepEqual(p.roots, [-1]);
  assert.equal(p.yIntercept, 1);
  assert.equal(p.display.excluded, "1/3");
  assert.equal(p.display.limit, "4/3");
  assert.equal(quotientValue(p, p.excluded), null);
  const model = stageCompiler(input);
  const visible = stageReadings(input, model.frame().measurements);
  assert.deepEqual(visible, { x: 1 / 3, defined: 0, den: 0 });
  assert.ok(checkStageFrame(input, defaults, visible).checked);
  assert.throws(() => checkStageFrame(input, defaults, { ...visible, fx: 4 / 3 }));
  const hole = composeStage({ title, quotient: { numerator: [1, 0, 0], denominator: [1, 0] } });
  assert.equal(hole.verified.evidence.quotient.yIntercept, null);
  assert.deepEqual(hole.verified.evidence.quotient.roots, []);
});
test("不可约的两支、双根与原式在定义域内恒零分开处理", () => {
  for (const [numerator, denominator, cancelled, roots] of [
    [[0, 0, 2], [2, -4], false, []],
    [[-1, 6, -9], [1, -4], false, [3]],
    [[3, -3, 0], [2, -1], false, [0, 1]],
    [[0.3, -0.6, 0.3], [0.1, -0.1], true, []],
    [[0, 2, -6], [-1, 3], true, []],
    [[0, 0, 0], [-1, 3], true, []],
    [[0, 1, -3], [1, -4], false, [3]],
  ]) {
    const { input } = stageLab({ title, quotient: { numerator, denominator } });
    assert.deepEqual(input.quotient.roots, roots);
    assert.equal(input.quotient.cancelled, cancelled);
    assert.equal(
      input.quotient.allZero,
      numerator.every((x) => !x),
    );
  }
});
test("批量比较整除消元与未化简表达式，包括符号相反与独立验证坐标", () => {
  for (let d = -3; d <= 3; d++)
    if (d)
      for (let e = -5; e <= 5; e++)
        for (let m = -4; m <= 4; m++)
          for (let b = -4; b <= 4; b++) {
            const coeff = [d * m, d * b + e * m, e * b];
            const { quotient: p } = compileQuotient({ numerator: coeff, denominator: [d, e] });
            assert.equal(p.cancelled, true);
            assert.ok(Math.abs(p.limit - (b - (m * e) / d)) < 1e-11);
            const { quotient: q } = compileQuotient({
              numerator: [coeff[0], coeff[1], coeff[2] + 0.001],
              denominator: [d, e],
            });
            assert.equal(q.cancelled, false);
            for (const x of [-2.5, 0.5, 1])
              if (d * x + e !== 0) {
                assert.ok(Math.abs(quotientValue(p, x) - m * x - b) < 1e-9);
                assert.ok(Math.abs((d * x + e) * (quotientValue(q, x) - m * x - b) - 0.001) < 1e-9);
              }
          }
});
test("原位改动保留探针，拒收用户传入的分母零点、隐藏值或高次伪输入", () => {
  const old = { ...stageLab({ title, quotient: raw }), version: "v", state: { probe: 0.8 } };
  const edit = reviseStage(old, { version: "v", quotient: { denominator: [3, -2] } });
  assert.equal(edit.verified.evidence.initial.read.x, 0.8);
  assert.equal(edit.verified.evidence.quotient.cancelled, false);
  for (const patch of [
    { denominator: [0, 1] },
    { numerator: [1, 1, 1, 1] },
    { roots: [1, 2] },
    { probe: NaN },
    { cancelled: true },
  ]) {
    assert.throws(() => compileQuotient({ ...raw, ...patch }));
  }
  assert.equal(sceneAffinity("我约分了 (2x²−x−1)/(x−1)，请画出定义域和截距。")?.protocol, "quotient");
  assert.notEqual(sceneAffinity("画出 y=(x³−1)/(x−1) 的缺口")?.protocol, "quotient");
});
