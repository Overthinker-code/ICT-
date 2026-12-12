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

test("积分符号保留书写方向，几何总面积不随上下限改变", () => {
  const inverse = solve("画一下定积分 ∫₂⁰ x dx，积分上下限反过来应该还是正数吧？");
  assert.deepEqual(inverse.plan.args.parameters, {a:2, b:0});
  assert.equal(inverse.plan.args.output, "canvas");
  assert.ok(inverse.result.html.includes('id="plot"'));
  assert.equal(inverse.result.measurements.integral, -2);
  assert.equal(inverse.result.measurements.riemann, -2);
  assert.equal(inverse.result.measurements.positive, 2);
  assert.match(inverse.lesson, /F\(0\)-F\(2\)\\approx -2/);
  const forward = solve("用图解释 ∫₋₁² 2t² dt。");
  assert.equal(forward.plan.variable, "t");
  assert.ok(Math.abs(forward.result.measurements.integral - 6) < 1e-8);
  const trig = solve("画出 \\int_{\\pi/2}^{0} \\cos(x)\\,dx。");
  assert.ok(Math.abs(trig.result.measurements.integral + 1) < 1e-8);
  assert.equal(solve("画 \\(\\int_{0}^{2} x\\,dx\\)").result.measurements.integral, 2);
});

test("区间用文字和方括号重复给出时核对端点而非重复请求", () => {
  const { plan, result, lesson } = solve("分别在 -4.5 到 4.5 之间看看，定积分 f(x)=x^2-9 在 [-4.5,4.5] 的总面积和净面积各是多少？");
  assert.deepEqual(plan.args.parameters, {a:-4.5, b:4.5});
  assert.equal(plan.args.inputs.expression, "x^2-9");
  assert.equal(result.verified.signedRegions.length, 3);
  assert.ok(Math.abs(result.measurements.integral + 20.25) < 1e-8);
  assert.ok(Math.abs(result.measurements.positive + result.measurements.negative - 51.75) < 1e-8);
  assert.match(lesson, /51\.75/);
  assert.match(lesson, /-20\.25/);
  assert.deepEqual(solve("从 3 到 -1，画定积分 g(x)=2x在[3.0, -1.0]上的图。").plan.args.parameters, {a:3,b:-1});
});

test("表达式有歧义或指定了额外步骤时走原有模型路径", () => {
  for (const prompt of [
    "请用文字说明 f(x)=x² 在 [0,2] 的定积分，不要画图。",
    "求 f(x)=x² 的定积分。",
    "画 f(x)=x 在 [0,2] 的定积分，再用 5 个矩形比较。",
    "做图并严格证明 f(x)=x² 在 [0,2] 的积分。",
    "画 f(x)=x 在 [0,2] 以及 [1,3] 的定积分。",
    "画 f(x)=x 在 [0,2] 的定积分，和 g(x)=x² 做比较。",
    "在 2 到 0 之间，画定积分 f(x)=x 在 [0,2] 的图。",
    "在 1 到 3 之间，画定积分 f(x)=x 在 [1,4] 的图。",
    "从 0 到 2，画定积分 f(x)=x 在 [0,a] 的图。",
    "从 0 到 a，画定积分 f(x)=x 在 [0,2] 的图。",
    "只给最终答案，∫₂⁰ x dx。",
    "请只用文字说明 ∫₂⁰ x dx。",
    "只给我定积分 ∫₂⁰ x dx 的推导，不需要可视化。",
    "画 ∫₀² x dt。",
    "画 ∫₀² x*y dx。",
    "画 ∫₂⁰ g(x) dx。",
    "画 3∫₂⁰ x dx。",
    "画 3(∫₂⁰ x dx)。",
    "画 ∫₂⁰ x dx + 1。",
    "画 ∫₂⁰ x dx 和 ∫₀² x dx。",
    "画 ∫_0^12dx。",
    "请画出定积分 ∫₂ x dx 的有向面积。",
    "从 1 到 5，画定积分 f(x)=t² 在 [1,5] 上的图。",
  ]) assert.equal(directCalculus(prompt), null, prompt);
});

test("几何总面积与积分差额，交换上下限后按新的方向核对",()=>{
  for (const [interval,expected] of [["[-2,2]",8/3],["[2,-2]",16/3]]) {
    const {result,lesson}=solve("用矩形演示定积分 f(x)=x²-1 在 "+interval+" 上的正负面积，面积和积分差多少？");
    assert.ok(Math.abs(result.measurements.areaGap-expected)<1e-8);
    assert.ok(lesson.includes("相差约 $"+Number(expected.toPrecision(6))+"$"));
  }
});

test("曲线记号、反向区间和浮点抵消都与读数一致",()=>{
  const area=solve("画一下 y=x²−4 在 [-3,3] 上的定积分，用能调的矩形解释为什么几何总面积不是这个数。");
  const m=area.result.measurements;
  assert.ok(Math.abs(m.integral+6)<1e-9 && Math.abs(m.positive+m.negative-46/3)<1e-9);
  const reverse=solve("从 2 到 -1 积分，f(x)=x，为什么交换积分上下限会变号？带我看图。");
  assert.equal(reverse.result.measurements.integral,-1.5);
  assert.match(reverse.lesson,/总和取反/);
  assert.equal(solve("帮我可视化定积分 ∫₀² (x-1) dx。").result.measurements.integral,0);
  assert.ok(solve("定积分 y=0.0000000000000001 在 [0,1] 上有多大？").result.measurements.integral>0);
});
test("单点多项式导数先算差商，再把符号结果和数值求导对齐",()=>{
  for(const [prompt,expected,formula] of [
    ["画出 y=x³-3x，在 x=2 附近拖动割线，看看它怎么变成切线。此处导数是多少？",9,"3x^{2}-3"],
    ["函数 f(x)=-2x^2+5x-7 在 x=-1 处的导数画一下。",9,"-4x+5"],
    ["画图说明 x=0 时 y=x^4-8x 的切线斜率。",-8,"4x^{3}-8"]
  ]){
    const {result,lesson}=solve(prompt);
    assert.equal(result.scene.inputs.mode,"derivative");
    assert.ok(lesson.includes(formula));
    assert.ok(Math.abs(result.measurements.derivative-expected)<1e-6);
    assert.ok(lesson.includes("test-v1") && lesson.includes("test-v2"));
  }
  for(const q of ["画 y=abs(x) 在 x=0 处导数","画 y=x^2 在 x=2 处的切线方程","画 y=x² 和 y=x³ 在 x=3 处的导数","求 f(x)=x^2 在 x=1/2 的导数","算 y=x 的不定积分，在 [0,1] 验证"])
    assert.equal(directCalculus(q),null,q);
});
