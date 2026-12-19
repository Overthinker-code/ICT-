import test from "node:test";
import assert from "node:assert/strict";
import { electrostaticLesson } from "./electrostatic-lesson.mjs";
import { electricAt } from "../physics-mcp/studio/electrostatic.mjs";

test("自然提问区分场强和电势，四个讲解动作覆盖中点和等势线",()=>{
  const q="把两个等量异号点电荷放在一起，中点的场强和电势都为零吗？画出电场线和等势线，让我拖动试试。";
  const lesson=electrostaticLesson(q);
  assert.equal(lesson.args.type,"point_charges");
  assert.equal(lesson.body.split("\n\n").length,4);
  assert.match(lesson.body,/电势为零，场强不为零/);
  assert.match(lesson.body,/演示设置/);
  assert.match(electrostaticLesson(q.replace("异号","同号")).body,/场强为零，电势不为零/);
  assert.match(electrostaticLesson("为什么电场线和等势线总是正交的？").body,/垂直于等势线/);
});
test("给定点、单位、距离和电量保留，求值用同一套矢量叠加",()=>{
  const plan=q=>electrostaticLesson(q).args.parameters;
  const values=plan("相距20cm的两个点电荷分别为+2nC和-3nC，求中点电势和场强，画图。");
  assert.equal(values.x1,-.1);assert.equal(values.q2,-3);
  assert.ok(Math.abs(electricAt(values).field-4500)<1e-9);
  const p=plan("坐标单位为米，两个点电荷 q1=+3nC 在 A(-1,0)，q2=-4nC 在 B(1,0)，求 P(0,1) 处场强和电势。");
  assert.equal(p.y,1);assert.ok(Math.abs(electricAt(p).field-22.5)<1e-10);
  assert.equal(plan("相距2米的两个点电荷分别为+1μC和+2nC，求中点电势").q1,1000);
  assert.equal(plan("相距20cm的两个点电荷分别为2和-3nC，求中点电势").q1,2);
});
test("拒绝条件不够、条件冲突、多装置、纯文字与其他题型",()=>{
  for(const q of ["两点电荷求中点场强大小","估算电势，点电荷分别为+2nC和-6nC","两个点电荷相距 20cm，画等势线",
    "两个等量异号点电荷都为正电荷，求电势","等量异号点电荷 +2nC 和 +2nC，间距1m，求中点场强",
    "用纯文字讲解等势线","三枚点电荷的中心电势","平行板与两个点电荷合成的电场强度","讲解一下电场线和磁场线",
    "画出点电荷附近电子的运动轨迹","算算电势差，点电荷形成的电场","求力学平衡，点电荷连接弹簧","给我出一道点电荷场强题"])
      assert.equal(electrostaticLesson(q),null,q);
});

test("电量大小和电性分开解析，保持叠加方向",()=>{
  const plan=q=>electrostaticLesson(q)?.args.parameters;
  for(const [q,sign] of [
    ["一对电荷量相同的负点电荷，中点处的电场抵消吗？",-1],
    ["两枚均带正电的点电荷怎样叠加场强？",1],
    ["两个绝对值完全一样的正电荷，中点电场怎么画？",1],
    ["等量、同为负的点电荷，中点电势怎样？",-1],
    ["两个带电量相等的负点电荷连线的中点的电场线怎么画？",-1]
  ]){
    const m=plan(q);assert.ok(m,q);
    assert.equal(Math.sign(m.q1),sign,q);
    assert.equal(m.q1,m.q2,q);
    assert.equal(electricAt(m).field,0,q);
  }
  for(const q of [
    "有两个点电荷，只知道其中一个是正电荷，能画出中点电场吗？",
    "两个等量点电荷的中点电场为零吗？",
    "等量的正点电荷分别为 +2 nC 和 -2 nC，间距 2m，中点的电场怎样？",
  ])assert.equal(plan(q),undefined,q);
});

