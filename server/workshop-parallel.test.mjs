import test from "node:test";
import assert from "node:assert/strict";
import { anchor } from "../labs/joints.mjs";
import { frameAt } from "../labs/workshop.mjs";
import { attach } from "./workshop-joints.mjs";
import { inspectWorkshop } from "./workshop.mjs";
import { prepareParallel, verifyParallel } from "./workshop-parallel.mjs";

const request = "把木板两侧用两根平行绳子吊在固定横梁上，演示秋千慢慢摆起来。";
const fourBar = "演示平行四边形四杆机构怎样带动平台平移。";
const norm = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) <= e, a + " / " + b);
function swing() {
  const actors = [
    { label: "横梁", shape: "wall", at: [50, 8, 60, 3, 0, 0] },
    { label: "左绳", shape: "rod", at: [35, 20, 1.5, 24, 0, 0], pin: ["横梁", -0.5, 0, 0, -1] },
    { label: "右绳", shape: "rod", at: [65, 20, 1.5, 24, 0, 0], pin: ["横梁", 0.5, 0, 0, -1] },
    { label: "木板", shape: "block", at: [50, 32, 20, 3, 0, 0], pin: ["左绳", 0, 0, 0, 0.5] },
  ];
  const frames = [0, 15, 0, -15].map((a, i) => ({
    label: "阶段" + i,
    text: "观察板与绳子的连接。",
    focus: 3,
    poses: actors.map((v, j) => v.at.map((x, k) => (j && k === 4 ? a : x))),
  }));
  const links = [
    { kind: "rod", from: 2, to: 4 },
    { kind: "rod", from: 3, to: 4 },
  ];
  return { actors, frames, links };
}
const prepare = (s, q = request) => prepareParallel(s.actors, s.frames, s.links, q);
function compare(s, plan, count = 400) {
  assert.ok(plan.closure, plan.error);
  const attachment = attach(s.actors, s.frames);
  assert.ok(!attachment.error, attachment.error);
  assert.equal(verifyParallel(s.frames, plan.closure), null);
  const { arms, seat, points } = plan.closure;
  let maxGap = 0;
  for (let n = 0; n <= count; n++) {
    const poses = frameAt(s.frames, (100 * n) / count).poses;
    for (const [i, arm] of arms.entries()) {
      maxGap = Math.max(
        maxGap,
        norm(anchor(poses[arm.base], ...arm.on), anchor(poses[arm.id], ...arm.top)),
        norm(anchor(poses[arm.id], ...arm.end), anchor(poses[seat], ...points[i])),
      );
    }
    const [a, b] = arms.map((m) => anchor(poses[m.id], ...m.end));
    near(
      norm(a, b),
      norm(anchor(poses[arms[0].base], ...arms[0].on), anchor(poses[arms[1].base], ...arms[1].on)),
    );
  }
  assert.ok(maxGap < 1e-8);
}
test("实测秋千的两上端不动，绳子下端同时接住木板，两绳和木板全程定长", () => {
  const bad = swing(),
    original = structuredClone(bad);
  attach(bad.actors, bad.frames);
  const old = frameAt(bad.frames, 100 / 3).poses;
  assert.ok(norm(anchor(old[2], 0, 1), anchor(old[3], 1, 0)) > 14);
  const plan = prepare(original);
  assert.deepEqual(plan.links, []);
  assert.ok(plan.changes?.length);
  compare(original, plan, 800);
  // Independent world-coordinate solution for 15° clockwise from vertical.
  const p = frameAt(original.frames, 100 / 3).poses,
    angle = (15 * Math.PI) / 180;
  near(p[3][0], 50 - 24 * Math.sin(angle));
  near(p[3][1] - p[3][3] / 2, 8 + 24 * Math.cos(angle));
  assert.deepEqual(plan.closure.points, [
    [-1, -1],
    [1, -1],
  ]);
  near(p[3][2], 30);
  near(p[3][4], 0);
});
test("分开的固定支座、斜向平台和一个主动吊杆的情形也能闭合", () => {
  const s = swing();
  s.actors[0].label = "左支座";
  s.actors[0].at = [25, 18, 8, 4, 0, 0];
  s.actors.push({ label: "右支座", shape: "block", at: [51, 25, 8, 4, 0, 0] });
  s.actors[1].pin = ["左支座", 0.5, 0, 0, -1];
  s.actors[2].pin = ["右支座", -0.5, 0, 0, -1];
  for (const f of s.frames) {
    f.poses[0] = s.actors[0].at;
    f.poses.push(s.actors[4].at);
    f.poses[2][4] = 0;
  }
  const plan = prepare(s, fourBar);
  compare(s, plan);
  const p = frameAt(s.frames, 100 / 3).poses;
  near(p[2][4], p[1][4]);
  near(p[3][4], (Math.atan2(7, 22) * 180) / Math.PI);
});
test("横向绘制的杆、反向的局部端点以及整圈都保留各自的连续角度", () => {
  const s = swing();
  // Same physical downward arm: the other model chose local -x as its tip.
  s.actors[2].at = [65, 20, 24, 1.5, -90, 0];
  s.actors[2].pin = ["横梁", 0.5, 0, 1, 0];
  const headings = [0, 180, 360, 720];
  s.frames.forEach((f, i) => {
    f.poses[1][4] = headings[i];
    f.poses[2] = [65, 20, 24, 1.5, headings[i] - 90, 0];
  });
  const ropes = prepare(structuredClone(s), "用2根平行绳子挂住板，演示摆动。");
  assert.match(ropes.error, /张力/);
  const plan = prepare(s, "用2根平行连杆托住刚性板，演示转动。");
  compare(s, plan, 1000);
  near(s.frames.at(-1).poses[1][4], 720);
  near(s.frames.at(-1).poses[2][4], 630);
});
test("宽于支点间距的横板保持原宽，其两处悬点对称内缩", () => {
  const s = swing();
  for (const f of s.frames) f.poses[3][2] = 42;
  s.actors[3].at[2] = 42;
  const plan = prepare(s);
  compare(s, plan);
  near(s.frames[0].poses[3][2], 42);
  near(plan.closure.points[0][0], -30 / 42);
  near(plan.closure.points[1][0], 30 / 42);
});
test("原本正确的装配原样验证，定量或图片题的错误几何拒绝重排", () => {
  const base = swing(),
    prepared = prepare(base);
  compare(base, prepared);
  for (const query of [request + "，摆角已知为15度。", request + "，按照片。", request + "，两绳长30厘米。"]) {
    const bad = swing(),
      copy = structuredClone(bad);
    assert.match(prepare(bad, query).error, /重新构图/);
    assert.deepEqual(bad, copy);
    const good = structuredClone(base),
      before = structuredClone(good);
    const inspected = prepare(good, query);
    assert.ok(inspected.closure, inspected.error);
    assert.equal(inspected.changes, undefined);
    assert.deepEqual(good, before);
  }
});
test("原题没有明确平行条件、给出非平行或询问是否平行，保持原机构", () => {
  for (const q of [
    "单摆怎么运动？",
    "演示两根不平行的吊绳如何摆动。",
    "对照两根绳能否始终平行，两端没有规定。",
    "演示交叉四杆，观察原先平行的连杆如何交错。",
    "求平行四边形的面积。",
    "一对平行导轨如何稳定滑块？",
    "两根平行绳子各挂一个重物，分别观察它们。",
  ]) {
    const s = swing(),
      before = structuredClone(s);
    assert.deepEqual(prepare(s, q), { links: s.links }, q);
    assert.deepEqual(s, before);
  }
});
test("矛盾、变长、不明接点、不同行程及底板跨度失真均不改写输入", () => {
  for (const alter of [
    (s) => {
      delete s.actors[2].pin;
    },
    (s) => {
      s.actors[2].pin[3] = 0.8;
      s.actors[2].pin[4] = 0;
    },
    (s) => {
      s.frames[1].poses[2][4] = -15;
    },
    (s) => {
      s.frames[1].poses[1][2] = 5;
    },
    (s) => {
      for (const f of s.frames) f.poses[2][3] = 31;
    },
    (s) => {
      for (const f of s.frames) f.poses[3][2] = 8;
    },
    (s) => {
      s.frames[1].poses[0][0] += 2;
    },
    (s) => {
      s.actors[2].pin[1] = -0.5;
    },
    (s) => {
      s.links[0].via = [[55, 38]];
    },
    (s) => {
      s.actors.push({ ...s.actors[3], label: "另一块板" });
      for (const f of s.frames) f.poses.push([...f.poses[3]]);
    },
  ]) {
    const s = swing();
    alter(s);
    const before = structuredClone(s);
    assert.ok(prepare(s).error, String(alter));
    assert.deepEqual(s, before);
  }
  assert.ok(prepare(swing(), request + "，两根绳子一长一短。").error);
});
test("两个端点的三角函数相同但一根绕多一圈，整段验证仍能发现断开", () => {
  const s = swing(),
    plan = prepare(s);
  compare(s, plan);
  s.frames[1].poses[2][4] += 360;
  assert.match(verifyParallel(s.frames, plan.closure).error, /两侧/);
});

