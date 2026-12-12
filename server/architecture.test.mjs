import test from "node:test";
import assert from "node:assert/strict";
import { visualGoal, networkLesson, directedTransformer } from "./architecture.mjs";
import { conceptLab, conceptLesson, buildConceptArtifact, readConceptScene, diagramCandidate } from "./concept-lab.mjs";
import { attentionExample, topology, figureSnapshot } from "../labs/architecture.mjs";
import { explainFigure, guidedText, inspectAttention, outlineProgress } from "./guided-answer.mjs";
import { readCompletion } from "./stream.mjs";
import { emptyTurn, applyTurnEvent } from "../shared/turn-state.mjs";
import { presentationMode } from "./subject-tools.mjs";

const original="讲解一下transformer和attention？";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+" ≠ "+b);

test("conversational prefixes keep structures, numeric tools and opt-outs distinct",()=>{
  const topics=[
    ["transformer",["Transformer 和 Attention 的关系","Transformer是怎么工作的","Transformer 的架构","Attention Is All You Need 这篇论文的原理","Transformer里的交叉注意力","Transformer 解码时为什么看不见后面的词"]],
    ["unet",["U-Net 的架构"]],
    ["network",["ResNet 的跳跃连接","RAG 的数据流","Transformer 里面的 KV Cache","CNN 的结构","浏览器里 DNS 怎么工作","体循环和肺循环怎么连起来的","LoRA 怎么插进 Transformer"]],
    ["text",["只用文字讲讲 Transformer","先别画图，解释一下 Attention","我不想要图，告诉我 Transformer 是什么","用两句话解释注意力，不需要可视化","把Transformer的定义翻译成英文"]],
    ["numeric",["给我做一个8头 attention 的模拟","Attention 点积 32、d=64 计算结果","计算 Q=[1,0] 和 K=[0,1] 的点积","求 Transformer 的参数量，d=512"]]
  ];
  for(const [expected,questions] of topics) for(const question of questions)
    for(const lead of ["","我想知道","给我讲讲","请用图解释一下"]){
      const q=lead+question;
      const mode=presentationMode(q);
      const picked=conceptLab(q)?.kind??(diagramCandidate(q,mode)?visualGoal(q)??"layout":mode);
      if(expected==="numeric")assert.ok(!["transformer","network","layout"].includes(picked),q);
      else assert.equal(picked,expected,q);
    }
  assert.equal(conceptLab("白天沙滩比海水热，风为什么会从海面吹来？能展示一下夜晚的区别吗？").kind,"breeze");
});

test("everyday wording distinguishes diagram requests from short-answer constraints",()=>{
  for(const q of ["我烤面包时酵母起什么作用？用步骤图解释。","感应门如何知道我走过来了？画一张原理图。","血糖调节的两条反馈回路能帮我捋一下吗？","带我读懂大语言模型怎么生成一句话。"])
    assert.ok(diagramCandidate(q,presentationMode(q)),q);
  assert.equal(conceptLab("GPT 怎么生成一句话？").input.variant,"decoder");
  assert.equal(conceptLab("Transformer 里的残差连接是做什么的？").input.focus,"block");
  for(const q of ["用一句话概括 Transformer","讲讲自注意力，两句话就行","只用一句话解释大模型怎么生成一句话。"]){
    assert.equal(conceptLab(q),null);
    assert.equal(diagramCandidate(q,presentationMode(q)),false);
  }
});

