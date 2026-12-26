import assert from "node:assert/strict";
import test from "node:test";
import { maasTurn } from "./model.mjs";
import { stageTool } from "./stage-tool.mjs";
import { runTurn } from "./turn.mjs";

test("规划草稿不进入正文，未调用工具时单独生成文字答案", async () => {
  const seen = [], events = [];
  const query = "能让我拖动点，观察它的高度变化吗？";
  const emit = (e) => events.push(e);
  const next = maasTurn({
    query, history: [], memory: [], tools: [stageTool], emit,
    sceneFocus: { construct: true, interactive: true, method: "compose_scene", spatial: true },
  }, async (_, req) => {
    const body = JSON.parse(req.body);
    seen.push(body);
    const content = body.tools ? "draft: compose_scene request" : "高是顶点到对边所在直线的垂直距离。";
    const frame = (delta, finish_reason) => "data: " + JSON.stringify({ choices: [{delta, finish_reason}] }) + "\n\n";
    return new Response(frame({content}) + frame({}, "stop") + "data: [DONE]\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  });
  const result = await runTurn({
    next, emit, requestCanvas: true, signal: new AbortController().signal,
    execute() { assert.fail("no tool call was issued"); },
  });
  assert.match(result.text, /垂直距离/);
  assert.doesNotMatch(JSON.stringify(events), /draft:/);
  assert.equal(seen.length, 3);
  assert.equal(seen.at(-1).tools, undefined);
});

test("首次作局部修复，第二次失败才隔离无效草稿并保留原题和校验依据", async () => {
  const query="移动光源，测量投影长度";
  const seen=[], obs=[];
  const next=maasTurn({
    query,history:[],memory:[],tools:[stageTool],
    sceneFocus:{construct:true,interactive:true,method:"compose_scene",spatial:true}
  },async(_,r)=>{
    const body=JSON.parse(r.body);
    seen.push(body);
    const fn={name:body.tools[0].function.name,arguments:JSON.stringify({title:"废弃坐标"+seen.length})};
    return Response.json({choices:[{message:{role:"assistant",content:null,tool_calls:[
      {id:"tool"+seen.length,type:"function",function:fn}
    ]},finish_reason:"tool_calls"}]});
  });
  for(let i=0;i<3;i++){
    await next(obs,{planCanvas:true});
    obs.push({callId:"tool"+(i+1),server:"visual",tool:"compose_scene",error:true,summary:"约束冲突"+i});
  }
  assert.match(JSON.stringify(seen[1].messages),/废弃坐标1/);
  assert.deepEqual(seen[2].messages.map(m=>m.role),["system","user"]);
  const last=JSON.stringify(seen[2].messages);
  assert.doesNotMatch(last,/废弃坐标/);
  assert.ok(last.includes(query)&&last.includes("约束冲突0")&&last.includes("约束冲突1"));
});
