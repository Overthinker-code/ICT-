import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStage } from "./stage-recovery.mjs";
import { stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { camera } from "../labs/stage-layout.mjs";
import { paintStage } from "../labs/stage-painter.mjs";
import { vectorDisplayProbe } from "./stage-vector-display.mjs";

function scene() {
  return {
    title: "同一点的两支向量", unit: "m", driver: "t",
    controls: [{ key: "t", label: "时刻", min: 0, max: 1, value: 0.5, step: 0.1, unit: "s" }],
    points: [
      {id:"O",x:0,y:0}, {id:"A",x:0,y:"1+t"}, {id:"B",x:"-2*t",y:0},
      {id:"C",x:-50,y:-50}, {id:"D",x:50,y:50},
    ],
    objects: [
      {type:"arrow",from:"O",to:"A",label:"速度分量"},
      {type:"arrow",from:"O",to:"B",label:"风速"},
      {type:"line",from:"C",to:"D"},
    ],
    readings: [{key:"speed",label:"速度分量",expr:"1+t",unit:"m/s"}],
  };
}

function rendered(input, shot, view) {
  let start, end;
  const segments = [];
  const ctx = new Proxy({
    canvas: {}, measureText: () => ({width: 30}),
    moveTo(x,y) { start = {x,y}; },
    lineTo(x,y) { end = {x,y}; },
    stroke() { if (this.lineWidth === 2.8) segments.push([start,end]); },
  }, {get: (value,key) => value[key] ?? (()=>{})});
  paintStage(ctx, view, shot, {input,measure:[],cache:new Map(),paths:{}});
  return segments;
}

test("同源短向量按整个动画的共同峰值等比展示，原始端点和读数不变", () => {
  const {input} = stageLab(scene());
  const model = stageCompiler(input);
  const view = camera(input.primary,690,440);
  const [group] = input.vectorDisplay;
  assert.ok(group.gain > 5);
  for (const t of [0,0.5,1]) {
    const frame = model.frame({t});
    const before = JSON.stringify(frame);
    const segments = rendered(input,frame,view);
    assert.equal(segments.length,t === 0 ? 1 : 2);
    for (const [[a,b], size] of segments.map((segment,i) => [segment, i ? 2*t : 1+t]))
      assert.ok(Math.abs(Math.hypot(b.x-a.x,b.y-a.y) / view.scale - group.gain*size)<1e-9);
    assert.equal(JSON.stringify(frame),before);
    assert.equal(frame.measurements.speed,1+t);
  }
});

test("端点用于连接、承载实体或可拖拽时，全组保留原始比例", () => {
  for (const object of [
    {type:"point",at:"A"}, {type:"line",from:"A",to:"C"},
    {type:"area",points:["O","A","B"]}, {type:"block",at:"B"},
  ]) {
    const input = scene();
    input.objects.push(object);
    assert.equal(vectorDisplayProbe(input),undefined);
  }
  const input = scene();
  input.points[2].drag = "t";
  assert.equal(vectorDisplayProbe(input),undefined);
});

test("坐标示意箭头、独立箭头和本来已清晰的向量不放大", () => {
  const input = scene();
  input.objects[1].label = "x 轴";
  assert.equal(vectorDisplayProbe(input),undefined);
  input.objects.splice(1,1);
  assert.equal(vectorDisplayProbe(input),undefined);
  const near = scene();
  near.points[3].x = near.points[3].y = -4;
  near.points[4].x = near.points[4].y = 4;
  assert.equal(stageLab(near).input.vectorDisplay,undefined);
});

test("平移到视口边缘时，受力箭头一起收缩，箭头端点留在画内", () => {
  const source = scene();
  source.objects[0].label = "支持力";
  source.objects[1].label = "摩擦力";
  const {input} = stageLab(source);
  const model = stageCompiler(input);
  const frame = model.frame({t:1});
  const view = camera(input.primary,690,440);
  const screen = p => ({x:60+p.x*view.scale, y:42-p.y*view.scale});
  const [a,b] = rendered(input,frame,{...view,screen});
  assert.ok(Math.abs(a[1].y-12)<1e-9);
  assert.ok(Math.abs(a[0].y-a[1].y-(b[0].x-b[1].x))<1e-9);
});

function suspension() {
  return {
    title: "桅杆上两根斜拉索的张力", unit: "m", driver: "z",
    controls: [{key:"z",label:"高度",unit:"m",min:0.5,max:3.5,value:1.5,step:0.05}],
    values: [
      {key:"load", expr:"75"},
      {key:"west", expr:"load*4*hypot(1,z)/(5*z)"},
      {key:"east", expr:"load*hypot(4,z)/(5*z)"},
    ],
    points: [
      {id:"P",x:"z",y:"1-z"},{id:"D",x:"z-1",y:1},{id:"E",x:"z+4",y:1},
      {id:"F",x:"z-0.6",y:"1.2-z"},{id:"H",x:"z+0.5",y:"1.3-z"},
      {id:"G",x:"z",y:"0.2-z"},
    ],
    objects: [
      {type:"line",from:"P",to:"D",label:"甲索"},
      {type:"rope",from:"E",to:"P",label:"乙索"},
      {type:"arrow",from:"P",to:"H",label:"乙索拉力"},
      {type:"arrow",from:"P",to:"F",label:"甲索张力"},
      {type:"arrow",from:"P",to:"G",label:"重力"},
    ],
    readings: [
      {key:"T1",expr:"west",label:"甲索张力",unit:"N"},
      {key:"T2",expr:"east",label:"乙索拉力",unit:"N"},
    ],
    checks: [{label:"竖直方向平衡",left:"load",right:"west*z/hypot(1,z)+east*z/hypot(4,z)"}],
  };
}

test("移动原点、绳段反序和读数别名不影响张力方向，三箭头按同一比例绘制", () => {
  const source = suspension(), before = structuredClone(source);
  const {input} = stageLab(source);
  assert.deepEqual(source,before);
  assert.deepEqual(stageLab({...input,title:source.title}).input.points,input.points);
  const model = stageCompiler(input), view = camera(input.primary,690,440);
  let gain;
  for (let i=0;i<=60;i++) {
    const z = 0.5+i/20;
    const shot = model.frame({z});
    const {points:{P,F,H,G},measurements:{T1,T2}} = shot;
    const segments = rendered(input,shot,view);
    assert.equal(segments.length,3);
    for (const [j,[from,to]] of segments.entries()) {
      const q = view.screen([H,F,G][j]);
      assert.ok(Math.hypot(q.x-to.x,q.y-to.y) < 1e-8);
      assert.ok(Math.hypot(from.x-view.screen(P).x,from.y-view.screen(P).y) < 1e-8);
    }
    gain ??= (P.y-G.y)/75;
    assert.ok(gain > 0);
    // Independent free-body calculation: moments split the vertical load
    // 4:1, and the horizontal components are equal and opposite.
    const x = 60/z;
    for (const [end,fx,fy,size] of [[F,-x,60,T1],[H,x,15,T2],[G,0,-75,75]]) {
      assert.ok(Math.abs((end.x-P.x)/gain-fx) < 1e-9);
      assert.ok(Math.abs((end.y-P.y)/gain-fy) < 1e-9);
      assert.ok(Math.abs(size-Math.hypot(fx,fy)) < 1e-9);
    }
  }
});

test("不要求静力平衡的拉索也能绑定明确给定的力读数，保留表达式语义", () => {
  const source = suspension();
  source.checks = [];
  source.readings[0].expr = "12+z";
  source.readings.push({key:"W",expr:"load",label:"重力",unit:"牛顿"});
  const model = stageCompiler(stageLab(source).input);
  for (const z of [0.5,1.5,3.5]) {
    const {points:{P,F,G},measurements} = model.frame({z});
    assert.equal(measurements.T1,12+z);
    assert.ok(Math.abs(Math.hypot(F.x-P.x,F.y-P.y)/(P.y-G.y) - (12+z)/75) < 1e-10);
  }
});

test("正确的自定比例、共享端点、拖动点和他用坐标均保持原样", () => {
  for (const edit of [
    s => {
      Object.assign(s.points[3],{x:"z-0.6/z",y:"1-z+0.6"});
      Object.assign(s.points[4],{x:"z+0.6/z",y:"1-z+0.15"});
      s.points[5].y = "1-z-0.75";
    },
    s => s.objects.push({type:"line",from:"F",to:"H"}),
    s => s.readings.push({key:"span",expr:"F_x-H_x",unit:"m"}),
    s => s.readings.push({key:"span",distance:["H","G"],unit:"m"}),
    s => s.points[3].drag = "z",
    s => s.points[5].dragY = "z",
    s => s.values.push(...Array.from({length:39},(_,i) => ({key:"constant"+i,expr:1}))),
  ]) {
    const s = suspension();
    edit(s);
    assert.deepEqual(normalizeStage(s).points,s.points);
  }
});

test("方向、标签、量纲、平衡依据不充分或读数失效时整组不变", () => {
  for (const edit of [
    s => s.checks = [],
    s => s.checks[0].label = "长度关系",
    s => s.points[2].x = "z+4.1", // authored checks pass but true projected forces do not
    s => s.points[5].x = "z+0.1",
    s => s.objects[0].label = "电线",
    s => s.objects.push({...s.objects[0]}),
    s => s.objects[2].readout = "T1",
    s => s.readings.push({...s.readings[1],key:"other"}),
    s => s.readings[0].unit = "kN",
    s => s.readings.push({key:"mass",expr:"load",label:"质量",unit:"kg"}),
    s => s.readings[0].expr = "west/(z-2.5)",
    s => s.points[3].x = "1/(z-2.1234)",
  ]) {
    const s = suspension();
    edit(s);
    assert.deepEqual(normalizeStage(s).points,s.points);
  }
});
