import test from "node:test";
import assert from "node:assert/strict";
import { divisionCounts } from "../labs/division.mjs";
import { trackedIndex } from "../labs/division-art.mjs";
import { divisionLesson } from "./division.mjs";
import { conceptLab, conceptLesson } from "./concept-lab.mjs";

const question="对比一下有丝分裂和减数分裂，染色体数目是怎么变的？";
test("the classroom comparison distinguishes anaphase from daughter-cell counts",()=>{
  const lesson=conceptLab(question);
  assert.equal(lesson.kind,"division");
  assert.equal(lesson.input.diploid,4);
  assert.equal(lesson.steps.length,6);
  assert.match(lesson.opening,/暂时加倍到 8 条/);
  assert.match(lesson.steps[2][2],/8 条染色体，核 DNA 含量为 4C/);
  assert.match(lesson.steps[4][2],/没有再复制/);
  assert.deepEqual(conceptLesson(lesson,"lesson").steps.map(step=>step.actions[0].key),["s0","s1","s2","s3","s4","s5"]);
});

test("each timing checkpoint uses single-cell chromosomes and DNA, not totals for both poles",()=>{
  const mitosis=[[46,2,1],[46,4,1],[92,4,1],[46,2,2],[46,2,2],[46,2,2]];
  const meiosis=[[46,2,1],[46,4,1],[46,4,1],[23,2,2],[46,2,2],[23,1,4]];
  for(let i=0;i<6;i++){
    const counts=divisionCounts(46,i);
    for(const [row,expected] of [[counts.mitosis,mitosis[i]],[counts.meiosis,meiosis[i]]]){
      assert.deepEqual([row.chromosomes,row.dna,row.cells],expected);
      assert.equal(row.centromeres,row.chromosomes);
      assert.equal(row.chromosomes*(row.joined?2:1),row.dna*23);
    }
  }
});

test("explicit diploid counts and homologous pairs are kept; underdetermined problems fall through",()=>{
  for (const [suffix,value] of [["人体",46],["2n=12",12],["n=23",46],["4 对同源染色体",8],
    ["某二倍体的体细胞中有 22 条染色体",22],["２ｎ＝１２０",120],["染色体数为 14",14]]) {
    assert.equal(divisionLesson(question+suffix)?.input.diploid,value,suffix);
  }
  for(const suffix of ["2n=14或2n=20","2n=23","二倍体有十二条染色体","2n=122","2n=6+1",
    "人的体细胞有 24 条染色体","减数分裂后期有8条染色体","涉及基因标记","连续分裂","有丝分裂和减数分裂相关培养条件"]){
    assert.equal(divisionLesson(question+suffix),null,suffix);
  }
  assert.equal(divisionLesson("比较两个班的成绩"),null);
});

test("ordinary questions receive a single timeline with a count for every cell, not a comparison table",()=>{
  const mito=conceptLab("有丝分裂是怎么回事？能讲讲各期吗？");
  const meio=conceptLab("给我画一下减数分裂。");
  assert.equal(mito.input.mode,"mitosis");
  assert.equal(meio.input.mode,"meiosis");
  for (const lesson of [mito,meio]) {
    const {phases,diploid,mode}=lesson.input;
    const checkpoints=phases.map(p=>divisionCounts(diploid,p.anchor)[mode]);
    assert.deepEqual(checkpoints.map(c=>c.chromosomes),mode==="mitosis"?[4,4,4,4,8,8,4]:[4,4,4,4,4,2,2,2,4,2]);
    assert.deepEqual(checkpoints.map(c=>c.dna),mode==="mitosis"?[2,4,4,4,4,4,2]:[2,4,4,4,4,2,2,2,2,1]);
    assert.equal(lesson.steps.length,phases.length);
    for (const [i,cell] of checkpoints.entries()){
      assert.equal(lesson.steps[i][0],"s"+i);
      assert.ok(lesson.steps[i][2].includes(cell.chromosomes+" 条染色体"));
      assert.ok(lesson.steps[i][2].includes(cell.dna+"C"));
    }
  }
});

