import assert from "node:assert/strict";
import test from "node:test";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";
import { attention } from "../labs/models.mjs";

test("attention head count remains explicit and each score belongs to one head",()=>{
  const names="一二三四五六七八";
  for(let n=1;n<=8;n++) {
    for(const q of ["请给我"+names[n-1]+"个注意力头的 Attention 模拟。","演示 "+n+"-head attention","多头 Attention，头数="+n]) {
      const lab=conceptLab(q);
      assert.equal(lab.input.heads,n,q);
      const {defaults,input:{tokens,values}}=lab;
      assert.equal(Object.keys(defaults).length,n*tokens.length+(n>1?2:1));
      const evaluate=()=>Array.from({length:n},(_,h)=>{
        const scores=tokens.map((_,i)=>defaults[(h?"head"+(h+1)+"Score":"score")+i]);
        assert.ok(scores.every(Number.isFinite));
        return attention(scores,values,defaults.temperature);
      });
      const before=evaluate();
      defaults[(n===1?"score":"head"+n+"Score")+"0"]=6;
      const after=evaluate();
      assert.deepEqual(before.slice(0,-1),after.slice(0,-1));
      assert.notDeepEqual(before.at(-1).weights,after.at(-1).weights);
      assert.ok(Math.abs(after.at(-1).weights.reduce((s,v)=>s+v,0)-1)<1e-10);
    }
  }
  assert.equal(conceptLab("请给我四个注意力头的多头 Attention 模拟。").input.heads,4);
  assert.equal(conceptLab("Show eight attention heads").input.heads,8);
});

test("ambiguous counts and unrelated numeric instructions avoid a canned simulation",()=>{
  for(const q of [
    "0头 Attention","九个注意力头的多头模拟","十二头注意力","2.5头 Attention",
    "4或8个注意力头","比较单头和多头 Attention 的区别","Transformer 有几个注意力头？",
    "用 Attention 的4个头算64维向量","给三个注意力头，分数为[1,2,3]。","Attention 画布温度设为0.7",
    "温度设为三的四头注意力", "把「小猫喝水」和「小狗吃饭」分别用多头注意力比较。"
  ]) assert.equal(conceptLab(q),null,q);
});

test("retains original keys, the cat example, scaling and temperature follow-up",()=>{
  const original=conceptLab("给我演示 Attention");
  assert.deepEqual(original.defaults,{temperature:1,score0:2,score1:0,score2:0});
  assert.equal(original.steps[0][0],"temperature");
  const cat=conceptLab("用「小猫喝水」演示双头 Attention");
  assert.deepEqual(cat.input.tokens,["小猫","喝水","因为","它","渴了"]);
  assert.equal(cat.defaults.score0,2.4);
  assert.equal(cat.defaults.head2Score1,2);
  assert.equal(cat.defaults.head,0);
  assert.match(conceptLesson(cat,"demo").answer,/教学数据/);
  assert.equal(conceptLab("Attention 为什么要除以根号 d？如果 d=64、点积 16，缩放后等于 2 吗？").kind,"curve");
  const next=conceptLab("保留刚才的分数，把温度改成0.5，权重是多少？",original);
  assert.equal(next.defaults.temperature,.5);
  assert.match(next.opening,/96\.466%/);
});
