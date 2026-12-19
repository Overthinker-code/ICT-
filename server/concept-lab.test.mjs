import test from "node:test";
import assert from "node:assert/strict";
import { attention, binarySearch, diceSupport, factorialTrace, fibonacciTrace, market, marketCeiling, montyRound, montySimulation, moonPosition, period, seaBreeze, signalAt } from "../labs/models.mjs";
import { buildConceptArtifact, conceptLab, conceptLesson, diagramCandidate } from "./concept-lab.mjs";
import { calculusMode, independentExplanation, presentationMode } from "./subject-tools.mjs";
import { prepareMarkdown } from "../src/markdown.js";

test("区分不要画图、不要只用文字和保留答案",()=>{
  for (const q of ["仅用文字解释牛顿定律", "讲一讲细胞周期，不需要绘制示意图", "把“月亮每晚都改变形状”翻成英文，别分析月相。"]) {
    assert.equal(presentationMode(q, "canvas"), "text");
  }
  assert.equal(presentationMode("不要只用文字，画图讲解有丝分裂"), "canvas");
  assert.equal(presentationMode("别只用文字，但不要画图，只列数据"), "text");
  const prompt = "只给提示，别直接告诉我答案，比较一下这两种方法";
  assert.equal(independentExplanation(prompt), false);
  assert.equal(diagramCandidate(prompt,"canvas"), false);
});

test("追问同一组数据才复用上次设置，换话题不带上一次公式",()=>{
  const prior=conceptLab("小猫离平面镜 2.4 m，向镜面移动 70 cm，想拖着它看物像间距。");
  assert.equal(conceptLab("继续讲讲天空为什么是蓝色的",prior).kind,"sky");
  assert.notEqual(conceptLab("保持体积不变，温度改成2摄氏度时，气体压强会如何变化？",conceptLab("讲讲注意力机制"))?.kind,"attention");
  const query="还是同一列表，二分查找最后一个4，下标从1开始。";
  assert.equal(conceptLab(query),null);
  const search=conceptLab(query,conceptLab("二分查找，在 [0,1,2,4,4,6] 找 4"));
  assert.deepEqual(search.input.items,[0,1,2,4,4,6]);
  assert.equal(search.input.base,1);
  assert.equal(search.input.mode,"last");
  const day=conceptLab("画图解释日间陆地 29°C，海面 22°C，夜间陆地 15°C，海面 21°C，风向该怎么变？");
  assert.deepEqual(day.input.observations,{day:{land:29,sea:22},night:{land:15,sea:21}});
  assert.equal(conceptLab("帮我列出 MISS 的所有不同排列，能演示递归过程吗？").input.letters,"MISS");
});

test("binary search works on fresh arrays, duplicates, and misses",()=>{
  const items=[-8,-3,-3,0,5,16,25];
  const hit=binarySearch(items,16);
  assert.equal(hit.at(-1).mid,5);
  assert.equal(hit.at(-1).found,true);
  assert.equal(binarySearch(items,-3).at(-1).found,true);
  const miss=binarySearch(items,7).at(-1);
  assert.ok(miss.low>miss.high);
  assert.deepEqual(conceptLab("二分查找，在 [-8,-3,-3,0,5,16,25] 找 16").input.items,items);
  assert.equal(conceptLab("二分查找，在 [4,1] 找 1"),null);
});

test("attention uses stable softmax at equal scores and extreme temperatures",()=>{
  assert.deepEqual(attention([0,0],[[0,1],[1,0]],.1),{weights:[.5,.5],output:[.5,.5]});
  const result=attention([-6,6,1],[[1,0],[0,1],[0,0]],.1);
  assert.ok(result.weights[1]>.9999&&Math.abs(result.weights.reduce((a,b)=>a+b)-1)<1e-12);
});

test("Monty Hall opens empty doors and actual trials change the estimated odds",()=>{
  for(const doors of [3,5,10]){
    for(const chosen of [0,doors-1]){
      const {prize,alternate,opened}=montyRound(doors,chosen,()=>.72);
      assert.equal(opened.length,doors-2);
      assert.ok(!opened.includes(chosen)&&!opened.includes(prize)&&alternate!==chosen);
      const trial=montySimulation(doors,chosen,5000,173);
      assert.equal(trial.stay+trial.switched,5000);
      assert.ok(Math.abs(trial.stay/5000-1/doors)<.03);
      assert.notDeepEqual(trial,montySimulation(doors,chosen,5000,7117));
    }
  }
});