test("common misconceptions link to an appropriate division landmark",()=>{
  for (const [q,phase] of [
    ["有丝分裂后期染色体数为什么从 2n 到 4n？","后期"],
    ["减数第一次分裂后期姐妹染色单体为什么不分离？","Ⅰ后期"],
    ["减数分裂第二次分裂前 DNA 还复制吗？","Ⅱ前期"],
    ["减数分裂Ⅱ中期染色体如何排列？","Ⅱ中期"],
    ["同源染色体和姐妹染色单体怎么区分？","Ⅰ前期"],
    ["染色体和染色单体总是分不清","复制后"],
  ]) {
    const lab=divisionLesson(q);
    assert.ok(lab,q);
    assert.equal(lab.input.phases[lab.input.point].phase,phase,q);
  }
  assert.equal(divisionLesson("人的有丝分裂").input.diploid,46);
  assert.equal(divisionLesson("2n=24 时的减数分裂").input.diploid,24);
  assert.equal(divisionLesson("有丝和减数分裂有什么区别？").steps.length,6);
});

test("special constraints do not become the generic classroom diagram",()=>{
  for (const q of [
    "减数分裂中如果姐妹染色单体不分离会怎样？","连续两次有丝分裂","讲讲有丝分裂的培养条件。",
    "有丝分裂与凋亡之间的调控机制","请给我做一道减数分裂异常的测验。",
    "体细胞 24 条，已给出子细胞 10 条，比较有丝分裂数量。","三倍体减数分裂",
  ]) assert.equal(divisionLesson(q),null,q);
});

test("a phase-specific question opens that phase, with an independent lead cue and the full timeline after it",()=>{
  for(const [question,index,length,answer] of [
    ["有丝分裂的后期",4,7,/中期每个细胞有 .*4 条染色体.*后期暂时变为 .*8 条.*4C/],
    ["人体有丝分裂中期和后期",4,7,/46 条染色体.*92 条.*DNA 没有再次复制.*4C/],
    ["减数第一次分裂后期怎么计数？",4,10,/Ⅰ后期.*4 条染色体.*4C/],
    ["减数分裂Ⅱ后期的染色体和DNA有何变化？",8,10,/2 条染色体.*4 条.*2C/],
    ["有丝分裂中期是否已经加倍了？",3,7,/中期.*4 条染色体/],
  ]){
    const lab=conceptLab(question);
    assert.equal(lab.defaults.step,index,question);
    assert.equal(lab.input.focused,true);
    assert.match(lab.opening,answer);
    const {steps}=conceptLesson(lab,"focused");
    assert.equal(steps.length,length+1);
    assert.equal(steps[0].actions[0].key,"focus");
    assert.ok(steps[0].title.includes(lab.input.phases[index].phase));
    assert.deepEqual(steps.slice(1).map(s=>s.actions[0].key),Array.from({length},(_,i)=>"s"+i));
    assert.ok(steps[index+1].title.includes(lab.input.phases[index].phase));
  }
  const full=conceptLab("完整讲解一下有丝分裂各期，尤其想弄懂后期。");
  assert.equal(full.defaults.step,0);
  assert.equal(full.steps[0][0],"s0");
  assert.equal(full.steps.length,7);
});

test("grade numbers are distinct from counts, and a human cell is not the four-chromosome example",()=>{
  for (const q of ["给7年级学生看，画出人的有丝分裂中期和后期","人的皮肤细胞有丝分裂后期","初2想看人体有丝分裂后期的图"]) {
    const lab=conceptLab(q);
    assert.equal(lab.input.diploid,46,q);
    assert.equal(lab.defaults.step,4,q);
    assert.match(lab.opening,/92 条/);
  }
  assert.equal(divisionLesson("给小学5年级讲有丝分裂").input.mode,"mitosis");
  assert.equal(divisionLesson("给小学5年级讲有丝分裂，假设染色体为5条"),null);
});

