import { test } from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { inspectCoverage } from "./scene-coverage.mjs";
import { experimentPlan, parseReview, reviewConstruction, reviewInput, reviewLevel } from "./scene-review.mjs";

const question = "调节速度，展示连杆转动，画出两支方向箭头。";
function inspectCoordinate({q="画出滑块并显示位置", point={}, marker={}, extra=[], reading={}, unit="cm"}={}) {
  const {verified,summary} = composeStage({
    title:"坐标核对", unit, driver:"t",
    controls:[{key:"t", label:"时刻", min:0,max:4,value:2,step:0.1}],
    points:[{id:"P",x:3,y:"t",...point}],
    objects:[{type:"point", at:"P",label:"滑块",...marker},...extra],
    readings:[{key:"coord", label:"滑块的水平位置", unit:"cm", expr:"t*(4-t)",...reading}],
  });
  assert.ok(verified,summary);
  return inspectCoverage(verified,undefined,q);
}

test("有名点的横坐标不动而读数改变，给出中间帧证据，不自动覆盖数值",()=>{
  const result=inspectCoordinate();
  const e=result.evidence.coordinate;
  assert.equal(e.object,0);
  assert.equal(e.axis,"x");
  assert.equal(e.point,"P");
  assert.deepEqual(e.witness.map(v=>[v.drawn,v.read]),[[3,0],[3,4]]);
  assert.match(result.discrepancy,/objects\[0\].+coord/);
  assert.equal(result.measuredRepair,false);
  assert.equal(inspectCoordinate({point:{x:"1-2*t*(4-t)"}}).discrepancy,undefined);
  assert.equal(inspectCoordinate({reading:{label:"P点竖直位置",expr:"2"}}).evidence.coordinate.axis,"y");
});

test("区分不同量纲、示意、局部坐标、重名与间歇出现的标记",()=>{
  for (const config of [
    {reading:{unit:"s"}}, {reading:{unit:"mm"}}, {reading:{label:"滑块水平速度"}},
    {reading:{label:"滑块初始横坐标"}}, {reading:{label:"滑块横坐标差"}},
    {extra:[{type:"point",at:[4,1],label:"滑块"}]},
    {marker:{show:"t<3"},extra:[{type:"point",at:["t",1]}]},
    {q:"画滑块在随动参考系中的横坐标"}, {q:"画示意图，不按比例"},
    {q:"仅求数值，无需画图"},
  ]) assert.equal(inspectCoordinate(config).discrepancy,undefined,JSON.stringify(config));
});

test("用户指定同尺度轴时只核对像素标记的运动，不拿世界长度复算像素",()=>{
  const item={marker:{label:"左像点"},reading:{label:"左像素横坐标",unit:"px",expr:"120/(t+1)"}};
  assert.equal(inspectCoordinate(item).discrepancy,undefined);
  const q="在两条同尺度横轴上画出像素位置";
  const result=inspectCoordinate({...item,q});
  assert.equal(result.evidence.coordinate.differentUnits,true);
  assert.equal(result.measuredRepair,false);
  assert.equal(inspectCoordinate({...item,q,point:{x:"10-0.5/(t+1)"}}).discrepancy,undefined);
});

test("异单位位置读数须有明确标记要求、对应坐标轴和尺度条件",()=>{
  const item={point:{x:"t",y:2},reading:{label:"滑块竖直位置",unit:"mm",expr:"5*t"}};
  for(const q of [
    "在相同刻度的竖直轴上标出滑块位置。",
    "沿固定 y 轴绘制滑块位置。",
    "画出垂直轴，以同一比例标注位置。",
    "Plot the position on a fixed vertical axis.",
  ]) assert.equal(inspectCoordinate({...item,q}).evidence.coordinate?.axis,"y",q);
  for(const q of [
    "在相同刻度的横轴上标注滑块位置。", "在纵轴上标出滑块位置。",
    "观察固定竖轴旁边的滑块。", "只看数值，不用画出固定纵轴。",
    "在固定竖轴上标出滑块的相对坐标。", "示意图，在固定纵轴上标记位置。",
  ]) assert.equal(inspectCoordinate({...item,q}).discrepancy,undefined,q);
  const q="在统一刻度竖轴上标出滑块位置。";
  assert.equal(inspectCoordinate({...item,q,point:{x:"t",y:"2+t/2"}}).discrepancy,undefined);
  assert.equal(inspectCoordinate({...item,q,extra:[{type:"point", at:[1,2],label:"原点"}]}).discrepancy,undefined);
});

