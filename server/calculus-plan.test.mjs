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
  assert.match(lesson, /几何总面积把它们相加，约为 \$7\.67\$/);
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
    assert.ok(lesson.includes("相差约 $"+Number(expected.toFixed(2))+"$"));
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
  for(const q of ["画 y=abs(x) 在 x=0 处导数","画 y=x^2 在 x=2 处的法线方程","画 y=x² 和 y=x³ 在 x=3 处的导数","求 f(x)=x^2 在 x=1/2 的导数","算 y=x 的不定积分，在 [0,1] 验证"])
    assert.equal(directCalculus(q),null,q);
});

test("反向区间的数学、文字、图层与读数一致，并直接展示几何面积",()=>{
 const prompt="定积分从 2 到 -2，函数 f(x)=x²-1，为什么倒过来会变号？我想拖动两个端点看正负面积、净面积和几何面积。";
 const {result,plan,lesson}=solve(prompt),r=result.measurements;
 assert.equal(plan.args.inputs.expression,"x^2-1");assert.deepEqual(plan.args.parameters,{a:2,b:-2});
 near(r.positive,8/3);near(r.negative,4/3);near(r.integral,-4/3);near(r.geometricArea,4);
 assert.match(lesson.split("\n")[0],/=-\\frac\{4\}\{3\}/);assert.doesNotMatch(lesson,/\\\\[a-z]/i);
 const reply=solve("从2到-2，画定积分 g(x)=x²-1的图。");
 assert.equal(reply.plan.functionName,"g");assert.match(reply.lesson,/g\(x\)/);
 const equal=solve("画 f(x)=x² 在 [2,2] 上的定积分。");
 assert.equal(equal.result.measurements.geometricArea,0);assert.match(equal.lesson,/端点重合/);
 assert.equal(directCalculus("画 f(x)=1/x 在 [0,0] 上的定积分。"),null);
});

function near(a,b,epsilon=1e-8){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<epsilon*Math.max(1,Math.abs(a),Math.abs(b)),a+" ≠ "+b);}
test("符号填色在正好取到零点时仍分区、端点重合时没有虚构色块",async()=>{
 const {calculusDomain}=await import("../math-mcp/domains/calculus.mjs");
 const {domainUtilities}=await import("../math-mcp/domains/shared.mjs");
 const model=expression=>calculusDomain(domainUtilities(),{expression,mode:"integral",domain:[-3,3]},[]);
 for(const [a,b] of [[-2,2],[2,-2]]){
   const s=model("x").solve({a,b,n:8,sample:1},{},{focus:"signed"});
   assert.deepEqual(s.diagram.fills.map(f=>f.color),["rose","blue"]);
   assert.ok(s.diagram.fills[0].points.every(v=>v[1]<=0));assert.ok(s.diagram.fills[1].points.every(v=>v[1]>=0));
   const arrow=s.diagram.series.find(l=>l.role==="integration-direction");assert.equal(Math.sign(arrow.points[1][0]-arrow.points[0][0]),Math.sign(b-a));
 }
 assert.deepEqual(model("x").solve({a:2,b:2,n:8,sample:1},{},{focus:"signed"}).diagram.fills,[]);
 assert.ok(model("x^2").solve({a:-2,b:2,n:8,sample:1},{},{focus:"signed"}).diagram.fills.every(f=>f.color==="blue"));
 for(const tag of [0,1,2]){
   const r=(a,b)=>model("2*x+1").solve({a,b,n:2,sample:tag},{}).readings.find(r=>r.key==="riemann").value;
   near(r(2,0),-r(0,2));near(r(0,2),4+tag*2);
 }
});

