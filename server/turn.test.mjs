import test from "node:test";
import assert from "node:assert/strict";
import { runTurn } from "./turn.mjs";
import { emptyTurn, applyTurnEvent } from "../shared/turn-state.mjs";
import { searchPapers, linkPaperMarkers } from "./literature.mjs";

const call = (id, page) => ({
  id,
  name: "open_page",
  server: "whatif.library",
  arguments: { page },
});

test("画布通过校验后立刻准备讲解，确定性结构错误优先快速修正一次", async () => {
  const steps = [], events = [];
  let attempts = 0;
  const result = await runTurn({
    requestCanvas: true,
    signal: new AbortController().signal,
    describe: () => "建模",
    emit: event => events.push(event.type),
    onCanvas: (scene) => { assert.equal(scene.artifactId, "verified"); events.push("prepare-lesson"); },
    execute: () => ++attempts < 3 ? { error: true, repairCanvas: true, summary: "补控制参数" }
      : { artifactId: "verified", html: "<svg></svg>", summary: "核对通过" },
    next: (_, options) => {
      steps.push(options.planCanvas);
      return steps.length <= 3 ? { calls: [call(String(steps.length), steps.length)] } : { calls: [], text: "结论" };
    },
  });
  assert.deepEqual(steps, [true, true, false, false]);
  assert.deepEqual(events.slice(-3), ["tool-end", "prepare-lesson", "model-step"]);
  assert.equal(result.text, "结论");
  let live = applyTurnEvent(emptyTurn(), { type: "canvas-lesson", artifact: "verified", pending: true });
  assert.equal(live.canvasGuides.verified.pending, true);
  live = applyTurnEvent(live, { type: "canvas-lesson", artifact: "verified", pending: false, steps: [{ title: "入轨" }] });
  assert.deepEqual(live.canvasGuides.verified, { pending: false, steps: [{ title: "入轨" }] });
});
test("连续两次题意冲突后只进入正文，同批剩余画布保留回执且不执行", async () => {
  for (const batched of [false, true]) {
    const calls = ["1", "2", "3"].map(id => ({
      id, server: "visual", name: "compose_scene", arguments: { title: id },
    }));
    const executed = [];
    const result = await runTurn({
      requestCanvas: true, signal: new AbortController().signal, describe: () => "建模",
      next: (observations, options) => {
        if (!observations.length) return { calls: batched ? calls : calls.slice(0,1) };
        if (observations.length === 1) {
          assert.equal(options.planCanvas,true);
          return {calls:[calls[1]]};
        }
        assert.equal(options.final,true);
        assert.equal(options.planCanvas,false);
        assert.deepEqual(observations.map(o=>o.callId),batched ? ["1","2","3"] : ["1","2"]);
        return {calls:[],text:"按原题求解。"};
      },
      execute: ({id}) => {
        executed.push(id);
        return {error:true,summary:"冲突 "+id,repairCanvas:id==="1",stopCanvas:id==="2"};
      },
    });
    assert.deepEqual(executed,["1","2"]);
    assert.deepEqual(result.results,[]);
    if (batched) assert.equal(result.trace.at(-1).status,"skipped");
  }
});
test("重复采样的图形不能自动关闭讲解推理", async () => {
  await runTurn({
    requestCanvas:true, finishCanvas:true, signal:new AbortController().signal, describe:()=>"建模",
    execute:()=>({
      server:"visual",summary:"观察初始值",scene:{type:"dynamicScene"},verification:{ok:true},
      html:"<svg/>",artifactId:"figure",verified:{comparedFrames:2},
    }),
    next: (observations,options)=>{
      if (!observations.length) return {calls:[{id:"1",server:"visual",name:"compose_scene",arguments:{}}]};
      assert.equal(options.canvasAnswer,true);
      assert.equal(options.verifiedExplanation,false);
      return {calls:[],text:"说明理由。"};
    },
  });
});
test("超量批次与重复调用收束，每个调用 ID 仍收到对应结果", async () => {
  const calls = Array.from({ length: 12 }, (_, i) => call("a" + i, i + 1));
  const executed = [],
    events = [],
    steps = [];
  const result = await runTurn({
    signal: new AbortController().signal,
    describe: (c) => "第 " + c.arguments.page + " 页",
    emit: (event) => events.push(event),
    execute: (c) => {
      executed.push(c.id);
      return { summary: "页 " + c.arguments.page };
    },
    next: (observations, options) => {
      steps.push(options);
      if (steps.length === 1) return { calls };
      assert.equal(observations.length, steps.length === 2 ? 12 : 13);
      assert.deepEqual(
        observations.slice(0, 12).map((o) => o.callId),
        calls.map((c) => c.id),
      );
      if (steps.length === 2) return { calls: [call("duplicate", 1)] };
      assert.equal(options.final, true);
      assert.ok(options.note.includes("完成"));
      return { calls: [], text: "含引用的讲解" };
    },
  });
  assert.equal(executed.length, 8);
  assert.equal(result.trace.filter((t) => t.status === "skipped").length, 4);
  assert.equal(result.trace.at(-1).status, "cached");
  assert.equal(events.at(-1).final, true);
  assert.equal(result.text, "含引用的讲解");
});

