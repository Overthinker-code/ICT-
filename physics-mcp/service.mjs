import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { models as classroomModels } from "./models.mjs";
import { circuitNetworkModel } from "./circuit-network.mjs";
import { landingExperiment } from "./measured_track.mjs";
import { attachStudioFrame } from "./studio/still.mjs";
import { repeatedIncline, explainRepeatedIncline } from "./incline-collision.mjs";
import { captureRig, solveTrack, trackReadings, trackRig } from "./track-rig.mjs";
import { renderTrack } from "./track-canvas.mjs";
import { bandedTrackType, bandedTrackTitle, bandedTrackFields, solveBandedTrack, bandedTrackExplanation } from "./banded-track.mjs";
import { parallelFieldExplanation, physicalQuestion } from "./source-evidence.mjs";
import { springRampType, springRampTitle, solveSpringRamp } from "./spring-ramp.mjs";
import { springRampRequest, springRampIntent, springRampExplanation } from "./spring-ramp-source.mjs";
import { formatNumber } from "./format.mjs";
import { springSurface, springStaticCoefficient, springConflict } from "./statement-plans.mjs";
import { render } from "./canvas.mjs";
import { isLight, lightMetadata } from "./studio/light.mjs";

const springRampFields={
  incoming:{label:"B 的入射速率",min:.01,max:120},
  common:{label:"第一次共速",min:.01,max:120},
  peakTime:{label:"从接触到第一次共速的时间",min:.01,max:30},
  travelA:{label:"A 共速前按题给的位移",min:0,max:1000,optional:true},
  slopeSin:{label:"斜面倾角正弦",min:.05,max:.97},
  mass:{label:"物块 A 的质量",min:.001,max:1000,optional:true},
  symbolic:{label:"采用符号单位",min:0,max:1,values:[0,1],defaultValue:0},
  attached:{label:"弹簧固定于 A=0 或 B=1",min:0,max:1,values:[0,1],defaultValue:0},
  g:{label:"重力加速度",min:.05,max:40,optional:true},
  peakRatio:{label:"题给第二次与第一次最高点之比",min:.1,max:2,defaultValue:1},
  rampFriction:{label:"斜面动摩擦因数",min:0,max:5,optional:true},
};
const models={...classroomModels,circuit_network:circuitNetworkModel,landing_momentum:landingExperiment,
  [springRampType]:{title:springRampTitle,fields:springRampFields},
  [bandedTrackType]:{title:bandedTrackTitle,fields:bandedTrackFields}};
const solverVersion = "1.1.0";
const text = z.string().trim().min(1).max(4000);
const numbers = z.record(z.string().max(40), z.number());
const sourceSchema = z.strictObject({
  reference: text.optional(), page: z.number().int().positive().optional(), question: text.optional(),
  materialId: z.string().max(128).optional(), measured:z.boolean().optional(), scaleNote:text.optional(), figure: text.optional(),
  known: z.array(text).max(20).optional(), targets: z.array(text).max(12).optional(),
  freeVariables: z.array(text).max(20).optional(), crop: z.tuple([z.number().nonnegative(),z.number().nonnegative(),z.number().positive(),z.number().positive()]).optional()
    .describe("裁剪框 [左,上,宽,高]，单位为源页图像像素"),
  originalText: text.optional(),
  landmarks: z.strictObject({
    release: z.string().trim().min(1).max(12).optional(),
    entry: z.string().trim().min(1).max(12).optional(),
    side: z.string().trim().min(1).max(12).optional(),
    top: z.string().trim().min(1).max(12).optional(),
  }).optional().describe("题图中释放点、半圆底点、侧点、顶点的原有字母。只填题图已给出的标签。"),
  uncertainties: z.array(text).max(12).optional().describe("只放题图无法辨认或题设互相矛盾、且无法用已知条件推出的信息。演示取值写 scaleNote，已知约束和待求量写 known 与 targets。"),
});
const trackType = "mechanics_track";
const typeSchema = z.enum([...Object.keys(models),trackType]);
const pointsSchema = z.array(z.tuple([z.number().min(-1e9).max(1e9),z.number().min(-1e9).max(1e9)])).max(250);
const versionSchema = z.string().regex(/^[a-f0-9]{24}$/);
const nodeId=z.string().trim().min(1).max(36);
const branchKinds=["wire","switch","resistor","rheostat","ammeter","voltmeter","capacitor"];
const networkSchema=z.strictObject({
  nodes:z.array(z.strictObject({id:nodeId,x:z.number().min(0).max(1).optional(),y:z.number().min(0).max(1).optional()})).min(2).max(24),
  branches:z.array(z.strictObject({
    id:nodeId,kind:z.enum(branchKinds),from:nodeId,to:nodeId,resistance:z.number().nonnegative().max(1e10).optional(),
    capacitance:z.number().positive().max(1000).optional(),closed:z.boolean().optional(),
  })).min(1).max(48),
  positive:nodeId,negative:nodeId,variable:nodeId.optional(),switchId:nodeId.optional(),probe:nodeId.optional(),
}).describe("直流连接表。相连端必须使用相同节点 ID。电阻单位 Ω、电容 F；x、y 可给原图归一化接点位置。variable、switchId 和 probe 分别指定变阻器、可拨开关及观测支路的 ID。");
const rewireSchema=z.strictObject({branch:nodeId,from:nodeId.optional(),to:nodeId.optional()});
const snapshotSchema = z.strictObject({
  type: typeSchema, parameters: numbers, points: pointsSchema, network:networkSchema.optional(), rig:trackRig.optional(), source: sourceSchema.optional(),
});
const sceneSchema = snapshotSchema.extend({
  version: versionSchema, original: snapshotSchema,
});
const common = {
  quality:z.enum(["interactive","studio"]).optional().describe("仅当用户明确要求 Blender 高清定帧时用 studio，并配合 canvas；默认实时交互。"),
  presentation:z.enum(["auto","schematic","apparatus"]).optional().describe("auto 根据物理模型选择。强调轨迹、场、原题示意构图用 schematic；有实体弹簧或台架且需要观察碰撞、装置关系时可用 apparatus。两种都实时交互；仅支持模型已有的视图。"),
  output: z.enum(["compute","canvas"]).default("compute").describe("讲现象、装置、过程或探索参数用 canvas。只需核算数值或明确纯文字才用 compute。"),
  time: z.number().nonnegative().optional().describe("通常用秒；有刻度归一化的时间单位见模型说明。静态模型使用 0。默认取初态、观测终点与关键事件。"),
};

