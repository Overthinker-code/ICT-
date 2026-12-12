import assert from "node:assert/strict";
import test from "node:test";
import { leafLesson } from "./leaf.mjs";
import { leaf } from "../labs/leaf.mjs";

test("亮暗、夜间误解及光补偿点均有对应的首个场景",()=>{
  for(const [query,light] of [
    ["植物白天真的不呼吸吗？",80],
    ["植物是不是只有晚上才呼吸？",80],
    ["夜间绿叶也在进行光合作用吗？",0],
    ["弱光下，叶片为什么排出二氧化碳？",8],
    ["光补偿点的气体交换为零，说明两个过程都停止了？",20],
    ["什么是光补偿点？",20],
    ["讲一下净光合速率和细胞呼吸的关系。",80],
    ["Do plants respire during the day?",80],
  ]) {
    const scene=leafLesson(query);
    assert.equal(scene?.defaults.light,light,query);
    assert.match(scene.opening,/示意/);
  }
});

test("拒绝无法由单片叶示意模型承载的条件",()=>{
  for(const query of [
    "仙人掌晚上会吸收二氧化碳吗？","高温下光合作用和呼吸作用的关系，温度变化会怎样？",
    "已知呼吸速率为 6，光照下净光合速率为 9，计算总光合速率",
    "绿叶光照 5 小时会释放多少氧气？","线粒体和细胞质基质的区别","植物无氧呼吸和光合作用的关系",
    "光合作用释放的氧气来自哪里？","只用纯文字解释光补偿点",
  ]) assert.equal(leafLesson(query),null,query);
});

test("两视图和讲解使用同一气体收支，暗处、弱光和补偿点可区分",()=>{
  const scene=leafLesson("图解植物细胞的光合作用和呼吸作用。");
  const canvas={classList:{add(){}}, addEventListener(){}};
  const widget=leaf({
    scene, stage:{querySelector:()=>canvas}, status:{}, state:{...scene.defaults},
    canvasView:()=>()=>{}, control(){}, choice(){}, button(){return {};},
  });
  for(const [key,gross,net] of [["dark",0,-2],["dim",1,-1],["balance",2,0],["bright",4,2],["curve",2,0]]) {
    const readings=widget.render(widget.cues[key]());
    assert.deepEqual(readings,{gross,respiration:2,net});
  }
  for(let light=0;light<=100;light++){
    const leafView=widget.render({light,graph:0});
    assert.deepEqual(leafView,widget.render({light,graph:1}));
    assert.equal(Math.sign(leafView.net),Math.sign(light-20));
  }
});
