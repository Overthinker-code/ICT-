import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { invertPath } from "../labs/stage-layout.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { auditStage, checkStageFrame } from "./stage-audit.mjs";
import { editGuide, reviseStage } from "./stage-revision.mjs";
import { stageLab } from "./stage-tool.mjs";
import { prepareRigging } from "./stage-rigging.mjs";

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + " ≠ " + y);
const at = (input, v) => stageCompiler(input).frame({ [input.driver]: v });
const kind = (frame, type) => frame.objects.filter(o => o.type === type);

// Deliberately use a different gravity, units, off-origin axle, ordering,
// ids, colour-free blocks, and mass ratio than the original drawings.
function suspended(left = 1.5, right = 4.5) {
  const sign = left < right ? "-" : "+", opposite = sign === "+" ? "-" : "+";
  return {
    title: "释放后", driver: "time", unit: "cm",
    controls: [{ key: "time", label: "时间", unit: "s", min: 0, max: .4, value: .1, step: .01 }],
    values: [
      { key: "rate", expr: "abs(" + left + "-" + right + ")/" + (left + right) + "*9.8" },
      { key: "drop", expr: "50*rate*time^2" },
    ],
    points: [
      { id: "flagA", x: -26, y: "-10" + sign + "drop" },
      { id: "rig1", x: -6, y: -10 },
      { id: "tipB", x: 14, y: "-10" + opposite + "drop" },
      { id: "east", x: 14, y: "-10" + opposite + "drop" },
      { id: "west", x: -26, y: "-10" + sign + "drop" },
    ],
    objects: [
      { type: "rope", from: "rig1", to: "west" },
      { type: "block", at: "east", w: 13, h: 12, label: right + "kg" },
      { type: "arrow", from: "east", to: "tipB", label: left < right ? "下降" : "上升" },
      { type: "wheel", at: "rig1", r: 8 },
      { type: "block", at: "west", w: 13, h: 12, label: String(left * 1000) + " g" },
      { type: "arrow", from: "west", to: "flagA", label: left < right ? "向上" : "向下" },
      { type: "rope", from: "east", to: "rig1" },
    ],
    readings: [
      { key: "drop", label: "下落距离", unit: "cm", expr: "drop" },
      { key: "rate", label: "加速度大小", unit: "m/s²", expr: "rate" },
      { key: "lineForce", label: "张力", unit: "N", expr: Math.min(left, right) + "*(9.8+rate)" },
      { key: "speed", label: "速率", unit: "m/s", expr: "rate*time" },
    ],
    stops: [{ title: "参考", set: { time: .27 }, note: "不要沿用旧说明" }],
  };
}

function press() {
  return {
    title: "竖直平动", driver: "p", unit: "mm",
    controls: [{ key: "p", label: "行程", unit: "mm", min: 0, max: 4, value: 0, step: .02 }],
    points: [
      { id: "A", x: -7, y: "2-p" }, { id: "B", x: 2, y: "2-p" },
      { id: "V", x: -7, y: "2-p-force" },
      ...[-6, -2, 0].flatMap((x, i) => [
        { id: "f" + i, x, y: -2 }, { id: "t" + i, x, y: [2,2.6,3.3][i] + "-s" + i, drag: "p" },
      ]),
    ],
    values: [
      { key: "s0", expr: "p" }, { key: "s1", expr: "max(0,p-.6)" },
      { key: "s2", expr: "max(0,p-1.3)" }, { key: "force", expr: "4*s0+6*s1+2*s2" },
    ],
    objects: [
      { type: "rod", from: "B", to: "A", label: "板" },
      { type: "arrow", from: "A", to: "V", label: "弹簧总弹力" },
      ...[4, 6, 2].map((k, i) => ({ type: "spring", from: "t" + i, to: "f" + i, label: "k" + i + "=" + k })),
    ],
    readings: [{ key: "force", expr: "force", label: "弹簧总弹力", unit: "N" }],
  };
}