const descriptions = Object.entries(models).map(([type,model]) =>
  type+" "+model.title+"："+Object.entries(model.fields).filter(([key,field])=>!isLight(type)||!field.optional||
    (type==="photoelectric"?["reverse","brightness"]:["marked","panel","duality","blocked","slitWidth"]).includes(key)).map(([key,{label,unit,min,max,values,defaultValue,optional}])=>key+"("+label+(unit?" / "+unit:"")+") "+(values?values.join("|"):"["+min+", "+max+"]")+(defaultValue===undefined?(optional?"，可选":""):"，默认 "+defaultValue)).join("，")
).join("\n") + "\nmagnetic_gap 适用左右两个同向出纸面磁区、中间无场、正粒子从左区平行边界向上发射。offset 是发射点到左边界距离除以左半径 mv₀/(qB)，fieldRatio 是右磁场除以左磁场，题设有回到 O 或周期条件时用 gap=0 反求通道。"
  + "\n双缝和光电效应共用光学台。光的波粒二象性用 double_slit、duality=1，光电管有给定条件时同时传入 work、frequency。单光子探测用 panel=1，两缝全开且路径可区分用 marked=1。遮住上缝或下缝用 blocked=1 或 2，不能同时标记。slitWidth 为单缝宽度，须小于缝距。只演示光电管用 photoelectric。概念演示可用注明的示例参数，求解时不要补造缺失题设。"
  + "\n简单两电阻并联用 circuit。题目没有仪表且忽略电源内阻时只传 voltage、r1、r2。没有电压表或电压表理想时省略 voltmeter，不得用大电阻代替。circuit_network 的电表省略 resistance 时视为理想。"
  + "\n沿长圆管轴线射入、管外是末端开口而不是返回侧孔时，用 magnetic_channel。明确给出垂直撞管壁且初速沿轴线时可传 parameters.normalIncidence=1 从 a、q、B、v 反求质量。符号量用可说明的比例，无需确认等比演示取值。"
  + "\nfield_stages 的竖直分区 vertical=1 时，vx、ex 指向下方为正，vy、ey 指纸面右方为正，测量仍用纸面向右 x、向上 y。电场与磁场相邻时 gap=0，静止释放时 vx=vy=0；相切时以求解器返回的相切事件为准，切点不发生穿越。题给符号时推导要保留符号，画布可标明演示单位后按相同的比例构建。"
  + "\nbanded_friction_track 适用两块短时正碰后进入周期性粗糙防滑带，P 初静止在第一条带左缘。按题给 massP、massQ、incoming（Q 碰前速率）、outgoingP（P 碰后速率）、gap（光滑段净宽）、width（防滑带宽）、friction、g 填写；Q 碰后速率和各区边界由工具计算。"
  + "\nspring_ramp_return 用于单根弹簧只在接触时压缩，两块第一次在光滑水平面上分离，A 上粗糙斜面并滑回，与仍在水平面的 B 再次弹性接触。直接填速度图或题干中的原始观测：incoming=B 入射，common=第一次速度图交点的共速，peakTime=接触到共速，travelA=这期间 A 的位移，slopeSin=斜面正弦。题给数值用 SI，并填 A 质量 mass；符号题用 m、v0、t0 为基准填系数，symbolic=1。attached=0 弹簧在 A、attached=1 在 B。模型由观测反求质量比、弹簧与摩擦，勿先猜。题给两次最高点高度之比用 peakRatio=第二次最高点高度/第一次最高点高度，两次等高则填 1。不得把坡脚距离、弹簧自然长度或符号单位当成缺失条件。";
const trackDescription = "\nspring_friction_track 适用水平面上物块从静止释放，与弹簧接触但不固定。全程粗糙用 roughFromStart=1，仅过原长后才粗糙用 0。分界位置不明时先确认。\nmechanics_track 可组合一维同轨运动。若现有专用解法与题设不符，按题组成 rig。支持任意若干物体、固定端或体间弹簧、不同轨道区段、墙和物体碰撞。给出 SI 值；物体位置和弹簧长度均按质心/固定端坐标；radius 是参与碰撞的半宽，按质点时省略。zones 的 resistance 为动摩擦力 N（若题给 μ，按法向力换算），加速度可叠加，左/右边界与碰撞各设恢复系数。斜面多物块采用 rig.incline={angle,gravity}，上坡向右；在各 body 独立填 frictionRatio=μ/tanθ，无摩擦为 0，摩擦等于沿斜面重力分力为 1。rig 自行计入斜面重力，不再填写相同的 acceleration。compression 弹簧只在压缩时作用。任意标量可引用 parameters 内的自定义数值，rig.controls 同名项目指定范围、标签和单位。固定题设数值可直接写在 rig 中。只建题目确认过的约束。";

function snapshotHash(snapshot, version = solverVersion) {
  return createHash("sha256").update(JSON.stringify([version,snapshot])).digest("hex").slice(0,24);
}

