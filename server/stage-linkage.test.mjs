import assert from "node:assert/strict";
import { test } from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { compileLinkage, prepareLinkage, sliderCrankEvidence, verifyLinkageFrame } from "./stage-linkage.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";

function offsetCrank(axis, branch) {
  const other=axis==="x"?"y":"x";
  const phi="degrees*pi/180";
  const at="2+5*cos("+phi+")"+(branch===1?"+":"-")+"sqrt(169-25*sin("+phi+")^2)";
  const expected=2+13*branch;
  return {
    unit:"cm",title:"平移后的连杆",driver:"degrees",
    controls:[{key:"degrees",label:"曲柄角度",unit:"°",min:0,max:180,step:1,value:0}],
    points:[
      {id:"O",[axis]:2,[other]:0},
      {id:"K",[axis]:"2+5*cos("+phi+")",[other]:"5*sin("+phi+")"},
      {id:"Tip",[axis]:at,[other]:0},
    ],
    objects:[{type:"rod",from:"O",to:"K"},{type:"rod",from:"Tip",to:"K"}],
    readings:[{key:"position",expr:at,label:"滑块位置",unit:"cm"}],
    stops:[
      {title:"起点",set:{degrees:0},note:"Tip 在 "+axis+"="+((expected+5)*10)+" mm。"},
      {title:"竖直位置",set:{degrees:90},note:"曲柄转过直角，Tip 在 "+axis+"=√169=13 cm。"},
      {title:"回程",set:{degrees:180},note:axis+"_Tip = 75 cm。观察另一端点。"},
    ],
  };
}

test("连杆预设按有向坐标与杆长重算。覆盖平移、两根号分支、竖轨与历史回放",()=>{
  for(const axis of ["x","y"])for(const branch of [-1,1]){
    const raw=offsetCrank(axis,branch);
    const app=composeStage(raw);
    assert.ok(app.html,app.summary);
    const saved=readConceptScene(app.html), presets=saved.input.stops;
    assert.equal(presets[0].note,raw.stops[0].note,"等值单位换算保留");
    const result=2+branch*12;
    assert.ok(presets[1].note.includes("2 "+(branch===1?"+":"−")+" √(169 − 25) = "+result+" cm"));
    assert.equal(presets[1].note,app.lessonTargets[1].detail.guidance);
    assert.ok(presets[2].note.includes("= "+(-3+13*branch)+" cm。观察另一端点。"));
    assert.equal(raw.stops[1].note,"曲柄转过直角，Tip 在 "+axis+"=√169=13 cm。");
    saved.input.stops=structuredClone(raw.stops);
    const old='<script type="application/json" id="lab-data">'+JSON.stringify(saved)+'</script>';
    const restored=refreshConceptView(old);
    assert.equal(conceptSource(restored),conceptSource(app.html));
    assert.equal(refreshConceptView(restored),restored);
    saved.input.points[2][axis]="7";
    assert.match(refreshConceptView('<script type="application/json" id="lab-data">'+JSON.stringify(saved)+'</script>'),/停用旧读数/);
  }
});

test("同心滑轨求真实半行程，允许轴向互换、平移和反向分支；半圈和偏心滑轨跳过",()=>{
  const probe=input=>sliderCrankEvidence(input,stageCompiler(input));
  for (const axis of ["x","y"])for (const branch of [1,-1]){
    const raw=offsetCrank(axis,branch);
    assert.equal(probe(stageLab(raw).input),undefined);
    raw.controls[0].max=360;
    const input=stageLab(raw).input;
    const proof=probe(input);
    assert.deepEqual(composeStage(raw).verified.evidence.sliderCrank,proof);
    assert.equal(proof.axis,axis);
    assert.equal(proof.midPosition,2+branch*13);
    assert.equal(proof.stroke,10);
    assert.ok(Math.abs(proof.cosine-branch*5/26)<1e-9);
    const first=Math.acos(branch*5/26)*180/Math.PI;
    assert.ok(Math.abs(proof.halfTurns[0].value-first)<1e-7);
    assert.ok(Math.abs(proof.halfTurns[1].value-(360-first))<1e-7);
    assert.equal(proof.samples[1].coordinate,2+branch*12);
    assert.ok(proof.halfTurns.every(hit=>hit.coordinate===proof.midPosition));
    assert.equal(proof.samples.at(-1).coordinate,proof.samples[0].coordinate);
    const shifted=structuredClone(input);
    shifted.points[2][axis==="x"?"y":"x"]=1;
    assert.equal(probe(shifted),undefined);
    const silent=structuredClone(input);
    silent.rotaryHandles[0].rate*=-1;
    assert.equal(probe(silent),undefined);
  }
  assert.equal(sliderCrankEvidence({driver:"angle"},null),undefined);
  assert.equal(probe(stageLab(loop()).input),undefined);
});

