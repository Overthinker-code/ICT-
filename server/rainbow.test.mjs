import test from "node:test";
import assert from "node:assert/strict";
import { rainbowLesson } from "./rainbow.mjs";
import { rainbow } from "../labs/rainbow.mjs";

test("蓝天和彩虹分别说明瑞利散射与主虹的两次折射和一次反射",()=>{
  const scene=rainbowLesson("下雨后的蓝天和午后的彩虹有什么关联？用可交互的图讲一下。");
  assert.equal(scene.kind,"rainbow");
  assert.match(scene.opening,/空气分子的瑞利散射/);
  assert.match(scene.opening,/折射.*反射一次.*折射/);
  assert.match(scene.opening,/外红内紫/);
  for(const prompt of ["双彩虹为什么出现？","彩虹为什么会有副虹？","请画彩虹的光路图","彩虹的折射率是多少？","太阳高度92°时如何看到彩虹？","翻译彩虹是怎么形成的"])
    assert.equal(rainbowLesson(prompt),null);
});

test("主虹角半径不随太阳改变，水滴消失时不报告虚构的虹顶读数",()=>{
  const scene=rainbowLesson("太阳高度角为 25° 时，虹顶的高度是几度？");
  assert.equal(scene.defaults.altitude,25);
  const canvas={classList:{add(){}},addEventListener(){}};
  const instance=rainbow({scene,stage:{querySelector:()=>canvas},status:{},canvasView:()=>()=>{},control(){},button(){},choice(){}});
  assert.deepEqual(instance.render(scene.defaults),{anti:-25,red:17,violet:15});
  assert.equal(instance.render({altitude:42,droplets:1}).red,0);
  assert.deepEqual(instance.render(instance.cues.raise()),{anti:-50,red:-8,violet:-10});
  assert.deepEqual(instance.render(instance.cues.clear()),{anti:-16,red:null,violet:null});
});