test("日常出图入口完成装配、取景和按原条件拒绝，并留下校准记录", () => {
  const s = swing();
  const raw = {
    layout: "workshop",
    title: "双绳秋千",
    opening: "观察两端悬点。",
    actors: s.actors,
    links: s.links,
    steps: s.frames.map((f, i) => ({
      label: f.label,
      text: f.text,
      focus: 4,
      move: i ? f.poses.slice(1).map((p, j) => [j + 2, ...p]) : [],
    })),
  };
  const built = inspectWorkshop(raw, request);
  assert.ok(built.lab, built.error);
  assert.equal(built.report.ok, true);
  const input = built.lab.input;
  assert.ok(input.audit.adjustments.some((a) => a.field === "parallel"));
  assert.deepEqual(input.links, []);
  for (let i = 0; i <= 250; i++) {
    const p = frameAt(input.frames, i / 2.5).poses;
    for (const j of [0, 1]) {
      near(norm(anchor(p[j + 1], 0, 1), anchor(p[3], j ? 1 : -1, -1)), 0);
      near(norm(anchor(p[j + 1], 0, -1), anchor(p[0], j ? 0.5 : -0.5, 0)), 0);
    }
  }
  assert.ok(inspectWorkshop(raw, request + " 原图指定摆角为15度。").error);
});