test("预设只绑定同名端点的坐标，不把角度、速度或无关标量当长度重写",()=>{
  const source=offsetCrank("x",1);
  source.stops[0].note="K 的角度为 0°，Tip 横向速度 5 cm/s，x=7，Point.x=8 cm。若 Tip.x=9 cm，能否保持杆长？";
  source.stops[1].note="Tip 的横坐标为 14 cm，K 的纵坐标为 50 mm。";
  source.stops[2].title="Tip.x=50 cm";
  source.stops[2].note="另一幅图的 T.x = 7 cm。";
  const s=stageLab(source).input.stops;
  assert.deepEqual(s.slice(0,2),source.stops.slice(0,2));
  assert.equal(s[2].note,source.stops[2].note);
  assert.equal(s[2].title,"Tip.x = 10 cm");
});

function loop({ reverse = false, branch = 1, swap = false } = {}) {
  const [a, b, c, d] = swap ? [3, 7, 8, 6] : [3, 8, 7, 6];
  const rods = ["AB", "BC", "CD", "AD"].map(([from, to], i) => ({
    type: "rod", from, to, label: ["曲柄", "连杆", "摇杆", "机架"][i],
  }));
  if (reverse) {
    for (const rod of rods) [rod.from, rod.to] = [rod.to, rod.from];
    rods.push(rods.shift());
    [rods[1], rods[2]] = [rods[2], rods[1]];
  }
  return {
    unit: "cm", title: "铰接杆系", driver: "angle",
    controls: [{ key: "angle", unit: "rad", label: "轴角", min: 0, max: Math.PI * 2, value: 0 }],
    points: [
      { id: "A", x: 2, y: -1 }, { id: "D", x: 2 + d, y: -1 },
      { id: "B", center: "A", radius: a, angle: "angle" },
      { id: "C", meet: reverse ? ["D", "B"] : ["B", "D"],
        radii: reverse ? [c, b] : [b, c], side: reverse ? -branch : branch },
    ],
    objects: [{ type: "pin", at: "A" }, ...rods, { type: "pin", at: "D" }],
    readings: [
      { key: "AB", expr: a * 10, label: "曲柄 AB", unit: "mm" },
      { key: "BC", expr: b, label: "连杆长度 BC", unit: "cm" },
      { key: "CD", expr: c, label: "CD" },
      { key: "ground", expr: d, label: "机架 AD", unit: "cm" },
      { key: "sum", expr: a + b, label: "最短与最长之和", unit: "cm" },
    ],
  };
}

const order = "闭合四杆的各杆长度按顺序为 30、80、70、60 毫米，固定最后一根。";
test("从铰点邻接与机架恢复次序，交换中间两杆时即使总长相同也拒绝", () => {
  for (const reverse of [false, true]) for (const branch of [-1, 1]) {
    const raw = loop({ reverse, branch });
    const before = structuredClone(raw);
    const info = prepareLinkage(raw, order);
    assert.deepEqual(raw, before);
    assert.equal(info.ordered.fixed, 3);
    assert.deepEqual(info.ordered.lengths, [3, 8, 7, 6]);
    assert.equal(info.edges.filter(e => e.fixed).length, 1);
    raw.linkage = JSON.parse(JSON.stringify(info));
    const model = stageCompiler(raw);
    for (let i = 0; i <= 360; i++) {
      const angle = i * Math.PI / 180;
      const frame = model.frame({ angle });
      verifyLinkageFrame(raw, frame);
    }
    const wrong = loop({ reverse, branch, swap: true });
    assert.throws(() => prepareLinkage(wrong, order), /第 2 根杆.*应为 8cm.*7cm/);
    const bad = composeStage(wrong, undefined, order);
    assert.equal(bad.error, true);
    assert.match(bad.summary, /交点两半径/);
    const result = stageLab(before, undefined, order);
    assert.ok(result.verification.rules.includes("刚性杆长回代"));
    assert.ok(checkStageFrame(result.input, result.defaults, result.initial).checked);
  }
});