test("the cell plate and the cleavage furrow correspond to different telophase diagrams",()=>{
  const plant=conceptLab("高2，某植物细胞 2n=18，有丝分裂末期在中间标出细胞板");
  const animal=conceptLab("人体皮肤细胞有丝分裂末期怎么变？");
  assert.equal(plant.input.cell,"plant");
  assert.equal(animal.input.cell,"animal");
  assert.match(plant.opening,/36 条.*细胞板.*细胞壁/);
  assert.match(animal.opening,/92 条.*分裂沟/);
  for (const lab of [plant,animal,conceptLab("植物细胞的有丝分裂会产生细胞板吗？")]) {
    assert.equal(lab.defaults.step,5);
    assert.equal(lab.input.phases[5].pattern,"nuclei");
  }
});

test("unsupported species and comparisons do not get the ordinary division lesson",()=>{
  for(const q of ["高等植物有丝分裂中期，能不能看到中心粒？","植物细胞和动物细胞的有丝分裂有什么不同？",
    "对比动物和植物的有丝分裂末期，给我一张表","植物的根尖细胞减数分裂吗？","洋葱根尖细胞的有丝分裂后期有多少条染色体？",
    "人类的成熟红细胞能不能有丝分裂？","人体皮肤细胞为什么要做减数分裂？","细菌有没有有丝分裂？","请讲讲酵母菌的有丝分裂过程",
    "人体的减数第一次分裂末期和第二次中期图解"]) assert.equal(divisionLesson(q),null,q);
});

test("中期、后期核对染色体与染色单体时同时回答两个计数",()=>{
  for(const q of [
    "体细胞2n=4，有丝分裂中期一个细胞有几条染色体和几条染色单体？",
    "有丝分裂排在中间那会儿，原本4条染色体的细胞现在有几条？单体几条？",
    "2n=4 的体细胞有丝分裂中期，DNA复制后染色体和染色单体都变8条吗？",
  ]) {
    const lab=conceptLab(q);
    assert.equal(lab?.defaults.step,3,q);
    assert.match(lab.opening,/4 条染色体.*8 条染色单体/);
    assert.match(lab.steps.find(step=>step[0]==="s4")[2],/染色单体数为 0/);
  }
  assert.match(conceptLab("2n=6 后期有丝分裂尚未分胞，两极各12条染色体吗？").steps[0][2],/两极各有 6 条染色体/);
  assert.match(conceptLab("2n=6 的减数第二次分裂中期染色单体数是多少？").opening,/3 条染色体.*6 条染色单体/);
});

test("比较分裂时区分产物个数与起始核型，并保留两次后期的独立计数",()=>{
  for (const q of [
    "2n=8，减数和有丝分裂，为什么一个得到4个子细胞，另一个得到2个？",
    "有丝分裂与减数分裂都复制1次，怎么最后形成2个或4个子细胞？2n=8",
  ]) {
    const lesson=conceptLab(q);
    assert.equal(lesson?.input.diploid,8,q);
    assert.equal(lesson.steps.length,6);
    assert.match(lesson.opening,/同源染色体/);
  }
  const lesson=conceptLab("二倍体2n=10，减数第一次分裂后期与第二次分裂后期的区别呢？");
  assert.equal(lesson?.defaults.step,4);
  assert.match(lesson.opening,/10 条染色体.*4C.*10 条染色体.*2C/);
  assert.equal(lesson.input.phases[8].anchor,4);
  assert.equal(divisionLesson("比较有丝和减数分裂，起始4个细胞能形成多少子细胞？"),null);
});

test("姐妹分开后保留所选成员，减Ⅰ结束时只跟踪同对成员，倒退可找回原选择",()=>{
  const before=Array.from({length:8},(_,i)=>({
    homologue:String(i>>1),color:i%2?"orange":"teal",lineage:(i>>1)+":"+i%2,
  }));
  const daughter=[before[0],before[3],before[4],before[7]];
  for(const marker of before){
    const next=trackedIndex(marker,daughter);
    assert.equal(daughter[next].homologue,marker.homologue);
    assert.equal(before[trackedIndex(marker,before)],marker);
  }
  const sister={...daughter[1],lineage:daughter[1].lineage+":sister"};
  assert.equal(trackedIndex(sister,[...daughter,sister]),4);
  assert.equal(trackedIndex(sister,before),3);
});