test("论文阅读最多两批补读，某个工具失败仍能整理其他结果", async () => {
  let steps = 0;
  const out = await runTurn({
    reading: true,
    signal: new AbortController().signal,
    describe: () => "",
    execute: (c) => {
      if (c.id === "failed") throw Error("timeout");
      return { summary: "ok" };
    },
    next: (obs, { final }) => {
      steps++;
      if (steps === 1) return { calls: [call("failed", 1), call("ok", 2)] };
      assert.deepEqual(
        obs.slice(0, 2).map((o) => o.error),
        [true, false],
      );
      if (!final) return { calls: [call("last", 3)] };
      return {
        calls: [],
        text: "回答",
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          prompt_cache_hit_tokens: 4,
        },
      };
    },
  });
  assert.equal(steps, 3);
  assert.deepEqual(
    out.trace.map((t) => t.status),
    ["failed", "done", "done"],
  );
  assert.deepEqual(out.usage, {
    input: 10,
    output: 5,
    requests: 1,
    cachedInput: 4,
  });
});

test("画布已经可用时，长回答截断只补讲解，不重跑建模", async () => {
  let requests = 0;
  let builds = 0;
  const result = await runTurn({
    requestCanvas: true,
    signal: new AbortController().signal,
    describe: () => "生成画布",
    execute: () => {
      builds++;
      return { html: "<canvas></canvas>", summary: "经过边界两次" };
    },
    next: (observations, options) => {
      requests++;
      if (requests === 1) return { calls: [{ id: "build", server: "physics", name: "physics_build", arguments: {} }] };
      if (requests === 2) return { calls: [], finish: "length", text: "令……" };
      assert.equal(observations[0].has_view, true);
      assert.equal(options.canvasAnswer, false);
      assert.equal(options.synthesize, true);
      assert.equal(options.final, true);
      return { calls: [], text: "两次经过边界，间距由画布读出。" };
    },
  });
  assert.equal(requests, 3);
  assert.equal(builds, 1);
  assert.equal(result.trace[0].view, true);
  assert.equal(result.text, "两次经过边界，间距由画布读出。");
});

test("微积分讲解触及输出上限时用短整理完成当前图的讲解", async () => {
  const options = [];
  const result = await runTurn({
    requestCanvas: true,
    finishCanvas: true,
    signal: new AbortController().signal,
    describe: () => "定积分",
    execute: () => ({server:"math",artifactId:"integral",html:"<canvas></canvas>",summary:"参考积分为 0",verified:{type:"calculus"}}),
    next: (observations, state) => {
      options.push(state);
      if (!observations.length) return {calls:[{id:"a",server:"math",name:"math_build",arguments:{type:"calculus"}}]};
      if (options.length === 2) return {calls:[],finish:"length",text:""};
      return {calls:[],finish:"stop",text:"正负面积的代数和为 0。"};
    },
  });
  assert.equal(options[1].canvasAnswer,true);
  assert.equal(options[2].canvasAnswer,false);
  assert.equal(options[2].synthesize,true);
  assert.equal(result.trace.length,1);
  assert.equal(result.finish,"stop");
});

