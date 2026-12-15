import assert from "node:assert/strict";
import test from "node:test";
import { auditWorkshop } from "./scene-audit.mjs";
import { inspectWorkshop } from "./workshop.mjs";
import { gapOf, overlapOf, silhouette } from "../labs/scene-audit.mjs";
import { frameAt, labelPlacement } from "../labs/workshop.mjs";

const question = "演示推块始终贴着支承面滑动。";
function example({ angle = 0, shape = "block", offset = 1.25 } = {}) {
  const u = Math.cos((angle * Math.PI) / 180),
    v = Math.sin((angle * Math.PI) / 180);
  const at = (s) => [
    50 + u * s + v * (5 + offset),
    30 + v * s - u * (5 + offset),
    8,
    8,
    shape === "ball" ? 0 : angle,
    0,
  ];
  return {
    layout: "workshop",
    title: "推料装置",
    opening: "推块沿着固定支承面移动。",
    actors: [
      { label: "支承面", shape: "surface", at: [50, 30, 48, 2, angle, 0] },
      { label: "推块", shape, at: at(-15) },
    ],
    steps: [
      { label: "起点", text: "观察推块位置。", focus: "推块", move: [] },
      { label: "推送", text: "推块沿着支承面移动。", focus: "推块", move: [["推块", ...at(15)]] },
    ],
    links: [],
  };
}

test("具名持续接触可修复小幅悬空或嵌入，保持沿面位移，逐帧独立复核", () => {
  for (const angle of [-30, 0, 25, 90, 140]) {
    for (const shape of ["block", "ball"])
      for (const offset of [1.25, -1.25]) {
        const raw = example({ angle, shape, offset }),
          original = structuredClone(raw);
        const { lab, error } = inspectWorkshop(raw, question);
        assert.ok(lab, error);
        assert.deepEqual(raw, original);
        const { actors, frames, audit } = lab.input;
        assert.equal(audit.adjustments.filter((c) => c.field === "contact").length, 2);
        assert.ok(auditWorkshop(lab.input, { question }).ok);
        for (let t = 0; t <= 100; t++) {
          const { poses } = frameAt(frames, t);
          const [a, b] = actors.map((actor, i) => silhouette(actor, poses[i]));
          assert.ok(gapOf(a, b) < 0.04);
          assert.ok(overlapOf(a, b) < 1e-6);
          const theta = (angle * Math.PI) / 180;
          const along = (poses[1][0] - 50) * Math.cos(theta) + (poses[1][1] - 30) * Math.sin(theta);
          assert.ok(Math.abs(along - (-15 + 0.3 * t)) < 0.002);
        }
      }
  }
});
test("正确装配不动，定量、原图、碰撞、幅度过大、未知和校正后新增干涉不放行", () => {
  assert.ok(!inspectWorkshop(example({ offset: 0 }), question).lab.input.audit.adjustments);
  for (const suffix of ["支承面长20cm。", "按给定尺寸。", "按原图。", "碰撞。", "倾角为三十度。"])
    assert.ok(inspectWorkshop(example(), question + suffix).error);
  assert.ok(inspectWorkshop(example({ offset: 4 }), question).error);
  const extra = example();
  extra.actors.push({ label: "止动片", shape: "wall", at: [51, 28.6, 1, 0.5, 0, 0] });
  assert.ok(inspectWorkshop(extra, question).error);
  const doubtful = example();
  doubtful.actors[1].at[4] = 15;
  assert.ok(inspectWorkshop(doubtful, question).error);
});

test("铰接杆在相邻采样间扫过止动销，沿视线分层时不认作碰撞", () => {
  const angle = (2.5 * Math.PI) / 180;
  const actors = [
    { label: "底座", shape: "box" },
    { label: "摆杆", shape: "rod" },
    { label: "止动销", shape: "block" },
  ];
  const frames = [0, 60].map((a) => ({
    poses: [
      [30, 20, 4, 4, 0, 0],
      [45, 20, 30, 0.35, a, 0],
      [30 + 29 * Math.cos(angle), 20 + 29 * Math.sin(angle), 0.35, 0.35, 0, 0],
    ],
  }));
  frames[0].joints = [{ base: 0, part: 1, on: [0, 0], at: [-1, 0] }];
  const input = { actors, frames, links: [] };
  const report = auditWorkshop(input, { question: "摆杆不得穿透止动销。" });
  assert.equal(report.ok, false);
  const hit = report.issues.find((x) => x.code === "penetration");
  assert.ok(Math.abs(hit.progress - (100 * 2.5) / 60) < 0.03);
  assert.ok(auditWorkshop(input, { question: "摆杆和背景中的止动销只是投影重叠。" }).ok);
});

