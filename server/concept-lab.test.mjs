import test from "node:test";
import assert from "node:assert/strict";
import { attention, binarySearch, diceSupport, factorialTrace, fibonacciTrace, market, marketCeiling, montyRound, montySimulation, moonPosition, period, seaBreeze, signalAt } from "../labs/models.mjs";
import { buildConceptArtifact, conceptLab, conceptLesson, diagramCandidate } from "./concept-lab.mjs";
import { calculusMode, presentationMode } from "./subject-tools.mjs";
import { prepareMarkdown } from "../src/markdown.js";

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
