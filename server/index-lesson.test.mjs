import test from "node:test";
import assert from "node:assert/strict";
import { indexLesson } from "./index-lesson.mjs";
import { checkDiscreteFrame, auditDiscrete } from "./discrete-audit.mjs";
import { composeStage } from "./stage-tool.mjs";
import { updateDiscrete } from "./discrete-tool.mjs";
import { sceneAffinity, stagePrompt } from "./scene-affinity.mjs";
import { narrationGuide } from "./scene-narration.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { indexRange } from "../labs/index-path.mjs";

const sample = "B+ 树根键 10、35，叶页[2,4]→[7,8]→[10,12]→[20,30]→[35,36]→[48]，范围扫描 [5,35]";
const source = indexLesson(sample).input.source;
test("点查、开闭端点、SQL 与给定页链保留原始输入；不把不支持的任务降级为点查", () => {
  const lesson = indexLesson("三级 B+ 树，根分隔键为 18、41，依次查询 18、17、41、42");
  assert.deepEqual(lesson.input.source.queries,[18,17,41,42]);
  assert.deepEqual(lesson.input.source.separators,[18,41]);
  assert.equal(lesson.defaults.query,18);
  assert.equal(indexRange([18,41],1,true),"18 ≤ k < 41");
  assert.equal(indexRange([18,41],1,false),"18 < k ≤ 41");
  assert.deepEqual(source.pages,[[[2,4],[7,8]],[[10,12],[20,30]],[[35,36],[48]]]);
  for (const [question,range,bounds] of [
    ["B+ tree root 12, scan where id between -3 and 9",[-3,9],"[]"],
    ["B＋ 树，根节点为 0、18，查找 -3 ≤ k < 17",[-3,17],"[)"],
    ["B+ 树，范围查询 ( 7，28 ]",[7,28],"(]"],
    ["B+ 树索引，根为 [9,20]，范围从 4 至 12（左闭右开）",[4,12],"[)"],
  ]) {
    const src=indexLesson(question)?.input.source;
    assert.deepEqual(src?.range,range,question);
    assert.equal(src.bounds,bounds);
  }
  for (const q of ["B+ 树插入 20，根键 16","B+ 树查询某区间","四阶 B+ 树查询 14","B+ 树反向扫描 [1,9]",
    "B+ 树根 12，范围查询 [18,1]","B+ 树查询 2.4","B+树根 5，查找 2 外加 17","B 树查找 10"]) assert.equal(indexLesson(q),null,q);
});

test("范围扫描沿链逐页访问，抵达或越过唯一上界即停，读数由独立有序表核对", () => {
  for (const rule of ["right","left"]) {
    const separators=rule==="right"?[10,35]:[8,30];
    for (const bounds of ["[]","()","[)","(]"]) {
      for (const lo of [-4,2,4,6,8,9,10,12,17,20,30,33,35,36,43,48,52]) {
        for (const hi of [lo,lo+1,lo+8,lo+17,60]) {
          const src={...source,range:[lo,hi],bounds,separators,rule};
          const model=discreteModel(src);
          const rows=Array.from({length:model.scan.last+1},(_,cursor)=>model.frame({cursor}));
          const last=rows.at(-1);
          const expected=src.pages.flat(2).filter(n=>(bounds[0]==="("?n>lo:n>=lo)&&(bounds[1]===")"?n<hi:n<=hi));
          assert.deepEqual(last.results,expected);
          for(const f of rows) {
            assert.equal(f.read.pages, f.cursor+1);
            checkDiscreteFrame({source:src},{cursor:f.cursor},f.read);
            assert.deepEqual(f.results,expected.slice(0,f.read.hits));
          }
        }
      }
    }
  }
  const model=discreteModel(source);
  assert.deepEqual(model.scan.final.results,[7,8,10,12,20,30,35]);
  assert.equal(model.scan.final.read.pages,7);
  for (const patch of [{pages:8},{leaf:6},{hits:6}])
    assert.throws(()=>checkDiscreteFrame({source},{cursor:6},{...model.scan.final.read,...patch}));
});

