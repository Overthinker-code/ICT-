import assert from "node:assert/strict";
import test from "node:test";
import { applyTurnEvent, emptyTurn, turnActivity } from "../shared/turn-state.mjs";

const frame = (turn,type,fields={}) => applyTurnEvent(turn,{type,at:turn.lastEventAt+100,...fields});
const start = () => emptyTurn(1000);
const steps = [
  { title:"先观察", bindings:["demo-v1"] },
  { title:"再比较", bindings:["demo-v2"] },
  { title:"最后核对", bindings:["demo-v3","demo-v4"] },
];
function canvas() {
  const run=frame(start(),"tool-end",{id:"draw",status:"done",view:true,details:{artifact:"demo"}});
  return frame(run,"canvas-lesson",{artifact:"demo",steps,pending:false});
}

test("只有工作流数据更新等待时间，连接保活和计时日志不算进度",()=>{
  let turn=frame(start(),"model-step",{step:1});
  turn=frame(turn,"model-progress",{at:5500});
  assert.equal(turn.lastEventAt,5500);
  assert.equal(turn.since,1100);
  for(const type of ["heartbeat","turn-timing","unknown"])
    assert.equal(frame(turn,type,{at:16000}),turn);
  const text=frame(turn,"text",{at:17350,text:"现在开始讲解。"});
  assert.equal(text.lastEventAt,17350);
  assert.equal(turn.lastEventAt,5500);
  assert.equal(text.since,1100);
});

test("推理信号不覆盖本轮真实阶段，也不将推理内容写入对话",()=>{
  for(const [flag,phase] of [["repair","repairing"],["planCanvas","building"],["canvasAnswer","explaining"],["final","synthesizing"],["plain","reasoning"]]){
    let turn=frame(start(),"model-step",{step:2,[flag]:true});
    turn=frame(turn,"reasoning",{text:"PRIVATE",reasoning_content:"PRIVATE"});
    assert.equal(turnActivity(turn).phase,phase);
    assert.doesNotMatch(JSON.stringify(turn),/PRIVATE/);
    assert.equal(turnActivity(frame(turn,"text",{text:"已核实"})).phase,"writing");
  }
  for(const phase of ["sourceReview","guiding","interpreting","planning"]){
    const turn=frame(start(),"phase",{phase});
    assert.equal(turnActivity(frame(turn,"reasoning")).phase,phase);
  }
  const retry=frame(frame(start(),"phase",{phase:"recovering"}),"model-step",{step:2,final:true});
  assert.equal(turnActivity(frame(retry,"reasoning")).phase,"recovering");
});

test("图解可先出，正文只依据当前段落和图解的真实绑定定位",()=>{
  let turn=frame(canvas(),"model-step",{step:7,canvasAnswer:true});
  turn=frame(turn,"phase",{phase:"guiding"});
  assert.equal(turnActivity(turn).figure,"demo");
  assert.equal(turnActivity(turn).hasText,false);
  turn=frame(turn,"text",{text:"先说要点。\n\n[看图](#canvas-demo-v"});
  assert.equal(turnActivity(turn).step,undefined);
  turn=frame(turn,"text",{text:"4) 最后核对"});
  assert.equal(turnActivity(turn).step,3);
  turn=frame(turn,"text",{text:"\n\n[看图](#canvas-demo-v1) 再回到开头。"});
  assert.equal(turnActivity(turn).step,1);
  for (const text of ["没有绑定的段落","[看图](#canvas-other-v1) 另一幅图","[看图](#canvas-demo-v9) 未知步骤"])
    assert.equal(turnActivity(frame(turn,"text",{text:"\n\n"+text})).step,undefined);
  const next=frame(turn,"phase",{phase:"interpreting"});
  assert.equal(turnActivity(next).phase,"interpreting");
  assert.equal(turnActivity(next).step,undefined);
  const resumed=frame(next,"text",{text:"\n\n再想一步"});
  assert.equal(turnActivity(resumed).phase,"supplement");
  assert.equal(resumed.parts.filter(p=>p.kind==="text").length,1);
});

test("正文先完成时等待实际步骤，旧图的迟到事件不会绑定到新图",()=>{
  let turn=frame(canvas(),"tool-end",{id:"redraw",status:"done",view:true,details:{artifact:"new"}});
  turn=frame(turn,"canvas-lesson",{artifact:"new",pending:true});
  turn=frame(turn,"canvas-lesson",{artifact:"demo",pending:false,steps});
  turn=frame(turn,"text",{text:"[看图](#canvas-demo-v2) 先前的讲解"});
  assert.equal(turnActivity(turn).step,undefined);
  turn=frame(turn,"answer",{text:"讲解完成。"});
  assert.equal(turnActivity(turn).phase,"linking");
  turn=frame(turn,"canvas-lesson",{artifact:"new",pending:false});
  assert.equal(turnActivity(turn).phase,"finishing");
});

test("并行任务按各自 id 更新，先完成的工具不会中断其他工具的可见状态",()=>{
  let turn=frame(start(),"tool-start",{id:"read",server:"whatif.library"});
  turn=frame(turn,"tool-start",{id:"art",server:"visual"});
  turn=frame(turn,"tool-progress",{id:"art",progress:{preview:"已明确观察对象"}});
  turn=frame(turn,"tool-end",{id:"read",status:"failed"});
  assert.equal(turn.phase,"tool");
  assert.equal(turnActivity(turn).running.progress.preview,"已明确观察对象");
  turn=frame(turn,"finished",{status:"stopped",reason:"已停止生成"});
  assert.equal(turnActivity(turn).phase,"stopped");
  assert.equal(turnActivity(turn).running,undefined);
  assert.deepEqual(turn.parts[0].tools.map(t=>t.status),["failed","interrupted"]);
  assert.equal(frame(turn,"text",{text:"迟到的文本"}),turn);
});

test("旧版保存的时间线缺失新字段时也能读出讲解状态",()=>{
  const older={parts:[],phase:"reasoning",figurePhase:"guiding",since:1200};
  assert.equal(turnActivity(older).phase,"guiding");
  assert.equal(turnActivity(null).phase,"preparing");
});
