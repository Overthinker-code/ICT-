import assert from "node:assert/strict";
import test from "node:test";
import { translationLesson } from "./translation-lesson.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
test("顶点式在题设和拖动后都相对同一条曲线读出位移",()=>{
  for(const [q,x,y] of [
    ["y=(x+2)²-3 为什么向左平移？把原来的 y=x² 也画上。",-2,-3],
    ["从 y=-2(x+1)^2 平移到 y=-2(x-4)^2+1。",5,1],
    ["画出 y=(x-3)^2 平移的过程。",3,0],
  ]){
    const {args}=translationLesson(q);
    const result=evaluateDomain(args.type,args.parameters,args.inputs);
    assert.deepEqual(result.measurements,{dx:x,dy:y});
    assert.equal(lessonTargets(args).length,3);
    assert.equal(evaluateDomain(args.type,{...args.parameters,k:args.parameters.k+1},args.inputs).measurements.dy,y+1);
  }
  for(const q of ["y=x² 和 y=2(x-1)² 能直接平移吗？","y=(x-1)^2+2x 平移","y=(x-1)^2-1 求零点再平移","平移 y=sin(x+3)"])assert.equal(translationLesson(q),null,q);
});
