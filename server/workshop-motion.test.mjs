import assert from "node:assert/strict";
import test from "node:test";
import { frameAt } from "../labs/workshop.mjs";
import { carriageReading, stationText } from "../labs/workshop-motion.mjs";
import { inspectWorkshop, workshopSnapshot } from "./workshop.mjs";

const scene = (actors, steps) => ({
  layout: "workshop",
  title: "转动与平移",
  opening: "看两个部件怎样联动。",
  actors,
  links: [],
  steps: steps.map((move, i) => ({
    label: "观察 " + (i + 1),
    text: "留意高度和位置。",
    focus: actors[0].label,
    move,
  })),
});
const sheave = () =>
  scene(
    [
      { label: "定滑轮", shape: "wheel", at: [50, 12, 18, 18, 0, 0], rope: ["甲", "乙"] },
      { label: "甲", shape: "block", at: [41, 46, 10, 8, 0, 0], slide: "轨道" },
      { label: "乙", shape: "block", at: [59, 27, 8, 10, 0, 0] },
      { label: "轨道", shape: "surface", at: [41, 36, 32, 1, 90, 0] },
    ],
    [[], [["甲", 41, 26, 10, 8, 0, 0]], [["甲", 41, 40, 10, 8, 0, 0]]],
  );
const crank = (offset) =>
  scene(
    [
      { label: "轮", shape: "wheel", at: [20, 30, 16, 16, 0, 0] },
      { label: "槽", shape: "surface", at: [50, 30 + offset, 30, 2, 0, 0] },
      { label: "滑块", shape: "block", at: [58, 30 + offset, 8, 6, 0, 0], slide: "槽" },
      { label: "连杆", shape: "rod", at: [38, 30, 30, 2, 0, 0], bar: ["轮", 1, 0, "滑块", 1] },
    ],
    [[], [["轮", 20, 30, 16, 16, 90, 0]], [["轮", 20, 30, 16, 16, 360, 0]]],
  );

test("两端定长与轮缘无滑移在每个插值位置成立，右端也能驱动", () => {
  for (const driveRight of [false, true]) {
    const raw = sheave();
    if (driveRight) for (const s of raw.steps.slice(1)) s.move = [["乙", 59, 73 - s.move[0][2], 8, 10, 0, 0]];
    const { lab, error } = inspectWorkshop(raw, "演示绳绕定滑轮连接两个物块");
    assert.ok(lab, error);
    const { frames, rope } = lab.input;
    assert.deepEqual(rope, { left: 1, right: 2, wheel: 0 });
    for (let i = 0; i <= 1000; i++) {
      const [wheel, a, b] = frameAt(frames, i / 10).poses;
      const origin = frames[0].poses;
      assert.ok(Math.abs(a[1] + b[1] - origin[1][1] - origin[2][1]) < 1e-8);
      assert.ok(Math.abs(a[1] - origin[1][1] + (wheel[2] * wheel[4] * Math.PI) / 360) < 1e-8);
      assert.ok(Math.abs(a[0] + wheel[2] / 2 - wheel[0]) < 1e-8);
      assert.ok(Math.abs(b[0] - wheel[2] / 2 - wheel[0]) < 1e-8);
    }
    assert.match(workshopSnapshot(lab, { progress: 18 }).notes, /甲升高，乙下降/);
  }
});
test("不可把给定的异步位移、相交的两端或复合滑轮当成理想单轮", () => {
  assert.ok(inspectWorkshop(sheave(), "题设标注 10 cm").error);
  assert.ok(inspectWorkshop(sheave(), "复合滑轮组").error);
  const raw = sheave();
  raw.actors[1].at[2] = 36;
  assert.ok(inspectWorkshop(raw).error);
  const other = sheave();
  other.actors[0].rope = ["甲", "甲"];
  assert.ok(inspectWorkshop(other).error);
});
test("题设包含上下和左右两个约束时必须同时满足，阶段文字与中间帧以复算位置为准", () => {
  const question = "演示偏心轮，滑块在转轴的右下方。";
  const plan = crank(5);
  plan.steps[1].text = "轮缘上的销转到最右侧。";
  const { lab, error } = inspectWorkshop(plan, question);
  assert.ok(lab, error);
  assert.match(lab.steps[1][2], /下方/);
  assert.match(inspectWorkshop(crank(0), question).error, /右下方/);
  assert.match(inspectWorkshop(crank(-5), question).error, /右下方/);
  const { frames, actors } = lab.input,
    slide = frames[0].joints.find((j) => j.kind === "slide");
  for (const progress of [12, 34, 62, 81]) {
    const now = frameAt(frames, progress).poses;
    const expected = stationText(carriageReading(actors, slide, now));
    assert.equal(workshopSnapshot(lab, { progress }).notes, expected);
  }
});