test("离轴轮、非整数质量和反转运动按实际位移、绳长和接触点复算", () => {
  for (const masses of [[1.5, 4.5], [4.5, 1.5]]) {
    const args = suspended(...masses), copy = structuredClone(args);
    const lab = stageLab(args), { input } = lab;
    assert.deepEqual(args, copy);
    assert.equal(input.rigging.kind, "pulley");
    assert.ok(lab.verification.rules.some(r => r.includes("绳长")));
    const initial = at(input, 0);
    let length;
    for (const t of [0, .012, .095, .27, .399, .4]) {
      const f = at(input, t), [wheel] = kind(f, "wheel");
      const d = 245 * t ** 2 * Math.sign(masses[0] - masses[1]);
      close(f.points.east.y - initial.points.east.y, d);
      close(f.points.west.y - initial.points.west.y, -d);
      close(wheel.angle * 8, d);
      const cables = kind(f, "rope");
      let total = Math.PI * 8;
      for (const { nodes: [rim, hook] } of cables) {
        close(Math.abs(rim.x + 6), 8);
        close(rim.y, -10);
        close(hook.x, rim.x);
        close(hook.y, (rim.x < -6 ? f.points.west.y : f.points.east.y) + 6);
        assert.ok(hook.y < rim.y);
        total += rim.y - hook.y;
      }
      close(total, length ??= total);
      close(f.measurements.lineForce, 22.05);
      assert.ok(checkStageFrame(input, { time: t }, f.measurements).checked);
    }
  }
});

test("三支不同间隙的弹簧按压缩量、力矩和接触时序核对，拖板可逆", () => {
  const src = press(), { input } = stageLab(src, null, "劲度分别为 4 N/mm、6 N/mm、2 N/mm，合力为 17.8 N。");
  assert.equal(input.rigging.kind, "compression");
  assert.deepEqual(input.stops.map(s => s.set.p), [0, .6, 1.3, 2, 4]);
  const model = stageCompiler(input);
  const [drag] = input.points.filter(p => p.drag);
  assert.equal(drag.id, input.rigging.handle);
  for (const p of [0, .001, .59, .6, .6001, 1.3, 2, 4, 2.71, .03, 0]) {
    const f = model.frame({ p });
    const normal = [4*p, 6*Math.max(0,p-.6), 2*Math.max(0,p-1.3)];
    const F = normal.reduce((a, b) => a + b);
    const [vector] = kind(f, "arrow");
    close(F, f.measurements.force);
    close(vector.nodes[0].x * F, -6 * normal[0] - 2 * normal[1]);
    assert.equal(Math.sign(vector.nodes[1].y - vector.nodes[0].y), Math.sign(F));
    for (const [i,gap] of [0,.6,1.3].entries()) {
      const top = f.points["t" + i], base = f.points["f" + i];
      close(2 - p - top.y, Math.max(0, gap - p));
      assert.ok(top.y > base.y);
    }
    assert.ok(Math.abs(invertPath(model, { p: .5 }, drag, f.points[drag.id], 90) - p) < .01);
    assert.ok(checkStageFrame(input, { p }, f.measurements).checked);
  }
});

test("砝码互换后沿用有效时刻与旧索引，不把辅助节点、旧解释或过期装配带到新图", () => {
  const prior = { ...stageLab(suspended()), version: "a", state: { time: .27 } };
  const guide = editGuide(prior);
  assert.ok(guide.includes('"index":6') && !guide.includes('"index":7'));
  const other = suspended(4.5, 1.5), objects = [1, 2, 4, 5].map(index => ({ index, label: other.objects[index].label }));
  const change = { version: "a", objects, values: other.values, readings: other.readings };
  const next = reviseStage(prior, change, "交换后比较同一时刻。");
  assert.ok(next.html, next.summary);
  const { input, defaults } = readConceptScene(next.html);
  assert.equal(defaults.time, .27);
  assert.equal(input.rigging.source.points.length, 5);
  assert.equal(input.rigging.source.objects.length, 7);
  assert.equal(input.objects.length, prior.input.objects.length);
  assert.ok(input.stops.some(s => s.set.time === .27));
  assert.ok(input.stops.every(s => !s.note.includes("旧说明")));
  assert.ok(at(input, .27).points.west.y < at(input, 0).points.west.y);
  assert.ok(at(prior.input, .27).points.west.y > at(prior.input, 0).points.west.y);
  assert.ok(auditStage(input, defaults).ok);
  const shortened = reviseStage(prior, { ...change, controls: [{ key: "time", max: .2, value: .1 }] });
  assert.ok(shortened.html, shortened.summary);
  assert.ok(readConceptScene(shortened.html).input.stops.every(s => s.set.time <= .2));
});