test("周期函数的二维均匀取样会混叠，独立节点和边界函数仍能核验真实几何面积",()=>{
 const ask=(expression,a,b)=>evaluateMath({type:"calculus",parameters:{a,b},inputs:{expression,mode:"integral",domain:[0,2]}});
 for(const k of [24,96,193]){
   const r=ask("sin("+k+"*pi*x)",0,1).measurements;
   near(r.geometricArea,2/Math.PI);near(r.integral,k%2===0?0:2/(k*Math.PI));
 }
 const root=ask("sqrt(x)",1,0).measurements;near(root.geometricArea,2/3);near(root.integral,-2/3);
 const singular=ask("1/(x-.2)",1,0).measurements;assert.equal(singular.integral,undefined);assert.equal(singular.geometricArea,undefined);
});

test("教材中的隐式乘法保留 π、变量与整周期，零积分与零几何面积分别回答",()=>{
  const q="帮我画一下 y=sin(4πx) 在 [0,1] 的曲线和正负面积。积分为0就说明面积也是0吗？";
  const {plan,result,lesson}=solve(q);
  assert.equal(plan.args.inputs.expression,"sin(4*pi*x)");assert.deepEqual(plan.args.parameters,{a:0,b:1});
  assert.match(result.formula,/sin\(4πx\)/);near(result.measurements.integral,0);near(result.measurements.geometricArea,2/Math.PI);
  near(result.measurements.positive,1/Math.PI);near(result.measurements.negative,1/Math.PI);assert.equal(result.signedRegions.length,4);
  assert.match(lesson.split("\n")[0],/2 个完整周期/);assert.ok(lesson.includes("\\frac{2}{\\pi}"));
  assert.equal(solve("画 q(t)=cos(2πt) 在 [0,1] 的正负面积。").plan.args.inputs.expression,"cos(2*pi*x)");
  assert.equal(solve("画 y=sin(2π(x+1)) 在 [0,1] 的定积分。").plan.args.inputs.expression,"sin(2*pi*(x+1))");
  assert.equal(directCalculus("用 6 个矩形画 y=sin(4πx) 在 [0,1] 的定积分。"),null);
  assert.equal(directCalculus("画出 y=sin(1/2x) 在 [0,1] 的定积分。"),null);
  assert.equal(directCalculus("画 y=sin(4kx) 在 [0,1] 的定积分。"),null);
});
test("只有明确要求定点示意时才选择示例点，Q 可从两侧趋近且与 P 重合后仍可拖开",async()=>{
  const {calculusDomain}=await import("../math-mcp/domains/calculus.mjs"),{domainUtilities}=await import("../math-mcp/domains/shared.mjs");
  const q="只做一个动态示意，在抛物线 y=x² 上固定一点，让另一点靠近它，我想直观看到割线趋向切线。";
  const {plan,result,lesson}=solve(q);assert.equal(plan.examplePoint,true);assert.ok(lesson.includes("P(1,1)"));
  const m=calculusDomain(domainUtilities(),plan.args.inputs,[]);near(result.measurements.derivative,2);
  for(const gap of [1,.5,.01,-.01,-.5,0]){
    const state=m.solve({x0:1,h:gap},{},{focus:"secant"});assert.deepEqual(state.controls,["h"]);
    const secant=state.readings.find(x=>x.key==="secant").value;
    if(gap)near(secant,2+gap);else assert.ok(Number.isNaN(secant));
    assert.equal(state.diagram.markers.some(m=>m.dragX==="x0"),false);
    assert.equal(state.diagram.markers.filter(m=>m.dragX==="h").length,1);
  }
  assert.equal(solve("画抛物线 y=2(x-2)^2+1，固定一点，让另一个点靠近，观察割线趋向切线。").plan.args.inputs.fixedX,1);
  const explicit=solve("画 y=x²，在 x=-1 处固定一点，拖动另一点看看割线趋向切线。");assert.equal(explicit.plan.args.inputs.fixedX,-1);assert.equal(explicit.plan.examplePoint,false);
  for(const q of ["求 y=x² 在某一点的切线斜率","抛物线 y=x²，在 P(0,0) 固定一点，演示割线趋向切线。","曲线 y=a*x² 上任取一点，演示割线趋向切线。","在 y=x² 和 y=x³ 上固定一点，演示割线趋向切线。"])assert.equal(directCalculus(q),null,q);
});

