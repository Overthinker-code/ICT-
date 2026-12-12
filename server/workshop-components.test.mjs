import assert from "node:assert/strict";
import test from "node:test";
import { frameAt } from "../labs/workshop.mjs";
import { anchor } from "../labs/joints.mjs";
import { transferPhase } from "../labs/workshop-motion.mjs";
import { componentFamily, componentLayout } from "./workshop-components.mjs";
import { inspectWorkshop, workshopSnapshot } from "./workshop.mjs";

function check(question, spec) {
  const family = componentFamily(question);
  assert.ok(family);
  const plan = componentLayout(
    { title: "观察运动", opening: "注意各部件共同运动的方式。", ...spec },
    family,
    question,
  );
  const { lab, error } = inspectWorkshop(plan, question);
  assert.ok(lab, error);
  lab.input.assembly = family;
  return lab;
}
test("活塞下面始终充满液体，等截面容积守恒，回看不同冲程时两阀不同时打开", () => {
  const lab = check("画个手动活塞泵，两只止回阀如何配合？", {
    driver: "活塞",
    source: "进水池",
    destination: "水桶",
    support: "泵腔",
    link: "吸入阀",
    follower: "排出阀",
  });
  let total;
  for (let i = 0; i <= 1000; i++) {
    const [a, inlet, c, p, outlet, b] = frameAt(lab.input.frames, i / 10).poses;
    assert.equal(inlet[5] * outlet[5], 0);
    const surface = c[1] + c[3] * (0.5 - c[5] / 100);
    assert.ok(Math.abs(surface - p[1] - p[3] / 2) < 0.001);
    const volume = [a, b, c].reduce((sum, v) => sum + (v[2] * v[3] * v[5]) / 100, 0);
    total ??= volume;
    assert.ok(Math.abs(volume - total) < 0.01);
  }
  assert.deepEqual([0, 25, 50, 75, 100].map(transferPhase), ["closed", "intake", "closed", "outlet", "closed"]);
  assert.equal(workshopSnapshot(lab, { progress: 40 }).current, "吸入");
  assert.equal(workshopSnapshot(lab, { progress: 50 }).current, "上止点");
  assert.equal(workshopSnapshot(lab, { progress: 58 }).current, "排出");
  assert.match(workshopSnapshot(lab, { progress: 18 }).notes, /吸入阀打开，排出阀关闭/);
  assert.match(workshopSnapshot(lab, { progress: 98 }).notes, /排出阀打开/);
});
test("固定端可在左右两侧，悬挂件不随臂旋转且连接不断", () => {
  for (const dir of ["左端固定", "右端固定"]) {
    const lab = check("吊臂" + dir + "并绕轴摆动，末端吊绳保持竖直，请演示。", {
      driver: "吊臂",
      source: "水源",
      support: "底座",
      link: "吊绳",
      follower: "吊钩",
    });
    for (let i = 0; i <= 300; i++) {
      const [, arm, line, hook] = frameAt(lab.input.frames, i / 3).poses;
      const [x, y] = anchor(arm, 1, 0);
      assert.equal(line[4], 0);
      assert.ok(Math.hypot(x - hook[0], y + line[3] + hook[3] / 2 - hook[1]) < 1e-8);
    }
  }
});
test("有尺寸、气动、弹性、变长绳或穿过活塞的连接不采用简化模型", () => {
  for (const q of [
    "气体通过活塞泵和单向阀",
    "手压水泵，活塞上有止回阀",
    "吊臂转动，末端竖直吊绳伸缩",
    "水泵活塞行程 3 cm",
  ])
    assert.equal(componentFamily(q), undefined);
});

test("提问关注传动时，活塞泵保留旋转机构而不替换成阀门剖面", () => {
  assert.equal(componentFamily("活塞泵的飞轮、连杆如何推动水平导轨上的活塞往返？"), undefined);
  assert.equal(componentFamily("展示活塞泵中两个单向阀的配合。"), "transfer");
});