test("独立复核阻止画面改动后继续沿用正确的标量读数", () => {
  const suspension = stageLab(suspended()).input, compression = stageLab(press()).input;
  for (const [base, v, patch] of [
    [suspension, .25, i => i.points.find(p => p.id === "east").y = "-100"],
    [suspension, .25, i => i.objects[3].angle = "0"],
    [suspension, .25, i => i.objects[0].from = "rig1"],
    [suspension, .25, i => i.objects[6].to = "east"],
    [suspension, .25, i => i.objects[5].label = "向下"],
    [suspension, .25, i => i.objects[1].w = 100],
    [compression, 2, i => i.points.find(p => p.id === "V").y = "-5"],
    [compression, 2, i => i.points.find(p => p.id === "t1").y = "2-p+.4"],
    [compression, 2, i => i.points.find(p => p.id === "f2").y = "p-8"],
    [compression, 2, i => i.points.find(p => p.id === i.objects[1].from).x = -7],
    [compression, 2, i => i.objects[3].to = "A"],
  ]) {
    const altered = structuredClone(base);
    patch(altered);
    assert.throws(() => checkStageFrame(altered, { [base.driver]: v }, at(base, v).measurements),
      e => e.rule === "rigging");
  }
  for (const input of [suspension, compression])
    assert.throws(() => checkStageFrame(input.rigging.source, { [input.driver]: .1 }, at(input, .1).measurements),
      e => e.rule === "rigging");
});

test("退化、非唯一装配和其他动力学各自保留原图，不由名称猜测模型", () => {
  const cases = [
    [suspended, s => s.points.find(p => p.id === "rig1").y = "-10+time"],
    [suspended, s => s.points.find(p => p.id === "east").x = "14+time"],
    [suspended, s => s.objects[2].label = "速度向下"],
    [suspended, s => s.objects[5].label = "拉力向上"],
    [suspended, s => s.objects[4].label = "4.5 kg"],
    [suspended, s => s.readings[2].expr = "20"],
    [suspended, s => s.values[1].expr = "50*rate*time^2+10*time"],
    [suspended, s => s.points[0].x = 0],
    [suspended, s => s.objects[0].type = "rod"],
    [suspended, s => s.objects[6].show = "time>.1"],
    [suspended, s => s.readings.push({ key: "L", label: "长度", unit: "cm", distance: ["rig1", "west"] })],
    [suspended, s => s.objects.push({ type: "pin", at: "rig1" })],
    [press, s => s.values[3].expr = "4*s0+6*s1+2*s2+1"],
    [press, s => s.objects[3].label = "k=6 N/cm"],
    [press, s => s.objects[1].label = "下压力"],
    [press, s => s.points[4].y = "5-s0"],
    [press, s => s.points[3].y = "-2+p"],
    [press, s => s.points[6].y = "2.6+s1"],
    [press, s => s.points[0].y = "2-p/2"],
    [press, s => s.points[3].x = -9],
    [press, s => s.values[2].expr = 0],
    [press, s => s.controls.push({ key: "height", min: 0, max: 1, value: .2 })],
  ];
  for (const [factory, transform] of cases) {
    const s = factory();
    transform(s);
    s.title = "定滑轮、轻绳、压板、弹簧";
    const copy = structuredClone(s);
    assert.equal(prepareRigging(s, [], null, s.title), undefined);
    assert.deepEqual(s, copy);
  }
  assert.throws(() => stageLab(suspended(), null, "总绳长 150 cm"), /题设给出几何尺寸/);
  assert.throws(() => stageLab(press(), null, "第一根弹簧原长 4 mm"), /弹簧原长/);
});

