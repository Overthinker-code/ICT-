import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { Script } from "node:vm";
import { conceptLab, diagramCandidate } from "./concept-lab.mjs";
import { instrumentPlan, instrumentBody, instrumentIntent, suggestedInstrument } from "./instrument-lesson.mjs";
import { instrumentSteps, lightObservation } from "../shared/instrument-scenes.mjs";
import { compareReadings } from "../shared/lab-comparison.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { evaluate } from "../physics-mcp/service.mjs";
import { plotLesson } from "./plot-lesson.mjs";

const prompts=[
  ["duality","光的波粒二象性","光怎么既像波又像粒子？","给我展示一下光的特性相关的实验场景？","波动性和粒子性一起搭个实验看看"],
  ["photoelectric","做个光电效应的演示","光的粒子性","为什么照得更亮也打不出光电子","光电管外面在加反向电压时发生什么"],
  ["double_slit","双缝实验","单个光子的干涉图样是怎么累积的","双缝干涉中缝距和条纹间距的关系"],
  ["refraction","水晶玻璃会发生全反射吗","光的折射角怎么量"],
  ["polarization","马吕斯定律能看懂吗","转偏振片光为什么会暗"],
  ["stress_optics","透明塑料放到两片太阳镜之间能看到颜色吗","胶带放在偏振片中间为什么会有彩色条纹"],
  ["gas","等温和绝热压缩有什么区别","比较绝热膨胀与等温膨胀"],
  ["piston","绝热活塞的回复力"],
  ["wave","长绳上的点跟着波峰一起向右走吗","简谐横波怎样传播","质点跟着一列横波往前走吗"],
];

test("按提问顺序先逐个积累，再关一缝，最后区分双缝路径标记",()=>{
  const q="讲讲光的波粒二象性。想先观察光一个一个打在屏幕上，再遮住一条缝，干涉条纹还在吗？";
  const bench=evaluate(instrumentPlan(q).args);
  assert.equal(bench.defaults.panel,1);
  assert.equal(bench.defaults.marked,0);
  assert.equal(bench.defaults.blocked,0);
  assert.deepEqual(lessonTargets(bench.scene).map(x=>x.action.key),["hits","single","marker"]);
  const body=instrumentBody(bench.scene);
  assert.match(body,/细条纹消失，单缝衍射仍在/);
  assert.match(body,/1、1\/4、1\/2/);
  for(const [,math] of body.matchAll(/\$([^$]+)\$/g))katex.renderToString(math,{throwOnError:true});
  const next=instrumentPlan("再遮住下缝试试",bench.scene);
  assert.equal(next.args.parameters.blocked,2);
  const fresh=instrumentPlan("演示单缝衍射，波长 600 nm，缝宽 50 微米，屏距 2 m。");
  const single=evaluate(fresh.args);
  assert.ok(Math.abs(single.measurements.firstZero-24)<1e-9);
  assert.equal(single.measurements.intensity,.25);
  assert.equal(single.measurements.spacing,undefined);
  const fields=lightObservation(single.defaults);
  assert.equal(fields.blocked,1);assert.equal(fields.slitWidth,.05);
  const labeled=evaluate(instrumentPlan("双缝标记路径会发生什么？").args);
  assert.equal(labeled.defaults.marked,1);assert.equal(labeled.defaults.blocked,0);
  assert.equal(labeled.measurements.intensity,.5);
  for(const text of ["只用文字讲讲单缝衍射","电子双缝实验遮住一条缝","双缝干涉，缝距 0.1 mm，缝宽 0.2 mm","请画出单缝衍射的菲涅耳近场图样"])
    assert.equal(instrumentPlan(text),undefined,text);
});
test("装置优先于曲线、比较表或流程图，提问方式不影响实验类型",()=>{
  for(const [kind,...phrases] of prompts)for(const lead of ["","讲一下","用实验演示一下","给我个可以调参数的图，看看"])
    for(const q of phrases.map(t=>lead+t)){
      assert.equal(instrumentIntent(q),kind,q);
      assert.equal(diagramCandidate(q,"auto"),false,q);
      assert.equal(conceptLab(q),null,q);
      assert.equal(instrumentPlan(q)?.args.type,kind==="duality"?"double_slit":kind,q);
    }
});

