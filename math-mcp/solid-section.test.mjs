import { strict as assert } from "node:assert";
import test from "node:test";
import { boxSection, vec } from "./geometry.mjs";
import { sectionTools } from "./solid-section.mjs";

const tools = sectionTools(vec, boxSection);
function close(actual, expected, tolerance = 2e-11) {
  assert.ok(Math.abs(actual - expected) <= tolerance * (Math.abs(expected) || 1),
    actual+" differs from "+expected);
}
function cut([width,depth,height],[nx,ny,nz],offset) {
  return boxSection({width,depth,height,nx,ny,nz,offset});
}
test("截面保留细长盒短边、极小三角形和真正落在平面内的棱", () => {
  for (const k of [1e-7, 1, 1e4]) {
    const thin = [1e-6*k,1000*k,1000*k];
    for (const z of [0,500,1000]) {
      const { measurements:m } = cut(thin,[0,0,1],z*k);
      assert.equal(m.vertices,4);
      close(m.sectionArea, .001*k*k);
    }
    const d = 5e-7*k;
    const corner = cut(thin,[1,1,1],d);
    assert.equal(corner.measurements.vertices,3);
    assert.ok(corner.conclusion.includes(String(Number(corner.measurements.sectionArea.toPrecision(6)))));
    close(corner.measurements.sectionArea,Math.sqrt(3)*d*d/2);
    assert.equal(cut(thin,[1,1,1],-d).measurements.vertices,0);
    assert.equal(cut(thin,[1,1,0],0).measurements.vertices,2);
    assert.equal(cut(thin,[1,1,1],0).measurements.vertices,1);
  }
});
test("方程等比伸缩和换向不改变截面、面积与顶点坐标", () => {
  const size=[8,6,4];
  for(const n of [[1,1,1],[0,1,-1],[3,-4,6],[-1,-2,-3]]) {
    const {levels,at}=tools.supports(size,n);
    for(const d of [...levels, at(.05), at(.436), at(.5), at(.93)]) {
      const original=cut(size,n,d);
      for(const s of [2e-16,-.005,-1,3,20]){
        const result=cut(size,vec.mul(n,s),d*s);
        assert.equal(result.measurements.vertices,original.measurements.vertices);
        close(result.measurements.sectionArea,original.measurements.sectionArea);
        for(const q of original.section)assert.ok(result.section.some(p=>vec.norm(vec.sub(p,q))<1e-10));
      }
    }
  }
  assert.throws(()=>cut(size,[0,0,0],0),/法向量/);
});
const frame={l:12,t:15,r:440,b:382};
function scene(size,n,offset,eye=[.8,-.6,0],options={}) {
  const box=cut(size,n,offset),section=box.section,center=vec.mul(size,.5);
  const right=vec.unit(vec.cross([0,0,1],eye)), up=vec.cross(eye,right);
  const screen=p=>[220+34*vec.dot(vec.sub(p,center),right),195-34*vec.dot(vec.sub(p,center),up)];
  const view=tools.view({size,n,offset,screen,eye,box,section,frame,...options});
  return {view,screen,section};
}
test("交点拖动按所选棱的实际投影反解，移动到端点只计一次",()=>{
  const size=[4,4,4],n=[1,1,1];
  const {view,screen}=scene(size,n,6);
  for(const mark of view.marks) {
    const grip=view.start(...mark.at);
    assert.equal(grip.kind,"vertex");
    const [{a,b}]=mark.hosts;
    for(const q of [0,.21,.59,.78,1]) {
      const target=vec.add(vec.mul(a,1-q),vec.mul(b,q));
      const moved=grip.move(...vec.sub(screen(target),mark.at));
      close(moved.offset,vec.dot(target,n));
      assert.deepEqual(moved.n,n);
      const {section}=cut(size,n,moved.offset);
      assert.equal(section.length,q===0||q===1?3:6);
      assert.ok(section.some(p=>vec.norm(vec.sub(p,target))<1e-10));
    }
  }
});
test("法向拖动固定截面内支点，拖动位置轨准确到达各顶点与中心",()=>{
  const size=[6,4,3],n=[2,3,4],d=13;
  const {view}=scene(size,n,d);
  const grip=view.start(...view.orbit.tip);
  assert.equal(grip.kind,"normal");
  const same=grip.move(0,0);
  close(vec.norm(vec.sub(same.n,n)),0);
  for(const delta of [[15,1],[-30,20],[-25,65],[5,-18]]) {
    const moved=grip.move(...delta);
    close(vec.norm(moved.n),vec.norm(n));
    close(vec.dot(grip.pivot,moved.n),moved.offset);
    assert.ok(cut(size,moved.n,moved.offset).section.length>=3);
    assert.ok(moved.fraction>0 && moved.fraction<1);
  }
  const {bounds,rail,railX}=view;
  for (const level of [...bounds.levels,bounds.at(.5)]) {
    const start=view.start(railX(level)+1,rail.y);
    assert.equal(start.kind,"rail");
    close(start.move(0,0).offset,level);
  }
});
test("隐藏与可见截边随观察方向翻转，正对平面时仍能平移",()=>{
  const size=[4,4,4], n=[1,1,1], d=6, eye=vec.unit([1,-2,3]);
  const first=scene(size,n,d,eye),second=scene(size,n,d,vec.mul(eye,-1));
  assert.equal(first.view.contours.filter(Boolean).length,3);
  assert.deepEqual(first.view.contours,second.view.contours.map(x=>!x));
  const {view}=scene(size,n,d,vec.unit(n));
  const start=view.start(220,230);
  assert.equal(start.kind,"plane");
  const moved=start.move(0,-50);
  assert.ok(moved.offset>d && moved.fraction<1);
  assert.deepEqual(moved.n,n);
});
