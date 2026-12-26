import assert from "node:assert/strict";
import test from "node:test";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageLab, composeStage, stageTool } from "./stage-tool.mjs";
import { scanStage } from "./stage-audit.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { constructionMenu } from "./construction-menu.mjs";
import { observeLesson } from "./execution-log.mjs";

function ramp(expr, op, target) {
  return {
    title: "沿轴测量",
    driver: "z",
    controls: [{ key: "z", label: "进度", unit: "", min: 0, max: 1, value: 0.25 }],
    points: [
      { id: "U", x: "z", y: 1, drag: "z" },
      { id: "F", x: 1, y: 0 },
    ],
    objects: [
      { type: "point", at: "U" },
      { type: "line", from: "U", to: "F" },
    ],
    readings: [{ key: "signal", label: "信号", expr }],
    ...(op && { events: [{ key: "signal", op, ...(target != null && { target }) }] }),
  };
}
const mark = (lab) => lab.input.stops.find((s) => s.event);
const close = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) <= tol, a + " ≠ " + b);
for (const [expr, op, target, expected] of [
  ["1-1000000*(z-0.001)^2", "max", null, 0.001],
  ["(z-0.999)^2", "min", null, 0.999],
  ["z*1e-9", "first", 5e-10, 0.5],
  ["(z-0.001)^2*(z-0.65)", "first", 0, 0.001],
  ["max(0,0.321-z)", "first", 0, 0.321],
  ["min(z,0.601)", "first", 0.601, 0.601],
  ["select(z<0.33,1,z-0.7)", "first", 0, 0.7],
  ["(z-0.317)^2", "first", 0, 0.317],
  ["1+z", "min", null, 0],
])
  test("实测关键点 " + expr + " " + op, () => {
    const lab = stageLab(ramp(expr, op, target));
    close(mark(lab).set.z, expected);
    assert.ok(lab.verification.rules.some((r) => r.includes("对照采样")));
  });
