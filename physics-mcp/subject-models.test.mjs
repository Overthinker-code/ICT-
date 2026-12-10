import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {readFileSync} from "node:fs";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {models} from "./models.mjs";
import {solveCircuitNetwork} from "./circuit-network.mjs";
import {solveTrack} from "./track-rig.mjs";
import {makePhysicsVariant} from "./verified-exercises.mjs";
import {evaluate, physicsApp} from "./service.mjs";
import {physicalQuestion} from "./source-evidence.mjs";

const replays=JSON.parse(readFileSync(new URL("./replays.json",import.meta.url)));
const close=(a,b,eps=1e-9)=>assert.ok(Number.isFinite(a) && Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+" versus "+b);
const model=(type,params)=>models[type].solve(params);

test("双磁区由闭合条件反求宽度，并保持过界速度连续",()=>{
  const field=model("magnetic_gap",{offset:1.5,fieldRatio:2});
  close(field.observables.channelWidth,.75);
  close(field.observables.passageGap,Math.sqrt(3)/2);
  close(field.end,5*Math.PI/3+Math.sqrt(3));
  close(field.observables.leftArcTime,2*Math.PI/3);
  close(field.observables.rightArcTime,Math.PI/3);
  close(field.observables.driftTime,Math.sqrt(3)/2);
  const canvas=evaluate({type:"magnetic_gap",parameters:{offset:1.5,fieldRatio:2},output:"canvas"});
  assert.match(canvas.explanation,/左侧两段各扫过 \*\*120°\*\*，右侧一段扫过 \*\*120°\*\*/);
  assert.match(canvas.explanation,/闭合周期为 \*\*6\.97/);
  close(field.at(field.end).x,-1.5);close(field.at(field.end).y,0);
  for(const {t} of field.events.slice(1,-1)){
    const pre=field.at(t-1e-10),post=field.at(t);
    close(pre.vx,post.vx);close(pre.vy,post.vy);close(post.speed,1);
  }
  assert.equal(model("magnetic_gap",{offset:1.5,fieldRatio:2,gap:1}).observables.cycleTime,null);
});

test("圆弧出轨速度来自动能，粘连后的两物体在整段弹簧运动中保持同速",()=>{
  const a=solveTrack({title:"圆弧与弹簧",duration:.65,entry:{body:"a",radius:.4,gravity:10},
    bodies:[{id:"a",mass:.12,position:0,velocity:2*Math.sqrt(21)},{id:"b",mass:.36,position:.25,velocity:0},
      {id:"c",mass:.24,position:.95,velocity:0}],springs:[{a:"b",b:"c",restLength:.7,k:100}],
    collision:{restitution:0,stick:["a","b"]}},{});
  close(a.entry.exitSpeed,10);close(a.entry.support,31.2);
  close(a.springSpan[0],.2,.0003);
  const collision=a.events.find(e=>e.label.includes("粘连"));
  close(a.at(collision.t).v[0],2.5,.006);close(a.at(collision.t).v[1],2.5,.006);
  for(const f of a.frames.filter(f=>f.t>collision.t)) {close(f.x[0],f.x[1]);close(f.v[0],f.v[1]);}
});

test("同轨装置按输入组装弹簧、区段和碰撞，改参数时按原装置重新积分", () => {
  const rig = { title: "轨道构造", duration: 4,
    controls: { friction: { label: "动摩擦力", min: 0, max: 5, unit: "N" } },
    bodies: [{ id: "A", mass: 1, position: 0, velocity: 2.4 }, { id: "B", mass: 2, position: 2.8, velocity: 0 }],
    springs: [{ a: "B", anchor: 7.4, k: 7, restLength: 4.6 }],
    zones: [{ min: 3, max: 5, resistance: "friction", label: "粗糙区" }],
    collision: { restitution: .65 } };
  const original = evaluate({ type: "mechanics_track", rig, parameters: { friction: 1.6 }, output: "canvas" });
  assert.equal(original.status, "ok");
  assert.match(original.html, /轨道上拖动物体/);
  const [impact, zone] = original.events;
  assert.match(impact.label, /A 与 B 碰撞/);
  assert.match(zone.label, /B 进入粗糙区/);
  close(impact.t, 2.8/2.4, .004);
  const pointMass = evaluate({ type: "mechanics_track", parameters: { friction: 1.6 },
    rig: { ...rig, bodies: rig.bodies.map(body => ({ ...body, radius: .15 })) },
    source: { originalText: "质点 A 与质点 B 发生一维正碰。" } });
  close(pointMass.events[0].t, impact.t);
  assert.ok(pointMass.scene.rig.bodies.every(body => body.radius === undefined));
  const after = evaluate({ scene: original.scene, time: impact.t + .01 });
  close(after.measurements.v_A, -.24, .0001);
  close(after.measurements.v_B, 1.32, .002);
  const free = evaluate({ scene: original.scene, changes: { friction: 0 }, time: 1.8 });
  const rough = evaluate({ scene: original.scene, time: 1.8 });
  assert.ok(free.measurements.x_B > rough.measurements.x_B + .05);
  close(evaluate({ scene: free.scene, reset: true, time: 1.8 }).measurements.x_B, rough.measurements.x_B);
  assert.equal(evaluate({ type: "mechanics_track", rig: { ...rig, springs: [{ ...rig.springs[0], a: "C" }] },
    parameters: { friction: 1.6 } }).status, "needs_clarification");
});