test("学科工具提供精确讲解时，与同一画布同时交付", async () => {
  let requests = 0;
  const result = await runTurn({
    requestCanvas: true,
    signal: new AbortController().signal,
    describe: () => "双磁区轨迹",
    execute: () => ({ html: "<canvas></canvas>", summary: "计算读数", explanation: "轨迹分五段。" }),
    next: () => {
      requests++;
      return { calls: [{ id: "build", server: "physics", name: "physics_build", arguments: {} }] };
    },
  });
  assert.equal(requests, 1);
  assert.equal(result.text, "轨迹分五段。");
  assert.equal(result.trace[0].view, true);
});

test("单画布进入正文时禁用修订，保留第一次验证通过的读数", async () => {
  const requests=[];
  let calls=0;
  const result=await runTurn({
    requestCanvas:true,finishCanvas:true,signal:new AbortController().signal,
    describe:()=> "立体几何",execute:()=>{
      calls++;
      return {server:"math",artifactId:"first",html:"<canvas></canvas>",summary:"角度 19.47122°",verified:{type:"spatial_construction"}};
    },
    next:(observations,options)=>{
      requests.push(options);
      if (!observations.length) return {calls:[{id:"a",server:"math",name:"math_build",arguments:{}}]};
      assert.equal(options.final,true);
      assert.equal(options.canvasAnswer,true);
      assert.equal(observations[0].summary,"角度 19.47122°");
      return {calls:[],text:"正文"};
    },
  });
  assert.equal(calls,1);
  assert.equal(requests.length,2);
  assert.equal(result.text,"正文");
});

test("停止信号阻止后续调用，取消也不会编造工具结果", async () => {
  const ctrl = new AbortController();
  let executed = 0;
  await assert.rejects(
    runTurn({
      signal: ctrl.signal,
      describe: () => "",
      next: () => ({ calls: [call("a", 1), call("b", 2)] }),
      execute: () => {
        executed++;
        ctrl.abort();
      },
    }),
    { name: "AbortError" },
  );
  assert.equal(executed, 1);
});

test("公开书目只收录有效 DOI，网络失败可恢复", async () => {
  const signal = new AbortController().signal,
    entries = [];
  const doi = "10.1109/fixture",
    keyword = { keywords: "video moment retrieval" };
  const res = await searchPapers(keyword, entries, signal, async (u) => {
    assert.equal(u.hostname, "api.crossref.org");
    return Response.json({
      message: {
        items: [
          { title: ["<i>Retrieval</i>"], DOI: doi },
          { title: ["bad"], DOI: "javascript:foo" },
          { title: ["appendix"], DOI: "10.1109/appendix", type: "component" },
        ],
      },
    });
  });
  assert.equal(entries.length, 1);
  assert.equal(
    linkPaperMarkers("**R1**、【R1】、R10 和 `R1`", entries),
    "**【R1】**、【R1】、R10 和 `R1`",
  );

  assert.equal(entries[0].title, "Retrieval");
  assert.equal(entries[0].url, "https://doi.org/" + doi);
  assert.equal(JSON.parse(res.summary)[0].key, "R1");
  assert.equal(
    (
      await searchPapers(keyword, entries, signal, () => {
        throw Error("timeout");
      })
    ).error,
    true,
  );
});

test("交错的工具进度按调用归位，停止保留已完成的证据与复用状态", () => {
  let turn = emptyTurn(1000);
  const emit = (type, at, fields) => {
    turn = applyTurnEvent(turn, { type, at, ...fields });
  };
  emit("tool-start", 1001, { id: "read", name: "open_page" });
  emit("tool-start", 1002, { id: "lab", name: "create_graph" });
  emit("tool-progress", 1003, {
    id: "lab",
    progress: { value: 1, total: 3, message: "绘制坐标轴" },
  });
  emit("tool-end", 1004, {
    id: "read",
    status: "done",
    details: { sources: [{ key: "S1", id: "doc", page: 1 }] },
  });
  emit("tool-end", 1005, {
    id: "reuse",
    status: "cached",
    details: { sources: [{ key: "S1", id: "doc", page: 1 }] },
  });
  emit("finished", 1008, { status: "stopped" });
  const [part] = turn.parts;
  assert.equal(turn.parts.length, 1);
  assert.deepEqual(
    part.tools.map((t) => [t.id, t.status]),
    [
      ["read", "done"],
      ["lab", "interrupted"],
      ["reuse", "cached"],
    ],
  );
  assert.deepEqual(
    [part.tools[1].started, part.tools[1].at, part.tools[1].progress.value],
    [1002, 1008, 1],
  );
  assert.deepEqual(turn.sources, [{ key: "S1", id: "doc", page: 1 }]);
});