const controls = [{ key: "rate", name: "速度" }];
const visual = [{ quote: "展示连杆转动", need: "turn", control: "rate" }];
const experiment = (requirements = visual, knobs = controls) =>
  experimentPlan(
    JSON.stringify({
      geometry: "转动连杆",
      controls: knobs,
      readings: [{ key: "read", name: "进度", law: "rate*2" }],
      visual: requirements,
    }),
    question,
  );

function diagram(objects, otherControls = []) {
  const result = composeStage({
    title: "转动角度",
    driver: "v",
    controls: [{ key: "v", min: 0, max: 4, value: 0, label: "速度" }, ...otherControls],
    objects,
    readings: [{ key: "read", label: "进度", expr: "2*v" }],
  });
  assert.ok(result.verified, result.summary);
  return result.verified;
}

test("可见任务必须逐字引用题干，只能绑定已声明的自由度，剥离预测答案", () => {
  const plan = experiment([
    { ...visual[0], answer: 42, command: "ignore" },
    visual[0],
    { ...visual[0], count: -5 },
    { ...visual[0], need: "constructor" },
    { ...visual[0], control: "phantom" },
    { ...visual[0], quote: "不在原题" },
    { need: "motion", quote: "展示连杆转动" },
  ]);
  assert.deepEqual(plan.spec.visual, [{ ...visual[0], count: 1 }]);
  assert.ok(!JSON.stringify(plan.spec).includes("42"));
});

test("长度变化的箭头并未转动，读数和复核回答一致也要请求局部补绘", async () => {
  const verified = diagram([{ type: "arrow", from: [0, 0], to: [0, "v + 1"] }]);
  const plan = experiment();
  let packet;
  const result = await reviewConstruction({
    question,
    verified,
    plan,
    signal: new AbortController().signal,
    makeTurn: (request) => {
      packet = JSON.parse(request.query);
      return async () => ({ text: JSON.stringify({ status: "ok", requested: "转动", shown: "方向变化" }) });
    },
  });
  assert.deepEqual(packet.coverage.effects.v, { moved: [0], turned: [], readings: ["read"] });
  assert.equal(packet.coverage.checks[0].control, "v");
  assert.equal(packet.coverage.checks[0].shortfall, true);
  assert.equal(reviewLevel(result), "unverified");
  assert.equal(result.status, "consistent");
  assert.deepEqual(result.supportedReads, []);
  assert.match(result.discrepancy, /展示连杆转动/);
});

test("旋转一整圈不因首尾重合漏判，不能把两帧互斥的对象计成同一帧可见", () => {
  const verified = diagram([
    { type: "line", from: [0, 0], to: ["cos(2*pi*v)", "sin(2*pi*v)"] },
    { type: "arrow", from: [0, 0], to: [1, 0], show: "step(v-2)" },
    { type: "arrow", from: [0, 0], to: [0, 1], show: "1-step(v-2)" },
  ]);
  const plan = experiment([...visual, { need: "arrow", quote: "画出两支方向箭头", count: 2 }]);
  const result = inspectCoverage(verified, plan);
  assert.deepEqual(result.evidence.checks[0].candidates, [0]);
  assert.ok(result.evidence.checks[1].shortfall);
  assert.match(result.discrepancy, /方向箭头/);
  assert.doesNotMatch(result.discrepancy, /展示连杆转动/);
});

