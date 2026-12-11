import test from "node:test";
import assert from "node:assert/strict";
import { coordinatePlanePlan } from "./coordinate-plane.mjs";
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