test("江苏卷 16：双弹簧耦合守恒且复原顺序跨越临界质量比", () => {
  for (const stiffness of [1.5, 3, 8]) {
    for (const massRatio of [.02, .05, 1 / 11, .12, .24, .5]) {
      const data = model("coupled_spring_collision", { massRatio, stiffness });
      for (let sample = 0; sample <= 60; sample++) {
        const state = data.at(data.end * sample / 60);
        close(state.energy, .5 / massRatio);
        close(state.va + 1.2 * state.vs + state.vb / massRatio, 1 / massRatio);
        assert.ok(state.gap >= -1e-9);
      }
      const last = data.at(data.end);
      if (massRatio < 1 / 11) {
        close(last.gap, 0);
        assert.ok(last.length > 1);
        assert.equal(data.observables.restoredTime, null);
      } else {
        close(last.length, 1);
        if (massRatio > 1 / 11) {
          assert.ok(last.gap > 0);
          assert.equal(data.observables.firstRecontact, null);
        } else {
          close(last.gap, 0);
          close(data.observables.visiblePeakEach, 11 / 24);
          assert.equal(data.events.at(-1).label, "复原与二次碰撞同刻");
        }
      }
    }
  }
});

test("弹簧二维与三维视图使用同一物理结果，梯形磁场不可换成平行直边模型",()=>{
  const spatial=evaluate({...replays.examBounceRatio,output:"canvas"});
  const flat=evaluate({...replays.examBounceRatio,output:"canvas",presentation:"schematic"});
  assert.equal(spatial.presentation,"apparatus");
  assert.equal(flat.presentation,"schematic");
  assert.deepEqual(spatial.measurements,flat.measurements);
  assert.deepEqual(spatial.scene,flat.scene);
  const arguments_={type:"field_stages",output:"canvas"};
  physicalQuestion({server:"physics",name:"physics_build",arguments:arguments_},"按图画出粒子从梯形磁场斜边飞出的轨迹");
  assert.match(evaluate(arguments_).summary,/斜边磁场/);
});

test("两滑块用同一冲量更新，质量不等、弹性/粘连、原本远离与碰前后",()=>{
  for(const e of [0,.35,1]) {
    const data=model("collision_1d",{m1:1,m2:2,u1:3,u2:0,gap:1.5,restitution:e,duration:2});
    const pre=data.at(.5-1e-10),post=data.at(.5);
    close(post.x1,post.x2);close(pre.x1,post.x1);close(post.momentum,3);
    close(post.v1,1-2*e);close(post.v2,1+e);close(post.kinetic+post.dissipated,4.5);
    close(post.impulse,post.v2*2);close(post.dissipated,3*(1-e*e));
  }
  assert.deepEqual(model("collision_1d",{m1:1,m2:1,u1:-1,u2:1,gap:2,restitution:1}).events,[]);
});

