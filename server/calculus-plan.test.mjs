import assert from "node:assert/strict";
import { test } from "node:test";
import { directCalculus } from "./calculus-plan.mjs";
import { verifiedCalculusLesson } from "./calculus-answer.mjs";
import { evaluateMath } from "../math-mcp/service.mjs";

function solve(question) {
  const plan = directCalculus(question);
  assert.ok(plan);
  const solved = evaluateMath(plan.args);
  assert.equal(solved.status, "ok");
  const result = { ...solved, artifactId: "test", verified: { signedRegions: solved.signedRegions } };
  return { plan, result, lesson: verifiedCalculusLesson(result, plan) };
}

test("明确的定积分保留原函数和区间，正负面积与原函数推导共用求解器结果", () => {
  const { plan, result, lesson } = solve("水流量 q(t)=t²−4，0 到 3 秒。画可调上限和分割数的图，说明净流入和总流量的差别。");
  assert.equal(plan.args.inputs.expression, "x^2-4");
  assert.deepEqual(plan.args.parameters, { a: 0, b: 3 });
  assert.ok(Math.abs(result.measurements.integral + 3) < 1e-9);
  assert.ok(Math.abs(result.measurements.positive - 7/3) < 1e-8);
  assert.ok(Math.abs(result.measurements.negative - 16/3) < 1e-8);
  assert.equal(result.verified.signedRegions.length, 2);
  assert.match(lesson, /F\(t\)=\\frac\{1\}\{3\}t\^\{3\}-4t/);
  assert.match(lesson, /7\.66667/);
  assert.doesNotMatch(lesson, /m³/);
  assert.match(lesson, /test-v1/);
  assert.match(lesson, /test-v2/);
});

test("函数与区间来自题目，并支持反向积分和三角函数", () => {
  const { result, lesson } = solve("请用交互图展示 g(x)=sin(x) 在 [π,0] 上的定积分。");
  assert.ok(Math.abs(result.measurements.integral + 2) < 1e-8);
  assert.ok(Math.abs(result.measurements.positive - 2) < 1e-8);
  assert.match(lesson, /交换上下限/);
  assert.match(lesson, /数值积分/);
});

test("微积分入门和一般累积函数使用各自的控件", () => {
  const intro = solve("请用可视化讲解一下微积分的基本原理。");
  const area = solve("为什么 2x+1 从 -1 到 x 的面积变化率是原函数？用新增条带讲微积分基本定理。");
  assert.equal(intro.plan.args.inputs.mode, "relationship");
  assert.match(intro.lesson, /2x\+\\Delta x/);
  assert.equal(area.plan.args.inputs.mode, "accumulation");
  assert.equal(area.result.defaults.a, -1);
  assert.match(area.lesson, /A'\(x\)/);
});

test("表达式有歧义或指定了额外步骤时走原有模型路径", () => {
  for (const prompt of [
    "请用文字说明 f(x)=x² 在 [0,2] 的定积分，不要画图。",
    "求 f(x)=x² 的定积分。",
    "画 f(x)=x 在 [0,2] 的定积分，再用 5 个矩形比较。",
    "做图并严格证明 f(x)=x² 在 [0,2] 的积分。",
    "画 f(x)=x 在 [0,2] 以及 [1,3] 的定积分。",
    "画 f(x)=x 在 [0,2] 的定积分，和 g(x)=x² 做比较。",
  ]) assert.equal(directCalculus(prompt), null, prompt);
});