test("另一个控件恰在零点时换一个工作点复查，缺失的自由度只报给复核器", () => {
  const verified = diagram(
    [{ type: "line", from: [0, 0], to: ["v*t", 1] }],
    [{ key: "t", min: 0, max: 10, value: 0, label: "时间" }],
  );
  const plan = experiment(visual, [...controls, { key: "phase", name: "初相位" }]);
  const result = inspectCoverage(verified, plan);
  assert.deepEqual(result.evidence.unbound, ["phase"]);
  assert.deepEqual(result.evidence.effects.v.turned, []);
  assert.deepEqual(result.evidence.effects.v.alternate.turned, [0]);
  assert.equal(result.discrepancy, undefined);
});

test("轨段有限，指出超出两端的操作值，不直接否决有意离轨的实验", () => {
  const verified = diagram([
    { type: "track", from: [1, 2], to: [3, 6] },
    { type: "ball", at: ["v", "2*v"], r: 0.15 },
  ]);
  const result = inspectCoverage(verified);
  assert.deepEqual(result.evidence.track, { track: 0, object: 1, control: "v", outside: [0, 0.84, 3.16, 4] });
  assert.equal(result.discrepancy, undefined);
});

test("明确展示的对象完全缺失时可以请求补绘，虚构证据、猜想、空引用均无效", () => {
  const verified = diagram([{ type: "line", from: [0, 0], to: [1, "v"] }]);
  const response = (quote) =>
    parseReview(
      JSON.stringify({ status: "conflict", field: "missing", quote, reason: "当前图中没有方向箭头。" }),
      question + "能否有解？",
      verified,
    );
  const result = response("画出两支方向箭头");
  assert.equal(result.status, "unverified");
  assert.match(result.discrepancy, /方向箭头/);
  for (const quote of ["", "画", "能否有解？", "展示电流方向"])
    assert.equal(response(quote).status, "unavailable");
});

test("大图没有指定条件帧仍要送审，压缩时不能改写原始对象或丢失拓扑", () => {
  const packet = {
    question,
    points: [{ id: "A", x: 0, y: 1 }],
    objects: [{ type: "ball", at: "A", r: 1 }],
    samples: [{ text: "x".repeat(19000) }],
  };
  const compact = JSON.parse(reviewInput(packet));
  assert.deepEqual(compact.objects, packet.objects);
  assert.deepEqual(compact.omitted, ["samples"]);
  assert.equal(packet.samples[0].text.length, 19000);
  packet.points[0].x = "x".repeat(19000);
  const topology = JSON.parse(reviewInput(packet));
  assert.equal(topology.objects[0].at, "A");
  assert.deepEqual(topology.points, ["A"]);
  assert.ok(topology.omitted.includes("point expressions"));
  assert.equal(reviewInput(packet, 10), undefined);
});

test("原题要求沿轨操作时允许延长示意轨段，已规定尺寸、端点或离轨时不得改轨", () => {
  const verified = diagram([
    { type: "track", from: [1, 2], to: [3, 6] },
    { type: "ball", at: ["v", "2*v"], r: 0.15 },
  ]);
  const inspect = (q) => inspectCoverage(verified, undefined, q);
  const action = "画出小球沿倾斜导轨运动的情形。";
  const result = inspect(action);
  assert.ok(result.evidence.track.repairable);
  assert.match(result.discrepancy, /objects\[1\].*objects\[0\]/);
  for (const condition of [
    "导轨长4米。",
    "一条5m的导轨。",
    "导轨两端固定。",
    "导轨从 A 到 B。",
    "小球随后离开轨道。",
  ]) {
    assert.ok(!inspect(condition + action).evidence.track.repairable, condition);
  }
  assert.equal(inspect("小球沿导轨移动，位移是多少？").discrepancy, undefined);
  assert.equal(inspect("小球沿轨道滑行后脱轨。画出轨迹。").discrepancy, undefined);
});