test("2023甲卷24，实量反弹及符号定标独立验证；一次碰撞不损失水平分量",()=>{
  for(const e of [.4,.8,1]) {
    const h=1.25,sed=3.2,m=.4,g=10;
    const d=model("spring_rebound",{restitution:e,reboundHeight:h,energy:sed,mass:m,g});
    close(d.exitSpeed,4); close(d.hitTime,Math.sqrt(2*h/g)/e);close(d.firstRange,4*d.hitTime);
    const pre=d.at(d.hitTime-1e-11),post=d.at(d.hitTime),top=d.at(d.reboundPeak),start=d.at(0),last=d.at(d.end);
    close(pre.y,0);close(post.y,0);close(post.vy,-e*pre.vy);close(pre.vx,post.vx);close(top.y,h);close(top.vy,0);close(last.y,0);
    for(const s of [pre,post,top,last])close(s.kinetic+s.gravitational+s.dissipated,start.kinetic+start.gravitational);
    const normalized=model("spring_rebound_scaled",{restitution:e}),T=Math.sqrt(2*h/g);
    close(d.at(.37*T).y/h,normalized.at(.37).y);
    close(d.at(normalized.reboundPeak*T).x/(d.exitSpeed*T),normalized.at(normalized.reboundPeak).x);
  }
  const actual=evaluate(replays.examBounceRatio);
  close(actual.observables.launchHeight,25/16);close(actual.observables.firstRange,5/4);
  assert.equal(actual.quantities.firstRange.unit,"v₀T");assert.match(actual.summary,/Eₚ/);
  assert.equal(evaluate({type:"spring_rebound",parameters:{restitution:.8}}).status,"needs_clarification");
});

test("2023甲卷25，同落点逆解、磁场反转、动量/能量与已知量界限",()=>{
  for(const r of [1.5,3,4]) {
    const plus=model("induction_same_landing",{massRatio:r,fieldSign:1}), neg=model("induction_same_landing",{massRatio:r,fieldSign:-1});
    const p=plus.observables;close(p.pAfter+r*p.qAfter,r); close((p.pAfter*p.pAfter+r*p.qAfter*p.qAfter)/2,r/2);
    close(p.pExit,p.qAfter);close(plus.at(p.leaveP).px,1);close(plus.at(p.leaveQ).qx,1);
    close(plus.at(p.leaveP-1e-10).pv,p.qAfter);
    for(const t of [0,p.leaveP*.4,p.leaveP,p.leaveQ]) {
      const a=plus.at(t),b=neg.at(t);
      close(a.current,-b.current);close(a.force,b.force);close(a.pv,b.pv);
      close(a.heat,b.heat);close(a.pv*a.pv/2+a.heat,p.pAfter*p.pAfter/2);
    }
  }
  const ex=evaluate(replays.examRailRatio);assert.equal(ex.source,undefined);assert.equal(ex.scene.source.page,5);
  for(const [key,value] of Object.entries({pAfter:1.5,qAfter:.5,pExit:.5,heat:1,leaveQ:2}))close(ex.observables[key],value);
  assert.equal(evaluate({...replays.examRailRatio,parameters:{massRatio:.8,fieldSign:1}}).status,"needs_clarification");
  assert.equal(evaluate({...replays.examRailRatio,parameters:{massRatio:3,fieldSign:0}}).status,"needs_clarification");
});

test("2023甲卷20，圆筒交点定位、反射、磁场反向、零场/斜入射",()=>{
  for(const angle of [0,27,-40]) {
    const params={radius:1,mass:1,speed:Math.sqrt(3),charge:1,field:1,entryAngle:angle,arcs:7};
    const d=model("magnetic_cylinder",params);
    for(const e of d.events.slice(1)) {
      const p=d.at(e.t-1e-10),n=d.at(e.t);
      close(Math.hypot(n.x,n.y),1);close(n.speed,Math.sqrt(3)); close(p.x,n.x);close(p.y,n.y);close(p.tangent,n.tangent);
      if(!e.label.includes("出筒")) close(p.radial,-n.radial);
    }
    for(let n=0;n<=160;n++) {
      const p=d.at(n*d.end/160);
      assert.ok(Math.hypot(p.x,p.y)<=1+1e-9);close(Math.hypot(p.vx,p.vy),p.speed);
    }
  }
  const params={radius:1,mass:1,speed:Math.sqrt(3),charge:1,field:1};
  const a=model("magnetic_cylinder",params),b=model("magnetic_cylinder",{...params,charge:-1});
  assert.equal(a.observables.reflections,2);assert.equal(a.observables.exited,true);close(a.observables.wallAngle,120);
  close(a.at(.7).x,b.at(.7).x);close(a.at(.7).y,-b.at(.7).y);
  const straight=model("magnetic_cylinder",{...params,field:0,speed:2});close(straight.end,2);close(straight.at(.5).x,0);assert.equal(straight.at(.5).radial,null);
});

