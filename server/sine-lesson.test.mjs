import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mathApp } from "../math-mcp/service.mjs";
import { domainUtilities } from "../math-mcp/domains/shared.mjs";
import { planeDomains } from "../math-mcp/domains/plane.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { sineLesson } from "./sine-lesson.mjs";

const question="画出 y=2sin(x+π/3) 和 y=sin(x) 的图像，让我拖动相位比较。";
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-9,String(a)+" ≠ "+String(b));

test("两条题给曲线保留幅值、相位符号、周期和平移方向",()=>{
  const {args,body}=sineLesson(question);
  assert.equal(args.parameters.phasePi,1/3);
  assert.deepEqual(args.inputs.reference,{amplitude:1,omega:1,phase:0,offset:0});
  assert.match(body,/向左平移/);
  const reversed=sineLesson("比较 y=sin(x) 和 y=2sin(x+π/3) 的图像。");
  assert.deepEqual(reversed.args,args);
  const fixed=sineLesson("固定 y=2sin(x+π/3)，画 y=sin(x) 的图像，拖动相位比较。");
  close(fixed.args.parameters.phasePi,0);close(fixed.args.inputs.reference.phase,Math.PI/3);
  const more=sineLesson("画出 f(x)=-3\\sin(2x-\\frac{\\pi}{4})+1 和 g(x)=2\\sin(2x)+1 的图像，拖动相位比较。");
  assert.equal(more.args.parameters.phasePi,-.25);assert.equal(more.args.parameters.amplitude,-3);
  const exact=evaluateDomain("sine_wave",more.args.parameters,more.args.inputs);
  close(exact.measurements.relativeShiftPi,1/8);
  const unequal=sineLesson("画 y=sin(2x+π/3) 和 y=sin(x)，比较相位。");
  assert.match(unequal.body,/周期不同/);
  assert.match(sineLesson("比较 y=sin(-x) 和 y=sin(x) 的图像。").body,/互为相反数，周期相同/);
  assert.equal(evaluateDomain("sine_wave",unequal.args.parameters,unequal.args.inputs).measurements.relativeShiftPi,undefined);
  for(const q of ["画 y=sin(x²+π/3) 和 y=sin(x)，比较相位","比较 y=2sin(x+π/3) 和 y=sin(x) 在 [0,π] 的图像","画 y=2sin(x+π/3) 和 y=sin(x)，比较并求交点","画 y=sin(x+π/0) 与 y=sin(x) 的图像比较","纯文字比较 y=sin(x+π/3) 与 y=sin(x) 的图像","比较 y=cos(x) 和 y=sin(x) 的图像","画 y=sin(x)、y=2sin(x) 与 y=3sin(x) 的图像比较","画 y=sin(x)+2x 和 y=sin(x) 的图像比较"])assert.equal(sineLesson(q),null,q);
});

test("拖动主曲线时，蓝线的每个采样点保持固定；同相位点横移与两曲线读数相符",()=>{
  const {args}=sineLesson(question);
  const model=planeDomains(domainUtilities(),args.inputs).sine_wave;
  const original=model.solve(args.parameters,args.inputs);
  const moved=model.solve({...args.parameters,phasePi:-.5},args.inputs);
  const neutral=model.solve({...args.parameters,phasePi:0},args.inputs);
  assert.equal(original.diagram.series[0].dash,true);
  assert.deepEqual(original.diagram.series[0],moved.diagram.series[0]);
  assert.notDeepEqual(original.diagram.series[1],moved.diagram.series[1]);
  for(const [x,y] of original.diagram.series[0].points)close(y,Math.sin(x));
  for(const [x,y] of moved.diagram.series[1].points)close(y,2*Math.sin(x-Math.PI/2));
  close(original.readings.find(r=>r.key==="functionValue").value,Math.sqrt(3));
  close(moved.readings.find(r=>r.key==="functionValue").value,-2);
  close(moved.readings.find(r=>r.key==="relativeShiftPi").value,.5);
  close(neutral.readings.find(r=>r.key==="valueDifference").value,0);
  const flat=model.solve({...args.parameters,omega:0},args.inputs);
  assert.equal(flat.readings.find(r=>r.key==="relativeShiftPi"),undefined);
  assert.throws(()=>model.solve(args.parameters,{reference:{omega:1}}),/参照曲线/);
  const single=evaluateDomain("sine_wave",{omega:2,phase:Math.PI/4});
  assert.equal(single.defaults.phase,Math.PI/4);assert.equal(single.defaults.phasePi,undefined);
});

test("通过 Streamable HTTP 创建、修改、恢复正弦比较，回传准确的读数",async t=>{
  const listener=mathApp().listen(0,"127.0.0.1");await once(listener,"listening");
  const client=new Client({name:"sine-phase-test",version:"1"},{capabilities:{}});
  t.after(async()=>{await client.close();await new Promise(r=>listener.close(r));});
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+listener.address().port+"/mcp")));
  const call=async(name,args)=>(await client.callTool({name,arguments:args})).structuredContent;
  const scene=await call("math_build",{...sineLesson(question).args,question});
  assert.equal(scene.status,"ok");assert.match(scene.html,/phasePi/);close(scene.measurements.functionValue,Math.sqrt(3));
  const edit=await call("math_revise",{scene:scene.scene,changes:{phasePi:.5},output:"compute"});
  assert.equal(edit.status,"ok");close(edit.measurements.functionValue,2);close(edit.measurements.referenceValue,0);
  assert.deepEqual(edit.scene.inputs,scene.scene.inputs);
  const reset=await call("math_revise",{scene:edit.scene,reset:true,output:"compute"});
  close(reset.measurements.relativeShiftPi,-1/3);assert.equal(reset.scene.version,scene.scene.version);
});