test("concept canvas readings obey the model at both ends of an experiment",()=>{
  assert.equal(moonPosition(180,0).facing,-1);
  assert.equal(moonPosition(180,1).facing,1);
  assert.ok(seaBreeze(14,7).difference>0);
  assert.ok(seaBreeze(2,7).difference<0);
  assert.equal(period(4)/period(1),2);
  assert.equal(diceSupport(6,6).pairs.length,11);
  assert.deepEqual(market(5,5),{quantity:6,price:13});
});

test("concept mode preserves question input and explicit text preference",()=>{
  assert.equal(presentationMode("不要画图，一句话告诉我微积分的基本原理","canvas"),"text");
  assert.equal(presentationMode("微积分到底把哪两件事联系起来了？","auto"),"canvas");
  assert.equal(calculusMode("微分与积分为什么互逆？"),"relationship");
  assert.equal(calculusMode("为什么净流入和流过的总量不同？"),"integral");
  assert.equal(diagramCandidate("城市的热岛效应是如何形成的？","auto"),true);
  assert.equal(diagramCandidate("电影从拍摄到上映通常怎么走？用一张流程图讲各环节的顺序。","auto"),true);
  assert.equal(diagramCandidate("面包为什么会发起来？","auto"),true);
  assert.equal(presentationMode("请用纯文字解释这种现象，可视化可省。","canvas"),"text");
  assert.equal(diagramCandidate("2022 全国卷：画出弹簧碰撞过程","canvas"),false);
  const lab=conceptLab("我想看五扇门版本的三门问题，换门怎样？");
  assert.ok(lab.opening.includes("$4/5$"));
  const beat=conceptLab("比较 300 Hz 和 310 Hz 的拍频。");
  assert.equal(beat.defaults.f2,310);
  assert.ok(beat.opening.includes("10 Hz"));
  assert.ok(buildConceptArtifact(lab).html.includes('id="lab-data"'));
  assert.equal(conceptLesson(lab,"test-id").steps.length,2);
});

test("adjacent Chinese quotation emphasis renders while code stays intact",()=>{
  const input="是**“变化”与“累积”**这两件事。";
  assert.equal(prepareMarkdown(input),"是 **“变化”与“累积”** 这两件事。");
  assert.equal(prepareMarkdown("\x60"+input+"\x60"),"\x60"+input+"\x60");
});

test("audited wording keeps temperatures, experiment modes, and probability events intact",()=>{
  const readings=conceptLab("用海岸剖面展示海陆风：正午海面 25°C、陆地 35°C，深夜海面 25°C、陆地 15°C。");
  assert.deepEqual(readings.input.observations,{day:{land:35,sea:25},night:{land:15,sea:25}});
  assert.deepEqual(seaBreeze(12,undefined,readings.input.observations),{land:35,sea:25,difference:10});
  assert.deepEqual(seaBreeze(0,undefined,readings.input.observations),{land:15,sea:25,difference:-10});
  assert.equal(conceptLab("画海陆风，白天陆地 35°C、海面 25°C。"),null);
  assert.equal(conceptLab("两个音叉是 440 Hz 和 444 Hz，音量为什么一强一弱？").kind,"beat");
  assert.equal(conceptLab("两个音叉是 440 Hz 和 444 Hz，画拍频。").defaults.f2,444);
  assert.equal(conceptLab("二分查找，在 [1,3,5,8] 找 5。我想先预测中点。").input.prediction,true);
  assert.equal(conceptLab("用两个注意力头展示多头 Attention").input.heads,2);
  assert.equal(conceptLab("两枚骰子已知至少一个六，第二枚是六的概率？").input.event,"second");
  assert.deepEqual([diceSupport(6,6,"second").good,diceSupport(6,6,"both").good],[6,1]);
});