test("2023甲卷22，原测量曲线还原灯端点、切换电压表端点、拒绝外推与错误读数",()=>{
  const base=evaluate({...replays.lampMeasurement,output:"compute"}), r=base.samples[0];
  close(r.outerI,.5);close(r.lampCurrent,.499);close(r.innerV,6+1.5*.499);close(r.power,6*.499);
  const points=[[0,0],[3,.25],[6,.5]], internal=points.map(([u,i])=>[u+1.5*i,i]);
  const inner=models.lamp_meter.solve({ammeter:1.5,voltmeter:6000,lampVoltage:3,sourceWiring:2},internal);
  close(inner.at(0).outerI,.2505);close(inner.at(0).innerV,3.375);
  assert.equal(evaluate({...replays.lampMeasurement,parameters:{...replays.lampMeasurement.parameters,lampVoltage:7}}).status,"needs_clarification");
  assert.equal(evaluate({...replays.lampMeasurement,points:[[0,0],[0,1]]}).status,"needs_clarification");
});

test("分区场的边界时刻与速度连续，过多次界后电场功等于动能增量，磁场中速率恒定",()=>{
  const params={mass:1,charge:1,vx:2,ex:0,ey:0,eWidth:1,gap:1,field:1,bWidth:1,duration:3};
  const d=model("field_stages",params);
  close(d.events[1].t,.5);close(d.events[2].t,1);close(d.events[3].t,1+Math.PI/6);
  for(const e of d.events.slice(1)) {
    const before=d.at(e.t-1e-10),after=d.at(e.t);close(before.x,after.x);close(before.vx,after.vx);close(before.vy,after.vy);
  }
  for(const p of [{...params,field:4,ey:1,duration:8},{...params,charge:-1,field:0,ex:4,eWidth:3,duration:5},
    {...params,field:-2,ey:1,ex:2,gap:0,duration:5},{...params,charge:0,gap:0,field:5}]) {
    const track=model("field_stages",p);
    for(let n=0;n<90;n++) {const f=track.at(track.end*n/90);close(f.kinetic-track.observables.initialKinetic,f.work,1e-8);if(f.zone===2)close(f.fx*f.vx+f.fy*f.vy,0);}
  }
});

test("相邻水平场区中静止释放，远端相切不穿越，调参后重新判断",()=>{
  const parameters={mass:1,charge:-1,vx:0,ex:-1,ey:0,eWidth:2,gap:0,field:-1,bWidth:2,duration:4,vertical:1};
  const d=model("field_stages",parameters);
  assert.deepEqual(d.events.map(e=>e.label),["进入电场区","进入磁场区","与磁场远端边界相切"]);
  const contact=d.events.at(-1);
  close(contact.t,2+Math.PI/2);
  const at=d.at(contact.t);
  close(at.x,-2);close(at.y,-4);close(at.vy,0);
  assert.equal(d.at(contact.t+.1).zone,2);
  assert.equal(model("field_stages",{...parameters,ex:-.8}).events.length,2);
  const crossed=model("field_stages",{...parameters,ex:-1.2});
  assert.equal(crossed.events.at(-1).label,"进入无场区");
  assert.equal(crossed.at(crossed.events.at(-1).t).zone,0);
});

