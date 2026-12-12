import { test } from "node:test";
import assert from "node:assert/strict";
import { mirrorLesson } from "./mirror.mjs";
import { mirrorGeometry } from "../labs/mirror.mjs";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";

test("平面镜按题设统一长度单位，保留物距和物像间距的区别",()=>{
  const lesson=conceptLab("平面镜前的小熊离镜子 0.7 米，我让它朝镜面移动 20 厘米。画出它和像相隔的距离怎样变化。");
  assert.equal(lesson.kind,"mirror");
  assert.deepEqual(lesson.defaults,{distance:.7,rays:0});
  assert.equal(lesson.input.end,.5);
  assert.match(lesson.opening,/1\.4 m.*1 m.*缩短了 0\.4 m/);
  const guide=conceptLesson(lesson,"trial");
  assert.deepEqual(guide.steps.map(step=>step.actions[0].key),["start","move","rays"]);
  const next=mirrorLesson("再后退 5 厘米",lesson);
  assert.equal(next.input.start,.5);
  assert.equal(next.input.end,.55);
  for(const [q,d0,d1,u] of [
    ["我在平面镜前两米，向前走半米。",2,1.5,"m"],
    ["一个人站在平面镜前3米处，往镜子走1米。",3,2,"m"],
    ["离平面镜5m，物体前移1m，像如何移动？",5,4,"m"],
    ["平面镜前距镜 35 cm，后退 0.25 m。",35,60,"cm"],
    ["物体到平面镜的距离从 500 毫米变为 2 分米。",500,200,"mm"],
    ["平面镜前 1 m，靠近 100 cm。",1,0,"m"],
    ["A point is 2 m in front of a plane mirror. Move 25 cm towards it.",2,1.75,"m"],
  ]) {
    const lab=mirrorLesson(q);
    assert.deepEqual([lab?.input.start,lab?.input.end,lab?.input.unit],[d0,d1,u],q);
  }
});

test("平面镜单物体模型不覆盖移动镜面、缺少方向或其他题设",()=>{
  for(const q of ["镜子前面站着高 1.8 米的学生，像多高？","平面镜移动 20 cm 后像怎么动？",
    "我距平面镜1米，把平面镜向我移动10厘米。","平面镜前有物体距镜 2 m，移动 0.5m。","物体离平面镜0.2m，向前走0.5m。",
    "两面平面镜成直角。","我和像相距2米，平面镜离我多远？","平面镜前方靠近 20 cm。","平面镜前 2 m，以每秒 1 m 前进。","平面镜成像，不用图。"
  ])assert.equal(mirrorLesson(q),null,q);
});

test("窄屏与横屏均将物和像关于镜面对称，延长线与反射线严格共线",()=>{
  for(const [w,h] of [[254,180],[560,380],[940,450]]){
    for(const d of [0,.02,.5,.7,1]){
      const {center,x,image,top,rays}=mirrorGeometry(w,h,d,1);
      assert.ok(Math.abs((image+x)-w)<1e-9);
      assert.ok(x>=24 && image<=w-24);
      for(const {hit,end} of rays){
        assert.ok(Math.abs((hit-top)*(center-end[0])-(end[1]-hit)*(image-center))<1e-8);
      }
    }
  }
});

test("平面镜只继承明确的物距编辑，不复用无关追问",()=>{
  const prior=conceptLab("站在平面镜前3m，走近1m，画出间距变化。");
  const closer=conceptLab("再靠近65厘米。",prior);
  assert.equal(closer.input.start,2);
  assert.equal(closer.input.end,1.35);
  assert.equal(conceptLab("继续讲讲天空为什么是蓝色的？",prior)?.kind,"sky");
  assert.equal(mirrorLesson("继续给我画平面镜的反射光路图。",prior).defaults.distance,2);
  assert.equal(mirrorLesson("3米高的平面镜"),null);
  assert.equal(mirrorLesson("再给我看一个两米长的单摆。",prior),null);
  assert.equal(mirrorLesson("现在把物距调到 75 厘米，像距呢？",prior).input.end,.75);
  assert.equal(mirrorLesson("人离平面镜两米半，退后半米，问间距。").input.end,3);
  assert.equal(mirrorLesson("距平面镜一米二，后退二十厘米。").input.end,1.4);
  for(const q of ["人离平面镜2米，镜子后退20cm。","离平面镜1米，不动。平面镜靠近他20厘米。",
    "小孩距平面镜0.5m，走近50cm又退回原位。"])
    assert.equal(mirrorLesson(q,prior),null);
});
