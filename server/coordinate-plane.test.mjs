import test from "node:test";
import assert from "node:assert/strict";
import { coordinatePlanePlan, coordinateUpdate } from "./coordinate-plane.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { solveSpatial } from "../math-mcp/spatial.mjs";

test("plots any compatible fixed point/plane coordinates directly",()=>{
  const query="用可交互三维画布演示：A=(0,0,1)，B=(3,0,1)，C=(0,4,1)，P=(1,-2,6)。求 P 到平面 ABC 的垂足记为 E。";
  assert.equal(presentationMode(query),"canvas");
  const plan=coordinatePlanePlan(query);
  const result=solveSpatial(plan.args.inputs,{});
  assert.deepEqual(result.points.E,[1,-2,1]);
  assert.equal(result.values[0].value,5);
  assert.equal(coordinatePlanePlan(query.replace("C=(0,4,1)","C=(2,0,1)")),null);
  assert.equal(coordinatePlanePlan(query+"再求动点的最大垂距。"),null);
});

const plane="画出点 E(1,4,1) 到平面 ABC 的垂足 F 和距离。A(0,0,0)，B(2,0,0)，C(0,3,3)。我想换角度观察。";
test("adjacent coordinates keep the requested foot name even outside the finite triangle",()=>{
  const plan=coordinatePlanePlan(plane);
  const result=solveSpatial(plan.args.inputs,{});
  assert.equal(plan.args.inputs.title,"E 到平面 ABC 的垂足与垂距");
  assert.ok(result.points.F.every((v,i)=>Math.abs(v-[1,2.5,2.5][i])<1e-9));
  assert.ok(Math.abs(result.values[0].value-3/Math.sqrt(2))<1e-9);
  assert.match(plan.body[0],/F\(1,2\.5,2\.5\)/);
  assert.equal(coordinatePlanePlan(plane+"同时求 A 到平面 BCE 的距离。"),null);
});

test("single-point follow-up keeps every other coordinate and handles points on the plane",()=>{
  const answer=coordinateUpdate(plane,"如果只把点 E 换成 (1,4,4)，其他都不动，这回距离是多少？只用文字。");
  assert.match(answer,/距离为 \*\*0\*\*/);
  assert.match(answer,/垂足 \$F\$ 就是它本身/);
  assert.match(coordinateUpdate(plane,"把 E 的坐标改为（1，0，2），再算距离和垂足。"),/1\.4142136.*F\(1,1,1\)/);
  assert.match(coordinateUpdate(plane,"将点 C 移到 (0,3,0)，其余不变，求 E 到平面 ABC 的距离。"),/F\(1,4,0\)/);
  for(const q of ["把 E 改为 (1,4,4)，求距离并画图。","把 E 改为 (1,4,4)，求到平面 ABD 的距离。",
    "把 E 改为 (1,4,4)，A 改为(0,1,2)，求垂距。","把 F 改为 (1,4,4)，距离？",
    "把 E 改为 (1,2)，距离？","把 C 改为 (2,0,0)，距离？","把 E 改为 (1,4,4)，求距离和体积。"])
    assert.equal(coordinateUpdate(plane,q),null,q);
});

import { circleRevision } from "../local-math.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
test("改角度后保留参照，重合和不重合时对照终边",()=>{
  const previous="在单位圆上标一下 -120° 的点，投影到两个轴，正弦、余弦分别是多少？";
  const next="保留单位圆，角度改成 240°，这两个角的终边重合吗？请画给我看。";
  const prior={type:"unit_circle",parameters:{angle:-120}};
  for(const angle of [240,180]){
    const plan=circleRevision(next.replace("240",String(angle)),previous,prior,"ref");
    const data=evaluateDomain("unit_circle",plan.revision.changes,plan.revision.inputs);
    assert.equal(plan.revision.inputs.referenceAngle,-120);
    assert.equal(data.summary.includes("不重合"),angle===180);
    assert.equal(plan.body.includes("不重合"),angle===180);
  }
  assert.equal(circleRevision(next,"我换一道题",prior,"ref"),null);
});
test("在标为、记作等名称变体下保留指定的垂足",()=>{
  for(const term of ["标为","记作","记为"]){
    const p=coordinatePlanePlan("P(2,-1,6) 到平面 ABC 的垂足"+term+" T。A(1,0,1)，B(3,0,1)，C(1,2,1)。求垂距");
    assert.equal(p.args.inputs.measures[0].label,"垂距 PT");
  }
});