test("从静止和相切约束反求电场，演示尺度不会中断建模",()=>{
  const input={type:"field_stages",output:"compute",
    parameters:{mass:2,charge:3,vx:.1,ex:4,ey:0,eWidth:4,gap:1,field:2,bWidth:2,duration:1},
    source:{originalText:"匀强电场和匀强磁场，磁场垂直纸面向里。带电荷量为−q的粒子在电场上边界由静止释放，轨迹与磁场下边界相切。",
      uncertainties:["电场方向：从向下加速可知电场向上。","演示用等比数值，只用于画布。"]}};
  const d=evaluate(input), p=d.scene.parameters;
  assert.equal(d.status,"ok");
  assert.equal(p.charge,-3);
  assert.equal(p.field,-2);
  assert.equal(p.vertical,1);
  close(p.ex,-3);
  assert.equal(d.events.at(-1).label,"与磁场远端边界相切");
  close(d.events.at(-1).t,1.5+Math.PI/6);
  assert.match(d.scene.source.scaleNote,/演示/);
  const unclear=evaluate({...input,source:{...input.source,uncertainties:["图中磁场宽度看不清。"]}});
  assert.equal(unclear.status,"needs_clarification");
  const explicitConflict=evaluate({...input,source:{...input.source,originalText:input.source.originalText+"匀强电场方向向下。"}});
  assert.equal(explicitConflict.status,"needs_clarification");
  const sameWidth= "纸面上、下宽度均为2d的匀强电场和匀强磁场，磁场向里。带电荷量为−q的粒子在电场上边界从静止释放，轨迹与磁场下边界相切。"
    + "求：（1）匀强电场的场强；（2）粒子从 O 点运动到 P 点的时间。";
  const canvas={...input,output:"canvas",parameters:{...input.parameters,ey:-1,vy:.2},source:{originalText:sameWidth}};
  const derived=evaluate(canvas);
  assert.equal(derived.scene.parameters.ey,0);
  assert.equal(derived.scene.parameters.vy,0);
  assert.equal(derived.scene.parameters.gap,0);
  assert.match(derived.explanation,/竖直向上/);
  assert.ok(derived.explanation.includes(String.raw`\frac{(4+\pi)m}{2|q|B}`));
  assert.equal(evaluate({...canvas,question:"比较反向后的轨迹"}).explanation,undefined);
});

test("轴向圆管用开口位置终止，反射保留速率且法向速度反号",()=>{
  const parameters={radius:1,length:12,mass:1,charge:1,field:1,speed:1};
  const d=model("magnetic_channel",parameters);
  assert.equal(d.events.at(-1).label,"从另一端射出");
  assert.equal(d.observables.reflections,6);
  close(d.end,6*Math.PI);
  close(d.at(d.end).x,12);
  for(const event of d.events.slice(1,-1)) {
    const pre=d.at(event.t-1e-10),post=d.at(event.t);
    close(pre.x,post.x);close(post.y,-1);close(pre.vy,-post.vy);
    close(Math.hypot(post.vx,post.vy),1);
  }
  const reversed=model("magnetic_channel",{...parameters,field:-1});
  assert.equal(reversed.events[1].label,"碰上管壁");
  close(reversed.at(reversed.events[1].t).y,1);
  const straight=model("magnetic_channel",{...parameters,field:0});
  assert.equal(straight.observables.reflections,0);
  close(straight.end,12);
});

test("直流节点拓扑，有限内阻、理想安培表、开通/断开、稳态电容、重接支路",()=>{
  const input=replays.seriesParallelLab, network=input.network;
  let d=solveCircuitNetwork(input.parameters,[],network);
  close(d.at(0).totalCurrent,2.4);close(d.observables.powerResidual,0);close(d.at(0).probeCurrent,1.6);
  d=solveCircuitNetwork({...input.parameters,closed:0},[],network);
  close(d.at(0).totalCurrent,0);close(d.at(0).probeCurrent,0);
  d=solveCircuitNetwork({...input.parameters,ratio:.5},[],network);
  close(d.at(0).totalCurrent,12/(1+1/(1/3+1/12)));
  const simple={positive:"P",negative:"N",nodes:[{id:"P"},{id:"X"},{id:"N"}],probe:"A",branches:[
    {kind:"ammeter",id:"A",from:"P",to:"X",resistance:0},{kind:"resistor",id:"R",from:"X",to:"N",resistance:6},
    {kind:"capacitor",id:"C",from:"X",to:"N",capacitance:1e-5},
  ]};
  const ideal=solveCircuitNetwork({voltage:12},[],simple);
  close(ideal.at(0).probeCurrent,2);close(ideal.at(0).probeVoltage,0);close(ideal.topology.branches.find(b=>b.id==="C").charge,1.2e-4);
  const build=evaluate({...input,output:"compute"});
  const revised=evaluate({scene:build.scene,rewire:{branch:"R₂",to:"A"}});
  assert.equal(revised.status,"ok");assert.notEqual(revised.scene.version,build.scene.version);close(revised.observables.totalCurrent,12/7);
  assert.equal(evaluate({scene:revised.scene,reset:true}).scene.version,build.scene.version);
  assert.equal(evaluate({scene:build.scene,rewire:{branch:"R₂",to:"missing"}}).status,"needs_clarification");
  assert.throws(()=>solveCircuitNetwork({voltage:12},[],{...simple,branches:[...simple.branches,{id:"short",kind:"wire",from:"N",to:"P"}]}),/短接/);
  assert.throws(()=>solveCircuitNetwork({voltage:12},[],{...simple,branches:[...simple.branches,{id:"par",kind:"ammeter",from:"P",to:"X",resistance:0}]}),/唯一/);
});