test("factorial stack frames and signal phase boundaries remain deterministic",()=>{
  const trace=factorialTrace(3);
  assert.deepEqual(trace.map(frame=>frame.stack.length),[0,1,2,3,4,4,3,2,1,0]);
  assert.deepEqual(trace.map(frame=>frame.returned).filter(value=>value!==null),[1,1,1,2,6]);
  assert.equal(factorialTrace(0).at(-1).returned,1);
  assert.equal(factorialTrace(7).at(-1).returned,5040);
  assert.deepEqual([0,5,7,12].map(time=>signalAt(time).key),["green","amber","red","green"]);
  const fib=conceptLab("用互动流程演示 Fibonacci(5) 的递归，可以单步检查调用栈。");
  assert.equal(fib.input.algorithm,"fibonacci");
  assert.equal(fib.defaults.n,5);
  assert.equal(fibonacciTrace(5).at(-1).returned,5);
  assert.equal(fibonacciTrace(5).at(-1).visits[2],3);
  assert.equal(conceptLab("可视化 Fibonacci(8) 递归"),null);
  assert.equal(conceptLab("用调用栈展示 Fibonacci(-1) 递归"),null);
  assert.ok(buildConceptArtifact(conceptLab("用互动图演示递归调用栈")).html.includes("data-interactive-timeline"));
});

test("natural prompts preserve the requested experiment and its quantitative inputs",()=>{
  const binary=conceptLab("二分查找数组 [1,3,5] 找 5，每轮我先点中点。");
  assert.equal(binary.input.prediction,true);
  const selection=conceptLab("三扇门中先选一扇，再比较坚持和换门各玩 503 次的胜率。");
  assert.equal(selection.defaults.trials,503);
  assert.equal(conceptLab("三扇门游戏，主持人随机开，可以试一下换门吗？"),null);
  const scene=conceptLab("画互动海岸剖面，只用我的温度：正午陆地 34°C、海面 23°C，深夜陆地 13°C、海面 22°C。切换看气流方向和读数。");
  assert.deepEqual(scene.input.observations,{day:{land:34,sea:23},night:{land:13,sea:22}});
  assert.deepEqual(marketCeiling(3,1,10,1),{equilibrium:5,price:3,supply:3,demand:7,shortage:4});
  assert.equal(marketCeiling(7,1,10,1).shortage,0);
  assert.equal(conceptLab("最高限价。设供给 Qs=2P，需求 Qd=12−P，让我拖动最高价。").input.supply,2);
  assert.equal(conceptLab("用图演示高浓度盐水中植物细胞的质壁分离，观察液泡。").kind,"osmosis");
});

test("named coordinates reach the solid geometry solver before a generic diagram",async()=>{
  const {coordinatePlanePlan}=await import("./coordinate-plane.mjs");
  const {solveSpatial}=await import("../math-mcp/spatial.mjs");
  const q="请生成互动三维画布。四棱锥底面 ABCD，顶点 P。A(0,0,0)，B(6,0,0)，C(6,4,0)，D(0,4,0)，P(2,1,5)。求 C 到平面 PAB 的垂距，并标出垂足 H。";
  assert.equal(diagramCandidate(q, presentationMode(q)),false);
  assert.equal(diagramCandidate("用图展示点 A（1，0，3）和 B（0，2，2）","canvas"),false);
  const plan=coordinatePlanePlan(q);
  const scene=solveSpatial(plan.args.inputs,{});
  assert.ok(Math.abs(scene.values.find(v=>v.key==="footDistance").value-20/Math.sqrt(26))<1e-9);
  assert.ok(scene.points.H.every((v,i)=>Math.abs(v-[6,4/26,20/26][i])<1e-9));
  assert.match(plan.body[0],/3\.92232/);
});

