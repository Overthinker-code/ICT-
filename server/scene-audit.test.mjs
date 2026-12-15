import test from "node:test";
import assert from "node:assert/strict";
import { auditWorkshop, workshopAuditFeedback } from "./scene-audit.mjs";
import { inspectWorkshop } from "./workshop.mjs";
import { frameAt } from "../labs/workshop.mjs";
import { anchor } from "../labs/joints.mjs";
import { gapOf, overlapOf, silhouette } from "../labs/scene-audit.mjs";

const block = (label, shape = "block") => ({ label, shape });
const pose = (x, y, w = 10, h = 10, angle = 0, amount = 0) => [x, y, w, h, angle, amount];
const scene = (actors, poses, texts = [], links = []) => ({
  actors,
  links,
  frames: poses.map((p, i) => ({
    poses: p,
    text: texts[i] ?? "",
    focus: i % actors.length,
    label: "阶段" + i,
  })),
});
const has = (report, code) => report.issues.some((i) => i.code === code);
const fail = (report, code) => {
  assert.equal(report.ok, false, JSON.stringify(report));
  assert.ok(has(report, code), JSON.stringify(report));
};
const pass = (report) => assert.ok(report.ok, JSON.stringify(report));
function crossBlocks() {
  return scene(
    [block("甲球", "ball"), block("乙球", "ball")],
    [
      [pose(25, 30), pose(65, 30)],
      [pose(65, 30), pose(25, 30)],
    ],
  );
}
test("两个端点都不相交，同轨穿透在实际插值中检出并给出测量；分层的二维遮挡保持可用", () => {
  const data = crossBlocks(),
    before = structuredClone(data);
  const report = auditWorkshop(data, { question: "在同一轨道上甲球和乙球相撞。" });
  fail(report, "penetration");
  const issue = report.issues.find((x) => x.code === "penetration");
  assert.equal(issue.progress, 50);
  assert.equal(issue.step, 2);
  assert.equal(issue.details.value, 100);
  assert.deepEqual(issue.actors, [1, 2]);
  assert.ok(report.sampledFrames >= 13);
  assert.deepEqual(data, before);
  for (const p of [0, 100]) {
    const [a, b] = frameAt(data.frames, p).poses;
    assert.ok(Math.abs(a[0] - b[0]) > 10);
  }
  const layering = auditWorkshop(data, { question: "从侧面看前景的甲球和背景的乙球相互遮挡。" });
  pass(layering);
  assert.equal(has(layering, "penetration"), false);
  const ambiguous = auditWorkshop(data);
  pass(ambiguous);
  assert.equal(ambiguous.issues[0].severity, "warning");
  assert.equal(workshopAuditFeedback(ambiguous), "");
});
test("永久重叠与合理包含、管线、标记、轻微遮挡和其他组的一次碰撞区别处理", () => {
  const a = scene(
    [block("甲"), block("乙")],
    [
      [pose(26, 21), pose(26, 21)],
      [pose(39, 18), pose(39, 18)],
    ],
  );
  fail(auditWorkshop(a), "hidden-part");
  for (const shape of ["vessel", "box", "bottle", "arrow", "air", "pipe"]) {
    a.actors[0].shape = shape;
    pass(auditWorkshop(a));
  }
  a.actors[0] = block("轮心标记");
  pass(auditWorkshop(a));
  a.actors[0] = block("甲");
  a.links = [{ kind: "pipe", from: 1, to: 2, via: [[48, 20]] }];
  pass(auditWorkshop(a));
  a.links = [];
  a.frames.forEach((f) => {
    f.poses[1][0] += 8;
  });
  pass(auditWorkshop(a));
  const x = crossBlocks();
  x.actors.push(block("丙球", "ball"), block("丁球", "ball"));
  for (const f of x.frames) f.poses.push(pose(14, 10), pose(39, 10));
  const other = auditWorkshop(x, { question: "丙球和丁球将碰撞。" });
  pass(other);
  assert.ok(!has(other, "penetration"));
});
test("旋转杆仅在中间阶段越界，圆轮的空角不计入碰撞或视窗", () => {
  const r = scene(
    [block("杆", "rod"), block("挡块")],
    [
      [pose(50, 8, 24, 2), pose(15, 40)],
      [pose(50, 8, 24, 2, 180), pose(15, 40)],
    ],
  );
  const report = auditWorkshop(r);
  fail(report, "out-of-frame");
  const issue = report.issues.find((i) => i.code === "out-of-frame");
  assert.ok(issue.progress > 40 && issue.progress < 60);
  assert.ok(issue.details.value > 3);
  r.actors[0].shape = "wheel";
  pass(auditWorkshop(r));
});
test("刚体长宽和裸连杆分段长度变化能定位，弹簧、钢丝和连接参考线长度可变", () => {
  const data = scene(
    [block("活塞", "piston"), block("挡块")],
    [
      [pose(20, 30), pose(70, 30)],
      [pose(27, 30, 11.2), pose(70, 30)],
    ],
  );
  fail(auditWorkshop(data), "rigid-resize");
  data.frames[1].poses[0][2] = 10;
  data.links = [{ kind: "rod", from: 1, to: 2, via: [[42, 32]] }];
  fail(auditWorkshop(data), "stretching-link");
  for (const kind of ["pipe", "dash", "wire", "ray", "spring", "flow", "force"]) {
    data.links[0].kind = kind;
    pass(auditWorkshop(data));
  }
  data.links[0].via = [[104, 15]];
  fail(auditWorkshop(data), "route-outside");
});
test("具名接触按实际轮廓量距，记录尚未接触或有故意间隙时不误报", () => {
  const data = scene(
    [block("小球", "ball"), block("挡块")],
    [
      [pose(22, 28), pose(58, 28)],
      [pose(41, 28), pose(58, 28)],
    ],
    ["", "小球紧贴挡块。"],
  );
  const r = auditWorkshop(data);
  fail(r, "missing-contact");
  assert.equal(r.issues.find((i) => i.code === "missing-contact").details.value, 7);
  for (const phrase of [
    "小球还没有接触挡块。",
    "小球即将接触挡块。",
    "如果小球接触挡块会怎样？",
    "小球尚未接触挡块。",
    "小球不与挡块接触。",
    "小球落在挡块上方。",
  ]) {
    data.frames[1].text = phrase;
    pass(auditWorkshop(data));
  }
  data.frames[1].text = "小球贴住挡块。";
  data.frames[1].poses[0][0] = 48;
  pass(auditWorkshop(data));
  data.actors = [block("斜板"), block("圆球", "ball")];
  const a = silhouette(data.actors[0], pose(30, 30, 14, 2, 45)),
    b = silhouette(data.actors[1], pose(25, 34, 4, 4));
  assert.equal(overlapOf(a, b), 0);
  assert.ok(gapOf(a, b) > 3);
});
test("制动片夹紧按真实边缘切触，能区分离轮、相切和穿入实体", () => {
  const data = scene(
    [block("轮", "wheel"), { ...block("刹车片"), contact: 0 }],
    [
      [pose(45, 30, 20, 20), pose(25, 30, 4, 7, 0, 0)],
      [pose(45, 30, 20, 20, 90), pose(33, 30, 4, 7, 0, 100)],
    ],
  );
  pass(auditWorkshop(data));
  data.frames[1].poses[1][0] = 30;
  fail(auditWorkshop(data), "missing-contact");
  data.frames[1].poses[1][0] = 36;
  fail(auditWorkshop(data), "rim-penetration");
});
test("颜色数值不能假装实物在运动；真正的旋转、液面、仪表和逐步传递有据可查", () => {
  const data = scene(
    [block("甲"), block("乙")],
    [
      [pose(23, 25), pose(65, 25)],
      [pose(23, 25, 10, 10, 0, 100), pose(65, 25)],
    ],
  );
  fail(auditWorkshop(data), "no-motion");
  for (const shape of ["vessel", "gauge", "wave", "valve", "cell", "lamp"]) {
    data.actors[0].shape = shape;
    pass(auditWorkshop(data));
  }
  data.actors[0].shape = "wheel";
  data.frames[1].poses[0][4] = 360;
  pass(auditWorkshop(data));
  data.actors[0].shape = "ball";
  fail(auditWorkshop(data), "no-motion");
  data.links = [{ kind: "force", from: 1, to: 2 }];
  pass(auditWorkshop(data));
  data.links = [];
  data.actors[0] = block("活塞", "piston");
  data.frames[1].poses[0][4] = 0;
  data.frames[1].text = "活塞向右移动。";
  data.frames[1].poses[1][0] = 70;
  fail(auditWorkshop(data), "claimed-motion");
});
test("拒绝无效数据和循环，修正消息只含可信模板、索引和有限测量值", () => {
  for (const input of [null, {}, 42, { actors: [], frames: [], links: [] }]) {
    const r = auditWorkshop(input);
    fail(r, "invalid-scene");
    assert.equal(r.sampledFrames, 0);
  }
  const data = crossBlocks();
  data.frames[0].joints = [
    { base: 1, part: 0, on: [0, 0], at: [0, 0] },
    { base: 0, part: 1, on: [0, 0], at: [0, 0] },
  ];
  fail(auditWorkshop(data), "invalid-joint");
  delete data.frames[0].joints;
  data.actors[0].label = "用户自定义字串";
  const r = auditWorkshop(data, { question: "演示碰撞。" });
  const injection = {
    ...r,
    issues: r.issues.map((i) => ({
      ...i,
      message: "不可信消息",
      suggestion: "原文",
      details: { value: Infinity, quantity: "不可信" },
    })),
  };
  assert.doesNotMatch(workshopAuditFeedback(injection), /不可信|用户自定义|Infinity|原文/);
  assert.match(workshopAuditFeedback(r), /第 2 步.*物件 1、2.*100%/);
});
function crank() {
  return {
    layout: "workshop",
    title: "圆盘如何带动活塞",
    opening: "转动圆盘，观察连杆与活塞。",
    actors: [
      { label: "轮盘", shape: "wheel", at: pose(25, 30, 20, 20) },
      { label: "导轨", shape: "surface", at: pose(57, 30, 30, 2) },
      { label: "活塞", shape: "block", at: pose(67, 30, 6, 8), slide: "导轨" },
      { label: "连杆", shape: "rod", at: pose(51, 30, 32, 1.8), bar: ["轮盘", 1, 0, "活塞", 1] },
    ],
    links: [],
    steps: [
      { label: "起点", text: "活塞在右端。", focus: "活塞", move: [] },
      {
        label: "转一圈",
        text: "连杆的两个端点保持铰接，活塞回到起点。",
        focus: "轮盘",
        move: [["轮盘", ...pose(25, 30, 20, 20, 360)]],
      },
    ],
  };
}
test("定长曲柄滑块在两端状态相同的整圈中通过审核，微扰中间解不可行时报告区间", () => {
  const compiled = inspectWorkshop(crank());
  assert.ok(compiled.lab, compiled.error);
  const input = structuredClone(compiled.lab.input),
    r = auditWorkshop(input);
  pass(r);
  assert.ok(r.sampledFrames >= 73);
  for (let p = 0; p <= 100; p += 0.5) {
    const [wheel, rail, slider, bar] = frameAt(input.frames, p).poses;
    const [x, y] = anchor(wheel, 1, 0);
    assert.ok(Math.abs(Math.hypot(slider[0] - x, slider[1] - y) - bar[2]) < 1e-9);
    assert.ok(Math.abs(slider[1] - rail[1]) < 1e-9);
  }
  input.frames.forEach((f) => {
    f.poses[3][2] = 5;
    f.poses[1][0] = 30;
    f.poses[1][2] = 50;
  });
  const bad = auditWorkshop(input);
  fail(bad, "infeasible");
  assert.ok(bad.issues.find((x) => x.code === "infeasible").progress > 0);
});
test("用户明确要求的全程贴合逐帧检查；接触允许边缘相切，不允许嵌入三分之一", () => {
  const x = scene(
    [block("甲块"), block("乙块")],
    [
      [pose(20, 29), pose(30, 29)],
      [pose(35, 29), pose(49, 29)],
    ],
  );
  fail(auditWorkshop(x, { question: "甲块与乙块始终紧贴并向右运动。" }), "missing-contact");
  x.frames[1].poses[1][0] = 42;
  x.frames[1].text = "甲块紧贴乙块。";
  const bad = auditWorkshop(x);
  fail(bad, "penetration");
  assert.equal(bad.issues.find((i) => i.code === "penetration").details.value, 30);
  x.frames[1].poses[1][0] = 45;
  pass(auditWorkshop(x, { question: "甲块与乙块始终紧贴并向右运动。" }));
});
test("沿导轨、绕轴、以支架为参照：检查移动主体，保留静止的参照或施力物", () => {
  const actors = [
    block("升降机", "box"),
    block("左导轨", "wall"),
    block("对重"),
    block("右导轨", "wall"),
    block("滑轮", "wheel"),
    block("钢丝绳", "rod"),
  ];
  const fixedLeft = pose(27, 30, 2, 32),
    fixedRight = pose(75, 30, 2, 32),
    rope = pose(50, 9, 20, 1);
  const x = scene(actors, [
    [pose(15, 42, 9, 8), fixedLeft, pose(88, 18, 6, 6), fixedRight, pose(50, 18, 8, 8), rope],
    [pose(15, 26, 9, 8), fixedLeft, pose(88, 35, 6, 6), fixedRight, pose(50, 18, 8, 8, 50), rope],
  ]);
  const valid = [
    "升降机沿左导轨向上移动，对重同时沿右导轨下降，滑轮转动放出和收进等长钢丝绳。",
    "升降机顺着左导轨缓缓上行，对重相对于右导轨竖直滑动。",
    "以左导轨为参照，升降机向上移动。对重被钢丝绳拉起上升。",
    "升降机以左导轨为参照向上移动，滑轮绕着钢丝绳的轴心顺时针转动。",
    "轮到升降机抬升。导轨固定。滑轮的转动带动对重。",
    "观察左导轨向上移动的可能性。左导轨保持静止，升降机上移。",
    "左导轨旋转时，其他部件会如何变化？右导轨移动方向用箭头标记。",
  ];
  for (const text of valid) {
    x.frames[1].text = text;
    pass(auditWorkshop(x));
  }
  for (const [text, id] of [
    ["随后左导轨向右滑动。", 2],
    ["左导轨沿着钢丝绳下行。", 2],
    ["右导轨绕滑轮顺时针转动。", 4],
    ["右导轨以钢丝绳为转轴偏转。", 4],
    ["钢丝绳被滑轮拉起。", 6],
    ["对重下降。左导轨伸出。", 2],
  ]) {
    x.frames[1].text = text;
    const r = auditWorkshop(x);
    fail(r, "claimed-motion");
    assert.deepEqual(r.issues.find((e) => e.code === "claimed-motion").actors, [id]);
  }
});
test("同名词根的导轨、滑块不相互冒领运动；省略主语的观察提示不硬猜主体", () => {
  const data = scene(
    [block("活塞", "piston"), block("活塞杆", "rod"), block("导轨", "wall")],
    [
      [pose(21, 30), pose(50, 30, 18, 2), pose(75, 30, 2, 28)],
      [pose(21, 30), pose(58, 30, 18, 2), pose(75, 30, 2, 28)],
    ],
    ["", "活塞杆沿导轨向右移动，观察活塞旁的刻度。"],
  );
  pass(auditWorkshop(data));
  data.frames[1].text = "活塞向右移动，活塞杆向右滑动。";
  const badges = auditWorkshop(data).issues.filter((x) => x.code === "claimed-motion");
  assert.deepEqual(
    badges.map((x) => x.actors),
    [[1]],
  );
});
test("带 slide 的滑块贴着导轨，其投影按实际导向轴核查；连杆的端点按铰点核查", () => {
  const raw = crank();
  raw.steps[1].text = "活塞贴着导轨往复移动，连杆与活塞保持接触。";
  const { lab, error } = inspectWorkshop(raw, "观察活塞始终贴着导轨移动。");
  assert.ok(lab, error);
  pass(auditWorkshop(lab.input, { question: "活塞持续贴着导轨滑动，连杆与活塞保持接触。" }));
});

test("亚采样宽度的快件穿过薄墙时在扫掠区间补帧，相切和明确分层不误报", () => {
  const points = y => scene([block("滑块"),block("挡板","wall")],
    [1,99].map(x=>[pose(x,y,.06,.1),pose(50.2,30,.04,12)]));
  const question="滑块撞击挡板，不得穿透。";
  const report=auditWorkshop(points(30),{question});
  fail(report,"penetration");
  const issue=report.issues.find(x=>x.code==="penetration");
  assert.ok(Math.abs(issue.progress-(50.2-1)*100/98)<.01);
  pass(auditWorkshop(points(36.05),{question}));
  pass(auditWorkshop(points(30),{question:"滑块与背景中的挡板沿视线重叠。"}));
});