test("留出失败后迁移验证：竖直半圆临界支持力、转折、提前脱轨及数值时刻",()=>{
  for(const alpha of [0,.18,.99,1,1.8,2.499,2.5,3.4]) {
    const d=model("spring_vertical_track",{energyRatio:alpha});
    for(let i=0;i<100;i++){
      const a=d.at(d.end*i/100);
      if(!a.flight)close(a.x*a.x+(a.y-1)**2,1);
      close(a.kinetic+a.potential,alpha);assert.ok(a.normal>=0);
      close(a.normal,a.flight?0:Math.max(0,a.speed*a.speed+1-a.y));
    }
    if(alpha>1&&alpha<2.5){const q=d.at(d.end);close(q.normal,0);close(Math.cos(q.angle*Math.PI/180),(2-2*alpha)/3);}
    if(alpha<1 && alpha>0){const last=d.at(d.end);close(last.angle,0);assert.ok(last.vx<0);}
  }
  close(model("spring_vertical_track",{energyRatio:2}).observables.maxHeight,50/27);
  const critical=evaluate({type:"spring_vertical_track",parameters:{critical:1}});
  close(critical.observables.topNormal,0);close(critical.observables.topSpeed,1);close(critical.samples.at(-1).inward,1);
  // Independent midpoint quadrature of dt/dθ for the critical case (finite integrand to π).
  const n=4000;
  let expected=0;for(let i=0;i<n;i++)expected+=Math.PI/n/Math.sqrt(3+2*Math.cos(Math.PI*(i+.5)/n));
  close(critical.duration,expected,2e-5);
  assert.equal(evaluate({type:"spring_vertical_track",parameters:{critical:1,energyRatio:1}}).status,"needs_clarification");
});

test("水柱实量与符号缩放，平抛水平反演与体积流量",()=>{
  const d=model("water_jet",{height:5,range:2,area:.001,g:10,direction:-1});close(d.end,1);close(d.at(.5).x,-1);close(d.at(.5).y,3.75);
  close(d.observables.flow,.002);const n=model("water_jet_scaled",{heightRatio:4,rangeRatio:3,areaRatio:2,direction:-1});
  close(n.end,2);close(n.observables.exitSpeed,1.5);close(n.observables.flow,3);close(n.at(n.end).y,0);close(n.at(n.end).x,-3);
});

test("可评分变式按题目结构选择，能量/反弹答案独立核对，种子可复现",()=>{
  const selection={body:"光滑水平桌面上，轻弹簧把球推出，第一次反弹，竖直分量大小变为碰撞前瞬间的4/5。"};
  const answers=new Set();
  for(const seed of [1,2,3,4,5,6,7,8]){
    const v=makePhysicsVariant(selection,seed), match=v.prompt.match(/质量为 ([\d.]+) kg.*势能为 ([\d.]+) J.*碰前的 ([\d.]+) 倍.*离地 ([\d.]+) m/);
    assert.ok(match);const [,m,e,r,h]=match.map(Number);
    close(r,.8);close(parseFloat(v.answer),Math.sqrt(2*e/m)*Math.sqrt(2*h/10)/r,1e-8);
    assert.equal(v.steps.at(-1).answer,v.answer);assert.equal(makePhysicsVariant(selection,seed).prompt,v.prompt);answers.add(v.prompt);
  }
  assert.ok(answers.size>1);assert.equal(makePhysicsVariant({body:"弹簧",uncertainty:"看不清单位"},1),null);
  assert.equal(makePhysicsVariant({body:"2023甲卷第24题"},1),null);
});