test("MCP 的题设、讲解步骤与实际渲染器使用同一个实验，公式可解析",()=>{
  for(const [, ...items] of prompts)for(const q of items){
    const plan=instrumentPlan(q);
    const result=evaluate(plan.args);
    assert.equal(result.status,"ok",q);
    new Script(result.html.match(/<script>([\s\S]+)<\/script>/)[1]);
    const body=instrumentBody(result.scene);
    assert.equal(lessonTargets(result.scene).length,body.split("\n\n").length);
    assert.doesNotMatch(body,/NaN|Infinity|undefined|null/);
    for(const [,math] of body.matchAll(/\$([^$]+)\$/g))katex.renderToString(math,{throwOnError:true});
    assert.deepEqual(lessonTargets(result.scene).map(x=>x.action.key),instrumentSteps(result.scene).map(a=>a[0]));
  }
});
test("数值、单位、追问、缺失条件和其他题型不会互相覆盖",()=>{
  const first=instrumentPlan("双缝干涉，缝距0.32 mm，波长640 nm，屏距2.4 m，求亮纹间距。");
  const r=evaluate(first.args);
  assert.equal(r.measurements.spacing,4.8);
  assert.equal(instrumentPlan("把这个双缝的波长换为530nm。",r.scene).args.parameters.distance,2.4);
  const example=instrumentPlan("光电效应，为什么再亮也打不出电子？");
  assert.equal(evaluate(example.args).measurements.energy,undefined);
  const limit=instrumentPlan("光电效应，金属逸出功为 2 eV，频率 700 THz，反向电压为 0.895 V。");
  assert.equal(evaluate(limit.args).measurements.collected,0);
  assert.ok(Math.abs(evaluate(instrumentPlan("光电效应，逸出功2 eV，光波长400nm，求遏止电压").args).measurements.energy-1.099605)<1e-5);
  for(const q of ["只用文字说明光电效应","一句话说明双缝","请用一句话解释偏振","把光电效应翻译成英文","光电效应中逸出功为2.5 eV，求最大初动能","波粒二象性和电子双缝有何联系","如何从原题求玻璃的折射率","双缝波长850nm","双缝缝距0.2mm或0.4mm哪一个更好","白光通过光栅和双缝有什么不同","光纤靠什么原理全反射","一列横波以3m/s向左传播","请用英文解释偏振","只给提示，波粒二象性","按题设给出双缝图，波长-500nm","把水换成玻璃会怎样折射","等温压缩带摩擦的活塞，求做功"])
    assert.equal(instrumentPlan(q),undefined,q);
  assert.equal(plotLesson("直线 y=mx-4 与抛物线 y=x² 什么时候有两个交点？让我自己拖。").args.inputs.variable,"m");
});
test("模型可选现有实验，不能编造字段、超范围参数或代替给定值",()=>{
  const q="单色光照在金属上会发生什么？";
  const plan={layout:"instrument",type:"photoelectric",parameters:{frequency:7,work:2}};
  assert.equal(suggestedInstrument(plan,q).args.type,"photoelectric");
  for(const parameters of [{work:1},{work:-1,frequency:7},{work:2,frequency:Infinity},{work:2,frequency:3,html:"x"}])
    assert.equal(suggestedInstrument({...plan,parameters},q),undefined);
  assert.equal(suggestedInstrument({...plan,type:"constructor"},q),undefined);
  assert.equal(suggestedInstrument(plan,"波长是600nm，"+q),undefined);
  assert.equal(suggestedInstrument(plan,"只用文字回答，"+q),undefined);
});
test("两种仪器分开存测量，切换装置时不相减",()=>{
  const r=evaluate(instrumentPlan("光的波粒二象性").args);
  const a=lightObservation({...r.defaults,panel:1,marked:1}),b=lightObservation({...r.defaults,panel:2});
  assert.equal(a.work,undefined);assert.equal(b.wavelength,undefined);
  assert.deepEqual(compareReadings({values:a},{values:b},r.quantities),[]);
  const rows=compareReadings({values:b},{values:{...b,reverse:3}},r.quantities);
  assert.equal(rows.find(r=>r.key==="reverse").delta,3);
});
