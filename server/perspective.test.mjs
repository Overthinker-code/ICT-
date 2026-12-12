import test from "node:test";
import assert from "node:assert/strict";
import { perspectiveLesson } from "./perspective.mjs";
import { perspective } from "../labs/perspective.mjs";

test("one-point road follows the specified interval and keeps near and far scales independent of horizontal shift",()=>{
  const scene=perspectiveLesson("一点透视公路，消失点偏左，每隔 10 米一个路标");
  assert.deepEqual(scene.defaults, {vanish:25, spacing:10, guides:1});
  const canvas={classList:{add(){}},addEventListener(){}};
  const lab={
    scene, stage:{querySelector:()=>canvas}, status:{}, state:{...scene.defaults},
    canvasView:()=>()=>{}, control(){}, choice(){}, button(){},
  };
  const view=perspective(lab);
  const left=view.render(lab.state);
  const right=view.render({...lab.state,...view.cues.compare()});
  assert.equal(left.widthRatio,100/3);
  assert.equal(right.widthRatio,left.widthRatio);
  assert.ok(Math.abs(left.center+right.center-100)<1e-8);
  assert.equal(view.render({vanish:50,spacing:5}).widthRatio,50);
});

test("one-point illustration declines incompatible subjects and unsupported measurements",()=>{
  assert.equal(perspectiveLesson("图解一点透视，消失点左右移动时一条公路会如何变化？").kind,"perspective");
  for (const ask of ["两点透视的消失点","一点透视的房间", "消失点上下移动的公路", "一点透视公路，每隔 80 米立一排路标", "一点透视的公路宽 9 米", "直线与平面有几个交点？"])
    assert.equal(perspectiveLesson(ask),null);
});