test("不指定起点时旋转与反向等价；指定起点、固定杆或独立标名时以原题为准", () => {
  const input = loop();
  for (const q of [
    "四杆按顺序长 8、7、6、3 cm，固定第三根",
    "杆长依次为 6、7、8、3 cm，第一根杆固定",
    "四杆 ABCD 的杆长分别为 3cm、80mm、7cm、0.06m",
    "四根杆的长度 AD、BC、AB、CD 分别是 6、8、3、7 厘米。",
    "闭合四杆长度依次为 3 8 7 6 cm，最后一根杆固定。",
  ]) assert.ok(prepareLinkage(input, q).ordered, q);
  for (const q of [
    "闭合四杆 ABCD 的杆长依次为 6、7、8、3cm",
    "闭合四杆长度按顺序是 3、8、7、6cm，固定第三根",
    "杆长 AB、BC、CD、AD 分别是 3、7、8、6cm。",
  ]) assert.throws(() => prepareLinkage(input, q), /顺序|固定/);
  const open = loop();
  open.objects = open.objects.filter(o => o.from !== "A" || o.to !== "D");
  assert.throws(() => prepareLinkage(open, order), /闭合杆链/);
  for (const q of [
    "四杆的转角分别为 10°、20°、30°、45°", "按顺序观察四个运动位置", "四杆质量分别是 3、5、6、7 千克",
  ]) assert.equal(prepareLinkage(input, q).ordered, undefined);
});

test("同名端点的显式杆长和初始坐标独立标定，固定点和移动点各守其约束", () => {
  const raw = loop();
  const q = "固定点 A=(20, −10)mm，初始 B(5,-1)，BA=30mm，|BC| 长度为 0.08m，CD 长 7cm。";
  raw.linkage = prepareLinkage(raw, q);
  assert.deepEqual(raw.linkage.anchors, [{ id: "A", x: 2, y: -1 }]);
  assert.equal(raw.linkage.edges.filter(e => e.source === "endpoints").length, 3);
  const shot = stageCompiler(raw).frame({ angle: 2 });
  verifyLinkageFrame(raw, shot);
  for (const p of Object.values(shot.points)) p.x += 2;
  assert.throws(() => verifyLinkageFrame(raw, shot), /固定铰点 A/);
  assert.throws(() => prepareLinkage(raw, "固定铰点 A 在 (1, 2)cm"), /坐标/);
  assert.throws(() => prepareLinkage(raw, "AB 长度为 31 mm。"), /题给 AB/);
  assert.throws(() => prepareLinkage(raw, "DC=6 cm"), /题给 CD/);
  const marker = loop();
  marker.objects.find(o => o.from === "C").label = "摇杆 8cm";
  assert.throws(() => prepareLinkage(marker, order), /标注/);
  const mismatched = loop();
  mismatched.readings[1] = { key: "span", label: "杆长 BC", distance: ["C", "D"], unit: "cm" };
  assert.throws(() => prepareLinkage(mismatched, order), /测量端点/);
});

test("初始帧巧合、错误测量或平移机架不能伪装成符合题设的刚性运动", () => {
  const raw = loop();
  raw.linkage = prepareLinkage(raw, order);
  const shot = stageCompiler(raw).frame({ angle: .7 });
  for (const mutate of [
    state => state.measurements.AB = 3,
    state => state.points.B.x += .003,
    state => { for (const p of Object.values(state.points)) p.y += 1; },
    state => state.objects.find(o => o.type === "rod").nodes[0] = { x: 0, y: 0 },
  ]) {
    const changed = structuredClone(shot);
    mutate(changed);
    assert.throws(() => verifyLinkageFrame(raw, changed), e => e.rule === "linkage");
  }
  const dynamic = loop();
  dynamic.points[2].radius = "3+.1*sin(angle)";
  assert.throws(() => stageLab(dynamic, undefined, order), /刚性杆 AB/);
  const forged = loop();
  forged.linkage = { checked: true, edges: [] };
  forged.points[2].radius = "3+.1*sin(angle)";
  assert.throws(() => stageLab(forged), /linkage 仅接收/);
});

