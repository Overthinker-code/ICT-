import test from "node:test";
import assert from "node:assert/strict";
import { diceLesson } from "./dice-lesson.mjs";
import { summarizeDice } from "../labs/dice-lesson.mjs";

const question="随机掷一次均匀骰子，已知点数是偶数，恰好大于 3 的概率有多少？可以画样本空间吗？";
const scene=q=>{
  const lab=diceLesson(q);
  assert.equal(lab?.kind,"diceLesson",q);
  return summarizeDice(lab.input,lab.defaults);
};

test("a single die filters the conditioning set before counting hits",()=>{
  const result=scene(question);
  assert.deepEqual(result.outcomes,["excluded","kept","excluded","match","excluded","match"]);
  assert.equal(result.fraction,"2/3");
  assert.equal(scene("掷一枚骰子，已知是质数，点数为偶数的概率？").fraction,"1/3");
  assert.equal(scene("均匀骰子，已知点数大于 2，偶数的概率是多少？").fraction,"1/2");
  assert.equal(scene("掷一枚骰子，已知奇数，点数不小于三的概率？").fraction,"2/3");
  assert.equal(scene("掷一枚骰子，已知点数为合数，掷出奇数的概率多少？").fraction,"0");
  assert.equal(scene("投掷一个色子，点数小于等于六的概率？").fraction,"1");
});

test("switching events recomputes the sample space without changing the starting lesson",()=>{
  const lab=diceLesson(question),{events}=lab.input;
  const key=label=>events.findIndex(x=>x.label===label);
  const check=(known,target)=>summarizeDice(lab.input,{known:key(known),target:key(target)});
  assert.equal(check("点数为偶数","点数为质数").fraction,"1/3");
  assert.equal(check("点数为奇数","点数为质数").fraction,"2/3");
  assert.equal(check("点数为偶数","点数为 3").fraction,"0");
  assert.equal(check("不设条件","点数为 3").fraction,"1/6");
  assert.equal(summarizeDice(lab.input,lab.defaults).fraction,"2/3");
  for (const [known,c] of events.entries()) for (const [target,t] of events.entries()) {
    const current=summarizeDice(lab.input,{known,target});
    assert.equal(current.good,c.ids.filter(id=>t.ids.includes(id)).length);
    assert.ok(Number.isFinite(current.chance) && current.chance>=0 && current.chance<=100);
  }
});

test("a pair of dice supports both named dice, sums and equality",()=>{
  assert.equal(scene("两枚骰子独立且公平，至少一枚是三，第一枚为三的概率是多少？给我样本空间图。").fraction,"6/11");
  assert.equal(scene("掷两个骰子，已知至少一个是 6，两个都是 6 的概率是多少？").fraction,"1/11");
  assert.equal(scene("两枚骰子至少一枚是六。如果我知道第一枚是六，第二枚也是六的条件概率是不是 1/11？").fraction,"1/6");
  assert.equal(scene("两颗骰子，已知点数之和为 8，两个点数相同的概率多大？").fraction,"1/5");
  assert.equal(scene("投掷两枚骰子，已知点数和为7，第一枚是偶数的概率是多少？").fraction,"1/2");
  assert.equal(scene("投掷两枚骰子，掷出点数和小于5的概率？").fraction,"1/6");
  assert.equal(scene("两枚骰子，已知第一枚为2，第二枚为4的概率？").fraction,"1/6");
});

test("the fair die model defers empty conditions, variant rules and unmodeled tasks",()=>{
  for(const q of ["掷一颗非均匀的骰子，点数为偶数的概率？","有一枚加权骰子，点数是偶数的概率是多少？",
    "掷三颗公平骰子，点数为奇数的概率？","掷一枚12面骰子，掷出质数的概率？",
    "投掷一枚骰子，点数为3或4的概率？","一枚骰子，已知是偶数且小于 6，点数为 4 的概率？",
    "两颗骰子，已知点数和为1，第一枚为 4 的概率？","掷两个骰子，已知点数差为2，出现偶数的概率？",
    "掷一个骰子，已知点数是奇数，写代码模拟点数大于4的概率。","两个骰子的期望值怎么求？"])
    assert.equal(diceLesson(q),null,q);
});