test("跳变跨零和离散刻度之间的值不能充当首次达到", () => {
  assert.throws(() => stageLab(ramp("select(z<0.33,1,-1)", "first", 0)), /未定位/);
  const args = ramp("z", "first", 0.31);
  Object.assign(args.controls[0], { discrete: true, step: 0.25 });
  assert.throws(() => stageLab(args), /未定位/);
  args.events[0].target = 0.75;
  assert.equal(mark(stageLab(args)).set.z, 0.75);
});
test("读数与控制量同名时，依赖和事件跟随重命名", () => {
  const scene = ramp("z", "first", 0.6);
  scene.readings[0].key = scene.events[0].key = "z";
  scene.readings.push({ key: "slope", expr: 1, rateOf: "z" });
  const result = stageLab(scene);
  close(mark(result).set.z, 0.6);
  assert.equal(result.input.readings[1].rateOf, "readz");
});
test("拒绝不一致的点位、填色轮廓与派生面积，包括伪造公式", () => {
  const args = ramp("0");
  args.points = [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 2, y: 0 },
    { id: "C", x: 0, y: "2+z" },
    { id: "D", x: 0, y: "4+z" },
  ];
  args.objects = [{ type: "area", label: "覆盖区域", points: ["A", "B", "D"], readout: "surface" }];
  args.readings = [{ key: "surface", label: "覆盖面积", area: ["A", "B", "C"] }];
  assert.throws(() => stageLab(args), /轮廓/);
  delete args.objects[0].readout;
  args.readings = [{ key: "surface", label: "覆盖面积", expr: "z+2" }];
  assert.throws(() => stageLab(args), /轮廓/);
  args.readings = [{ key: "surface", label: "覆盖面积", area: ["B", "A", "D"] }];
  close(stageLab(args).initial.surface, 4.25);
  args.points[2] = { id: "C", x: "2+z", y: 4 };
  args.readings[0].area = ["A", "C", "D", "B"];
  assert.throws(() => stageLab(args), /边界交叉/);
});
test("速率来自不同帧的实测量，微小的反向速度也不能通过", () => {
  for (const [expr, rate] of [
    ["3e-6*z", "3e-6"],
    ["sin(z)", "cos(z)"],
    ["z^3", "3*z^2"],
  ]) {
    const scene = ramp(expr);
    scene.readings.push({ key: "speed", label: "变化率", expr: rate, rateOf: "signal" });
    assert.ok(stageLab(scene).verification.rules.some((r) => r.includes("差分")));
    scene.readings[1].expr = "-(" + rate + ")";
    assert.throws(() => stageLab(scene), /变化率约/);
  }
});
test("先声明观察量和垂足，再声明所依赖的点，不改变展示顺序。闭合循环仍然拒绝", () => {
  const scene = ramp(0);
  scene.values = [
    { key: "dy", expr: "U_y-P_y" },
    { key: "h", expr: "2+z" },
  ];
  scene.points = [
    { id: "P", foot: ["U", "A", "B"] },
    { id: "U", x: "z", y: "h" },
    { id: "B", x: 4, y: 0 },
    { id: "A", x: 0, y: 0 },
  ];
  scene.objects = [
    { type: "line", from: "A", to: "B" },
    { type: "dimension", from: "P", to: "U" },
  ];
  scene.readings = [
    { key: "err", expr: "measured-dy" },
    { key: "measured", distance: ["P", "U"] },
  ];
  const lab = stageLab(scene);
  assert.deepEqual(lab.initial, { err: 0, measured: 2.25 });
  assert.equal(lab.input.points[0].id, "P");
  assert.equal(stageCompiler(lab.input).frame({ z: 0.2 }).points.P.x, 0.2);
  scene.points[1].y = "dy";
  assert.throws(() => stageLab(scene), /循环依赖/);
});
test("事件回放拒绝篡改，修改初值后用实际控件重算，不沿用旧里程碑", () => {
  const a = ramp("(z-k)^2", "min");
  a.controls.push({ key: "k", label: "偏置", min: 0, max: 1, value: 0.31 });
  a.stops = [{ title: "假设极值", set: { z: 0.8 }, note: "这里最大" }];
  const lab = stageLab(a);
  close(mark(lab).set.z, 0.31);
  assert.doesNotMatch(JSON.stringify(lab.input.stops), /假设极值|这里最大/);
  const edited = reviseStage(
    { ...lab, version: "a", state: { ...lab.defaults, k: 0.61 } },
    { version: "a", title: "变化", controls: [{ key: "z", value: 0.2 }] },
    "改变初始进度",
  );
  assert.ok(!edited.error, edited.summary);
  close(edited.verified.evidence.observations.find((o) => o.event).set.z, 0.61);
  mark(lab).event.value = 5;
  assert.throws(() => scanStage(lab.input), /无法复现/);
});
test("只有实际约束证据可简化补讲，详细证明仍交给推理模式", () => {
  const a = ramp("z^2", "first", 0.16);
  assert.ok(composeStage(a).verified.solvedByConstraint);
  assert.ok(!composeStage(a, null, "请详细证明").verified.solvedByConstraint);
  delete a.events;
  assert.ok(!composeStage(a).verified.solvedByConstraint);
});
test("候选协议与自由建模并存，未获授权的模式和同名外部工具不加入", () => {
  const f = { construct: true, method: "compose_scene", protocol: "chain" };
  const defs = [{ function: { name: "c", parameters: stageTool.inputSchema } }];
  const map = new Map([["c", stageTool]]);
  const p = constructionMenu(f, defs, map)[0].function.parameters;
  assert.ok(p.properties.chain && p.properties.events && p.properties.points);
  assert.deepEqual(p.required, ["title"]);
  assert.equal(constructionMenu({ ...f, construct: false }, defs, map), undefined);
  assert.equal(constructionMenu(f, defs, new Map([["c", { ...stageTool, server: "elsewhere" }]])), undefined);
});
test("分段计时不收录正文、会话信息或未经许可的标签", () => {
  const rec = observeLesson(1);
  for (let i = 0; i < 25; i++)
    rec.observe({
      type: "turn-timing",
      stage: "figure-guide",
      duration: 23.6,
      firstTextMs: 11.2,
      finish: "private",
      text: "private",
    });
  const result = rec.finish(501);
  assert.equal(result.steps.length, 16);
  assert.deepEqual(result.steps[0], { stage: "figure-guide", duration: 24, firstTextMs: 11 });
  assert.doesNotMatch(JSON.stringify(result), /private/);
});

