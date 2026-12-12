import test from "node:test";
import assert from "node:assert/strict";
import { comparisonOutline, diagramCandidate } from "./concept-lab.mjs";
import { presentationMode } from "./subject-tools.mjs";

const grammar="汉语的「着」「过」「了」怎么区分？想要一张三者对照表。";
const request={
  title:"动态助词对照",layout:"compare",
  opening:"动作持续、曾经经历和发生变化可以分别用不同的助词表达。",
  subjects:["着","过","了"],
  steps:[{label:"常见含义",cells:["持续","经历","变化"]},{label:"示例",cells:["门开着。","我去过海南。","下雨了。"]}],
};
test("a comparison table or explicit distinction can request the planner",()=>{
  for (const q of [
    grammar,
    "affect、effect、impact 怎么区分？",
    "固体、液体、气体和等离子体有何异同？",
    "请给我一张对照表，比较小说、散文、诗歌、戏剧。",
    "核对一下比喻和拟人怎么区分。",
    "计算机中的堆和栈有什么区别？",
  ]) assert.equal(diagramCandidate(q,presentationMode(q)),true,q);
});
test("respect text preference and keep quantitative solvers, vague requests and creative writing separate",()=>{
  assert.equal(diagramCandidate(grammar,"text"),false);
  for (const q of [
    "用一句话说清楚着、过、了怎么区分。",
    "不要表格，讲讲这三个词怎么区分。",
    "请用纯文字说明小说与戏剧有何异同。",
    "请写一首诗歌，附一份对照表。",
    "怎么区分？",
    "列对照表，求两组方程的解，x+y=4。",
    "比较一下这两个导数有什么区别。",
    "用表格比较弹簧碰撞和完全弹性碰撞。",
    "请列五者对照表。",
  ]) assert.equal(diagramCandidate(q,presentationMode(q)),false,q);
});
test("two to four distinct columns must correspond to every row, preserving legacy two-sided diagrams",()=>{
  assert.ok(comparisonOutline.safeParse(request).success);
  const binary={...request,subjects:["甲","乙"],steps:[
    {label:"第一项",left:"一种解释",right:"另一种解释"},
    {label:"第二项",left:"先",right:"后"},
  ]};
  assert.ok(comparisonOutline.safeParse(binary).success);
  const four={...request,subjects:[...request.subjects,"的"],steps:request.steps.map(s=>({...s,cells:[...s.cells,"另一个用例"]}))};
  assert.ok(comparisonOutline.safeParse(four).success);
  for(const bad of [
    {...request,subjects:["甲","甲","乙"]},
    {...request,subjects:["甲","乙"]},
    {...request,subjects:["甲","乙","丙","丁","戊"]},
    {...request,steps:binary.steps},
    {...binary,steps:[binary.steps[0],{label:"缺失",cells:["甲"," "]}]},
  ]) assert.equal(comparisonOutline.safeParse(bad).success,false);
});