test("可调设计尺寸按试次校准，伸缩件或非杆件不附加刚性结论", () => {
  const scene = {
    driver: "turn", unit: "m",
    controls: [{ key: "turn", min: 0, max: 5, value: 1, unit: "rad", label: "摆角" },
      { key: "size", min: .4, max: 1.5, value: 1, label: "杆长" }],
    points: [{ id: "O", x: 0, y: 0 }, { id: "Q", center: "O", radius: "size", angle: "turn" }],
    objects: [{ type: "rod", from: "O", to: "Q", label: "杆1" }],
    readings: [{ key: "d", label: "杆长 OQ", expr: "size", unit: "m" }],
  };
  const input = stageLab(scene).input;
  assert.deepEqual(input.linkage.controls, ["size"]);
  const model = stageCompiler(input);
  for (const size of [.4, .85, 1, 1.5]) for (const turn of [0, 2, 4.66, 5])
    verifyLinkageFrame(input, model.frame({ size, turn }));
  scene.points[1].radius = "size+.05*sin(turn-1)";
  assert.throws(() => stageLab(scene), /刚性杆/);
  scene.objects[0].label = "伸缩臂";
  assert.equal(prepareLinkage(scene), undefined);
  scene.objects[0].label = "杆1";
  assert.equal(prepareLinkage(scene, "演示可伸缩的两段套管"), undefined);
  scene.objects[0].type = "spring";
  assert.equal(prepareLinkage(scene), undefined);
});

test("明确的闭合杆链也可用线段表达，标了端点的开链不能冒充闭环", () => {
  const graph = loop();
  for (const item of graph.objects) if (item.type === "rod") Object.assign(item, { type: "line", label: "" });
  assert.deepEqual(prepareLinkage(graph, order).ordered.lengths, [3, 8, 7, 6]);
  assert.equal(prepareLinkage(graph, "观察普通折线"), undefined);
  const open = loop();
  open.points.push({id:"E",x:14,y:-1});
  Object.assign(open.objects.find(o=>o.label==="机架"),{from:"D",to:"E"});
  assert.throws(()=>prepareLinkage(open,"闭合四杆 AB、BC、CD、DE 依次长 3、8、7、6 cm"),/闭合杆链/);
  for (const q of ["AB=10 °", "AB=5 kg", "AB=7 mm/s", "AB=3+8"]) {
    const metadata = prepareLinkage(loop(), q);
    assert.equal(metadata.edges[0].source,"initial",q);
  }
});

function plan(lengths, fixed = 4, crank, branch = 1) {
  const raw = { lengths, fixed, crank, branch };
  const before = structuredClone(raw);
  const input = compileLinkage(raw, "mm");
  assert.deepEqual(raw, before);
  input.linkage = prepareLinkage(input);
  return input;
}

test("四杆闭环保持各边原编号，四种机架、左右主动杆及两装配支路逐角回代", () => {
  for (let fixed = 1; fixed <= 4; fixed++) for (const direction of [-1, 1]) for (const branch of [-1, 1]) {
    const lengths = Array(4);
    for (const [n, v] of [9, 4, 10, 11].entries()) lengths[(fixed - 1 + n * direction + 4) % 4] = v;
    const crank = (fixed - 1 + direction + 4) % 4 + 1;
    const input = plan(lengths, fixed, crank, branch);
    const model = stageCompiler(input), result = input.assembly;
    assert.equal(result.regular, true);
    assert.equal(result.fullTurn, true);
    assert.deepEqual(result.intervals, [[0, 360]]);
    assert.deepEqual([result.min, result.max, result.inner, result.outer], [5, 13, 1, 21]);
    for (const angle of [0, .05, 38.2, 89.4, 179, 180, 209, 359.999, 360]) {
      const shot = model.frame({ angle });
      verifyLinkageFrame(input, shot);
      for (const [i, pair] of ["AB", "BC", "CD", "DA"].entries()) {
        const p = shot.points[pair[0]], q = shot.points[pair[1]];
        assert.ok(Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - lengths[i]) < 1e-8);
      }
    }
    const altered = model.frame({ angle: 89 });
    altered.objects.find(o => o.type === "circle").r += 1;
    assert.throws(() => verifyLinkageFrame(input, altered), /构造圆/);
  }
});

