import test from "node:test";
import assert from "node:assert/strict";
import {focusDraws} from "./draws-audit.mjs";
import {composeStage} from "./stage-tool.mjs";
const source={kind:"draws",names:["白球","黑球"],bins:[{label:"甲盒",counts:[1,2],weight:1},{label:"乙盒",counts:[3,1],weight:2}],target:"same",replace:false};
test("录入顺序可变，按题目实际所求事件选择第一帧",()=>{
 const q="求两次抽取中至少摸到一个黑球的概率";
 assert.equal(focusDraws(source,q).target,"someB");
 assert.equal(source.target,"same");
 assert.equal(focusDraws({...source,names:["黑","白"]},"记 B 为至少有 1 次抽到黑球").target,"someA");
 const a=composeStage({title:"事件选择",discrete:source},undefined,q);
 assert.equal(a.verified.evidence.source.target,"someB");
 assert.match(a.summary,/至少一黑/);
});
test("不同事件、显式比较和复盘状态不擅自改动",()=>{
 for (const q of ["至少一白或至少一黑","不是至少一个白球","两球同色和至少一白作比较","至少一红","至少一个人拿到白球","取到至少两张白卡"]){
  assert.equal(focusDraws(source,q),source);
 }
 const s={...source,initial:3};
 assert.equal(focusDraws(s,"至少一个白球"),s);
});
