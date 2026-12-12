import test from "node:test";
import assert from "node:assert/strict";
import { prismLesson } from "./prism-lesson.mjs";

test("棱镜原理、指定观察波长和完整单色题保持给定条件",()=>{
  const q=prismLesson("为什么三棱镜能把白光分成好多颜色？搭个实验给我看。");
  assert.equal(q.args.parameters.white,1);assert.equal(q.body.split("\n\n").length,4);
  const given=prismLesson("在三棱镜中观察600nm的单色光，顶角60°，入射角40°，折射率1.5，求偏向角。");
  assert.deepEqual(given.args.parameters,{angle:40,apex:60,index:1.5,dispersion:0,wavelength:600,white:0});
  const example=prismLesson("三棱镜的白光色散，入射角20度，帮我搭一个实验");
  assert.equal(example.args.parameters.angle,20);
  assert.match(example.body,/第二面发生全反射/);
});
test("有歧义或欠定的数值题、纯文字及多装置问题不进入单棱镜模型",()=>{
  for(const q of ["只用文字介绍棱镜色散","水里的三棱镜对光的折射有什么不同？","画一对双棱镜的干涉光谱",
    "三棱镜顶角60度，入射角10度，求出射角。","三棱镜对800nm单色光的折射。",
    "两块三棱镜把白光还原是怎么做的？","三棱镜加偏振片显示白光色散","问下平面镜和棱镜对白光的作用",
    "直角棱镜全反射的光路","三棱镜对400nm红光的折射","水滴里的彩虹和三棱镜色散一样吗？"])
    assert.equal(prismLesson(q),null,q);
});