function canonical({type, parameters, points=[], network, rig, source}) {
  if (type===trackType) {
    if (!rig || network || points.length) throw Error("轨道力学使用 rig 描述物体、弹簧和区段。");
    return {type,parameters,points,rig:trackRig.parse(rig),...(source ? {source:sourceSchema.parse(source)} : {})};
  }
  if (rig) throw Error("rig 仅用于 mechanics_track。");
  const {fields}=models[type];
  if (type==="magnetic_channel" && Object.hasOwn(parameters,"normalIncidence")) {
    const {normalIncidence,...rest}=parameters;
    if (normalIncidence!==1 || !rest.speed) throw Error("法向碰壁条件需要确认初始速率并令 normalIncidence=1。");
    parameters={...rest,mass:Math.abs(rest.charge*rest.field)*rest.radius/rest.speed};
  }
  if(type==="spring_vertical_track" && Object.hasOwn(parameters,"critical")) {
    const {critical,...rest}=parameters;
    if(critical!==1 || (rest.energyRatio!==undefined && rest.energyRatio!==2.5))
      throw Error("请确认是恰好能沿内侧圆轨到达顶点，还是另给了弹性势能。");
    parameters={...rest,energyRatio:2.5};
  }
  if (network && type!=="circuit_network") throw Error("只有直流连接表模型接收 network 节点与支路。");
  if (network) {
    network=networkSchema.parse(network);
    const selected=network.branches.find(branch=>branch.id===network.switchId);
    if (parameters.closed===undefined && typeof selected?.closed==="boolean")
      parameters={...parameters,closed:Number(selected.closed)};
  }
  // Validate using the physical model’s supported parameter bounds.
  const missing=Object.keys(fields).find(key=>!fields[key].optional && fields[key].defaultValue===undefined && !Object.hasOwn(parameters,key));
  if (missing) throw Error("请确认"+fields[missing].label+(fields[missing].unit?"（"+fields[missing].unit+"）":"")+"。");
  const extra=Object.keys(parameters).find(key=>!Object.hasOwn(fields,key));
  if(extra) throw Error("该模型没有参数 "+extra+"。请核对题设与模型是否匹配。");
  const ordered=Object.fromEntries(Object.entries(fields).filter(([key])=>Object.hasOwn(parameters,key)).map(([key,{label,min,max,integer,values}])=>{
    const value=parameters[key];
    if (!Number.isFinite(value) || value<min || value>max || ((integer||key==="closed") && !Number.isInteger(value)))
      throw Error(label+"须在 "+min+" 至 "+max+" 之间"+(integer||key==="closed"?"且为整数":"")+"。");
    if (values && !values.includes(value)) throw Error(label+" 允许的取值为 "+values.join("、")+"。");
    return [key,value];
  }));
  if(points.length && !["experiment","lamp_meter","landing_momentum"].includes(type)) throw Error("请将测量点用于实验拟合、落点测量或灯泡伏安特性模型。");
  return {type,parameters:ordered,points,...(network?{network}:{}),...(source ? {source: sourceSchema.parse(source)} : {})};
}

function makeScene(snapshot, original=snapshot) {
  return {...snapshot, original, version:snapshotHash([snapshot,original])};
}

function launchSpeedFromSource(source) {
  const statement = source?.originalText?.normalize("NFKC");
  if (!statement) return undefined;
  // Read a literal SI speed from the transcribed equation. Require the unit
  // immediately after the radical so a longer expression cannot be truncated.
  const match = statement.match(/(?:\bv\s*_?\s*(?:\{\s*0\s*\}|0)\s*=|初速度\s*(?:为|=))\s*(?:(\d+(?:\.\d+)?)\s*(?:[×*·]\s*)?)?(?:√\s*(?:\(\s*(\d+(?:\.\d+)?)\s*\)|(\d+(?:\.\d+)?))|\\sqrt\s*\{\s*(\d+(?:\.\d+)?)\s*\})\s*m\s*\/\s*s(?![\w^])/i);
  if (!match) return undefined;
  const [, coefficient, grouped, bare, latex] = match;
  return Number(coefficient ?? 1) * Math.sqrt(Number(grouped ?? bare ?? latex));
}

