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

test("调灯和气体收支的口语表达按观测目标选取初态",()=>{
  for(const [q,light] of [
    ["关掉台灯后叶片还有呼吸作用吗？",0],
    ["打开光源以后绿叶为什么还在呼吸？",80],
    ["可调光照下叶片的净 CO₂ 吸收速率刚好为 0，意味着什么？",20],
    ["叶片的光合和呼吸速率相等时怎么看？",20],
    ["开灯后植物 CO₂ 净吸收为零，呼吸还在继续吗？",20],
  ])assert.equal(leafLesson(q)?.defaults.light,light,q);
  for(const q of ["叶片的光照为0勒克斯时，净吸收多少氧气？","开灯后仙人掌的呼吸和光合如何变化？","调节台灯亮度画电路图"])
    assert.equal(leafLesson(q),null,q);
});

test("调光按移动后的环境展示，分别讲清叶绿体和线粒体的贡献",()=>{
  for(const [q,light] of [
    ["一片绿叶从暗处移到阳光下，二氧化碳往哪边走？",80],
    ["将植物叶片从弱光下放进暗室，如何判断二氧化碳方向？",0],
    ["叶片从明亮处挪到黑暗中，还会吸收 CO₂ 吗？",0],
  ]){
    const lesson=leafLesson(q);
    assert.equal(lesson?.defaults.light,light,q);
    assert.match(lesson.opening,/叶绿体.*线粒体/);
    assert.match(lesson.opening,/二氧化碳/);
  }
  const neutral=leafLesson("开灯以后叶片既不吸收也不释放二氧化碳，是光合和呼吸都停了吗？");
  assert.equal(neutral.defaults.light,20);
  assert.match(neutral.opening,/光补偿点.*抵消/);
  const oxygen=leafLesson("这片树叶既不往外释放也不吸收氧气，能帮我找出它的光强吗？");
  assert.equal(oxygen.defaults.light,20);
  assert.match(oxygen.opening,/氧气正好供呼吸消耗/);
  assert.equal(leafLesson("植物的二氧化碳补偿点和光补偿点是一个意思吗？"),null);
});

test("光照置零与零净交换分别定位，气孔通气和气孔调节分开处理",()=>{
  for(const q of [
    "绿叶光强降至 0 后气孔处的氧气会往哪边走？",
    "把光照强度设为零，植物呼吸释放的 CO₂ 如何通过气孔？",
    "叶肉细胞进行光合作用，灯光调成 0% 后氧气怎么进出叶片？",
    "光照归零后叶片还会呼吸吗？",
  ]) {
    const scene=leafLesson(q);
    assert.equal(scene?.defaults.light,0,q);
    assert.equal(scene.steps[0][0],"dark");
    assert.match(scene.steps[0][2],/O₂ 净流入叶片，CO₂ 净流向外界/);
    if(q.includes("气孔"))assert.match(scene.opening,/气孔可通气.*净吸收 CO₂、净释放 O₂/);
  }
  for(const q of [
    "植物的光照为0.4时叶片怎么交换氧气？","叶片光照设为 0 时，已知呼吸速率 2 求净光合速率",
    "叶子光照为0 lux，测到多少氧气？","光照归零后叶片的气孔开度怎么变化，影响氧气交换吗？",
    "气孔关闭后绿叶还能吸收二氧化碳进行光合作用吗？",
    "光照强度设成 0.0 时绿叶的二氧化碳净吸收为 0.1",
  ])assert.equal(leafLesson(q),null,q);
});

test("快速往返拖动，气体方向与净读数、读屏文字一致",()=>{
  const scene=leafLesson("绿叶白天如何进行气体交换？");
  const status={},attrs={};
  const canvas={classList:{add(){}},addEventListener(){},setAttribute:(key,v)=>{attrs[key]=v;}};
  const widget=leaf({scene,stage:{ownerDocument:{documentElement:{dataset:{look:"mist"}}},querySelector:()=>canvas},status,
    state:{...scene.defaults},canvasView:()=>()=>{},control(){},choice(){},button(){return {};}});
  for(const light of [89,20,19,0,67,4,21,20,100,0]){
    const {net}=widget.render({light,graph:0});
    const text=net===0?"CO₂ 和 O₂ 净交换均为零":net>0?"净吸收 CO₂、净释放 O₂":"净释放 CO₂、净吸收 O₂";
    assert.ok(status.textContent.includes(text));
    assert.ok(attrs["aria-valuetext"].includes(text));
  }
});
