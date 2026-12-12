import test from "node:test";
import assert from "node:assert/strict";
import { windowLabLesson } from "./window.mjs";
import { windowReadings,windowLayout,windowSection,windowPreset } from "../labs/window.mjs";
import { conceptLab,buildConceptArtifact,readConceptScene,conceptLesson } from "./concept-lab.mjs";

const prompt="从水面下看到的天空为什么像一个圆形窗口？画给我看，最好能拖动光线。";
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" != "+y);
const deg=Math.PI/180;

test("水下圆窗优先于一般折射，保留四个讲解动作和对应物理量",()=>{
  for(const q of [prompt,"鱼从水下往上看为什么天空是个圆？","水下仰望时，圆窗外为何发生全反射？","斯涅尔窗和折射率有什么关系？"]){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"windowLab",q);
    assert.deepEqual(conceptLesson(lab,"lab").steps.map(step=>step.actions[0].key),["window","edge","reflection","depth"]);
    const artifact=buildConceptArtifact(lab);
    assert.equal(artifact.quantities.radius.unit,"m");
    assert.deepEqual(readConceptScene(artifact.html).defaults,lab.defaults);
  }
});

test("光路可逆，临界线上空气侧掠射，线外不报告虚构的空气角",()=>{
  for(const index of [1.1,1.333,4/3,1.5,1.8]){
    const s={depth:2,index,bearing:0,angle:0};
    const m=windowReadings(s);
    near(Math.sin(m.critical*deg),1/index);
    near(m.aperture,2*m.critical);
    near(m.radius,2*Math.tan(m.critical*deg));
    for(const fraction of [0,.12,.44,.8,.99,1]){
      const r=windowReadings({...s,angle:m.critical*fraction});
      assert.equal(r.reflected,0);
      near(Math.sin(r.skyAngle*deg),index*Math.sin(m.critical*fraction*deg));
    }
    const edge=windowReadings({...s,...windowPreset("edge",s)});
    assert.equal(edge.skyAngle,90);
    const beyond=windowReadings({...s,...windowPreset("reflection",s)});
    assert.equal(beyond.reflected,1);
    assert.ok(!("skyAngle" in beyond));
    const deeper=windowReadings({...s,...windowPreset("depth",s),bearing:73});
    near(deeper.aperture,m.aperture);near(deeper.radius,2*m.radius);
  }
});

test("所有屏宽和水深的剖面光线偏角正确，拖动横坐标反算不跳变",()=>{
  for(const [w,h] of [[305,360],[469,364],[538,244],[670,301],[850,364]]){
    const {side,sky}=windowLayout(w,h);
    assert.ok(sky.y>=sky.r&&sky.y+sky.r<h);
    for(const depth of [.25,2,4,8])for(const index of [1.1,1.333,1.8]){
      let last=-1;
      for(let angle=0;angle<=82;angle++){
        const s={depth,index,angle},section=windowSection(side,s);
        assert.ok(section.offset>last);
        last=section.offset;
        near(section.angleAt(section.offset),angle);
        near(Math.atan(section.offset/section.px)/deg,angle);
        assert.ok(section.cx+section.offset<side.width-9);
        assert.ok(section.px+section.surface<side.height-26);
      }
    }
    const s={depth:2,index:1.333,angle:33};
    near(windowSection(side,{...s,depth:4}).px,2*windowSection(side,s).px);
  }
});

test("追问能单独修改观察深度、折射率或偏角，不抢数值求解、纯文和其它光学问题",()=>{
  const first=windowLabLesson(prompt);
  const next=windowLabLesson("那潜得更深呢？",first);
  assert.equal(next.defaults.depth,4);
  const high=windowLabLesson("把折射率调到1.5",next);
  assert.equal(high.defaults.index,1.5);
  assert.equal(high.defaults.depth,4);
  const outside=windowLabLesson("把水下偏角改成70°",high);
  assert.equal(outside.defaults.angle,70);
  assert.match(outside.opening,/倒影/);
  assert.equal(windowLabLesson("再把深度调到150厘米",outside).defaults.depth,1.5);
  for(const q of ["水下折射率 4/3，求圆窗的半径","水下看鱼缸玻璃窗为什么反光","水下看天空，双层油膜如何改变圆窗",
    "只用文字讲斯涅尔窗","不要画图，讲讲水底看天空为什么像天窗","水面下筷子怎么看起来弯了",
    "水面下能看见天空，为什么压强和水深有关？","池子里潜水，为什么太阳是圆的","水下摄影怎么拍到圆窗",
    "全反射的条件是什么？","从空气中看水下，为什么水变浅了？","那如果把玻璃折射率调到1.5","再把折射率调到0.9",
    "把水下偏角改成90度","再把水深调到100米","折射率改成1.4，给我计算折射角","那折射率是怎么定义的？",
    "再把折射率改成1.45，但折射率保持不变","那窗外下雨会怎样？","那深度学习怎么解释物理学？"]){
    assert.equal(windowLabLesson(q,first),null,q);
  }
  assert.equal(windowLabLesson("那把折射率改成1.5呢？"),null);
});
