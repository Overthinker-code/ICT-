import assert from "node:assert/strict";
import { test } from "node:test";
import { preparePlot, auditPlot } from "./constructed-audit.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const plot=(inputs,parameters={})=>({type:"constructed_plot",inputs,parameters});
const near=(a,b,t=1e-8)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,a+" ≠ "+b);
function inspect(spec,sweep=true){
  const {type,parameters,inputs}=spec;
  const {measurements}=evaluateDomain(type,parameters,inputs);
  return auditPlot(parameters,measurements,inputs,sweep);
}
function prepared(raw){
  const before=structuredClone(raw);
  const scene=preparePlot(raw);
  assert.deepEqual(raw,before);
  assert.deepEqual(preparePlot(scene),scene);
  assert.ok(inspect(scene).checked);
  return scene;
}

test("曲线名与同一参数确定两个坐标，轨迹平移和反向时不失联",()=>{
  const controls={u:{label:"相位",min:-2,max:2},shift:{label:"偏移",min:-2,max:2}};
  const raw=plot({controls,window:[-8,8,-7,7],
    curves:[{label:"轨道",x:"shift+3*cos(t)",y:"2*sin(t)",min:-2,max:2},
      {label:"直角坐标",y:"x^2+shift",min:-2,max:2}],
    points:[{label:"A",curve:"轨道",at:"-u"},{label:"B",curve:"直角坐标",at:"u"}]},
    {u:0,shift:1});
  const scene=prepared(raw),[a,b]=scene.inputs.points;
  assert.ok(!("at" in a)&&!("curve" in b));
  assert.equal(b.dragX,"u");
  const compile=scalarCompiler(controls);
  for(let i=0;i<=250;i++){
    const u=4*i/250-2,shift=Math.sin(5*u),p={u,shift};
    near(compile(a.x)(p),shift+3*Math.cos(u));
    near(compile(a.y)(p),-2*Math.sin(u));
    near(compile(b.y)(p),u*u+shift);
  }
  for(const mutate of [
    p=>p.points[0].curve="不存在",
    p=>p.points[1].y=2,
    p=>p.points[1].at="2.0000001-(u-0.1138)^2",
    p=>p.curves.push({...p.curves[0]}),
    p=>delete p.points[0].at,
  ]){
    const sample=structuredClone(raw);
    mutate(sample.inputs);
    assert.throws(()=>preparePlot(sample),/曲线/);
  }
});

test("具名轨迹只走一段或反向走时不截短原图，初始位置相同的矛盾显式坐标也拒绝",()=>{
  for(const curve of [
    {label:"P轨迹",x:"t",y:"sin(t)",min:-4,max:4},
    {label:"P轨迹",x:"2*cos(t)",y:"3*sin(t)",min:-4,max:4},
  ]){
    const raw=plot({controls:{u:{min:-1,max:1}},curves:[curve],
      points:[{label:"P",curve:curve.label,at:"-u/2"}]},{u:0});
    const scene=prepared(raw);
    assert.deepEqual(scene.inputs.curves,raw.inputs.curves);
    assert.ok(inspect(scene).rules.includes("动点与轨迹"));
    raw.inputs.points[0].y="sin(u)";
    assert.throws(()=>preparePlot(raw),/坐标冲突/);
  }
});

test("只调整有独立参照的明确标志点，保留相邻的另一条曲线和辅助点",()=>{
  for(const sign of [-1,1])for(const offset of [-2.15,1.75]){
    const raw=plot({window:[0,1,-6,6],
      curves:[{label:"第一幅",min:0,max:1,y:"sin(pi*t)"},
        {label:"第二幅",min:0,max:1,y:offset+"+("+sign+")*2*sin(2*pi*x)"}],
      points:[{label:"①边界波节",x:0,y:0},{label:"①峰值点",x:.5,y:1},
        {label:"②左波节",x:0,y:offset},{label:"②右波腹",x:.75,y:offset+2*sign},
        {label:"辅助点",x:.2,y:4.25}],
      segments:[{from:"②左波节",to:"②右波腹"}]});
    assert.throws(()=>inspect(raw),/标志点/);
    const fixed=prepared(raw);
    near(fixed.inputs.points[3].y,offset-2*sign);
    assert.deepEqual(fixed.inputs.points[4],raw.inputs.points[4]);
    assert.deepEqual(fixed.inputs.curves,raw.inputs.curves);
    assert.deepEqual(fixed.inputs.segments,raw.inputs.segments);
    assert.deepEqual(fixed.inputs.points.slice(0,3),raw.inputs.points.slice(0,3));
    fixed.inputs.points[3].y+=1;
    assert.throws(()=>inspect(fixed),/不在曲线/);
  }
});