test("微积分正文继续时保留已经完成的段落，只给后续请求补剩余讲解", async () => {
  const options = [];
  const timing = [];
  const result = await runTurn({
    requestCanvas: true,
    finishCanvas: true,
    focusedCalculus: true,
    signal: new AbortController().signal,
    describe: () => "定积分",
    execute: () => ({
      server: "math",
      artifactId: "derived",
      html: "<canvas></canvas>",
      summary: "正面积为 4",
      scene: { type: "calculus", inputs: { expression: "ln(x)", mode: "integral" }, parameters: { a: .5, b: 2, n: 8 } },
      measurements: { integral: .186, positive: .386, negative: .153, riemann: .187 },
      verified: { type: "calculus", values: { "正面积": { value: 4, unit: "" } } },
    }),
    onTiming: event => timing.push(event),
    next: (_, state) => {
      options.push(state);
      if (options.length === 1)
        return { calls: [{ id: "a", server: "math", name: "math_build", arguments: {} }] };
      if (options.length === 2) return { calls: [], finish: "length", text: "有向面积会抵消。\n\n未写完的公式 $" };
      return { calls: [], finish: "stop", text: "用原函数在上下限的差求积分。" };
    },
  });
  assert.equal(options[1].calculusAnswer.inputs.expression, "ln(x)");
  assert.equal(options[2].completed, "有向面积会抵消。");
  assert.strictEqual(options[1].calculusAnswer, options[2].calculusAnswer);
  assert.equal(timing.at(-1).continuation, true);
  assert.match(options[1].opening, /8 个矩形/);
  assert.match(result.text, /用正面积减去负面积大小。\n\n有向面积会抵消。\n\n用原函数在上下限的差求积分。$/);
  assert.equal(result.closingText, "用原函数在上下限的差求积分。");
  assert.equal(result.trace.length, 1);
});

test("定积分的预先建模失败时，不把未经过模型生成的工具消息传给模型", async () => {
  const firstCall = { id: "verified-calculus", server: "math", name: "math_build", arguments: {} };
  const timings = [];
  const turn = await runTurn({
    firstCall,
    signal: new AbortController().signal,
    describe: () => "定积分",
    execute: call => {
      assert.strictEqual(call, firstCall);
      return { error: true, summary: "请核实函数定义域。" };
    },
    onTiming: event => timings.push(event),
    next: observations => {
      assert.deepEqual(observations, []);
      return { calls: [], text: "请先确认积分区间内函数是否有定义。", finish: "stop" };
    },
  });
  assert.equal(turn.trace[0].status, "failed");
  assert.equal(timings.length, 1);
  assert.equal(turn.text, "请先确认积分区间内函数是否有定义。");
});
test("empty exhausted turns recover with existing evidence and no new tools",async()=>{
  const options=[], events=[];
  const result=await runTurn({
    requestCanvas:true,signal:new AbortController().signal,describe:()=>"",
    execute:async()=>{throw Error("recovery must not call tools");},emit:event=>events.push(event),
    next:async(_,optionsForTurn)=>{
      options.push(optionsForTurn);
      return options.length===1?{calls:[],text:"",finish:"length"}:{calls:[],text:"先比较两侧的水势。",finish:"stop"};
    },
  });
  assert.equal(options.length,2);
  assert.equal(options[1].final,true);
  assert.equal(options[1].synthesize,true);
  assert.equal(result.finish,"stop");
  assert.match(result.text,/先比较两侧的水势/);
  assert.ok(events.some(event=>event.phase==="recovering"));
});

