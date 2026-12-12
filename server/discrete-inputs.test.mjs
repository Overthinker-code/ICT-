import test from "node:test";
import assert from "node:assert/strict";
import { binarySearch, diceSupport, montyRound, montySimulation } from "../labs/models.mjs";
import { conceptLab } from "./concept-lab.mjs";

test("binary traces retain unbracketed lists, English requests, and the learner's indexing convention",()=>{
  const question=conceptLab("请用二分查找，在 1、3、7、9、15、19、20 中找 9，逐步展示。");
  assert.deepEqual(question.input.items,[1,3,7,9,15,19,20]);
  assert.equal(question.defaults.target,9);
  const en=conceptLab("Please use binary search to find 9 in [1,3,7,9,15,19,20]. Show an interactive trace in English.");
  assert.deepEqual(en.input.items,question.input.items);
  assert.match(en.opening,/index 3/);
  assert.ok(en.steps.every(step=>!/[\p{Script=Han}]/u.test(step.join(""))));
  const duplicate=conceptLab("在 [0,1,1,1,4,6] 中二分查找第一个 1 的下标（从0开始），动画演示每一步。");
  assert.equal(duplicate.input.mode,"first");
  assert.match(duplicate.opening,/下标是 1/);
  assert.match(conceptLab("二分查找 [0,1,1,1,4,6] 最后一个 1 的下标，从1开始").opening,/下标是 4/);
  const guess=conceptLab("二分查找有序数组 [-5,-1,3,7,11,21] 的目标 8，让我先猜下一步，最后判断是否存在。");
  assert.equal(guess.input.prediction,true);
  assert.doesNotMatch(guess.opening,/没有这个目标/);
  for(const q of ["二分查找从 [3,2] 中找 1","二分查找数列 [1,2.5] 查找 2.5","二分查找在 [1,2] 找 3 及 5","Please write code for binary search"])assert.equal(conceptLab(q),null,q);
  const comparison=conceptLab("比较二分查找和线性扫描的复杂度");
  assert.equal(comparison.kind,"lookup");
  assert.equal(comparison.input.hash,false);
});

test("binary follow-ups inherit indexing and edge rules independently and explicit changes win",()=>{
  const previous=conceptLab("在有序数组 [1,4,4,4,7,10,16,20] 中二分查找最后一个 4，下标从 1 开始，让我一步步操作。");
  const follow=conceptLab("用刚才的数组和下标规则，二分查找第一个 4 的位置，更新动画。",previous);
  assert.deepEqual(follow.input.items,previous.input.items);
  assert.equal(follow.input.base,1);
  assert.equal(follow.input.mode,"first");
  assert.match(follow.opening,/下标是 2/);
  const right=conceptLab("继续用同一列表，改为从 0 开始，找 4。",previous);
  assert.equal(right.input.base,0);
  assert.equal(right.input.mode,"last");
  assert.match(right.opening,/下标是 3/);
  assert.equal(conceptLab("沿用刚才的数组找 4。",follow).input.mode,"first");
  assert.match(conceptLab("还是刚才的列表，这次从零开始找 4。",follow).opening,/下标是 1/);
  assert.equal(conceptLab("继续查找 4，任意匹配即可。",follow).input.mode,"any");
  assert.equal(conceptLab("二分查找 [2,4,8] 找 4。",follow).input.base,0);
  assert.equal(conceptLab("刚才的数组里找什么才合适？",previous),null);
});

test("left and right boundary searches agree with independent linear lookup on duplicates and misses",()=>{
  for(let size=1;size<=24;size++)for(let run=1;run<=5;run++){
    const items=Array.from({length:size},(_,index)=>Math.floor(index/run)-3);
    for(let target=-4;target<=items.at(-1)+1;target++)for(const mode of ["first","last"]){
      const steps=binarySearch(items,target,{mode});
      const result=steps.at(-1);
      const expected=mode==="first"?items.indexOf(target):items.lastIndexOf(target);
      assert.equal(result.best??-1,expected);
      assert.equal(!!result.found,expected>=0);
      for(const s of steps)if(s.mid!==undefined)assert.ok(s.low<=s.mid && s.mid<=s.high);
    }
  }
});

