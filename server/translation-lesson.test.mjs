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

test("从题设曲线按口述位移成图，保留系数、原顶点、移量和先后顺序",()=>{
  for(const [q,dx,dy,fromX,fromY,first] of [
    ["把 y=x² 的图像向右平移2个单位，再向上平移3个单位，让我拖动观察。",2,3,0,0,"horizontal"],
    ["把 y=-2(x+1)²+4 向下移动半个单位，再向左平移三格。",-3,-.5,-1,4,"vertical"],
    ["给 y=(x-3)²-2 做平移，向左移动 3/2 个单位。",-1.5,0,3,-2,"horizontal"],
    ["把 y=x² 向上平移两点五个单位，画给我看。",0,2.5,0,0,"vertical"],
  ]){
    const plan=translationLesson(q);assert.ok(plan,q);
    const {args}=plan;
    assert.deepEqual(args.parameters,{h:fromX+dx,k:fromY+dy});
    assert.equal(args.inputs.translation.first??"horizontal",first);
    assert.equal(args.inputs.translation.x,fromX);assert.equal(args.inputs.translation.y,fromY);
    assert.deepEqual(evaluateDomain(args.type,args.parameters,args.inputs).measurements,{dx,dy});
  }
  for(const q of ["把y=x²向右下方平移2个单位","把y=x²向右平移2个单位或向上平移3个单位","把y=x²向右平移1/0个单位","把y=x²向右平移2个单位，再向右平移3个单位，然后换倍速","把y=x²向右平移1个单位后放大2倍"])
    assert.equal(translationLesson(q),null,q);
});
