import test from "node:test";
import assert from "node:assert/strict";
import { halfLifeLesson } from "./curve-lesson.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

const first="用图演示一个半衰期 2.5 小时、初始质量 75 毫克的样品，标出关键读数。";
const follow="把半衰期改成 5 小时，剩余质量降到 18.75 毫克要多久？";
const read=lab=>scalarCompiler({})(lab.input.formula,true)({},lab.defaults.position);

test("a decay follow-up uses the initial mass of the preceding graph and solves the inverse",()=>{
  const original=halfLifeLesson(first);
  const saved=structuredClone(original);
  const lab=halfLifeLesson(follow,original);
  assert.deepEqual(original,saved);
  assert.deepEqual(lab.defaults,{half:5,amount:75,position:10});
  assert.equal(lab.input.x.unit,"小时");
  assert.equal(lab.input.y.unit,"毫克");
  assert.match(lab.opening,/沿用上张图的初始质量 75 毫克/);
  assert.match(lab.opening,/10 小时/);
  assert.match(lab.steps[0][2],/18\.75毫克/);
  assert.equal(read(lab),18.75);
  assert.equal(lab.input.stops[0],10);
  assert.equal(new Set(lab.input.stops).size,lab.input.stops.length);
  const followAgain=halfLifeLesson("那 2.5 小时后还剩多少？",lab);
  assert.ok(Math.abs(read(followAgain)-75/Math.sqrt(2))<1e-10);
});

test("the first scene and first cue show the requested instant in the half-life unit",()=>{
  const lab=halfLifeLesson("画一个时间可拖动的半衰期实验，初始 48 克，半衰期为 30 分钟，我想观察 2 小时后的剩余量。");
  assert.deepEqual(lab.defaults,{position:120,half:30,amount:48});
  assert.equal(lab.input.stops[0],120);
  assert.equal(lab.input.x.unit,"分钟");
  assert.match(lab.opening,/2 小时后.*3 克/);
  assert.match(lab.steps[0][2],/120分钟/);
  assert.equal(read(lab),3);
  const long=halfLifeLesson("初始质量是 64 克，半衰期 5 分钟，观察 30 分钟后的质量。");
  assert.ok(long.input.x.max>=30);
  assert.equal(read(long),1);
  const inverse=halfLifeLesson("初始质量 0.2 克，半衰期 20 分钟，降至 25 毫克需要多久？");
  assert.equal(inverse.defaults.position,60);
  assert.equal(inverse.input.y.unit,"克");
  assert.equal(read(inverse),.025);
});

test("unclear or impossible decay measurements defer instead of inventing a starting value",()=>{
  const prior=halfLifeLesson(first);
  assert.equal(halfLifeLesson(follow),null);
  assert.equal(halfLifeLesson(follow,{...prior,kind:"pendulum"}),null);
  assert.equal(halfLifeLesson(follow,{...prior,input:{...prior.input,decay:false}}),null);
  for(const question of [
    "半衰期为 6 小时，10 克在 2 天后变成多少？",
    "把半衰期改为 5 小时，剩余质量降到 100 毫克要多久？",
    "把半衰期调到 5 小时，剩余 0 克要多久？",
    "原来的半衰期为 5 小时，初始 75 毫克，3 年后还剩多少？",
    "初始值 20，半衰期 5 小时，观察 3 小时后。",
    "半衰期改成 5 小时，还有多久？",
    "初始质量 80 毫克，半衰期 5 小时，观察 1 小时 30 分钟后。",
    "初始质量 30 毫克，半衰期 5 小时，用药物代谢解释。",
    "半衰期 8 小时，当前质量 50 克。"
  ]) assert.equal(halfLifeLesson(question,prior),null,question);
});

test("asking how much remains while dragging does not confuse an initial amount with a target",()=>{
  const lab=halfLifeLesson("放射性元素的半衰期是什么意思？如果有 80 克，半衰期是 6 小时，拖动时间看看剩下多少。");
  assert.deepEqual(lab.defaults,{amount:80,half:6,position:6});
  assert.match(lab.steps[0][2],/40克/);
});