test("known die position changes the conditioning set even when at least one face is given",()=>{
  const question=conceptLab("掷两个骰子，已知至少一个是6，第二个是6的概率是多少？想看样本空间。");
  assert.match(question.opening,/6\/11/);
  const specific=conceptLab("两枚骰子至少一枚是六。如果我知道第一枚是六，第二枚也是六的条件概率是不是 1/11？");
  assert.match(specific.opening,/1\/6/);
  assert.equal(specific.input.condition,"first");
  assert.equal(conceptLab("两枚骰子至少一个四，两个都是四的概率？").input.face,4);
  assert.equal(conceptLab("两枚骰子至少一个四，两个都是六的概率？"),null);
  for(let f=1;f<=6;f++){
    assert.equal(diceSupport(6,f,"first","second").good,1);
    assert.equal(diceSupport(6,f,"second","first").pairs.length,6);
    assert.equal(diceSupport(6,f,"both","either").pairs.length,11);
  }
});

test("partial opening leaves multiple choices and both policies may lose a trial",()=>{
  const lab=conceptLab("四扇门，主持人只打开一扇没有奖品的门，我若随机换到另一扇未开的门，胜率是多少？动画演示。");
  assert.deepEqual(lab.input,{doors:4,opened:1});
  assert.ok(lab.opening.includes("\\frac{3}{8}"));
  for (const [n,k] of [[4,1],[5,2],[8,3],[9,7]]){
    const total=12000;
    const result=montySimulation(n,2,total,6613,k);
    assert.ok(Math.abs(result.stay/total-1/n)<.02);
    assert.ok(Math.abs(result.switched/total-(n-1)/n/(n-1-k))<.02);
    if(k<n-2)assert.ok(result.stay+result.switched<total);
    for(const value of [.01,.33,.75,.99]){
      const {prize,alternate,opened}=montyRound(n,2,()=>value,k);
      assert.equal(new Set(opened).size,k);
      assert.ok(2!==alternate && !opened.includes(2) && !opened.includes(prize) && !opened.includes(alternate));
    }
  }
  assert.equal(conceptLab("四扇门，主持人打开了三扇门，我换门概率？"),null);
  assert.equal(conceptLab("五扇门，主持人只开一扇，换门胜率是多少？"),null);
  assert.equal(conceptLab("三门问题，主持人不知道车在哪随便开门，要换吗？"),null);
});

test("recursive examples keep their own inputs or defer unsupported algorithms",()=>{
  const gcd=conceptLab("用递归调用栈演示欧几里得算法 gcd(48,18) 的求值过程。");
  assert.deepEqual(gcd.defaults,{a:48,b:18,step:0});
  assert.equal(gcd.input.algorithm,"gcd");
  assert.ok(gcd.opening.includes("**6**"));
  assert.equal(conceptLab("用递归调用栈求 91 和 35 的最大公约数").defaults.a,91);
  assert.equal(conceptLab("递归调用栈演示 6 的阶乘").defaults.n,6);
  for(const q of ["递归调用栈演示 gcd(-2,4)","递归调用栈演示 gcd(15,8,7)","在调用栈上演示快速排序","可视化递归函数 z(2,3)","递归演示 factorial(-5)","用递归调用栈讲斐波那契第 15 项"])assert.equal(conceptLab(q),null,q);
});

test("permutations keep the student's characters; unrelated stack and comparison questions use no default example",()=>{
  const p=conceptLab("能展示一下递归调用栈如何生成 ABC 的全部排列吗？");
  assert.deepEqual(p.input,{algorithm:"permutation",letters:"ABC"});
  assert.match(p.opening,/3!=6/);
  assert.equal(conceptLab("递归调用栈演示 'Z1a9' 的全排列").input.letters,"Z1a9");
  const duplicate=conceptLab("请用递归调用栈展示 AAB 的全部排列");
  assert.equal(duplicate.kind,"permutation");
  assert.equal(duplicate.input.letters,"AAB");
  for(const q of ["递归调用栈演示所有 ABCDE 的排列","八皇后问题的递归调用栈怎么画？","怎么用递归调用栈演示深度优先遍历？"])assert.equal(conceptLab(q),null,q);
  assert.equal(conceptLab("为什么二分查找有时比哈希表快？对比一下它们的时间复杂度。").kind,"lookup");
});