test("可达角区由余弦关系确定，跨零、跨 180° 与两个分离区间不得穿越无解区", () => {
  for (const [lengths, count, split] of [
    [[5, 3, 3, 6], 2, false], [[5, 12, 7, 6], 1, false], [[5, 7, 3, 6], 2, true],
  ]) {
    const input = plan(lengths);
    const { assembly: cfg } = input;
    assert.equal(cfg.intervals.length, count);
    assert.equal(cfg.fullTurn, false);
    assert.equal(cfg.split, split);
    const [a, b, c, d] = lengths;
    for (let angle = 0; angle <= 360; angle += .25) {
      const h = Math.sqrt(a * a + d * d - 2 * a * d * Math.cos(angle * Math.PI / 180));
      assert.equal(cfg.intervals.some(([lo, hi]) => lo <= angle && angle <= hi), h <= b + c && h >= Math.abs(b - c));
    }
    const model = stageCompiler(input);
    for (const params of input.stops.map(s => s.set)) verifyLinkageFrame(input, model.frame(params));
    for (let j = 1; j < 120; j++) for (const lobe of split ? [0, 1] : [0]) {
      const angle = model.driver.min + (model.driver.max - model.driver.min) * j / 120;
      const shot = model.frame({ angle, lobe });
      verifyLinkageFrame(input, shot);
      assert.equal(shot.measurements.rotation, lobe ? 360 - angle : angle);
    }
    if (split) assert.throws(() => model.frame({ angle: cfg.low, lobe: .5 }), /刻度/);
  }
});

test("相切仅能保证位置存在，区别于严格整转、无解、孤立共线与同心不定", () => {
  const change = plan([1.1, 2.2, 2.3, 3.4]).assembly;
  assert.equal(change.regular, false);
  assert.equal(change.fullTurn, true);
  assert.deepEqual(change.tangencies, [180]);
  const both = plan([3, 6, 3, 6]);
  assert.deepEqual(both.assembly.tangencies, [0, 180]);
  assert.ok(both.stops.some(s => s.note.includes("奇异位形")));
  assert.throws(() => plan([5, 2, 2, 10]), /不能装配/);
  assert.throws(() => plan([5, 3, 2, 10]), /共线/);
  assert.throws(() => plan([5, 3, 3, 5]), /交点不唯一/);
  assert.throws(() => plan([5, 3, 2, 6], 1, 3), /相邻/);
  assert.throws(() => plan([5, 3, 2, 6], 1, 2, 0), /支路/);
  assert.throws(() => plan([0, 3, 2, 6]), /正杆长/);
  assert.throws(() => compileLinkage({ lengths: [1, 1, 1, 2], fixed: 4, fullTurn: true }), /仅接收/);
  assert.throws(() => prepareLinkage(plan([3, 8, 7, 6], 4, 3), "最短杆整周转动。"), /最短杆/);
});

test("整转默认避开共线，保留题给初角与分离角区，回放不信任预存整转结论", () => {
  const linkage = { lengths: [3, 8, 7, 6], fixed: 4 };
  const create = args => stageLab({ title: "闭合四杆", unit: "cm", linkage: args }, undefined, order);
  for (const initial of [undefined, 0, 60, 270, 360]) {
    const lab = create({ ...linkage, initial });
    assert.equal(lab.defaults.angle, initial ?? 90);
    assert.ok(lab.input.stops.some(s => s.set.angle === lab.defaults.angle));
    assert.ok(checkStageFrame(lab.input, lab.defaults, lab.initial).checked);
  }
  assert.throws(() => create({ ...linkage, lengths: [3, 7, 8, 6] }), /题给顺序/);
  const split = { lengths: [5, 7, 3, 6], fixed: 4 };
  const input = compileLinkage({ ...split, initial: 270 });
  assert.deepEqual(stageCompiler(input).defaults, { angle: 90, lobe: 1 });
  const shot = stageCompiler(input).frame();
  assert.equal(shot.measurements.rotation, 270);
  input.assembly.fullTurn = true;
  assert.throws(() => verifyLinkageFrame(input, shot), /整转判定/);
  assert.throws(() => compileLinkage({ ...split, initial: 0 }), /不在可装配角区/);
  assert.throws(() => compileLinkage({ ...split, initial: NaN }), /初角/);
});

test("图像平面的线段允许改变长度，原物的刚性约束仍独立生效",()=>{
  const spec={
    title:"成像平面",unit:"m",
    controls:[{key:"x",label:"位置",unit:"m",min:0,max:3,step:0.1,value:1}],
    points:[{id:"A",x:0,y:0},{id:"B",x:"x",y:4},{id:"C",x:-2,y:0},{id:"D",x:-2,y:4}],
    objects:[{type:"line",from:"A",to:"B",label:"杆的投影"},{type:"rod",from:"C",to:"D",label:"实物定长杆"}],
    readings:[{key:"w",label:"水平距离",unit:"m",expr:"x"}]
  };
  const q="比较真实的杆和投影。";
  const result=stageLab(spec,undefined,q);
  assert.deepEqual(result.input.linkage.edges.map(e=>e.from),["C"]);
  spec.points[3].y="4+x";
  assert.throws(()=>stageLab(spec,undefined,q),/刚性杆/);
});