const format = value => value == null ? "无" : formatNumber(value);
function evaluateSpringRamp(scene,args) {
  const p=scene.parameters;
  if (!p.symbolic && p.mass===undefined) throw Error("需要题给的物块 A 质量，符号题可使用基准质量。");
  const solved=solveSpringRamp(p);
  const time=args.time??0;
  if (!Number.isFinite(time)||time<0||time>solved.end) throw Error("请在当前轨迹时间范围内取值。");
  const unit=p.symbolic?{t:"t₀",x:"v₀t₀",v:"v₀",e:"mv₀²",m:"m"}:{t:"s",x:"m",v:"m/s",e:"J",m:"kg"};
  const metrics={
    compression:{label:"当前压缩量",unit:unit.x},
    exactCompression:{label:"题给位移推得的最大压缩",unit:unit.x},
    simCompression:{label:"第一次压缩的仿真峰值",unit:unit.x},
    firstSpringEnergy:{label:"第一次最大弹性势能",unit:unit.e},
    massB:{label:"物块 B 的质量",unit:unit.m},
    firstHeight:{label:"第一次最高点高度",unit:unit.x},
    secondHeight:{label:"第二次最高点高度",unit:unit.x},
    speedReturn:{label:"滑回水平面速率",unit:unit.v},
    secondOutgoing:{label:"A 第二次分离速率",unit:unit.v},
    inferredMu:{label:"由题设反求的摩擦因数",unit:""},
  };
  const controls={rampFriction:{label:"斜面动摩擦因数",min:0,max:Math.max(1.2,solved.readings.inferredMu*1.4),unit:""}};
  const values={...p,rampFriction:solved.readings.friction};
  const note="坡脚位置和弹簧原长为演示布局；速度图按理想胡克弹簧计算，题给位移反求值另列。"+
    (p.symbolic?"时间、速度、位移分别以 t₀、v₀、v₀t₀ 为单位。":"单位为秒、米、千克和焦耳。");
  const view=solved.at(time);
  const readings={...solved.readings,compression:view.compression};
  const measurements={...trackReadings(view,solved.bodies),...Object.fromEntries(Object.keys(metrics)
    .filter(key=>Number.isFinite(readings[key])).map(key=>[key,readings[key]]))};
  const quantities={...metrics,...controls,t:{label:"实验时刻",unit:unit.t},
    x_A:{label:"A 沿轨位置",unit:unit.x},x_B:{label:"B 沿轨位置",unit:unit.x},
    v_A:{label:"A 沿轨速度",unit:unit.v},v_B:{label:"B 沿轨速度",unit:unit.v},
    kinetic:{label:"总动能",unit:unit.e},springEnergy:{label:"当前弹簧势能",unit:unit.e}};
  const summary=[...Object.entries(metrics).filter(([key])=>Number.isFinite(readings[key]))
    .map(([key,m])=>m.label+" = "+format(readings[key])+" "+m.unit),solved.terminal||note].join("\n");
  const verified = !args.scene && !solved.terminal &&
    springRampIntent([args.question,scene.source?.originalText].filter(Boolean).join(" ")) &&
    !/假如|改成|改为|另外|拓展|变式/.test(args.question??"");
  return {status:"ok",topic:"physics",title:springRampTitle,scene,solverVersion,summary,timeUnit:unit.t,
    measurements,quantities,measurementKeys:Object.keys(measurements),duration:solved.end,events:solved.events,
    samples:solved.events.map(event=>({...trackReadings(solved.at(event.t),solved.bodies),event:event.label})),
    defaults:values,parameterKeys:Object.keys(controls),preferenceKeys:[],
    ...(args.output==="canvas"&&{html:renderTrack({title:springRampTitle,metrics,controls,note},values,time,null,true),
      ...(verified&&{explanation:springRampExplanation(p,solved)})})};
}
function evaluateTrack(scene,args) {
  const banded=scene.type===bandedTrackType;
  const capture=scene.type==="spring_capture_track";
  const fields=models.spring_capture_track.fields;
  const parameters=capture?{g:fields.g.defaultValue,...scene.parameters}:scene.parameters;
  const incoming=banded?{title:bandedTrackTitle, controls:bandedTrackFields, banded:true}:capture?captureRig(parameters,fields):scene.rig;
  // Preserve stored fingerprints. Horizontal tracks cannot use a unit based
  // on the downslope component of gravity.
  const rig=incoming?.scale==="slope"&&!incoming.incline?{...incoming,scale:undefined}:incoming;
  const result=banded?solveBandedTrack(parameters):solveTrack(rig,parameters);
  const incline=scene.type===trackType?repeatedIncline(result):null;
  const time=args.time ?? 0;
  if (!Number.isFinite(time) || time<0 || time>result.end)
    throw Error("请输入 0 至 "+format(result.end)+" s 范围内的时刻。");
  const normalized=rig.scale==="slope";
  const units=normalized
    ? {time:"v₀/(g sinθ)",position:"v₀²/(g sinθ)",velocity:"v₀",energy:"mv₀²"}
    : {time:"s",position:"m",velocity:"m/s",energy:"J"};
  const quantities={...rig.controls,t:{label:"实验时刻",unit:units.time},kinetic:{label:"总动能",unit:units.energy},
    springEnergy:{label:"弹簧总势能",unit:units.energy}};
  for (const body of result.bodies) {
    quantities["x_"+body.id]={label:body.label+" 位置",unit:units.position};
    quantities["v_"+body.id]={label:body.label+" 速度",unit:units.velocity};
  }
  const observed={...result.readings};
  if (banded) Object.assign(quantities, {
    collisionLoss:{label:"碰撞机械能损失",unit:"J"},
    stopTimeP:{label:"P 停止时间",unit:"s"},
    stopPositionP:{label:"P 停止位置",unit:"m"},
    outgoingQ:{label:"Q 碰后速度",unit:"m/s"},
  });
  if(result.entry) {
    observed.entrySpeed=result.entry.exitSpeed;observed.entrySupport=result.entry.support;
    quantities.entrySpeed={label:"离开圆弧速率",unit:"m/s"};
    quantities.entrySupport={label:"圆弧末端支持力",unit:"N"};
  }
  for(const [i,span] of result.springSpan.entries()) {
    const key="springSpan"+(i+1);observed[key]=span;quantities[key]={label:"弹簧 "+(i+1)+" 观测长度差",unit:"m"};
  }
  const limits=banded ? "从两物块正碰时刻起计时。每条防滑带内按恒定动摩擦力逐段解析计算，光滑段匀速。" : capture ? "双圆弧无摩擦入轨，第一滑块与弹簧一端滑块粘连后振动。未给的弹簧原长和碰前平轨距离只取示意值。" :
    result.incline
      ? "沿斜面的一维模拟：重力沿斜面分量和各物块摩擦单独计入，碰撞使用题设恢复系数。事件时刻为数值近似。"
      : "一维轨道数值模拟。弹簧按胡克定律计算，分区阻力按恒定库仑阻力处理，接触使用所给恢复系数。事件时刻为数值近似。";
  const samples=(args.time===undefined?[0,...new Set(result.events.slice(0,5).map(e=>e.t)),result.end]:[time])
    .map(t=>trackReadings(result.at(t),result.bodies));
  const summary=[limits,...(incline?[explainRepeatedIncline(incline,normalized)]:[]),...Object.entries(observed).map(([key,n])=>quantities[key].label+" "+format(n)+" "+quantities[key].unit),...result.events.slice(0,8).map(e=>format(e.t)+" "+units.time+" · "+e.label),
    ...samples.map(({t,...values})=>"t="+format(t)+" "+units.time+"，"+Object.entries(values).map(([k,v])=>quantities[k].label+" "+format(v)+" "+quantities[k].unit).join("，"))].join("\n");
  const measurements={...trackReadings(result.at(time),result.bodies),...observed};
  return {title:rig.title,topic:"physics",status:"ok",summary,samples,duration:result.end,events:result.events,
    scene,solverVersion,timeUnit:units.time,assumptions:[limits],measurements,measurementKeys:Object.keys(measurements),quantities,
    defaults:parameters,parameterKeys:Object.keys(parameters),preferenceKeys:[],
    ...(args.output==="canvas" && {presentation:"schematic",html:renderTrack(rig,parameters,time,capture?fields:null),...(incline && { explanation: explainRepeatedIncline(incline,normalized) }),...(banded && { explanation: bandedTrackExplanation(parameters,result) })})};
}
const equations = {
  magnetic_gap: [
    "令 r₁=mv₀/(qB)，右侧 B 为左侧的 k 倍，则 r₂=r₁/k。",
    "设 c=1−(发射点至左边界距离)/r₁，s=√(1−c²)，α=arccos c。两次穿过右边界的间距为 2sr₂。",
    "完整顺序是左侧 α 圆弧、向右漂移、右侧一整段 (2π−2α) 圆弧、向左漂移、左侧 α 圆弧。左侧在发射与返回各占一段。",
    "闭合时 d/r₁=(1/k−1)s²/c。以 m/(qB) 为时间单位，T=2α+(2π−2α)/k+2(d/r₁)/s。",
  ],
  coupled_spring_collision: [
    "m/M=r ⇒ v_A/v₀=2/(1+r)，v_B/v₀=(1−r)/(1+r)。侧球总质量为 6m/5，耦合组三球质心速度是 5v_A/11。",
    "若最大伸长前未再碰，相对速度首次为零时每根弹簧势能为 6mv₀²/[11(1+r)²]。",
    "复原时 A 回到耦合组质心，恰好再碰要求 v_B=5v_A/11 ⇒ m/M=1/11。",
  ],
  landing_momentum:["等高平抛：位移=vT","m₁·OP=m₁·OM+m₂·ON（距离沿选定正方向取符号）"],
  spring_vertical_track:["α=E/(mgR)","v²/(gR)=2α−2(1−cosθ)","N/(mg)=v²/(gR)+cosθ","恰能到顶条件 N顶=0 ⇒ E/(mgR)=5/2，v顶=√(gR)"],
  water_jet:["t=√(2h/g)","v₀=d/t=d√(g/(2h))","Q=S v₀"],
  water_jet_scaled:["T=√(2h/g)","V=d√(g/(2h))","Q₀=SV；相对流量依次随截面积与射程成正比，随落差平方根成反比"],
  spring_rebound:["v₀=√(2Eₚ/m)","H=h/e²","t₁=√(2h/g)/e","R=v₀t₁"],
  spring_rebound_scaled:["v₀=√(2Eₚ/m)","T=√(2h/g)","H/h=1/e²","R/(v₀T)=1/e"],
  induction_same_landing:["r=mQ/mP，τ=mP R/(B²ℓ²)","uP/v₀=2r/(1+r)，uQ/v₀=(r−1)/(1+r)","等高同落点 ⇒ vP,出=uQ",
    "dvP/dx=−1/τ，d=(uP−uQ)τ，tQ=d/uQ","Q焦=mP(uP²−uQ²)/2"],
  lamp_meter:["A 外接：U示=U灯，I示=I灯+U灯/RV","A 内接：U示=U灯+RA I灯，I示=I灯"],
  collision_1d:["J=(1+e)(uA−uB)mA mB/(mA+mB)","vA=uA−J/mA，vB=uB+J/mB"],
};
function magneticGapExplanation(parameters, observables) {
  const { offset, fieldRatio } = parameters;
  const { leftAngle, rightAngle, leftArcTime, rightArcTime, driftTime, passageGap, channelWidth, closes, cycleTime, returnOffset } = observables;
  const left = format(leftAngle * 180 / Math.PI), right = format(rightAngle * 180 / Math.PI);
  const ratio = format(fieldRatio), width = format(channelWidth);
  return [
    "### 轨道半径和两次过界的位置",
    "记左磁场为 $B$，两侧磁感应强度之比为 $k$。洛伦兹力提供向心力，因此左、右轨道半径分别是 $r_1=mv_0/(qB)$ 和 $r_2=r_1/k$。",
    "设 $c=1-x_O/r_1$，其中 $x_O$ 是发射点到左边界的距离。令 $s=\\sqrt{1-c^2}$、$\\alpha=\\arccos c$。右侧圆弧在同一边界上的两个交点相距 $2sr_2$。按当前参数 $x_O/r_1="+format(offset)+"$、$k="+ratio+"$，两次穿越右边界相距 **"+format(passageGap)+" $r_1$**。",
    "### 五段轨迹和用时",
    "粒子先在左侧转过 $\\alpha$，向右匀速漂移，在右侧转过 $2\\pi-2\\alpha$，再向左匀速漂移，最后在左侧转过 $\\alpha$。当前左侧两段各扫过 **"+left+"°**，右侧一段扫过 **"+right+"°**。",
    "设无场带宽度为 $d$。漂移的水平速率为 $v_0s$。将左右圆弧的用时与两次漂移相加，得到",
    "$$T=\\left[2\\alpha+\\frac{2\\pi-2\\alpha}{k}+\\frac{2(d/r_1)}{s}\\right]\\frac{m}{qB}.$$",
    closes
      ? "在返回发射点的条件下，当前解为 $d/r_1="+width+"$，闭合周期为 **"+format(cycleTime)+" $m/(qB)$**。五段用时依次为 "+[leftArcTime,driftTime,rightArcTime,driftTime,leftArcTime].map(format).join("、")+"，单位均为 $m/(qB)$。"
      : "当前无场带宽度为 "+width+" $r_1$，回程到发射点所在竖线时的高度差为 "+format(returnOffset)+" $r_1$。上式给出五段耗时，轨迹在当前参数下未闭合。",
    "可以在画布上沿轨迹拖动粒子，查看每次过界的时刻。调节两侧场强比和无场带宽度，可以检验轨迹是否回到发射点。",
  ].join("\n\n");
}

