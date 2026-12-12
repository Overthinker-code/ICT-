import assert from "node:assert/strict";
import test from "node:test";
import {apparentLesson} from "./apparent-lesson.mjs";

test("筷子弯折示例单独解释方向和局部虚像，四段文字对应四次画布联动",()=>{
  const lesson=apparentLesson("一半浸在水里的筷子看起来弯了，能画光路给我看吗？");
  assert.equal(lesson.args.type,"apparent_depth");assert.equal(lesson.args.parameters.stick,1);
  assert.equal(lesson.body.split("\n\n").length,4);
  assert.match(lesson.body,/单凭一条出射光线/);
  assert.match(lesson.body,/夹角趋近于零/);
  assert.match(lesson.body,/接近法线/);
  assert.equal(apparentLesson("为什么水底的硬币看上去比实际浅？").args.parameters.stick,0);
});

test("保留给定水深、分数折射率和空气侧视角，避免正入射与斜视混用",()=>{
  const near=apparentLesson("水深 2 m，折射率为 4/3，垂直向下看时，视深是多少？");
  assert.equal(near.args.parameters.depth,200);assert.equal(near.args.parameters.angle,0);
  assert.equal(near.args.parameters.index,4/3);assert.match(near.body,/1\.5 m/);
  const oblique=apparentLesson("水深为30厘米，折射率为4/3，观察角45°。请计算视深。");
  assert.equal(oblique.args.parameters.angle,45);
  assert.match(oblique.body,/窄光束/);assert.match(oblique.body,/13\.05/);
});

test("反向观察、叠层、单位缺失、条件冲突与无图请求不进入视深演示",()=>{
  for(const q of ["只用文字说说为什么水里的筷子弯了","水中筷子的浮力和折射同时怎么处理？","鱼从水中看岸上的人，求视深",
    "水深10米，视深是多少？","水深50cm，上面再加一层厚玻璃板，求视深","已知视深2m，求实际水深",
    "水深2m，n=1.5，观察角80度，计算视深。","折射率1.5，观察角40°，垂直看时的视深",
    "平面镜和水下的硬币形成的虚像","求水下入射角为 40° 时的视深","水里的筷子看似弯曲，帮我写一篇作文。"])
    assert.equal(apparentLesson(q),null,q);
});