test("同一场景的其他机构、力箭头都不影响薄壁的穿透判定", () => {
  const actors = ["料块", "挡墙", "支点", "摇杆"].map((label, i) => ({
    label,
    shape: ["block", "wall", "box", "rod"][i],
  }));
  const frames = [1, 99].map((x) => ({
    poses: [
      [x, 30, 0.06, 0.1, 0, 0],
      [50.2, 30, 0.04, 12, 0, 0],
      [14, 15, 2, 2, 0, 0],
      [20, 15, 12, 1, 0, 0],
    ],
  }));
  frames[0].joints = [{ base: 2, part: 3, on: [0, 0], at: [-1, 0] }];
  const data = { actors, frames, links: [{ from: 1, to: 2, kind: "force" }] };
  assert.ok(
    auditWorkshop(data, { question: "料块不得穿透挡墙。" }).issues.some((i) => i.code === "penetration"),
  );
});
test("八个方向被占满时标注另找空位，完全放不下时使用外部图例", () => {
  const items = [[50, 30, 6, 6, 0, 0]];
  for (const x of [32, 50, 68])
    for (const y of [21, 30, 39]) if (x !== 50 || y !== 30) items.push([x, y, 8, 8, 0, 0]);
  const { pos, py } = labelPlacement(items, 0, 24, 6, "block");
  const label = silhouette({ shape: "block" }, [pos, py, 24, 6, 0, 0]);
  for (const item of items) assert.ok(gapOf(label, silhouette({ shape: "block" }, item)) > 0.7);
  assert.equal(labelPlacement([[50, 30, 100, 60, 0, 0]], 0, 40, 6, "block"), null);
});

test("自由提问可以由每一步共同指明贴面关系，单次接触不据此改写全程", () => {
  const raw = example();
  raw.steps.forEach((step) => {
    step.text = "推块与支承面始终紧贴。";
  });
  const q = "演示一下推料装置。";
  assert.ok(inspectWorkshop(raw, q).lab.input.audit.adjustments.length);
  raw.steps[0].text = "观察初始位置。";
  assert.ok(inspectWorkshop(raw, q).error);
});

test("同轨滑架属于同一机构，仍需检查两架之间的相撞；导轨以实际绘制宽度验边界", () => {
  const actors = [
    { label: "导向杆", shape: "surface" },
    { label: "甲架", shape: "block" },
    { label: "乙架", shape: "block" },
  ];
  const frames = [20, 80].map((x) => ({
    poses: [
      [50, 30, 72, 2, 0, 0],
      [x, 30, 8, 10, 0, 0],
      [100 - x, 30, 8, 10, 0, 0],
    ],
  }));
  frames[0].joints = [1, 2].map((part) => ({ kind: "slide", base: 0, part, on: [0, 0], at: [0, 0] }));
  const input = { actors, frames, links: [] };
  const question = "甲架与乙架不得穿透。";
  const report = auditWorkshop(input, { question });
  assert.ok(report.issues.some((issue) => issue.code === "penetration" && issue.actors.join(",") === "2,3"));
  for (const f of frames) for (const p of f.poses) p[1] = 5.25;
  const edge = auditWorkshop(input, { question });
  assert.deepEqual(
    edge.issues.filter((i) => i.code === "out-of-frame").map((i) => i.actors),
    [[1]],
  );
});

test("密集夹具引线可绕开相邻物件，折线逐点检查", () => {
  const poses = [[50, 27, 4, 4, 0, 0]];
  for (const x of [36, 50, 64])
    for (const y of [19, 29, 39]) if (x !== 50 || y !== 29) poses.push([x, y, 9, 8, 0, 0]);
  const { pos, py, bend, start } = labelPlacement(poses, 0, 16, 5.2, "block");
  assert.ok(bend);
  for (const [x, y] of [start, [pos, py]])
    for (let k = 0; k <= 100; k++) {
      const u = x + ((bend[0] - x) * k) / 100,
        v = y + ((bend[1] - y) * k) / 100;
      for (const [a, b, w, h] of poses.slice(1))
        assert.ok(Math.abs(u - a) > w / 2 + 0.25 || Math.abs(v - b) > h / 2 + 0.25);
    }
});