test("范围扫描在云端规划、实测值、讲解和修订之间保持同一组端点与原始页",()=>{
  const focus=sceneAffinity(sample);
  assert.equal(focus.kind,"index");
  assert.match(stagePrompt(focus),/bounds/);
  const output=composeStage({title:"检索页链",discrete:source},undefined,sample);
  assert.equal(output.verification?.ok,true);
  assert.equal(output.verified.evidence.final.read.hits,7);
  assert.match(narrationGuide(output.verified),/沿链/);
  const lab=indexLesson(sample);
  assert.equal(auditDiscrete(lab.input,lab.defaults).ok,true);
  for(const patch of [{bounds:"[)"},{range:[0,35]},{range:undefined,bounds:undefined,queries:[5,35]},{pages:undefined}]) {
    const wrong=composeStage({title:"数据不一致",discrete:{...source,...patch}},undefined,sample);
    assert.ok(wrong.error);
  }
  const prior={input:lab.input,state:{cursor:5}};
  const point=updateDiscrete(prior,{discrete:{queries:[8]}});
  assert.deepEqual(discreteModel(point).defaults,{query:8});
  const next=updateDiscrete({input:{source:point},state:{query:8}},{discrete:{range:[4,17]}});
  assert.deepEqual(discreteModel(next).defaults,{cursor:0});
  assert.deepEqual(discreteModel(next).scan.final.results,[4,7,8,10,12]);
});

test("拒绝混用两种入口、伪造推演结果、越界游标或模糊边界",()=>{
  for(const patch of [{queries:[7]},{range:[6,3]},{range:[1.2,3]},{bounds:"[["},{range:[]},
    {range:undefined},{initial:7},{cursor:0},{pages:[]},{scan:{results:[1]}}])
    assert.throws(()=>discreteModel({...source,...patch}));
});

test("拖动区间时沿同一页链重新查根，结果、页数、停止位置与固定区间一致",()=>{
  const question="数据库上千万条订单，为什么 B+ 树索引适合范围查找？想拖动范围，看从根到叶子再沿链表扫描的路径。";
  const lab=indexLesson(question);
  const src=lab.input.source;
  assert.equal(src.adjustable,true);
  assert.match(lab.opening,/为例/);
  assert.equal(auditDiscrete(lab.input,lab.defaults).ok,true);
  assert.equal(auditDiscrete(lab.input,{...lab.defaults,upper:41}).ok,false);
  for (const bounds of ["[]","[)","(]","()"]) {
    const current={...src,bounds};
    const dynamic=discreteModel(current);
    const {min,max}=dynamic.controls[0];
    for(let lower=min; lower<=max; lower+=3) {
      for(let upper=lower; upper<=max; upper+=4) {
        const state = {lower,upper};
        const frame = dynamic.frame(state);
        const fixed=discreteModel({...current,adjustable:false,range:[lower,upper]});
        assert.deepEqual(frame.results,fixed.scan.final.results);
        assert.deepEqual(frame.read,fixed.scan.final.read);
        checkDiscreteFrame({source:current},state,frame.read);
      }
    }
  }
  const model=discreteModel(src);
  const data=model.frame({lower:20,upper:40});
  assert.deepEqual(data.read,{route:2,leaf:5,hits:4,pages:5});
  assert.deepEqual(data.results,[20,25,30,35]);
  assert.throws(()=>model.frame({lower:41,upper:40}));
  assert.throws(()=>checkDiscreteFrame({source:src},{lower:20,upper:39},{...data.read,pages:4}));
  const explicit=indexLesson("B+树根分隔键 15、39，扫描 (8,43]，拖动范围比较命中情况");
  assert.deepEqual(explicit.input.source.separators,[15,39]);
  assert.deepEqual(explicit.defaults,{lower:8,upper:43});
  assert.equal(explicit.input.source.bounds,"(]");
  const updated=updateDiscrete({input:lab.input,state:{lower:30,upper:40}},{discrete:{bounds:"[]"}});
  assert.deepEqual(updated.range,[30,40]);
  assert.equal(discreteModel(updated).scan.final.read.hits,3);
});
