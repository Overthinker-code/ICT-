import { test } from "node:test";
import assert from "node:assert/strict";
import { stomaLesson } from "./stoma.mjs";
import { stomaShape,stomaLayout,stomaReading } from "../labs/stoma.mjs";

test("叶片气孔与保卫细胞的自然提问使用双子叶表面示意，不输出虚构的实测量",()=>{
  for(const q of [
    "叶片的气孔为什么会开合？画出保卫细胞，能观察吸水和失水时孔隙形状变化吗？",
    "画出保卫细胞吸水后向外弯的样子","为什么气孔会张开？","请做一个双子叶植物的气孔结构示意图",
    "叶表皮的气孔是怎么开关的？","守卫细胞失水时形状如何变化？"
  ]){
    const lab=stomaLesson(q);
    assert.equal(lab?.kind,"stoma",q);
    assert.deepEqual(lab.quantities,{});
    assert.match(lab.title,/双子叶/);
    assert.match(lab.opening,/示意|不能用来读出/);
    assert.match(lab.steps[0][2],/肾形.*两端相接/);
    assert.equal(lab.steps.find(step=>step[0]==="absorb")[2].includes("膨压升高"),true);
    assert.equal(lab.steps.find(step=>step[0]==="release")[2].includes("膨压下降"),true);
    assert.equal(stomaLesson("那失水呢？",lab)?.steps[1][0],"release");
  }
  assert.equal(stomaLesson("植物叶片失水后气孔为什么关闭？").defaults.progress,100);
});

test("范围限制：实测和定量、其他孔隙、不同细胞形态和纯文字请求不生成此图",()=>{
  for(const q of [
    "如何测量叶片气孔的开度？","用实测数据演示叶片气孔的开合","气孔的开度是 3 μm，估算气孔面积",
    "叶片气孔的开闭实验步骤是什么？","气孔开合的实验怎么做？","对比玉米的保卫细胞和双子叶植物，画出结构",
    "强光照射后气孔开度随时间变化的曲线","不要画图，解释保卫细胞如何开合","一句话说明气孔开合机制",
    "金属焊缝里的气孔为什么形成？","发动机气门怎么开闭","守卫细胞这个游戏怎么打开",
    "画叶片气孔在高浓度二氧化碳下的变化","气孔开合与离子通道的关系","画一个保卫细胞的显微照片",
    "叶片表皮上有几个气孔","气孔开合的测定","给我写段代码模拟气孔"
  ])assert.equal(stomaLesson(q),null,q);
});

test("孔隙沿中轴闭合，极部不分离，内壁不穿过外壁，开合形状可逆",()=>{
  let previous=-1;
  for(let progress=0;progress<=100;progress++){
    const shape=stomaShape(progress);
    assert.equal(shape.inner(0),shape.half);
    assert.equal(shape.inner(91),0);
    assert.equal(shape.inner(-91),0);
    let area=0;
    for(let y=-90;y<=90;y++){
      assert.equal(shape.inner(y),shape.inner(-y));
      assert.ok(shape.inner(y)>=0&&shape.inner(y)<=shape.half);
      assert.ok(shape.inner(y)+shape.thickness(y)<shape.outer(y));
      assert.ok(shape.thickness(y)>1.7);
      if(progress===0)assert.equal(shape.inner(y),0);
      area+=shape.inner(y)*2;
    }
    assert.ok(area>previous);
    previous=area;
  }
  assert.equal(stomaReading({progress:0}).state,"闭合");
  assert.equal(stomaReading({progress:100}).state,"张开");
  assert.equal(stomaShape(42).inner(20),stomaShape(100-58).inner(20));
});

test("桌面和窄屏能容纳开至最大的两细胞和标注",()=>{
  for(const [w,h] of [[252,370],[310,370],[573,424],[860,435]]){
    const {cx,cy,scale}=stomaLayout(w,h);
    const shape=stomaShape(100);
    assert.ok(cx-shape.waist*scale>44);
    assert.ok(cx+shape.waist*scale<w-44);
    assert.ok(cy-100*scale>38);
    assert.ok(cy+100*scale<h-54);
  }
});
