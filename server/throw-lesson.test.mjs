import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import katex from "katex";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { physicsApp, evaluate } from "../physics-mcp/service.mjs";
import { throwLesson } from "./throw-lesson.mjs";

const question="斜抛一个网球，初速 12 米每秒，仰角 30°，落地跟抛出等高，g 取 10。画轨迹，标出最高点和落点。";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);

test("首次斜抛规划实际通过 physics_build，保留原题以供后续调整",async t=>{
  const server=physicsApp().listen(0,"127.0.0.1");
  await once(server,"listening");
  const client=new Client({name:"projection-test",version:"1.0.0"});
  t.after(async()=>{
    await client.close();
    await new Promise(resolve=>server.close(resolve));
  });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+server.address().port+"/mcp")));
  const call=async(name,args)=>(await client.callTool({name,arguments:args})).structuredContent;
  const plan=throwLesson(question);
  near(plan.args.parameters.vx,6*Math.sqrt(3));
  near(plan.args.parameters.vy,6);
  const scene=await call("physics_build",plan.args);
  assert.equal(scene.status,"ok");
  assert.match(scene.html,/data-projectile="2"/);
  near(scene.duration,1.2);
  near(scene.samples.at(-1).x,7.2*Math.sqrt(3));
  assert.match(plan.body,/6\.24, 1\.8.*12\.47, 0/);
  const changed=await call("physics_revise",{scene:scene.scene,changes:{vx:6,vy:6*Math.sqrt(3)},output:"canvas"});
  near(changed.samples.at(-1).x,scene.samples.at(-1).x);
  near(changed.scene.original.parameters.vy,6);
  near(changed.duration,1.2*Math.sqrt(3));
});

test("非等高平抛、斜抛使用正根，与真实工具的落地时刻一致",()=>{
  for(const q of [
    "从高5米处平抛，初速8米每秒，g=10，画出轨迹。",
    "小球从 3.5 m 高处以 15 m/s 斜抛，仰角为 47 度，忽略空气阻力，重力加速度取 9.81 m/s²，求落点。",
    "小球离地高度为2米，初速度 v₀=10 m/s，与水平方向成 28° 抛出，取 g=9.8 m/s^2，标出最高点。",
    "从地面斜抛一个小球，初速度 20 m/s，仰角60°，g=9.8。画出落点。",
  ]){
    const plan=throwLesson(q);
    assert.ok(plan,q);
    const v=plan.args.parameters;
    const scene=evaluate(plan.args);
    assert.equal(scene.status,"ok");
    near(v.height+v.vy*scene.duration-v.g*scene.duration**2/2,0);
    const expressions=[...plan.body.matchAll(/(\${1,2})([^$]*?)\1/g)];
    assert.ok(expressions.length>7);
    for(const [,delim,expr] of expressions)katex.renderToString(expr,{throwOnError:true,displayMode:delim==="$$"});
  }
});

test("拒绝信息不足、互相冲突、超出工具范围和额外约束",()=>{
  for(const q of [
    question.replace("仰角 30°",""),question.replace("g 取 10",""),
    question.replace("落地跟抛出等高",""),question.replace("12 米每秒","90 米每秒"),
    question.replace("30°","90°"),question.replace("斜抛","平抛"),
    question.replace("初速","水平初速"),question.replace("米每秒","km/min"),question.replace("取 10","取 10 米每秒"),
    question.replace("落地跟抛出等高","离地 60 m 抛出"),question+"考虑空气阻力。",
    question+"途中经过一堵墙。",question+"比较 30° 和 60° 两次。",
    question+"两秒后在哪里？",question+"初始高度为 5 m。",question+"只给提示。",
    "原来的初速不变，把仰角换成 60°。能在原图上比较两条轨迹的射程和高度吗？",
  ])assert.equal(throwLesson(q),null,q);
});

import {angleRevision} from "./throw-lesson.mjs";
test("同一轨迹只改角度，保留初速、原题参照与起始高度",()=>{
  const original="斜抛一个网球，初速12米每秒，仰角30°，落地跟抛出等高，g取10。画轨迹，标出最高点和落点。";
  const q="原来的初速不变，把仰角换成60°，能在原图上比较两条轨迹的射程和高度吗？";
  const {args}=throwLesson(original), plan=angleRevision(q,original,args,"ref");
  assert.match(plan.body,/增加约 3.6 m，射程不变/);
  assert.ok(Math.abs(Math.hypot(...Object.values(plan.revision.changes))-12)<1e-7);
  assert.equal(plan.revision.sceneRef,"ref");
  assert.equal(angleRevision(q+"有空气阻力",original,args,"ref"),null);
  assert.equal(angleRevision(q,original,{...args,parameters:{...args.parameters,g:9.8}},"ref"),null);
});

test("识别离地长度和车速单位，避免将最高点高度当作初始高度",()=>{
  const q="从离地1200 mm处抛出小球，初速为54 km/h，仰角20°，g取10，标出最高点和落点。";
  const plan=throwLesson(q);
  near(plan.args.parameters.height,1.2);
  near(Math.hypot(plan.args.parameters.vx,plan.args.parameters.vy),15);
  const base=question.replace("米每秒","km/h");
  near(throwLesson(base).args.parameters.vy,12/3.6*.5);
  for(const s of ["最高点离地","落点离地"])assert.equal(throwLesson(q.replace("离地",s)),null);
});

test("修改角度时遇到附加设问、改变初态或输出限制，留给正常模型",()=>{
  const prior="抛出一只小球，初速12 m/s，仰角25°，离地高度1.6m，g=9.8。画出最高点和落点。";
  const scene=evaluate(throwLesson(prior).args).scene;
  const apply=q=>angleRevision(q,prior,scene,"scene-id");
  assert.ok(apply("初速度大小不变，把仰角改成38度，比较两条轨迹的射程和最高点。"));
  for(const more of ["只要结论","求落地速率","同时高度升高一米","改从地面发射","不要图",
    "初速也变了","求半秒时的切线","再画一个速度图","给点提示就好","再问个问题，月亮为什么会发光？"])
    assert.equal(apply("仰角变为42度，射程怎么变？"+more),null,more);
  assert.equal(apply("把仰角调成0.00001°，比较轨迹。"),null);
});

test("空白条件仅可做清楚标注的抛体演示，不能给残缺题目补数",()=>{
  for(const [q,distance] of [["演示斜抛运动",21.6],["给我画一下平抛轨迹",10],["想看小球斜向上抛的动画",21.6]]){
    const plan=throwLesson(q);
    assert.match(plan.args.source.scaleNote,/演示.+初速.+重力加速度/);
    assert.ok(plan.body.startsWith(plan.args.source.scaleNote));
    const scene=evaluate(plan.args);
    assert.equal(scene.status,"ok");
    near(scene.samples.at(-1).x,distance);
  }
  for(const q of ["斜抛怎么算射程？","演示斜抛运动，仰角30°","画斜抛轨迹，初速十米每秒","平抛运动飞行时间是多少？",
    "演示有风时的斜抛运动","只用文字解释斜抛运动","演示斜抛从高台落下","图中斜抛的轨迹"])
    assert.equal(throwLesson(q),null,q);
});