const reboundQuantities={
  firstRange: {label:"首次落点的水平距离",unit:"m"},exitSpeed:{label:"离台速率",unit:"m/s"},launchHeight:{label:"台面高度",unit:"m"},
};
function launchReadings(type,solution) {
  if (type === "spring_launch") {
    const launch = solution.events?.find(e=>e.label==="离台");
    return {firstRange:solution.at(solution.end).x,exitSpeed:launch?solution.at(launch.t).vx:0,launchHeight:solution.at(0).y};
  }
  if (type === "spring_rebound" || type === "spring_rebound_scaled")
    return Object.fromEntries(Object.keys(reboundQuantities).map(k=>[k,solution[k]]));
  return {};
}

function focusedLabExplanation(type, p, solved) {
  const f = value => value == null ? "—" : Number(value.toPrecision(6)).toString();
  const value = solved.at(solved.initial ?? 0);
  if (type==="spring_friction_track") {
    const {mass,stiffness,compression,friction,g=9.8,roughFromStart}=p;
    const force=mass*friction*g;
    const setup="取原长处为 $x=0$，向右为正。初始压缩量 $x_0="+f(compression)+"\\,\\mathrm{m}$。"+solved.assumption;
    if(solved.held)return [
      compression?"物块保持静止，没有分离。":"弹簧没有初始压缩，物块保持静止。",
      setup,
      "释放时弹力为 "+f(stiffness*compression)+" N，没有超过最大静摩擦力 "+f(solved.maxStatic)+" N。没有滑动，摩擦耗散为 0 J。"
    ].join("\n\n");
    const last=solved.at(solved.end);
    if(!solved.separates)return [
      solved.reaches?"物块恰好在原长处停下，没有继续向右分离。":
        "物块还没到原长就停下了，弹簧仍压缩 **"+f(-last.x)+" m**。没有分离速度。",
      setup,
      "从释放到再次静止，设滑行路程为 $s$。计入剩余弹性势能，有 $\\tfrac12 k[x_0^2-(x_0-s)^2]=\\mu mgs$。",
      "非零解 $s=2(x_0-\\mu mg/k)$，代入得到 **"+f(last.totalDistance)+" m**。停点坐标为 "+f(last.x)+" m，剩余弹性势能 "+f(last.springEnergy)+" J，摩擦耗散 "+f(last.heat)+" J。"
    ].join("\n\n");
    const leave=solved.at(solved.contactEnd);
    return [
      "分离速度为 **"+f(value.exitSpeed)+" m/s**。"+(value.stopDistance===null?"离开后无摩擦，物块保持匀速，没有有限停点。":
        "停在原长位置右侧 **"+f(value.stopDistance)+" m**，从释放处算共走 **"+f(value.totalDistance)+" m**。"),
      setup,
      (roughFromStart?"恢复原长的过程中，摩擦力也做负功。到分离时，$$\\tfrac12 mv^2=\\tfrac12 kx_0^2-\\mu mgx_0.$$":
        "光滑段只有弹簧做功。到分离时，$$\\tfrac12 mv^2=\\tfrac12 kx_0^2.$$")+"\n"+
      "原有弹性势能 "+f(value.springEnergy)+" J，分离前摩擦耗散 "+f(leave.heat)+" J，分离时动能为 "+f(leave.kinetic)+" J。由 $v=\\sqrt{2E_k/m}$ 得到 "+f(value.exitSpeed)+" m/s。",
      ...(force>0?["分离后动能全部转化为内能。摩擦力大小为 "+f(force)+" N，分离后滑距 $d=E_k/(\\mu mg)$。从释放点算起的总路程还要加上 $x_0$。"]:[]),
      "点击「弹簧恢复原长」核对动能和摩擦耗散。"+(roughFromStart?"增大摩擦，分离速度也会降低，甚至无法到达原长。":"改变原长之后的摩擦因数，分离速度保持不变。"),
    ].join("\n\n");
  }
  if (type==="magnetic" && p.turnAngle > 0) {
    const omega = p.charge*p.field/p.mass;
    const direction = Math.sign(-omega);
    return [
      p.speed===0 ? "粒子初速为零，磁场力为零。" : direction===0 ? "当前磁场力为零，粒子沿原方向匀速运动。"
        : "粒子初始向"+(direction>0?"上":"下")+"偏转，轨道半径为 **"+f(value.radius)+" m**。",
      "取右为 $+x$、上为 $+y$，纸外为 $+z$。由 $\\mathbf F=q\\mathbf v\\times\\mathbf B$，初始的 $F_y=-qvB$。磁场力垂直于速度，因此只改变速度方向。",
      "$$r=\\frac{mv}{|qB|},\\qquad t=\\frac{m\\theta}{|qB|}.$$ 角度 $\\theta$ 用弧度。",
      solved.initial > 0 && p.speed>0 ? "偏转 **"+f(p.turnAngle)+"°** 时经过 **"+f(solved.initial)+" s**，位置约为 $("+f(value.x)+","+f(value.y)+")\\,\\mathrm{m}$。改变磁场强度再读半径。磁场改号后也能看到弯曲方向如何翻转。"
        : "当前观察窗内没有所请求的转角事件。可以调磁场后查看轨迹和可用读数。",
    ].join("\n\n");
  }
  if (type==="faraday_half_loop") return [
    "感应电流大小为 **"+f(Math.abs(value.current))+" A**"+(value.current?"，方向为"+(value.current>0?"逆时针":"顺时针"):"")+"。整个 "+f(solved.end)+" s 内产生的焦耳热为 **"+f(solved.at(solved.end).heat)+" J**。",
    "半个正方形在磁场里，有效面积是 $a^2/2="+f(p.edge**2/2)+"\\,\\mathrm{m^2}$，总电阻为 $R=4a\\lambda="+f(4*p.edge*p.resistancePerMeter)+"\\,\\Omega$。取纸外为正，感应电流 $$I=-\\frac{a^2}{2R}\\frac{dB}{dt}.$$ 电流读数为正表示逆时针。",
    "磁场内只有线框下半部。两段导线受力的水平分量相消，竖直分量相加。取向上为正，$$F_y=-B(t)I\\sqrt{2}a.$$ 在 **"+f(solved.initial)+" s**，$B="+f(value.field)+"\\,\\mathrm{T}$，安培力大小约为 **"+f(Math.abs(value.force))+" N**"+(value.force ? "，方向向"+(value.force>0?"上":"下") : "")+"。"+(solved.initial!==solved.end?"此时累计焦耳热为 **"+f(value.heat)+" J**。":""),
    "把时间滑杆拖到 "+f(solved.end)+" s。磁场随时间线性变化，电流恒定，所以 $Q(t)=I^2Rt$。从起点到终点累计产生的热量为 **"+f(solved.at(solved.end).heat)+" J**。安培力的大小随磁感应强度的绝对值变化。可把变化率改为零，再看电流、安培力和热量。",
  ].join("\n\n");
}

