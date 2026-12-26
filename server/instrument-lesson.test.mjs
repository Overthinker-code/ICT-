import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { Script } from "node:vm";
import { conceptLab, diagramCandidate } from "./concept-lab.mjs";
import { instrumentPlan, instrumentBody, instrumentIntent, instrumentRoute, suggestedInstrument, lacksPhysicalDimension } from "./instrument-lesson.mjs";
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

test("光子能量换算为频率，光强对照不改变单光子能量和阈值",()=>{
  const q="光电效应，金属逸出功是 2.5 eV，用光子能量 2 eV 的光照，光强提高十倍会怎样？";
  for(const [text,photon,factor,expected] of [
    [q,2,10,/没有光电子逸出/],
    ["单光子光电效应，光子能量2eV，逸出功2.5eV，光强翻倍会有光电子吗？",2,2,/没有光电子逸出/],
    ["光电效应，逸出功为2.5电子伏，用3电子伏的光子照射，光强变成原来的4倍。",3,4,/0\.5\\,/],
    ["光电效应，功函数=2.5eV，光子能量为2.5eV，光子通量增至两倍。",2.5,2,/恰在阈值/],
  ]){
    const {args}=instrumentPlan(text),p=args.parameters;
    assert.equal(p.work,2.5);assert.equal(p.brightness,100/factor);assert.equal(p.fluxFactor,factor);
    const before=evaluate(args),after=evaluate({...args,parameters:{...p,brightness:100}});
    assert.equal(before.status,"ok");assert.equal(after.status,"ok");
    assert.ok(Math.abs(before.measurements.photon-photon)<1e-10);
    assert.deepEqual(before.measurements,after.measurements);
    assert.equal(before.defaults.brightness,100/factor);assert.equal(before.defaults.fluxFactor,factor);
    const body=instrumentBody(before.scene);
    assert.match(body,expected);assert.match(body,new RegExp("变为原来的 "+factor+" 倍"));
  }
  for(const invalid of [q.replace("十倍","101倍"),q.replace("2 eV","25 eV"),q.replace("2 eV","-1 eV"),
    q.replace("金属逸出功是 2.5 eV，",""),q.replace("光子能量 2 eV","光子能量未知"),q+"同时频率为800THz",q+"多光子过程"]){
    assert.equal(instrumentPlan(invalid),undefined,invalid);
  }
});

test("折射率按光线方向排列，区分折射与全反射",()=>{
  const ref=instrumentPlan("光从空气射入折射率根号2的介质，和法线45度，折射角多少？");
  assert.match(instrumentBody(ref.args),/30°。折射光靠近法线/);
  const total=instrumentPlan("玻璃折射率1.6，入射角60°射向空气，能全反射吗？");
  assert.match(instrumentBody(total.args),/发生全反射/);
  for(const text of ["折射率1.6，入射角60°，求折射角","折射率1.6的玻璃射向空气，入射角95°，求折射角","折射率1.6的玻璃射向空气，与界面成60度，求折射角"])
    assert.equal(instrumentPlan(text),undefined,text);
});

test("双缝条纹间距预测不能覆盖题给的缝距",()=>{
  for(const text of ["500纳米的光，双缝隔0.5毫米，屏在2米外，亮纹间有几毫米？","双缝间隔0.5mm，波长500nm，屏距2m，条纹间距是1mm吗？"]){
    const r=evaluate(instrumentPlan(text).args);
    assert.equal(r.measurements.spacing,2);
  }
  assert.equal(instrumentPlan("双缝隔0.5毫米，屏在2米外，亮纹间有几毫米？"),undefined);
});

test("a shared state variable does not imply the same working medium",()=>{
  for (const q of ["密闭油管中的活塞两端处于平衡，调节面积观察压力。","两只液压缸活塞各受平衡力，会怎样运动？"])
    assert.notEqual(instrumentIntent(q),"piston");
  assert.equal(instrumentIntent("封闭空气中绝热活塞的回复力"),"piston");
});

test("只有能表达全部显式物理量的专用工具才优先保留",()=>{
  for(const query of ["入射角 60°，两种介质折射率分别为1和1.7","温差 30 K","5 m/s²","100 cm³","取3.2×10^8 m/s²"])
    assert.equal(lacksPhysicalDimension("refraction",query),false,query);
  for(const query of ["两相邻面距离 22 毫米","h=3.5cm","再施加 12 N 外力","横移100μm","历时20 ms"])
    assert.equal(lacksPhysicalDimension("refraction",query),true,query);
  assert.equal(lacksPhysicalDimension("photoelectric","波长480 nm"),false);
  assert.equal(lacksPhysicalDimension("no-such-tool","质量20g"),false);
});

test("多元件与串联过程转入自主建模，不能以单一元件的观察值代替整套装置",()=>{
  for (const q of [
    "将四块理想偏振片串接，画出各片出射光强",
    "线偏振光穿过一片偏振片，再穿过一片，两次各衰减多少？",
    "自然光正入射偏振片，怎么求透射光强？",
    "光在三种透明介质中发生折射，分别画每段光线",
    "入射角三十度，折射率 n₁=1、n₂=1.4、n₃=1.6，帮我画折射光线",
    "两个气室各有一只绝热活塞，平衡位置怎么比较",
    "先绝热压缩再等温膨胀，比较两个阶段的压强变化",
    "双缝后方放两个光屏，条纹间距如何比较",
    "两列简谐横波一起传播，如何观察各处位移",
  ]) {
    assert.deepEqual(instrumentRoute(q),{assembly:true},q);
    assert.equal(instrumentIntent(q),undefined,q);
    assert.equal(instrumentPlan(q),undefined,q);
  }
  const fallback={layout:"instrument",type:"polarization",parameters:{angle:40,intensity:10}};
  assert.equal(suggestedInstrument(fallback,"两块偏振片串联时，转动后一块会怎样"),undefined);
});

test("角度扫描、对照实验和既有复合实验保持原路由",()=>{
  for(const [q,type] of [
    ["线偏振光经过检偏器，比较三个不同角度的透射强度","polarization"],
    ["旋转偏振片，先转三十度，再转四十五度","polarization"],
    ["两种透明介质间，折射率 n₁=1、n₂=1.6，入射角从20调到40度","refraction"],
    ["封闭气体等温压缩与绝热压缩有什么区别","gas"],
    ["把透明塑料夹在两片偏振片之间看颜色","stress_optics"],
    ["双缝干涉和光电效应分别体现什么","duality"]
  ]) assert.deepEqual(instrumentRoute(q),{type},q);
});