test("代数等价的平坦段不应消耗局部极值搜索预算", () => {
  const scene = ramp("(sin(73*z)^2+cos(73*z)^2)*(1+min(z-0.5,0)^2)", "max");
  close(mark(stageLab(scene)).set.z, 0);
  const low = ramp("1e-12*(z-.75)^2", "min");
  close(mark(stageLab(low)).set.z, 0.75);
});
test("显式坐标中间量只定义一次并保留外部依赖，冲突和真环不能折叠", () => {
  const a = ramp("U_x+0.2");
  a.values = [
    { key: "coef", expr: "U_x*2" },
    { key: "U_x", expr: "z^2" },
  ];
  a.points[0] = { id: "U", x: "U_x", y: 1 };
  close(stageLab(a).initial.signal, 0.2625);
  a.points[0].x = "z+2";
  assert.throws(() => stageLab(a), /坐标定义/);
  a.points[0].x = "U_x";
  a.values[1].expr = "coef+1";
  assert.throws(() => stageLab(a), /循环/);
});
test("不适合空间演示的候选工具只能在拒绝之后退出，编辑与专用学科不受影响", () => {
  const defs = [{ function: { name: "c", parameters: stageTool.inputSchema } }],
    map = new Map([["c", stageTool]]);
  const focus = { method: "compose_scene", protocol: "discrete", construct: true, spatial: true };
  assert.equal(constructionMenu(focus, defs, map), undefined);
  const props = constructionMenu(focus, defs, map, true)[0].function.parameters.properties;
  assert.ok(props.points && props.objects && !props.discrete);
  assert.equal(constructionMenu({ ...focus, method: "revise_scene" }, defs, map, true), undefined);
});

test("自由构图按关键帧回放坐标，固定参照不重复发送", () => {
  const args = ramp("z", "first", 0.75);
  const { evidence } = composeStage(args, null, "移动点并标出第一次达到 0.75 的位置").verified;
  assert.deepEqual(evidence.initial.xy, { U: [0.25, 1], F: [1, 0] });
  const event = evidence.observations.find((s) => s.event);
  close(event.changedXY.U[0], 0.75);
  assert.equal(event.changedXY.U[1], 1);
  assert.ok(!Object.hasOwn(event.changedXY, "F"));
});

test("多圆公切约束按有限线段逐帧实测，不靠点名猜测，不误拒割线", () => {
  const a = ramp("z");
  a.points = [
    { id:"U", x:"z", y:1, drag:"z" }, { id:"F", x:"z+4", y:1 },
    { id:"I", x:"z", y:0 }, { id:"J", x:"z+4", y:0 },
  ];
  const line = { type:"line", from:"U", to:"F", tangentTo:["I","J"] };
  a.objects = [line, {type:"circle",at:"I", r:1}, {type:"circle",at:"J",r:1}];
  const read = () => composeStage(a, null, "观察线段与两个圆的位置关系");
  assert.deepEqual(read().verified.evidence.initial.contacts.map(c=>c.relation),["相切","相切"]);
  a.points[1].y = "1-z";
  assert.match(read().summary,/不相切/);
  a.points[1].y = 1;
  a.points[1].x = "z+3";
  assert.match(read().summary,/不相切/);
  a.points[1].y = 0;
  delete line.tangentTo;
  assert.equal(read().verified.evidence.initial.contacts[0].relation,"进入圆内");
  line.tangentTo = ["nonexistent"];
  assert.ok(read().error);
});