export function evaluate(args) {
  const type = args.scene?.type ?? args.type;
  const model = models[type];
  const title = model?.title ?? args.rig?.title ?? "物理实验";
  const question = summary => ({title,topic:"physics",summary,status:"needs_clarification"});
  if (!model && type!==trackType) return question("请确认装置属于哪一类，以及题目要求观察的物理量。");
  try {
    let scene;
    if (args.scene) {
      const {original,version,...state}=sceneSchema.parse(args.scene);
      const checked=canonical(state), first=canonical(original);
      const prior = makeScene(checked,first);
      const legacy=snapshotHash([checked,first],"1.0.0");
      if ((prior.version!==version && legacy!==version) || prior.type!==prior.original.type)
        return question("场景版本或内容不一致，请重新提供上一次工具返回的 scene。");
      const base = args.reset ? prior.original : state;
      let network=args.network??base.network;
      if(args.rewire) {
        const {branch,from,to}=rewireSchema.parse(args.rewire);
        if(!from && !to) throw Error("请指明要更正的一端及该接点名称。");
        if(!network?.branches.some(b=>b.id===branch)) throw Error("请确认原图中要改接的支路名称。");
        network={...network,branches:network.branches.map(b=>b.id!==branch?b:{...b,...(from?{from}:{}),...(to?{to}:{})})};
      }
      scene = makeScene(canonical({...base,network,rig:args.rig??base.rig,parameters:{...base.parameters,...args.changes},
        points:args.points??base.points, source:args.source??base.source}),prior.original);
    } else {
      if(type==="spring_friction_track"){
        const text=[args.source?.originalText,args.question].filter(Boolean).join(" ");
        const conflict=springConflict(text);
        if(conflict)return question(conflict);
        const staticFriction=springStaticCoefficient(text);
        if(staticFriction!==undefined)args={...args,parameters:{...args.parameters,staticFriction}};
        const surface=springSurface(text);
        if(text && /弹簧/.test(text) && /粗糙|光滑|水平|摩擦|μ/.test(text) && surface===undefined)
          return question("请确认弹簧恢复原长前的水平段是否也有摩擦，以及粗糙部分从哪里开始。");
        if(surface!==undefined)args={...args,parameters:{...args.parameters,roughFromStart:surface}};
      }
      if (type===springRampType) {
        const resolved=springRampRequest(args,args.question);
        if (resolved?.needsNumbers) return question("请核对速度图中的 B 入射速度、第一次共速、压缩时间及单位。");
        if (resolved) args={...args,...resolved};
      }
      if (type===trackType || type==="field_stages") {
        args={...args};
        physicalQuestion({server:"physics",name:"physics_build",arguments:args},args.question);
      }
      const issue=args.source?.uncertainties?.[0];
      if(issue) return question("请核对原图："+issue);
      const launchSpeed = type === "spring_capture_track" ? launchSpeedFromSource(args.source) : undefined;
      const parameters = launchSpeed === undefined ? args.parameters ?? {} : { ...args.parameters, launchSpeed };
      scene = makeScene(canonical({type,parameters,points:args.points,network:args.network,rig:args.rig,source:args.source}));
    }
    const issue=scene.source?.uncertainties?.[0];
    if(issue) return question("请核对原图："+issue);
    if(type===springRampType) return evaluateSpringRamp(scene,args);
    if(type===trackType || type==="spring_capture_track" || type===bandedTrackType) return evaluateTrack(scene,args);
    const solution=model.solve(scene.parameters,scene.points,scene.network);
    const timeUnit=model.timeUnit ?? (solution.timeLabel?"1":"s");
    if(args.time!==undefined && (!Number.isFinite(args.time) || args.time<0 || args.time>solution.end))
      return question("请输入 0 至 "+format(solution.end)+" "+timeUnit+" 范围内的时刻。");
    const times = args.time===undefined
      ? [...new Set([0,...(solution.events||[]).map(event=>event.t),solution.end])].sort((a,b)=>a-b)
      : [args.time];
    const samples=times.map(t=>({t,...solution.at(t)}));
    const summarySamples=samples.length>8 ? [...samples.slice(0,3),samples[samples.length-1]] : samples;
    const metrics=type==="double_slit" ? Object.fromEntries(Object.entries(model.metrics).filter(([key])=>Object.hasOwn(samples[0],key)))
      : type==="circuit" && scene.parameters.voltmeter===undefined
      ? Object.fromEntries(Object.entries(model.metrics).filter(([key])=>key!=="meter")) : model.metrics;
    const showReading=(type==="circuit"||type==="circuit_network")
      ? n=>n==null?"未定":String(Number(n.toPrecision(8))) : format;
    const descriptions = summarySamples.map(({t,...values})=>
      (solution.end ? "t="+format(t)+" "+timeUnit+"，" : "")+
      Object.entries(metrics).filter(([key])=>type!=="circuit_network" || key!=="sourceLoss" || scene.parameters.internalResistance>0).map(([key,{label,unit}])=>
        label+" "+showReading(values[key])+(unit&&values[key]!=null?" "+unit:"")).join("，"));
    const gravity = model.fields.g;
    const setup = gravity ? ["重力加速度 g = "+format(scene.parameters.g ?? gravity.defaultValue)+" m/s²"] : [];
    const formulas=[...(equations[type] || [])];
    if (type === "magnetic_gap") {
      const { leftAngle, rightAngle, leftArcTime, driftTime, rightArcTime, cycleTime } = solution.observables;
      formulas.push(
        "当前场景复核：左侧每段扫过 "+format(leftAngle*180/Math.PI)+"°，共两段；右侧扫过 "+format(rightAngle*180/Math.PI)+"°，共一段。"
        +"去回各有一段匀速漂移。",
        "五段用时按顺序为 "+[leftArcTime,driftTime,rightArcTime,driftTime,leftArcTime].map(format).join("、")+"，单位 m/(qB)。"
        +(cycleTime === null ? "这组参数无法闭合。" : "闭合周期 "+format(cycleTime)+" m/(qB)。"),
      );
    }
    const assumptions=[model.assumption,...(type==="spring_friction_track"?[solution.assumption]:[])];
    if(type==="double_slit" && scene.parameters.blocked && !scene.parameters.slitWidth)
      assumptions.push("遮缝示例的单缝宽度取两缝中心间距的四分之一。");
    if(type==="circuit"){
      const {sourceResistance,ammeter,voltmeter}=scene.parameters;
      if(sourceResistance)assumptions.push("电源内阻 "+sourceResistance+" Ω。");
      if(ammeter)assumptions.push("第一支路串入内阻 "+ammeter+" Ω 的电流表。");
      if(voltmeter)assumptions.push("电压表内阻 "+voltmeter+" Ω，其分流计入总电流。");
    }
    const result={title,topic:"physics",status:"ok",summary:[...assumptions,...setup,...formulas,...descriptions].join("\n"),
      ...(formulas.length?{equations:formulas}:{}),...(solution.observables?{observables:solution.observables}:{}),
      scene,solverVersion,assumptions,metrics,timeUnit,
      duration:solution.end, events:(solution.events||[]).slice().sort((a,b)=>a.t-b.t),samples,
      ...(solution.topology?{topology:solution.topology}:{}),...(solution.residuals ? {residuals:solution.residuals} : {})};
    if(args.output==="canvas") {
      const defaults=Object.fromEntries(Object.entries(model.fields).map(([key,field])=>[key,scene.parameters[key]??field.defaultValue]).filter(([,v])=>Number.isFinite(v)));
      const initialTime=type==="induction" ? -1.2 : type==="coupled_spring_collision" ? -.5 : solution.initial ?? 0;
      const readings=solution.at(type==="induction" ? 0 : initialTime);
      if(type==="induction") Object.assign(readings,{
        x:defaults.vp*initialTime,qx:defaults.vq*initialTime,vx:defaults.vp,qvx:defaults.vq,
        emf:null,current:null,flux:null,force:null,heat:0,
      });
      const launch=launchReadings(type,solution);
      const measurements=Object.fromEntries(Object.keys(metrics).filter(k=>Number.isFinite(readings[k])).map(k=>[k,readings[k]]));
      const quantities={...model.fields,...metrics,t:{label:"实验时刻",unit:timeUnit}};
      for(const name of Object.keys(launch)) {
        const units={firstRange:"v₀T",exitSpeed:"v₀",launchHeight:"h"};
        quantities[name]={...reboundQuantities[name],unit:type==="spring_rebound_scaled"?units[name]:reboundQuantities[name].unit};
      }
      const optionalParameters=Object.fromEntries(Object.entries(model.fields).filter(([,f])=>f.optional).map(([k,f])=>[k,{type:"number",min:f.min,max:f.max}]));
      const spring = ["spring_launch","spring_rebound","spring_rebound_scaled"].includes(type);
      const presentation = spring && args.presentation !== "schematic" ? "apparatus" : "schematic";
      Object.assign(result,{presentation,parameterKeys:Object.keys(model.fields),...(Object.keys(optionalParameters).length?{optionalParameters}:{}),defaults:{...defaults,fontSize:15},preferenceKeys:["fontSize"],
        measurements:{...measurements,t:initialTime,...launch},measurementKeys:[...Object.keys(metrics),"t",...Object.keys(launch)],quantities,html:render(scene,presentation)});
      if (isLight(type)) {
        Object.assign(result, lightMetadata(scene));
        if(scene.parameters.duality)result.title="光的波粒二象性";
        else if(scene.parameters.blocked)result.title="单缝衍射与双缝干涉";
        else if(scene.parameters.panel===1&&scene.parameters.slitWidth)result.title="单光子 · 双缝与单缝";
        else if(scene.parameters.panel===1)result.title="单光子双缝干涉";
      }
      if (type === "magnetic_gap") result.explanation = magneticGapExplanation(scene.parameters, solution.observables);
      result.explanation ??= focusedLabExplanation(type,scene.parameters,solution);
      if (type === "field_stages" && !args.scene) {
        const statement = [scene.source?.originalText, args.question].filter(Boolean).join("\n");
        result.explanation = parallelFieldExplanation(scene.parameters, result.events, statement, args.question ?? "");
      }
    }
    return result;
  } catch (error) {
    return question(error.message);
  }
}