test("新增物理模型经 HTTP MCP 构造、校正来源/单位、复位、真题符号与无图计算",async t=>{
  const server=physicsApp().listen(0,"127.0.0.1");await once(server,"listening");
  const client=new Client({name:"exam-validation",version:"1"});
  t.after(async()=>{await client.close();await new Promise(resolve=>server.close(resolve));});
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:"+server.address().port+"/mcp")));
  const {tools}=await client.listTools();assert.equal(tools.length,2);
  assert.ok(tools[0].inputSchema.properties.type.enum.includes("field_stages"));
  const call=async(name,args)=>(await client.callTool({name,arguments:args})).structuredContent;
  for(const r of [replays.examRailRatio,replays.examBounceRatio,replays.bounceLab,replays.cylinderLab,replays.lampMeasurement,replays.twoBlocks,replays.seriesParallelLab,replays.piecewiseFields]){
    const calc=await call("physics_build",{...r,output:"compute"});assert.equal(calc.status,"ok");assert.equal(calc.html,undefined);
    const board=await call("physics_build",r);assert.equal(board.status,"ok");assert.ok(Buffer.byteLength(board.html)<3*1024*1024);
    assert.ok(board.parameterKeys.every(k=>Object.hasOwn(board.defaults,k)));assert.ok(board.measurementKeys.includes("t"));
    assert.ok(board.quantities[board.measurementKeys[0]]);assert.deepEqual(board.preferenceKeys,["fontSize"]);
  }
  const original=await call("physics_build",replays.examRailRatio);
  const flipped=await call("physics_revise",{scene:original.scene,changes:{fieldSign:-1},output:"compute"});
  close(original.samples[0].current,-flipped.samples[0].current);assert.equal(flipped.scene.source.page,5);
  const reset=await call("physics_revise",{scene:flipped.scene,reset:true});assert.equal(reset.scene.version,original.scene.version);
  const uncertain=await call("physics_build",{...replays.seriesParallelLab,source:{uncertainties:["两根交叉导线有接点吗？"]}});
  assert.equal(uncertain.status,"needs_clarification");assert.equal(uncertain.html,undefined);
});

test("斜面弹性接触从题设时刻开始，固定挡板后的碰撞与停驻遵守各自摩擦", () => {
  const result = evaluate({
    type:"mechanics_track", output:"canvas",
    rig:{title:"斜面",duration:7,incline:{angle:30,gravity:10},bodies:[
      {id:"P",mass:1,position:2,velocity:5},
      {id:"Q",mass:4,position:2,velocity:0,frictionRatio:1},
    ],walls:{left:0,restitution:1},collision:{restitution:1}},
  });
  const hits = result.events.filter(event=>event.label === "P 与 Q 碰撞");
  assert.equal(hits[0].t,0);
  assert.ok(hits.length >= 3);
  close(result.measurements.v_P,-3);
  close(result.measurements.v_Q,2);
  assert.ok(result.events.some(event=>event.label==="Q 停在斜面"));
  assert.match(result.explanation,/0\.20415 m/);
  assert.match(result.explanation,/0\.28/);
});

test("符号斜面题根据质量比设置挡板距离，保留先停后碰的顺序", async () => {
  const { symbolicInclineRig, repeatedIncline } = await import("./incline-collision.mjs");
  const text = "斜面装弹性挡板，P、Q两物块的质量分别为m和4m，Q静止。P沿斜面以v₀发生弹性碰撞。"
    + "Q与斜面间的动摩擦因数等于tanθ，P与斜面间无摩擦。两物块均可视作质点，Q的速度减为零之前P不会与之发生碰撞。";
  const initial=symbolicInclineRig(text);
  const result=solveTrack(initial.rig,initial.parameters);
  const first=repeatedIncline(result);
  assert.equal(first.staysUntilStop,true);
  assert.equal(first.afterFirstP,-.6);
  assert.equal(first.afterFirstQ,.4);
  const collisions=result.events.filter(event=>event.label.includes("与 Q 碰撞"));
  assert.ok(collisions.length>=3);
  assert.ok(result.events.some(event=>event.label==="Q 停在斜面" && event.t>collisions[0].t && event.t<collisions[1].t));
  const another=symbolicInclineRig(text.replace("4m","3m"));
  assert.equal(another.rig.bodies[1].mass,3);
  assert.equal(symbolicInclineRig(text+"已知倾角为30度。"),null);
});