test("单点切线由同一多项式精确求出，包含负横坐标与水平切线",()=>{
  for (const [q,line] of [
    ["用靠近 x=2 的割线解释 y=x² 在该点的切线斜率，并求切线。","4x-4"],
    ["画 y=x^2 在 x=2 处的切线方程","4x-4"],
    ["画 y=x² 在 x=-1 处的切线方程","-2x-1"],
    ["画 y=x^4+1 在 x=0 处的切线方程","1"],
    ["画 y=x² 在 x=0.5 处的切线方程","x-\\frac{1}{4}"],
  ]) {
    const {lesson}=solve(q);
    assert.ok(lesson.includes("$y="+line+"$"),q);
    assert.match(lesson,/点斜式/);
  }
});

test("矩形分区中的原点必须是精确零点，不抹去邻近的真实非零根",()=>{
  const {result,lesson}=solve("给我用矩形演示定积分，算一下 y=x 从 -3 到 2 的有向面积和几何面积。");
  assert.deepEqual(result.signedRegions,[{from:-3,to:0,area:-4.5},{from:0,to:2,area:2}]);
  assert.ok(Math.abs(result.measurements.integral+2.5)<1e-12);
  assert.ok(Math.abs(result.measurements.geometricArea-6.5)<1e-12);
  assert.match(lesson,/\[-3,0\].+\[0,2\]/);
  assert.deepEqual(solve("定积分 y=x³−x 在 [-2,2] 上").result.signedRegions.map(r=>r.to),[-1,0,1,2]);
  const tiny=solve("定积分 y=x−0.00000000000001 在 [-3,2] 上").result.signedRegions;
  assert.ok(Math.abs(tiny[0].to-1e-14)<1e-22);
});

test("指定的分段数和取样位置传入画布，正文按相同参数复算误差方向与分数", () => {
  for (const q of [
    "在 [0,1] 将 y=x² 等分为4段作右端点矩形，比较近似值与定积分。",
    "x² 从0到1，用四个右端小矩形，误差多少？",
    "我在 [0,1] 上用4个等宽右矩形算 x² 面积，得到的值会偏小吗？",
  ]) {
    const { result, lesson } = solve(q);
    assert.equal(result.defaults.n, 4);
    assert.equal(result.defaults.sample, 2);
    assert.equal(result.measurements.riemann, 15 / 32);
    assert.match(lesson, /高估/);
    assert.ok(lesson.includes("\\frac{13}{96}"));
  }
  const { result, lesson } = solve("在 [0,π] 上用两个等宽中点矩形估计 sin x 积分并给出真值。");
  assert.ok(Math.abs(result.measurements.riemann - Math.PI / Math.sqrt(2)) < 1e-10);
  assert.match(lesson, /中点取样/);
  assert.doesNotMatch(lesson, /精确计算得/);
  const left=solve("在 [-2,1] 用 12 个左端点矩形估计定积分 y=3x+2。");
  assert.equal(left.result.defaults.sample,0);
  assert.equal(left.result.measurements.riemann,0.375);
  assert.match(left.lesson,/低估/);
});

test("取样口径有歧义、复合表达式或数量越界时不擅自采用默认值", () => {
  for(const query of [
    "用201个左端矩形求 y=x 在 [0,2] 的定积分",
    "用零个右端矩形求 y=x 在 [0,2] 的定积分",
    "用3个中点矩形和4个左端矩形比较 y=x 在 [0,2] 的积分",
    "在[0,2]用4个右端矩形计算 2 x² 的积分",
    "在[0,2]用4个右端矩形计算 x² + 4 的积分",
    "在[0,2]用4个右端矩形计算 x² 的积分，不要画图",
  ]) assert.equal(directCalculus(query),null,query);
});
