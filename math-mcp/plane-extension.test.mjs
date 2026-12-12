import test from "node:test";
import assert from "node:assert/strict";
import { solveSpatial } from "./spatial.mjs";

function projection(points) {
  return solveSpatial({points:{...points,T:{from:"P",ontoPlane:["A","B","C"]}},
    edges:[["A","B"],["B","C"],["C","A"]],faces:[["A","B","C"]],
    measures:[{key:"distance",kind:"pointPlaneDistance",label:"垂距 PT",points:["P","A","B","C"]}]},{});
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,String(x)+" ≠ "+String(y));
test("垂足在三角形外时，从共面的支撑区域内落垂线，再连接至最近的边",()=>{
  const points={P:[2,-1,6],A:[1,0,1],B:[3,0,1],C:[1,2,1]};
  const m=projection(points),d=m.dash[0];
  assert.deepEqual(d.segment,[[2,-1,6],[2,-1,1]]);
  assert.equal(m.values[0].value,5);assert.deepEqual(d.patch.connector,[[2,-1,1],[2,0,1]]);
  for(const p of d.patch.outline)close(p[2],1);
  const corners=d.patch.outline,foot=d.segment[1];
  assert.ok(foot[0]>Math.min(...corners.map(p=>p[0]))&&foot[0]<Math.max(...corners.map(p=>p[0])));
  assert.ok(foot[1]>Math.min(...corners.map(p=>p[1]))&&foot[1]<Math.max(...corners.map(p=>p[1])));
  for(const P of [[1.4,.6,6],[2,0,6],[1,0,6]])assert.equal(projection({...points,P}).dash[0].patch,undefined);
});
test("斜平面延展、连接线与投影共面，调换定义点次序不改变垂距",()=>{
  const points={P:[2,-1,6],A:[1,0,1],B:[3,0,3],C:[1,2,1]};
  const a=projection(points),b=projection({...points,B:points.C,C:points.B});
  close(a.values[0].value,Math.sqrt(8));close(a.values[0].value,b.values[0].value);
  for(const d of [a.dash[0],b.dash[0]]){
    assert.ok(d.patch);
    for(const [x,,z] of [...d.patch.outline,...d.patch.connector])close(x,z);
    assert.ok(d.patch.outline.length===4);
  }
});
