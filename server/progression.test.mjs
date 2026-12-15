import test from "node:test";
import assert from "node:assert/strict";
import { progressionLesson } from "./progression.mjs";
import { sequenceReading } from "../labs/progression.mjs";
import { verifyConcept } from "./experiment-probes.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
test("等差数列可反向穿过零，配对校验捕捉错项和多项", () => {
  const lab = progressionLesson("第一个数5，每次少2，第六个数是多少？");
  assert.deepEqual(sequenceReading(lab.defaults, lab.input), { term: -5, sum: 0 });
  for (let i = 1; i <= lab.input.limit; i++) {
    const parameters = { periodIndex: i },
      m = sequenceReading(parameters, lab.input);
    const check = (measurements) =>
      verifyExperiment({ kind: lab.kind, input: lab.input, parameters, measurements }).ok;
    assert.ok(check(m));
    assert.ok(!check({ ...m, sum: m.sum + 1 }));
  }
  assert.ok(verifyConcept(lab).ok);
  for (const q of [
    "首项2公差3的等差数列，求第4项与前5项和",
    "从3开始每次乘以4，前10项",
    "首项3公差4，求前五项的平方和",
  ])
    assert.equal(progressionLesson(q), undefined);
});
test("按年计息校验和不适用范围", () => {
  const lab = progressionLesson("本金5000元，年利率4%，算三年的单利和复利本息");
  assert.ok(verifyConcept(lab).ok);
  const m = sequenceReading(lab.defaults, lab.input);
  assert.equal(m.simple, 5600);
  assert.ok(Math.abs(m.accrued - 5624.32) < 1e-8);
  assert.equal(progressionLesson("本金5000元，年利率4%，按月复利和单利三年"), undefined);
});