test("有量纲的劲度可换算，误写的运动方向与质量不会被当作正确的物理依据", () => {
  const s = press();
  s.objects[3].label = "k=6000 N/m";
  const lab = stageLab(s);
  assert.equal(lab.input.rigging.kind, "compression");
  close(at(lab.input, 1).measurements.force, 6.4);
  const wrong = suspended();
  wrong.objects[2].label = "向上";
  wrong.objects[5].label = "向下";
  assert.throws(() => stageLab(wrong), /质量、张力和加速度/);
});

test("初筛间隙中的分段突变必须在当前点复核，不把等长约束误作指定尺寸", () => {
  const lab = stageLab(suspended(), null, "保持绳长不变，比较移动的距离。");
  assert.equal(lab.input.rigging.kind, "pulley");
  const s = stageLab(press()).input;
  s.rigging.source.points.find(p => p.id === "t1").y += "+select(p==.321,.1,0)";
  assert.throws(() => checkStageFrame(s, { p: .321 }, at(s, .321).measurements), /分段条件/);
  const both = suspended();
  both.points.find(p => p.id === "west").y = "-10+drop";
  assert.equal(prepareRigging(both, []), undefined);
  assert.equal(both.rigging, undefined);
});

function sharedBoard(reversed = false) {
  const gaps = reversed ? [1.4, 0] : [0, 1.4];
  return {
    title: "不同支点", unit: "mm", driver: "z",
    controls: [{key:"z",label:"行程",unit:"mm",min:0,max:5,step:.1,value:0}],
    points: [
      { id:"ref", x:11, y:-5 }, { id:"hub", x:11, y:"7-z", drag:"z" },
      { id:"u", x:8, y:7-gaps[0] }, { id:"v", x:14, y:7-gaps[1] },
    ],
    objects: [
      {type:"spring",from:"hub",to:"v",label:"右簧 k=1.5 N/mm"},
      {type:"line",from:"ref",to:"ref",label:"底座"},
      {type:"block",at:"hub",w:10,h:1,label:"承台"},
      {type:"spring",from:"u",to:"hub",label:"左簧 k=2500 N/m"},
    ],
    values: [{key:"f",expr:"2.5*max(0,z-"+gaps[0]+")"},{key:"g",expr:"1.5*max(0,z-"+gaps[1]+")"}],
    readings: [
      {key:"total",expr:"f+g",label:"总弹力",unit:"N"},
      {key:"left",expr:"f",label:"左簧弹力",unit:"N"},
      {key:"right",expr:"g",label:"右簧弹力",unit:"N"},
    ],
    stops: [
      {title:"刚接触",set:{z:0},note:"已有一根弹簧受力。"},
      {title:"维持 8.5 N",set:{z:2.1},note:"下压 2.1 mm 时总弹力恰为 8.5 N"},
    ],
  };
}

test("共享中心的弹簧按各自力律接到底座，左右互换、单位换算和力值停点均按原始条件核对",()=>{
  for (const mirror of [false,true]) {
    const raw=sharedBoard(mirror), copy=structuredClone(raw);
    const {input}=stageLab(raw,null,"求总弹力达到 8.5 N 时的位移。");
    assert.deepEqual(raw,copy);
    const target=mirror?3:2.65;
    assert.deepEqual(input.stops.map(s=>s.set.z),[0,1.4,target]);
    assert.match(input.stops[0].note,/尚未压缩/);
    assert.doesNotMatch(input.stops[2].note,/2\.1/);
    assert.equal(input.rigging.handle,"hub");
    for (const z of [0,.4,1.4,1.4001,target,5,.33,0]) {
      const f=at(input,z), bottom=f.points.hub.y-.5;
      const left=2.5*Math.max(0,z-(mirror?1.4:0)),right=1.5*Math.max(0,z-(mirror?0:1.4));
      close(f.measurements.total,left+right);
      for(const spring of kind(f,"spring")) {
        const [foot,cap]=spring.nodes;
        close(foot.x,cap.x);
        close(foot.y,-5);
        close(bottom-cap.y,Math.max(0,((foot.x<11)===mirror?1.4:0)-z));
      }
      const [tail,tip]=kind(f,"arrow")[0].nodes;
      close(tail.y,bottom+1);
      close(tail.x*(left+right),8*left+14*right);
      if(z>0)assert.ok(tip.y>tail.y);
      assert.ok(checkStageFrame(input,{z},f.measurements).checked);
    }
    close(at(input,target).measurements.total,8.5);
  }
});