test("live curve lessons reject unusable axes and executable or constant formulas", async () => {
  const {curveLesson}=await import("./curve-lesson.mjs");
  const spec={layout:"curve",title:"等温压缩",opening:"一定量的理想气体在固定温度下，压强与体积成反比。",
    x:{label:"压强",unit:"kPa",min:50,max:400,initial:100},
    y:{label:"体积",unit:"L",formula:"k/x"},formula:"k/x",
    parameter:{label:"气体常数项",unit:"kPa·L",min:50,max:400,initial:100},
    steps:[{label:"初始",text:"从压强的初始值看起。",at:100},{label:"压缩",text:"压强加倍，体积减半。",at:200}]};
  const lesson=curveLesson(spec);
  assert.match(lesson.steps[1][2], /0\.5L/);
  assert.deepEqual(lesson.defaults,{position:100,k:100});
  assert.equal(curveLesson({...spec,y:{...spec.y,formula:"x*k"}}),null);
  assert.deepEqual(curveLesson({...spec,y:{...spec.y,min:0,max:0}}),lesson);
  assert.deepEqual(curveLesson({...spec,parameter:{...spec.parameter,step:.5}}),lesson);
  assert.equal(curveLesson({...spec,formula:"x/(k-225)",y:{label:"体积",unit:"L"}}),null);
  assert.ok(diagramCandidate("每月增长 8%，从 350 件开始，想观察增长曲线。","auto"));
  for(const formula of ["window.alert(x)","k/0","k/(x-50)","k/(x-119.123)","x/(k-110.617)","x*ln((k-135.17)^2-0.00001)","k*x*0","k+notDefined(x)"])
    assert.equal(curveLesson({...spec,formula,y:{label:"体积",unit:"L"}}),null);
  assert.equal(curveLesson({...spec,x:{...spec.x,min:0}}),null);
  assert.equal(curveLesson({...spec,x:{...spec.x,max:150}}),null);
  assert.ok(diagramCandidate("一个翻译软件如何工作？请给我一张流程图。","auto"));
  assert.equal(diagramCandidate("帮我翻译成英文。","auto"),false);
});

test("half-life keeps original units and falls back for mixed or ambiguous givens",()=>{
  const lesson=conceptLab("初始有 126 毫克，半衰期为 2.5 天，变化曲线是什么样？");
  assert.equal(lesson.kind,"curve");
  assert.equal(lesson.defaults.half,2.5);
  assert.equal(lesson.input.y.unit,"毫克");
  assert.match(lesson.steps[1][2],/31\.5毫克/);
  assert.equal(conceptLab("半衰期为6小时，10克和100克混合"),null);
  assert.equal(conceptLab("半衰期为6小时，10克在2天后变成多少？"),null);
  assert.equal(conceptLab("半衰期是0小时，有10克。"),null);
});

test("wave probe, solar transmission and live challenges use actual settings",async()=>{
  const {waveProbe,transmission}=await import("../labs/models.mjs");
  const {challengeFor}=await import("../labs/challenges.mjs");
  const lab=conceptLab("两列水波怎么干涉？让我调整相位差。");
  const middle=waveProbe(lab.defaults);
  assert.equal(middle.amplitude,2);
  assert.equal(middle.path,0);
  assert.equal(challengeFor(lab).check(lab.defaults,middle),false);
  const opposite=waveProbe({...lab.defaults,phase:180});
  assert.equal(opposite.amplitude,0);
  assert.equal(challengeFor(lab).check(lab.defaults,opposite),true);
  assert.ok(waveProbe({...lab.defaults,probeX:.25,probeY:0}).amplitude<1e-8);
  assert.equal(conceptLab("两个频率不同的波源形成干涉条纹吗？"),null);
  assert.deepEqual(transmission({altitude:90,density:0}),{air:1,blue:100,red:100});
  const dusk=transmission({altitude:6,density:1});
  assert.ok(dusk.blue<20 && dusk.red>50);
  assert.equal(conceptLab("Why do we see the same face of the moon?").kind,"moon");
  assert.equal(conceptLab("让我们看注意力机制，调节温度").steps[0][0],"temperature");
});

test("图像、光路和轨迹不被通用文字卡片截走，显式不要画仍然优先",()=>{
  for(const q of ["能画光路吗？","我想看斜抛轨迹","可以画个图看正弦函数吗？","描绘磁场，给我受力图","画个电路图吧"]) {
    assert.equal(presentationMode(q),"canvas",q);
    assert.equal(diagramCandidate(q,"canvas"),false,q);
  }
  assert.equal(presentationMode("不要把它真的画出来"),"text");
  assert.equal(presentationMode("只用文字讲，别画光路"),"text");
});