test("joint questions start with both stacks, not a toy distribution",()=>{
  for(const q of [original,"讲解下一啊transformer和attention？","先讲 Transformer 整体再讲多头注意力","图解 Attention Is All You Need"]){
    const lab=conceptLab(q);
    assert.equal(lab.kind,"transformer");
    assert.equal(lab.input.variant,"classic");
    assert.equal(lab.input.focus,"overview");
    assert.equal(lab.defaults.panel,0);
    for(const key of ["encode","masked","cross","output"])assert.ok(lab.input.keys.includes(key));
    const scene=readConceptScene(buildConceptArtifact(lab).html);
    assert.deepEqual(scene.input,lab.input);
    assert.equal(scene.defaults.scale,1);
  }
});
test("topic, model family and explicit negative requests take precedence",()=>{
  const dec=conceptLab("GPT 是怎么生成下一个词的？");
  const enc=conceptLab("介绍一下 BERT 架构。");
  assert.equal(dec.input.variant,"decoder");
  assert.equal(enc.input.variant,"encoder");
  assert.ok(!enc.input.keys.includes("masked")&&!dec.input.keys.includes("cross"));
  assert.equal(conceptLab("给我讲下 Transformer 里的交叉注意力").defaults.mode,2);
  assert.equal(conceptLab("那为什么不能偷看未来词？",dec).input.variant,"decoder");
  assert.equal(conceptLab("讲讲注意力机制的 Q、K、V").defaults.panel,1);
  assert.equal(conceptLab("请用两个注意力头演示 Attention").kind,"attention");
  assert.equal(conceptLab("Attention 为什么除以根号d？d=64，点积16").kind,"curve");
  assert.equal(visualGoal("分析RAG从建库到回答要经过哪些模块？"),"network");
  assert.equal(visualGoal("讲解 ViT 的图像块是如何进入 Transformer 的"),"network");
  assert.equal(visualGoal("GPT 和 BERT 有什么区别？"),"compare");
  for(const q of ["别画图，解释 Transformer 和 Attention","把 Transformer 译成中文", "只用文字解释多头注意力"]){
    assert.equal(conceptLab(q),null);
    assert.equal(diagramCandidate(q,presentationMode(q)),false);
  }
  for(const q of ["Transformer 的源码报错怎么办？","讲解变压器 transformer 的输入电压", "我要调用GPT，怎么登录？"])assert.equal(conceptLab(q),null);
});
test("guided routes reference only visible controls and preserve the selected example",()=>{
  const lab=conceptLab(original);
  const spec={opening:"我们先从原文走到目标序列。",source:["猫","在","喝","水"],target:["The","cat","drinks","water"],
    steps:["encode","overview","masked","cross","output"].map(key=>({key,text:"从输入到输出，逐层阅读。"}))};
  const lesson=directedTransformer(lab,spec);
  assert.deepEqual(lesson.input.keys,["overview","encode","masked","cross","output"]);
  assert.deepEqual(lesson.input.source,spec.source);
  assert.deepEqual(directedTransformer(lab,{...spec,source:"猫 在 喝 水",target:"the cat drinks water"}).input,lesson.input);
  assert.deepEqual(directedTransformer(lab,{...spec,source:"猫在喝水"}).input,lesson.input);
  assert.equal(directedTransformer(lab,{...spec,target:"the cat just drinks water"}),null);
  assert.equal(directedTransformer(lab,{...spec,target:["We see","They walk","People go","Birds fly"]}),null);
  const steps=conceptLesson(lesson,"record").steps;
  assert.deepEqual(steps.map(s=>s.actions[0].key),lesson.input.keys);
  assert.deepEqual(steps.map(s=>s.bindings[0]),lesson.input.keys.map((_,i)=>"record-v"+(i+1)));
  for(const extra of [{steps:spec.steps.slice(1)},{source:["猫"]},{opening:"<script>alert(1)</script>"},{steps:[...spec.steps,spec.steps[1]]},{steps:[...spec.steps,{key:"absent",text:"不能引用这个模块"}]}])
    assert.equal(directedTransformer(lab,{...spec,...extra}),null);
});
test("a causal mask gates future positions before normalization, with two independent heads",()=>{
  for(const mode of [0,1,2])for(const head of [0,1])for(const mask of [0,1])for(const scale of [0,.8,1,4]){
    const rows=attentionExample(mode,head,mask,scale);
    rows.forEach(({query,K,V,weights,value,scores},i)=>{
      close(weights.reduce((s,x)=>s+x,0),1);
      for(const [j,key] of K.entries()){
        if(mode===1&&mask&&j>i){assert.equal(scores[j],-Infinity);assert.equal(weights[j],0);}
        else {
          close(scores[j],(query[0]*key[0]+query[1]*key[1])/Math.SQRT2);
          if(scale===0)close(weights[j],1/(mode===1&&mask?i+1:4));
        }
      }
      value.forEach((v,j)=>close(v,V.reduce((sum,row,k)=>sum+row[j]*weights[k],0)));
    });
  }
  assert.notDeepEqual(attentionExample(2,0,0)[1].weights,attentionExample(2,1,0)[1].weights);
});
test("linked follow-ups reflect the current cell, not the initial figure",()=>{
  const scene=conceptLab(original);
  const s={...scene.defaults,panel:1,mode:1,head:1,mask:1,row:1,column:3,scale:0};
  const a=figureSnapshot(scene,s);
  assert.deepEqual(a.weights,[.5,.5,0,0]);assert.deepEqual(a.contribution,[0,0]);
  assert.equal(a.focus,"因果自注意力 · 第 2 行");
  assert.equal(a.head,2);
  assert.deepEqual(figureSnapshot(scene,{...s,mask:0}).weights,[.25,.25,.25,.25]);
  assert.equal(figureSnapshot(scene,{...s,panel:2,token:2}).next,scene.input.target[2]);
});
test("attention check uses the selected row and only the matching original paragraph",()=>{
  const scene=conceptLab(original);
  const lesson=conceptLesson(scene,"owned");
  const s={...scene.defaults,panel:1,mode:1,head:1,row:1,column:1,scale:0};
  const a=inspectAttention(scene,s,lesson.steps,lesson.answer);
  assert.equal(a.figure.position,2);
  assert.deepEqual(a.figure.scores,[0,0,null,null]);
  assert.match(a.passage,/为什么要遮住未来/);
  assert.doesNotMatch(a.passage,/交叉注意力|前馈/);
  assert.match(a.explanation,/50\.0%, 50\.0%, 0\.0%, 0\.0%/);
  assert.deepEqual(a.figure.contribution,[.25,.3]);
  assert.deepEqual(a.figure.output,[0,.75]);
  const b=inspectAttention(scene,{...s,mask:0},lesson.steps,"");
  assert.equal(b.passage,null);
  assert.match(b.explanation,/25\.0%, 25\.0%, 25\.0%, 25\.0%/);
  assert.equal(inspectAttention(scene,scene.defaults,lesson.steps,lesson.answer),null);
});
test("generated branch and feedback diagrams are connected, bounded and inspectable",()=>{
  const spec={title:"信号与控制",opening:"输入经两条不同支路汇合。",nodes:["信号","左路","右路","汇总"].map(label=>({label,signal:"向量",text:"将读数传给下一模块。"})),
    edges:[[1,2],[1,3],[2,4],[3,4],[4,1]]};
  const lab=networkLesson(spec);
  const zeroBased=spec.edges.map(([a,b])=>[a-1,b-1]);
  const named=zeroBased.map(([a,b])=>({from:spec.nodes[a].label,to:spec.nodes[b].label}));
  for(const edges of [zeroBased,named,spec.edges.map(pair=>pair.map(String))])
    assert.deepEqual(networkLesson({...spec,edges}).input.edges,lab.input.edges);
  assert.equal(networkLesson({...spec,edges:[[0,1],[1,2],[2,4]]}),null);
  const view=topology(lab.input.nodes,lab.input.edges);
  assert.equal(view[1].y,view[2].y);assert.notEqual(view[1].x,view[2].x);
  assert.deepEqual(figureSnapshot(lab,{step:3}).upstream,["左路","右路"]);
  assert.deepEqual(figureSnapshot(lab,{step:3}).downstream,["信号"]);
  for(const edges of [[[1,2],[3,4]],[[1,3],[2,1],[4,7]],[[1,1],[2,3],[3,4]]])
    assert.equal(networkLesson({...spec,edges}),null);
});
test("streamed cue tags can straddle chunks and never invent IDs",()=>{
  const {steps}=conceptLesson(conceptLab(original),"artifact");
  const events=[], reader=guidedText(steps,e=>events.push(e));
  for(const char of "导语\n@1 图中的左路\n@987 不可用\n@2 另一条路\n@2 同一步")reader.push(char);
  const end=reader.end();
  assert.deepEqual(end.order,[0,1]);
  assert.equal(end.text,events.map(e=>e.text).join(""));
  assert.equal(end.text.includes("@"),false);
  assert.equal(end.text.match(/#canvas-/g).length,2);
});
test("tool previews reveal only completed visible labels, not JSON or reasoning",async()=>{
  const task={id:"plan",server:"visual",name:"plan",type:"tool-start"};
  const events=[], append=outlineProgress(task,event=>events.push(event),[["encode","编码器"]]);
  const content='{"opening":"先读整句","steps":[{"key":"encode"},{"key":"INVALID"}]}';
  const chunks=[{reasoning_content:"hidden"},...Array.from(content,c=>({content:c}))];
  const data=chunks.map((delta,i)=>"data: "+JSON.stringify({choices:[{delta,finish_reason:i===chunks.length-1?"stop":null}]})+"\n\n").join("");
  const packet=await readCompletion(new Response(data),()=>{}, {onStructuredText:append});
  assert.equal(packet.choices[0].message.content,content);
  assert.equal(events.length,2);
  assert.deepEqual(events[1].progress,{preview:"先读整句",chapters:["编码器"]});
  const turn=[task,...events].reduce(applyTurnEvent,emptyTurn());
  assert.equal(turn.parts[0].tools[0].progress.preview,"先读整句");
  assert.doesNotMatch(JSON.stringify(turn),/hidden|INVALID|opening/);
});
test("repeating a teaching question runs the model again and preserves requested depth",async()=>{
  const events=[], calls=[];
  const context={id:"c",q:original,effort:"max",history:[],user:{},memory:[]};
  const lab=conceptLab(original), {steps}=conceptLesson(lab,"new");
  const makeTurn=opts=>async()=>{
    calls.push(opts.effort);
    opts.emit({type:"reasoning",text:"hidden"});
    const text="给你一个新角度 "+calls.length;
    opts.emit({type:"text",text});
    return {text,finish:"stop",usage:{prompt_tokens:11,completion_tokens:7}};
  };
  const opts={context,emit:e=>events.push(e),makeTurn,signal:new AbortController().signal};
  for(let i=0;i<2;i++){
    const first=await explainFigure({...opts,lab,steps});
    const more=await explainFigure({...opts,solved:{title:lab.title,heading:"详解",explanation:first.text}});
    assert.equal(more.text,"给你一个新角度 "+(2*i+2));
  }
  assert.deepEqual(calls,["none","max","none","max"]);
  assert.doesNotMatch(JSON.stringify(events),/hidden/);
});
test("biology counts distinguish a supplied initial state and the later observation",()=>{
  assert.equal(conceptLab("2n=8，有丝分裂后期为什么会出现16条染色体？画给我看。").input.diploid,8);
  assert.equal(conceptLab("2n=8，有丝分裂后期出现18条染色体。")?.kind,undefined);
});