test("曲线上的普通点不可冒充驻点、过零点或节点，周边叙述不作强制绑定",()=>{
  for(const [label,x] of [["波腹",.1],["极大值点",0],["波节",.4],["过零点",.4]]){
    const raw=plot({window:[0,1,-2,2],curves:[{min:0,max:1,y:"sin(pi*t)"}],
      points:[{label,x,y:Math.sin(Math.PI*x)}]});
    assert.throws(()=>inspect(raw),/标志点/);
  }
  prepared(plot({curves:[{y:"t^2"}],points:[
    {label:"A",x:1,y:3},{label:"波峰投影点",x:2,y:0},{label:"峰值标签",x:4,y:7}]}));
});

test("明确二态选择只取两种离散位置，普通整数步长仍保留连续运动",()=>{
  const raw=plot({controls:{mode:{label:"位置（0=起点，1=对面）",min:0,max:1,step:1}},
    window:[-3,3,-.5,3],curves:[{x:"2*cos(t)",y:"sin(t)",min:0,max:"2*pi"}],
    points:[{label:"M",x:"2-4*mode",y:0},{label:"O",x:0,y:0}],
    readings:[{label:"档位",key:"phase",expression:"mode"}]}, {mode:0});
  const scene=prepared(raw);
  const {inputs}=scene;
  assert.ok(inputs.window[2]<-1);
  for(const mode of [0,.01,.4999,.5,.725,1]){
    const x=scalarCompiler(inputs.controls)(inputs.points[0].x)({mode});
    near(x,mode<.5?2:-2);
    near(evaluateDomain(scene.type,{mode},inputs).measurements.phase,mode<.5?0:1);
  }
  inputs.points[0].x="2-4*mode";
  assert.throws(()=>inspect(scene),/独立状态/);
  raw.inputs.controls.mode.label="连续比例";
  const continuous=prepared(raw);
  assert.equal(continuous.inputs.points[0].x,"2-4*mode");
});

function dated(one=false){
  const spec={title:"两种耗材调度",controls:{u:{label:"累计时间（时）",min:0,max:15,step:.25}},
    window:[0,16,-1,26],
    curves:[{label:"常规",min:0,max:12,y:"24-2*t"}],
    points:[{label:"起点",x:0,y:24},{label:"终点",x:12,y:0}],
    segments:[{from:"起点",to:"终点"}],
    readings:[{key:"timeA",label:"常规耗尽时刻",expression:12},
      {key:"available",label:"常规余量 (kg)",expression:"24-2*u"}]};
  if(one){
    spec.points.push({label:"当前量",x:"u",y:"24-2*u"});
    spec.curves.push({label:"下限",min:0,max:15,y:0});
  }else{
    spec.curves.push({label:"调整前段",min:0,max:3,y:"24-2*t"},
      {label:"调整后段",min:3,max:6,y:"18-6*(t-3)"});
    spec.readings.push({key:"timeB",label:"调整耗尽时刻",expression:6});
  }
  return plot(spec,{u:0});
}

test("单调量达到具名下限即停止，有意外推、没有声明终点的阈值图保持原范围",()=>{
  const raw=dated(true);
  assert.throws(()=>inspect(raw),/终止时刻/);
  const fixed=prepared(raw);
  assert.equal(fixed.inputs.controls.u.max,12);
  assert.deepEqual(fixed.inputs.curves,raw.inputs.curves);
  const beyond=structuredClone(raw);
  beyond.parameters.u=14;
  assert.throws(()=>preparePlot(beyond),/初值/);
  const conflict=structuredClone(raw);
  conflict.inputs.readings[0].expression=11;
  assert.throws(()=>preparePlot(conflict),/不符/);
  raw.inputs.title="不设下限时的外推";
  assert.equal(prepared(raw).inputs.controls.u.max,15);
  raw.inputs.title="辅助参考";
  raw.inputs.readings.shift();
  assert.equal(prepared(raw).inputs.controls.u.max,15);
});