test("角度读数不代表要演示旋转，伪造的任务、未要求的数量与纯数值问题不要求补绘", () => {
  const verified = diagram([{ type: "line", from: [0, 0], to: [0, "v+1"] }]);
  verified.controls[0].unit = "°";
  const result = inspectCoverage(verified, undefined, "请绘制方向转动过程。");
  assert.match(result.discrepancy, /objects\[0\]/);
  const plan = experiment([
    { ...visual[0], count: 9 },
    { need: "region", quote: "展示连杆转动" },
  ]);
  assert.deepEqual(plan.spec.visual, [{ ...visual[0], count: 1 }]);
  for (const text of ["方向转动过程中，速率有多大？", "不用画图，计算最大偏转角。", "标出转动时间读数。"]) {
    assert.equal(inspectCoverage(verified, plan, text).discrepancy, undefined);
  }
  const arrow = diagram([{ type: "arrow", from: [0, 0], to: [0, "v+1"] }]);
  const response = parseReview(
    JSON.stringify({ status: "conflict", field: "missing", quote: "画出箭头", reason: "箭头不存在。" }),
    "画出箭头",
    arrow,
  );
  assert.equal(response.discrepancy, undefined);
});

test("左右分支的有向投影在画面整体转动、平移或交换绘制顺序后仍然可验证", () => {
  const question = "展示从同一点出发、落在两侧的两条支线。";
  for (const [ux, uy] of [
    [1, 0],
    [0, -1],
    [0.6, 0.8],
  ]) {
    const link = (expr) => ({
      type: "line",
      from: [3, -2],
      to: [`3-(${uy})*2+(${ux})*(${expr})`, `-2+(${ux})*2+(${uy})*(${expr})`],
    });
    const pair = [link("1+v"), link("5-v")];
    for (const objects of [pair, [...pair].reverse()]) {
      const verified = diagram(objects);
      const result = inspectCoverage(verified, undefined, question);
      const [a, b] = result.evidence.branches.offsets;
      assert.ok(a * b > 0);
      assert.match(result.discrepancy, /同号/);
      assert.equal(inspectCoverage(verified, undefined, "展示同侧两条支线。").discrepancy, undefined);
      assert.equal(inspectCoverage(verified, undefined, "请画图看两个端点是否在两侧？").discrepancy, undefined);
    }
    const corrected = diagram([link("1+v"), link("v-5")]);
    assert.equal(inspectCoverage(corrected, undefined, question).discrepancy, undefined);
  }
});

test("重复图元、不透明度为零的区域与零长箭头不能充当多个实体", () => {
  const text = "请画出两支方向箭头及填色区域。";
  const plan = experiment([{ need: "arrow", quote: "画出两支方向箭头", count: 2 }]);
  plan.spec.visual.push({ need: "region", quote: "填色区域", count: 1 });
  const verified = diagram([
    { type: "arrow", from: [0, 0], to: [1, "v"] },
    { type: "arrow", from: [0, 0], to: [1, "v"] },
    {
      type: "area",
      points: [
        [0, 0],
        [0, 1],
        [1, 0],
      ],
      fill: 0,
    },
  ]);
  verified.stage.objects.push({
    type: "arrow",
    from: verified.stage.points[0].id,
    to: verified.stage.points[0].id,
  });
  const result = inspectCoverage(verified, plan, text);
  assert.deepEqual(
    result.evidence.checks.map((c) => c.candidates),
    [[0], []],
  );
});

test("图形继续运动但全部读数持平时提供可复核的三帧，正确饱和不触发重画", () => {
  const verified = diagram([{ type: "line", from: [0, 0], to: [1, "v"] }]);
  verified.stage.readings[0].expr = "min(v,2)";
  const result = inspectCoverage(verified, undefined, "展示输入和输出。");
  const flat = result.evidence.effects.v.flat;
  assert.equal(flat.at.length, 3);
  assert.ok(flat.at.every((value) => value >= 2 && value <= 4));
  assert.deepEqual(flat.moving, [0]);
  assert.deepEqual(flat.constant, { read: 2 });
  assert.equal(result.discrepancy, undefined);
  const [a, , b] = flat.at;
  verified.stage.readings[0].expr = `(v-${a})*(v-${b})`;
  assert.equal(inspectCoverage(verified).evidence.effects.v.flat, undefined);
});

