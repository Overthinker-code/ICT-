import test from "node:test";
import assert from "node:assert/strict";
import { permutationModel } from "../labs/permutation.mjs";
import { permutationLesson } from "./permutation.mjs";

const q="能用递归调用栈演示 BBA 的全部排列吗？别把相同的字符串算两次。";

test("识别原字符串与重复计数，保留次序、大小写、题设和语言",()=>{
  const lesson=permutationLesson(q);
  assert.equal(lesson.kind,"permutation");
  assert.deepEqual(lesson.input,{letters:"BBA",lexicographic:false,english:false});
  assert.match(lesson.opening,/3!.*2!.*=3/);
  assert.deepEqual(lesson.defaults,{step:0});
  assert.deepEqual(lesson.steps.map(s=>s[0]),["choose","skip","result","back"]);
  assert.deepEqual(permutationLesson("按字典序演示 [10, 2, 10] 的所有排列。").input,{items:[10,2,10],lexicographic:true,english:false});
  assert.equal(permutationLesson("演示「甲甲乙」的所有排列。").input.letters,"甲甲乙");
  assert.equal(permutationLesson("演示「AaA」的所有排列。").input.letters,"AaA");
  assert.equal(permutationLesson("Show all distinct permutations of BANANA using a stack.").input.english,true);
  for(const s of ["BBA 的全部排列，首位不能是 B","BBA 的环形排列","演示 AAB 的排列，A 不能相邻","先显示 AAB 的排列，再比较 ABB","递归求 5!","BBA 全排列的时间复杂度","演示 ABC 的全部排列","显示 AAABCDEFGHIJKL 的所有排列","[1,2,2] 中取两个排列","我有 [1,1,\"2\"]，请排列"])assert.equal(permutationLesson(s),null,s);
});

test("每个排列叶唯一，递归次数可回放，同层合并而跨层可继续选相同值",()=>{
  const m=permutationModel("BBA");
  const events=Array.from({length:m.end+1},(_,i)=>m.at(i));
  assert.equal(events[0].phase,"ready");assert.equal(events.at(-1).phase,"done");
  assert.deepEqual(events.filter(e=>e.phase==="result").map(e=>e.prefix),["BBA","BAB","ABB"]);
  const root=events[1];assert.deepEqual(root.branches.map(b=>[b.symbol,b.count]),[["B",2],["A",1]]);
  assert.equal(events[root.branches[0].merge].phase,"skip");
  const after=events[root.branches[0].enter];assert.deepEqual(after.stack,["","B"]);assert.equal(after.counts[0],1);
  assert.ok(events.some(e=>e.phase==="back"&&e.prefix==="B"&&e.branch.symbol==="B"&&e.counts[0]===1));
  assert.deepEqual(events.at(-1).stack,[]);assert.equal(events.at(-1).generated,3);assert.equal(events.at(-1).skipped,2);
  for (const [i,e] of events.entries()){
    assert.equal(e.generated,events.slice(0,i+1).filter(v=>v.phase==="result").length);
    if(e.phase==="result")assert.equal(m.resultAt(e.generated-1).step,i);
  }
});

test("多重集精确计数、排序与大例随机访问",()=>{
  for(const [s,n] of [["AAAA",1],["AABB",6],["AAABC",20],["BANANA",60],["𠮷𠮷乙",3]]){
    const m=permutationModel(s);assert.equal(m.total,n);
    const leaves=Array.from({length:n},(_,i)=>m.resultAt(i));
    assert.equal(new Set(leaves.map(e=>e.word)).size,n);
    assert.ok(leaves.every(v=>m.at(v.step).phase==="result"&&m.at(v.step).prefix===v.word));
  }
  const model=permutationModel([10,2,10],true);
  assert.deepEqual(Array.from({length:3},(_,i)=>model.resultAt(i).word),["[2, 10, 10]","[10, 2, 10]","[10, 10, 2]"]);
  const big=permutationModel("AABCDEFGHIJK");
  assert.equal(big.total,239500800);
  const last=big.resultAt(big.total-1);assert.equal(big.at(last.step).prefix,last.word);assert.equal(big.at(big.end).generated,big.total);
  assert.throws(()=>big.resultAt(big.total),RangeError);
});