test("学生给出的猜测和先后顺序不会改变题设核型",()=>{
  for(const [query,diploid,step] of [
    ["我猜有丝分裂前期会有18条染色体。原来2n=6，帮我核对。",6,2],
    ["2n=14，DNA刚复制完是不是就有28条染色体了？画有丝分裂。",14,1],
    ["一个体细胞有五对同源染色体，有丝分裂前期是不是有20条染色体？",10,2],
    ["假设 2n=16，有丝分裂前期会有32条染色体吗？和后期放一起核对。",16,4],
  ]){
    const lab=conceptLab(query);
    assert.equal(lab?.input.diploid,diploid,query);
    assert.equal(lab.defaults.step,step,query);
    assert.match(lab.opening,new RegExp(diploid+" 条染色体"));
  }
  for(const q of ["2n=6 有丝分裂时染色体共有8条，画这个细胞。","有丝分裂前期会有20条染色体吗？","2n=6或2n=8 有丝分裂"])
    assert.equal(divisionLesson(q),null,q);
});

test("同源对的中文数词与减数分裂阶段互不串读",()=>{
  for(const [query,diploid] of [
    ["五对同源染色体，减一和减二后期谁分开？",10],
    ["含十一对同源染色体的精原细胞，减1后期和减2后期怎么区分？",22],
    ["同源染色体一共有二十三对，减数分裂Ⅰ后期和Ⅱ后期的条数分别是多少？",46],
    ["有三对同源，第二次分裂后期、第一次分裂后期在减数分裂中各发生什么？",6],
  ]){
    const lab=conceptLab(query);
    assert.equal(lab?.input.diploid,diploid,query);
    assert.equal(lab.defaults.step,4);
    assert.match(lab.opening,/着丝粒未分裂.*4C.*着丝粒分裂.*2C/);
  }
  assert.equal(divisionLesson("六十一对同源染色体的减数分裂"),null);
  const plate=conceptLab("植物细胞质分裂时的细胞板在什么位置？");
  assert.equal(plate.input.cell,"plant");
  assert.equal(plate.defaults.step,5);
  assert.match(plate.opening,/植物.*两个新核.*细胞板.*四周/);
});

test("两个中期独立对照，左侧保持有丝中期直至右侧完成减Ⅰ",async()=>{
  const {verifyConcept}=await import("./experiment-probes.mjs");
  const {verifyExperiment}=await import("./experiment-verification.mjs");
  for(const [query,diploid,point] of [
    ["减二中期和有丝分裂中期看起来一样，亲本有三对同源染色体如何辨认？",6,3],
    ["有丝分裂中期跟减数第二次分裂中期，亲本2n=8，能并排数一数？",8,3],
    ["2n=10，比较有丝中期和减数第一次分裂中期的排列",10,1],
    ["人体有丝分裂与减数分裂Ⅱ中期如何判断？",46,3],
  ]){
    const lab=conceptLab(query);
    assert.equal(lab?.input.compare,"metaphase",query);
    assert.equal(lab.defaults.step,point);
    assert.equal(lab.input.diploid,diploid);
    assert.equal(lab.steps[0][0],"focus");
    assert.match(lab.opening,/父源.*母源/);
    const {mitosis,meiosis}=divisionCounts(diploid,3,lab.input.compare);
    assert.deepEqual([mitosis.phase,mitosis.chromosomes,mitosis.dna,mitosis.cells],["有丝中期",diploid,4,1]);
    assert.deepEqual([meiosis.phase,meiosis.chromosomes,meiosis.dna,meiosis.cells],["减Ⅱ中期",diploid/2,2,2]);
    assert.ok(mitosis.joined&&meiosis.joined);
    assert.ok(verifyConcept(lab).ok);
    const parameters={step:3};
    assert.equal(verifyExperiment({...lab,parameters,measurements:divisionCounts(diploid,3)}).ok,false);
  }
});