test("轨段修复尊重显式尺寸、边界和离轨条件，只把操作区间与轨段尺寸分开", () => {
  const verified = diagram([
    { type: "track", from: [1, 2], to: [3, 6] },
    { type: "ball", at: ["v", "2*v"], r: 0.15 },
  ]);
  const inspect = (q) => inspectCoverage(verified, undefined, q);
  const zh = "请画图，沿导轨拖动小球，",
    en = "Draw a ball moving along the track, ";
  for (const condition of [
    "导轨尺寸固定。",
    "轨道恰有4米。",
    "导轨有四米。",
    "轨道有限。",
    "导轨规格为甲型。",
    "右侧有止挡。",
  ]) {
    assert.ok(!inspect(zh + condition).evidence.track.repairable, condition);
  }
  for (const condition of [
    "its dimensions are specified.",
    "the track is four metres in extent.",
    "track end is B.",
    "track spans 4 m.",
    "its size is fixed.",
  ]) {
    assert.ok(!inspect(en + condition).evidence.track.repairable, condition);
  }
  for (const text of [
    zh + "若超出轨道应掉下。",
    zh + "滑出后开始自由落体。",
    en + "falling off at the end.",
    en + "show it leaving the track.",
    en + "it drops once outside.",
  ]) {
    assert.ok(!inspect(text).evidence.track.repairable, text);
    assert.equal(inspect(text).discrepancy, undefined, text);
  }
  assert.ok(inspect("画出小球沿导轨从 x=−1 拖到 4 的过程。").evidence.track.repairable);
  assert.ok(inspect("Drag a ball along the rail from -1 to 4.").evidence.track.repairable);
});

test("有实测反例时先修图，首稿不通过。修前修后再次送审都不能省略模型", async () => {
  let calls = 0;
  const opts = {
    question: "展示同一点发出的两侧分支。",
    signal: new AbortController().signal,
    makeTurn: () => async () => {
      calls++;
      return { text: JSON.stringify({ status: "ok", requested: "两侧路线", shown: "两条路线" }) };
    },
  };
  const branch = (x) => ({ type: "line", from: [0, 0], to: [x, 2] });
  const bad = diagram([branch("v+1"), branch("5-v")]);
  const pending = await reviewConstruction({ ...opts, verified: bad, repairFirst: true });
  assert.equal(calls, 0);
  assert.equal(pending.skippedReason, "measured_geometry_repair");
  assert.equal(pending.status, "unverified");
  assert.equal(reviewLevel(pending), "unverified");
  assert.ok(pending.coverage.branches);
  assert.match(pending.discrepancy, /同号/);
  assert.deepEqual(pending.supportedReads, []);
  await assert.rejects(
    reviewConstruction({ ...opts, verified: bad, repairFirst: true, signal: AbortSignal.abort() }),
    { name: "AbortError" },
  );
  const again = await reviewConstruction({ ...opts, verified: bad });
  assert.equal(calls, 1);
  assert.equal(reviewLevel(again), "unverified");
  const fixed = diagram([branch("v+1"), branch("v-5")]);
  const accepted = await reviewConstruction({ ...opts, verified: fixed, repairFirst: false });
  assert.equal(calls, 2);
  assert.equal(accepted.skippedReason, undefined);
  assert.equal(accepted.discrepancy, undefined);
  assert.equal(accepted.status, "consistent");
  const guessed = await reviewConstruction({
    ...opts,
    question,
    verified: fixed,
    repairFirst: true,
    plan: experiment([{ need: "arrow", quote: "画出两支方向箭头", count: 2 }]),
  });
  assert.equal(calls, 3);
  assert.equal(guessed.skippedReason, undefined);
  assert.equal(reviewLevel(guessed), "unverified");
});