test("相同参数重试只执行一次；相同原因两次拒绝后收束，保留每个调用的回执", async () => {
  for (const vary of [false, true]) {
    let attempts=0, steps=0;
    const result=await runTurn({
      requestCanvas:true, signal:new AbortController().signal, describe:c=>c.name,
      execute:()=>{attempts++;return {error:true,repairCanvas:true,summary:"分母在区间内可能为零"};},
      next:(seen,options)=>{
        if(++steps>4)assert.fail("修复没有按上限结束");
        if(options.final){
          assert.deepEqual(seen.map(x=>x.callId),["m1","m2"]);
          return {calls:[],text:"在断点处分段讨论。"};
        }
        return {calls:[{server:"math",name:"math_build",id:"m"+steps,arguments:{d:vary?steps:0}}]};
      },
    });
    assert.equal(attempts,vary?2:1);
    assert.equal(result.trace.length,2);
    assert.equal(result.trace[1].status,vary?"failed":"skipped");
    assert.match(result.text,/断点/);
  }
});

test("模型流中断仍保留已结算的 token 和请求次数",async()=>{
  const error=Object.assign(Error("interrupted"),{code:"MODEL_STREAM_INTERRUPTED"});
  await assert.rejects(runTurn({
    signal:new AbortController().signal,describe:c=>c.name,
    execute:()=>({summary:"ok"}),
    next:seen=>{
      if(seen.length)throw error;
      return {calls:[call("m1",1)],usage:{prompt_tokens:123,completion_tokens:82,prompt_cache_hit_tokens:42},timing:{attempts:2}};
    },
  }),e=>e===error);
  assert.deepEqual(error.turnUsage,{input:123,output:82,cachedInput:42,requests:2});
});

test("画布未通过且正文公式被截断，只补一次完整答案，失败时保留原段", async () => {
  for (const ending of ["stop","length","error"]) {
    let n=0;
    const events=[];
    const result=await runTurn({
      requestCanvas:true, signal:new AbortController().signal,
      emit:e=>events.push(e), describe:()=>"建图",
      execute:async()=>({error:true,stopCanvas:true,summary:"未通过"}),
      next:async(obs,opt)=>{
        if (++n===1) return {calls:[{id:"p",server:"visual",name:"compose_scene",arguments:{}}]};
        if (n===2) return {calls:[],finish:"length",text:"代入得到 $x="};
        assert.ok(opt.synthesize && opt.final && opt.replaceFragment);
        if(ending==="error")throw Error("连接失败");
        return {calls:[],finish:ending,text:"解得 3。"};
      }
    });
    assert.equal(n,3);
    assert.equal(result.finish,ending==="stop"?"stop":"length");
    assert.match(result.text,ending==="stop"?/^解得 3。/:/^代入得到/);
    assert.equal(events.filter(e=>e.type==="answer"&&e.text.includes("解得")).length,Number(ending==="stop"));
  }
});

test("有图、无图的截断补答沿用展示段号，重放只保留一份终稿且不丢开场", async () => {
  const {applyTurnEvent, emptyTurn}=await import("../shared/turn-state.mjs");
  for(const chart of [false,true]) for(const fail of [false,true]){
    let state=emptyTurn(0), seq=0, count=0;
    function emit(event){state=applyTurnEvent(state,{...event,seq:++seq,at:seq})}
    const result=await runTurn({
      requestCanvas:true,finishCanvas:true,signal:new AbortController().signal,emit,describe:()=>"图",
      execute:async()=>chart
        ? {html:"<svg/>",summary:"图已就绪",verified:{type:"dynamicScene",verification:{checked:true}}}
        : {error:true,stopCanvas:true,summary:"无法定位"},
      next:async(_,opt)=>{
        if(++count===1)return {calls:[{id:"scene",server:"visual",name:"compose_scene",arguments:{}}]};
        if(count===2){
          emit({type:"text",text:"旧稿待补"});
          return {calls:[],text:"旧稿待补",finish:"length"};
        }
        assert.equal(opt.replaceFragment,true);
        if(fail)throw Error("中断");
        return {calls:[],finish:"stop",text:"终稿回答"};
      }
    });
    emit({type:"answer",text:result.closingText??result.text});
    const shown=state.parts.filter(p=>p.kind==="text").map(p=>p.text).join("\n\n");
    assert.equal(shown,result.text);
    assert.ok(shown.includes(fail?"旧稿待补":"终稿回答"));
    assert.ok(!shown.includes(fail?"终稿回答":"旧稿待补"));
  }
});
