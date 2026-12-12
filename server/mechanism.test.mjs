import test from "node:test";
import assert from "node:assert/strict";
import { constructMechanism, mechanismCandidate } from "./mechanism.mjs";
import { inspectWorkshop, workshopSnapshot } from "./workshop.mjs";
import { frameAt } from "../labs/workshop.mjs";
import { jointResiduals } from "../labs/joints.mjs";
import { conceptLab, diagramCandidate } from "./concept-lab.mjs";

const q = "演示小型机械的飞轮和连杆怎么带动滑块往复。";
const input = {
  layout: "mechanism",
  drive: "驱动轮",
  link: "传动杆",
  follower: "滑座",
  support: "轨道",
  output: "slide",
  title: "一圈中滑座的变化",
  opening: "定位一个转动销，观察连接杆另一端。",
};
test("组件图不填关键帧也能在四个方向连续求解，姿态和演示进度一致", () => {
  for (const axis of ["left", "right", "up", "down"])
    for (const radius of [6, 10])
      for (const offset of [-10, 0, 10]) {
        const spec = constructMechanism({ ...input, axis, radius, offset, reverse: radius === 6 }, q);
        const { lab, error } = inspectWorkshop(spec, q);
        assert.ok(lab, error);
        const { frames } = lab.input;
        const [drive, guide, slider] = frames[0].poses;
        const k = ["left", "right"].includes(axis) ? 1 : 0;
        assert.equal(guide[k], slider[k]);
        assert.ok(Math.abs(guide[k] - drive[k]) < 1e-7 || Math.sign(guide[k] - drive[k]) === Math.sign(offset));
        assert.equal(Math.sign(slider[1 - k] - drive[1 - k]), axis === "left" || axis === "up" ? -1 : 1);
        for (let i = 0; i <= 100; i++) {
          const pose = frameAt(frames, i).poses;
          for (const residual of jointResiduals(pose, frames[0].joints)) assert.ok(residual.error < 1e-7);
        }
        assert.match(workshopSnapshot(lab, { progress: 40 }).notes, /滑座位于/);
      }
});
test("区分固定缸体与随动件、连杆与摆杆，位置显式约束优先", () => {
  const question = q + "滑座在转轴右下方。";
  const plan = constructMechanism({ ...input, attachment: "泵缸", axis: "left" }, question);
  assert.equal(plan.actors.length, 4);
  assert.ok(inspectWorkshop(plan, question).lab);
  const rocker = "脚踩踏板，连杆怎样带着飞轮转？";
  const pose = constructMechanism(
    { ...input, output: "swing", follower: "摇臂", link: "踏板", support: "固定轴" },
    rocker,
  );
  assert.equal(pose.actors.find((a) => a.pin).label, "踏板");
  const { lab, error } = inspectWorkshop(pose, rocker);
  assert.ok(lab, error);
  assert.match(lab.steps[1][2], /下方/);
  assert.match(workshopSnapshot(lab, { progress: 75 }).positions[0], /上方/);
  assert.equal(new Set(lab.steps.map((s) => s[1])).size, 5);
});
test("双端悬挂与单端拉力分别路由，不用任意比例代替给定尺寸", () => {
  const sentence = "演示定滑轮，绳的两端挂着小桶和配重块";
  assert.equal(conceptLab(sentence), null);
  assert.ok(diagramCandidate(sentence));
  const pair = constructMechanism(
    { ...input, output: "suspend", drive: "固定轮", link: "小桶", follower: "配重块" },
    sentence,
  );
  assert.ok(inspectWorkshop(pair, sentence).lab);
  assert.ok(!mechanismCandidate(q + "杆长 35 cm。"));
  assert.ok(!mechanismCandidate(q + "请按图设置。"));
  assert.ok(!mechanismCandidate("请画出一个动滑轮和一只定滑轮组成的滑轮组"));
  assert.equal(constructMechanism({ ...input, radius: 100 }, q), undefined);
  assert.equal(constructMechanism({ ...input, output: "suspend" }, q), undefined);
  assert.equal(constructMechanism(input, "将弹簧的伸长量表示成函数"), undefined);
});

test("平行吊挂独立装配，两处活动点同向移动，不能用于有松绳或标注长度的题", () => {
  const q = "两根平行吊杆同时吊起载台，画出同步摆动的过程。";
  const answer = {
    ...input,
    output: "parallel",
    drive: "左吊杆",
    link: "右吊杆",
    support: "上方横梁",
    follower: "载台",
  };
  const lab = inspectWorkshop(constructMechanism(answer, q), q).lab;
  assert.ok(lab);
  for (const p of [0, 15, 23, 49, 62, 76, 98]) {
    const { poses } = frameAt(lab.input.frames, p);
    assert.equal(poses[1][4], poses[2][4]);
    assert.ok(Math.abs(poses[1][1] - poses[2][1]) < 1e-8);
    assert.equal(poses[3][4], 0);
  }
  assert.equal(constructMechanism(answer, q + "其中一根松弛。"), undefined);
  assert.equal(constructMechanism(answer, q + "杆长 3 m。"), undefined);
});

test("修饰语不改变装配，导轨名称与题设的偏置方向一致", () => {
  const q = "用两根平行的等长吊杆悬挂一个刚性平台。左右摆动让我看看，为什么板子总是水平？";
  assert.ok(mechanismCandidate(q));
  assert.ok(diagramCandidate(q));
  const raw = { ...input, support: "竖直导轨", axis: "down" };
  const model = constructMechanism(raw, "演示曲柄连杆和导轨上滑块的运动，滑块在转轴左上方。");
  assert.equal(model.actors[1].label, "水平导轨");
  assert.ok(model.actors[1].at[0] < model.actors[0].at[0] && model.actors[1].at[1] < model.actors[0].at[1]);
});

test("明确指定旋转带动摇杆时不允许换成滑块或自动附加导轨", () => {
  const q = "旋转偏心轮经过连杆带动摇臂，可以画出摆动吗？";
  assert.equal(constructMechanism(input, q), undefined);
  const rig = constructMechanism(
    { ...input, output: "swing", axis: null, offset: null, support: "支座", follower: "摇臂" },
    q,
  );
  assert.ok(inspectWorkshop(rig, q).lab);
  assert.ok(!rig.actors.some((a) => a.slide));
});

test("物理动力输入端和用于求解的角度变量可以不同", () => {
  const q = "脚踏缝纫机的踏板和连杆怎样带着飞轮转？";
  const raw = { ...input, output: "swing", drive: "踏板", follower: "曲柄", link: "连杆", support: "踏板支点" };
  const result = constructMechanism(raw, q);
  assert.equal(result.actors.find((a) => a.shape === "wheel").label, "飞轮");
  assert.equal(result.actors.find((a) => a.pin).label, "踏板");
  assert.equal(result.actors.find((a) => a.bar).label, "连杆");
  assert.ok(inspectWorkshop(result, q).lab);
});
