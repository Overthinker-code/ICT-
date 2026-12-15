import assert from "node:assert/strict";
import test from "node:test";
import { lensLesson } from "./lens.mjs";
import { lensGeometry, lensState } from "../labs/lens.mjs";

test("倒立等大由焦距决定，厘米、毫米、米和中文数字一致",()=>{
  const q="凸透镜焦距 10 厘米，物体离它多远才会成一个倒立的等大实像？能画光路吗？";
  for(const f of ["10 厘米","100mm","0.1米","十厘米"]){
    const scene=lensLesson(q.replace("10 厘米",f));
    assert.deepEqual(scene.defaults,{focal:10,objectDistance:20});
    assert.match(scene.opening,/20 cm/);
    assert.match(scene.steps[1][2],/u=v=2f/);
  }
  assert.equal(lensLesson(q.replace("10 厘米","7.25cm")).defaults.objectDistance,14.5);
  assert.equal(lensLesson("画凸透镜 u=2f 的光路图").defaults.objectDistance,20);
});

test("有限像的位置同时满足两条主光线和放大率，焦点没有有限数值",()=>{
  for(const f of [5,9.3,17]){
    for(const [ratio,kind] of [[3,"far"],[2,"equal"],[1.5,"near"],[1,"focus"],[.5,"inside"]]){
      const u=f*ratio;
      const g=lensGeometry(520,300,{focal:f,objectDistance:u},f*3.75);
      assert.equal(g.kind,kind);
      if(kind==="focus"){
        assert.equal(g.imageDistance,null);assert.equal(g.magnification,null);assert.equal(g.imageX,null);
        assert.ok(Math.abs(g.cx-g.x-g.focus)<1e-8);
        continue;
      }
      assert.ok(Math.abs(1/f-1/u-1/g.imageDistance)<1e-8);
      const offset=g.imageX-g.cx;
      assert.ok(Math.abs(g.imageY-(g.cy-g.height+g.height*offset/g.focus))<1e-6);
      assert.ok(Math.abs(g.imageY-(g.cy+g.height*offset/(g.cx-g.x)))<1e-6);
      assert.equal(g.imageDistance<0,kind==="inside");
      assert.equal(g.magnification>0,kind==="inside");
    }
  }
  assert.equal(lensState(10,20).magnification,-1);
  for (const u of [9.99,10.01]) {
    const g=lensGeometry(310,220,{focal:10,objectDistance:u},37.5);
    assert.equal(g.visible,false);
    assert.equal(g.imageX,null);
    assert.equal(g.kind,u<10?"inside":"near");
  }
});

test("记录给定移动端点，保留虚像负号和无像的焦点边界",()=>{
  const moved=lensLesson("凸透镜焦距10cm，物距从30cm移到5cm，成像如何变化？");
  assert.equal(moved.input.end,5);
  assert.equal(moved.defaults.objectDistance,30);
  assert.match(moved.steps[1][2],/正立放大虚像/);
  assert.equal(lensState(10,5).imageDistance,-10);
  const focus=lensLesson("画出凸透镜焦距12.5cm，物距12.5cm时的光路。");
  assert.match(focus.opening,/平行/);
});

test("歧义、未知参数和复杂光具题保留模型路径",()=>{
  for(const q of [
    "凸透镜焦距10cm，物高2cm，物距15cm，求像高。",
    "凸透镜物距20厘米，求像距。","凸透镜焦距0cm，画光路。",
    "凸透镜成像，物距是15，焦距是10，求放大率。",
    "画两片凸透镜的光路图。","凸透镜焦距10厘米，像距20厘米，求物距。",
    "不要画图，解释凸透镜成像规律。","一块凹透镜和凸透镜的成像有什么差异？",
    "不用图，只解释凸透镜成像。","凸透镜焦距十厘米，成放大两倍的像时物距是多少？",
  ]) assert.equal(lensLesson(q),null,q);
});

test("给定物距时解释该位置的像距与放大率，焦点内用反向延长线",()=>{
  const virtual=lensLesson("薄凸透镜的焦距为12 cm，物距为8 cm。想看虚像在哪，画个光路。");
  assert.ok(virtual.opening.includes("v=\\frac{12\\times 8}{8-12}=-24"));
  assert.ok(virtual.opening.includes("m=-v/u=3"));
  assert.match(virtual.steps[0][2],/反向延长线交于虚像/);
  assert.ok(!virtual.steps.some(([step])=>step==="equal"));
  const real=lensLesson("用图演示凸透镜，焦距10cm，物距15cm，求像距和放大率。");
  assert.ok(real.opening.includes("v=\\frac{10\\times 15}{15-10}=30"));
  assert.ok(real.opening.includes("m=-v/u=-2"));
  const focal=lensLesson("凸透镜焦距10cm，物距10cm，求像距。");
  assert.match(focal.opening,/没有有限像距/);
  assert.doesNotMatch(focal.opening,/Infinity|NaN/);
});

test("口语物距和明确物距给出同一像距，仍需焦距",()=>{
  const lab=lensLesson("凸透镜焦距8厘米，东西放24厘米外，像在哪里？");
  assert.match(lab.opening,/透镜右侧 12 cm/);
  assert.match(lab.opening,/倒立缩小实像/);
  assert.equal(lensLesson("凸透镜，东西放24厘米外，像在哪里？"),null);
});