test("动态图的轨迹、动点与读数分别回代，端点相同而中途偏离也能识别",()=>{
  const raw=dated(true);
  raw.inputs.curves[0]={label:"测量",x:"u*t",y:"24-2*u*t",min:0,max:1};
  const scene=prepared(raw);
  for(const mutate of [
    input=>input.points.at(-1).y="24-u",
    input=>input.readings[1].expression="24-u",
    input=>input.curves[0].y="24-2*u*t+t*(1-t)",
  ]){
    const copy=structuredClone(scene);
    mutate(copy.inputs);
    assert.throws(()=>inspect(copy),e=>e.rule==="terminal");
  }
});

test("分段函数按连通关系求值，反向、乱序和提前结束时不沿末段继续外推",()=>{
  for(const reversed of [true,false])for(const sign of [-1,1]){
    const raw=dated();
    if(reversed){raw.inputs.curves.reverse();raw.inputs.readings.reverse();}
    if(sign===1){
      for(const c of raw.inputs.curves)c.y="24-("+c.y+")";
      raw.inputs.readings.find(r=>r.key==="available").expression="2*u";
      raw.inputs.points.forEach(pt=>pt.y=24-pt.y);
    }
    const scene=prepared(raw),{inputs}=scene;
    assert.equal(inputs.controls.u.max,12);
    assert.deepEqual(inputs.curves,raw.inputs.curves);
    assert.deepEqual(inputs.segments,raw.inputs.segments);
    assert.deepEqual(inputs.points.slice(0,2),raw.inputs.points);
    const current=inputs.points.find(p=>p.label.startsWith("调整"));
    const quantity=inputs.readings.find(r=>r.label==="调整余量 (kg)");
    const compile=scalarCompiler(inputs.controls),x=compile(current.x),y=compile(current.y),read=compile(quantity.expression);
    for(let i=0;i<=600;i++){
      const u=12*i/600;
      const change=2*Math.min(u,3)+6*Math.max(0,Math.min(u,6)-3);
      const expected=sign===1?change:24-change;
      near(x({u}),Math.min(6,u));
      near(y({u}),expected);
      near(read({u}),expected);
    }
    current.y="24-2*u";
    assert.throws(()=>inspect(scene),/分段交界/);
  }
});

test("同一曲线参数的内部极值不能越界，完整视野覆盖动点而不挤掉有意设置的局部视图",()=>{
  const controls={a:{min:0,max:1},b:{min:0,max:1}};
  const peak="1.0000001-(a-0.3394)^2-(b-0.6167)^2";
  const raw=plot({controls,window:[0,1,-1,1],curves:[{label:"轨迹",min:0,max:1,y:"t"}],
    points:[{label:"M",curve:"轨迹",at:peak}]},{a:0,b:0});
  assert.throws(()=>preparePlot(raw),/参数超出曲线/);
  raw.inputs.points=[{label:"参照",x:0,y:0},{label:"M",x:"a",y:peak}];
  const fixed=prepared(raw);
  assert.ok(fixed.inputs.window[3]>1.0000001);
  fixed.inputs.window[3]=1;
  assert.throws(()=>inspect(fixed),/动点.*离开画面/);
  raw.inputs.title="局部放大";
  assert.deepEqual(prepared(raw).inputs.window,raw.inputs.window);
  raw.inputs.title="双参数";
  raw.inputs.points[1].y="1.5*a*b";
  assert.ok(prepared(raw).inputs.window[3]>1.5);
  raw.inputs.points[1].y="a*b*(1-a)*(1-b)";
  prepared(raw);
  raw.inputs.points[1].y="a+b-b";
  assert.throws(()=>inspect(raw),/调节 b 不影响/);
});