async function handler(args, extra) {
  const result=evaluate(args);
  if(args.quality==="studio" && result.html && ![trackType,springRampType].includes(result.scene?.type)) {
    await attachStudioFrame(result,args,extra);
  }
  return {content:[{type:"text",text:result.summary}],structuredContent:result};
}

export function registerPhysicsTools(mcp) {
  mcp.registerTool("physics_build",{
    description:"用已确认的高中物理对象与参数构建实验并计算，可生成离线互动画布。先从题干和附图整理参数、单位及来源，不清楚就填 uncertainties。不能将原图引用当作已识别数据。未知连接点先澄清。普通圆周与筒内弹性碰壁分别用 magnetic 与 magnetic_cylinder。给出等高同落点的双棒题用 induction_same_landing。该类型的 parameters 只接受 massRatio（绝缘棒质量/金属棒质量）和 fieldSign（从导轨上方看，竖直向上为 +1，向下为 -1）。同落点是已知约束，质量、电阻、磁场等符号量无需补数，也无须放入 uncertainties。两侧球各为 A 的 3/5、弹簧对称的双弹簧题可用 coupled_spring_collision。只在题目要求比较临界状态时使用由该模型推得的质量比 1/11。κ 是展示参数。若弹簧题给势能及地面反弹信息，使用 spring_rebound；原题只给符号时使用 spring_rebound_scaled，仅输入恢复系数，不自行补台高或劲度。灯泡图 lamp_meter 的 points 需有题图读数；已知各节点的直流电路用 circuit_network，未识别的导线接点请在 source.uncertainties 提问。竖直光滑半圆内轨用 spring_vertical_track，若明确恰好到最高点，可传 parameters:{critical:1} 由模型反推能量；有确定 E/(mgR) 时传 energyRatio。题图给出释放点、底点、侧点、顶点时按图填写 source.landmarks，对应 release、entry、side、top。出水口平抛由面积、射程和落差求流量时用 water_jet，无数值可用 water_jet_scaled（只须提供确认的朝向）。同高平抛的碰撞落点实验用 landing_momentum，缺带单位的实测距保留符号图。\n"+descriptions+trackDescription,
    inputSchema:{ type:typeSchema, parameters:numbers.optional(), points:pointsSchema.optional().describe("experiment 为 [时间 s,位置 m]；lamp_meter 为 [电压 V,电流 A]（mA 先换算为 A）；landing_momentum 为米制平面落点 [x,y]，landingGroup=1/2/3 分别为 P/M/N。"),
      network:networkSchema.optional(),rig:trackRig.optional(),source:sourceSchema.optional(),question:text.optional(),
      graphReadings:z.strictObject({incoming:z.number().positive().optional(), common:z.number().positive().optional(),
        peakTime:z.number().positive().optional()}).optional().describe("由题图字段复核回填，正常建模留空。"),
      fieldConstraint:z.literal("far_tangency_from_rest").optional().describe("仅当 field_stages 的题设明确为静止释放、先沿分区法线由电场加速、再与磁场远边界相切时填写。保留场区宽度比例、带符号电荷量及磁场，ex 由工具反求，vy=ey=0。"),...common },
  },handler);
  mcp.registerTool("physics_revise",{
    description:"计算或渲染已有实验。传回 physics_build 或 physics_revise 返回的完整 scene。changes 使用原键名及单位；reset 恢复初版，再应用同次传入的改动。重接一个端点用 rewire:{branch,from 或 to}，保留其他接点。",
    inputSchema:{scene:sceneSchema,changes:numbers.optional(),points:pointsSchema.optional(),network:networkSchema.optional(),rig:trackRig.optional(),rewire:rewireSchema.optional(),source:sourceSchema.optional(),
      reset:z.boolean().optional(),...common},
  },handler);
}

export function physicsApp() {
  const app=express();
  app.use(express.json({limit:"128kb"}));
  app.post("/mcp",async (req,res)=>{
    const mcp=new McpServer({name:"huiyu-physics-lab",title:"绘语物理实验",version:solverVersion});
    registerPhysicsTools(mcp);
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
    res.on("close",()=>{ void mcp.close().catch(()=>{}); });
    await mcp.connect(transport);
    await transport.handleRequest(req,res,req.body);
  });
  app.all("/mcp",(req,res)=>res.set("Allow","POST").status(405).json({jsonrpc:"2.0",id:null,error:{code:-32000,message:"Use POST in stateless mode."}}));
  return app;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const host=process.env.PHYSICS_MCP_HOST||"127.0.0.1";
  const port=Number(process.env.PHYSICS_MCP_PORT||4421);
  physicsApp().listen(port,host,()=>console.log(`物理 MCP http://${host}:${port}/mcp`));
}