test("预设按各段刚度反推，仅改明确的合力目标，不擅自改比较注记或独立读数",()=>{
  const src=press();
  src.stops=[
    {title:"总弹力 1 N",set:{p:.98},note:"总弹力为 1 N。"},
    {title:"总弹力 2.4 N",set:{p:.2}},
    {title:"第二处折点",set:{p:1.3},note:"当总弹力达到 3 N 时，哪根弹簧受力？"},
    {title:"左簧 8 N",set:{p:2},note:"对照单簧。"},
  ];
  const {input}=stageLab(src);
  assert.deepEqual(input.stops.map(s=>s.set.p),[.25,.6,1.3,2]);
  assert.equal(input.stops[2].note,src.stops[2].note);
  assert.equal(input.stops[3].note,"对照单簧。");
  for(const patch of [
    s=>s.set.p=.3,
    s=>s.note="下压 0.37 mm，总弹力为 1 N。",
    s=>s.note="总弹力恰为 4 N。",
    s=>s.title="总弹力 9 N",
  ]){
    const bad=structuredClone(input);
    patch(bad.stops[0]);
    assert.throws(()=>checkStageFrame(bad,{p:1},at(input,1).measurements),/预设/);
  }
  src.stops[0].title="总弹力 100 N";
  assert.throws(()=>stageLab(src),/行程内无法/);
});

function simpleHoist(left,right){
  const raw=suspended(left,right);
  raw.points=raw.points.filter(p=>!["flagA","tipB"].includes(p.id));
  raw.objects=raw.objects.filter(o=>o.type!=="arrow");
  for(const rope of raw.objects.filter(o=>o.type==="rope"))Object.assign(rope,{type:"line",label:"轻绳"});
  return raw;
}

test("没有箭头的绳段仍按张力、加速度和严格的自由释放关系判定升降",()=>{
  for(const [left,right] of [[1.5,4.5],[4.5,1.5]]) {
    const raw=simpleHoist(left,right), side=left>right?-1:1;
    raw.readings.push({key:"eastDist",label:right>left?"右盘下降距离":"右盘上升距离",expr:"drop/100",unit:"m"});
    const {input}=stageLab(raw), initial=at(input,0);
    for(const t of [0,.13,.25,.4,.1]){
      const f=at(input,t);
      close(f.points.west.y-initial.points.west.y,side*f.measurements.drop);
      close(f.points.east.y-initial.points.east.y,-side*f.measurements.drop);
      assert.equal(kind(f,"rope").length,2);
      assert.equal(kind(f,"arrow").length,2);
      assert.ok(checkStageFrame(input,{time:t},f.measurements).checked);
    }
    raw.readings.at(-1).label=right>left?"右盘上升距离":"右盘下降距离";
    assert.throws(()=>stageLab(raw),/升降读数/);
  }
});

test("无法复算的穿透装配退回修正，不能把普通辐条、斜拉绳或非弹性测量改成装置",()=>{
  const loose=simpleHoist(1.5,4.5);
  loose.readings[2].expr=1;
  assert.throws(()=>stageLab(loose),/轮心/);
  loose.objects.filter(o=>o.type==="line").forEach(o=>o.label="辐条");
  assert.equal(prepareRigging(loose,[]),undefined);
  const plate=sharedBoard();
  plate.stops=[];
  plate.values[0].expr="2.5*z*z";
  assert.throws(()=>stageLab(plate),/穿入板内/);
  plate.readings[0].label="驱动力";
  assert.equal(prepareRigging(plate,[]),undefined);
  const crossed=sharedBoard();
  crossed.stops=[];
  [crossed.readings[1].label,crossed.readings[2].label]=["右簧弹力","左簧弹力"];
  assert.throws(()=>stageLab(crossed),/穿入板内/);
  assert.throws(()=>stageLab(sharedBoard(),null,"已知弹簧原长 20 mm。"),/题设指定/);
});
