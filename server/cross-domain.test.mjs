import test from "node:test";
import assert from "node:assert/strict";
import { conceptLab } from "./concept-lab.mjs";
import { liveConcept, verifyConcept } from "./experiment-probes.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { instrumentIntent } from "./instrument-lesson.mjs";
import { solarRoofModel, eveningDesign } from "../labs/solar-roof.mjs";
import { sliceReadings } from "./slice.mjs";

test("跨领域实验会复核关键帧，拒绝被改写的数值",()=>{
  for(const [q,kind,key] of [
    ["两颗星的两条谱线怎样给出质量比？","binaryStar","velocityA"],
    ["用两块正透镜做望远镜，如何看清月面？","telescope","lunar"],
    ["校园光伏的楼间距和储能对购电量的影响？","solarRoof","purchased"],
  ]){
    const lesson=conceptLab(q);
    assert.equal(lesson?.kind,kind);
    const report=verifyConcept(lesson);
    assert.ok(report.ok && report.checked && report.samples>=4);
    const parameters=lesson.defaults;
    const {measurements}=liveConcept(kind,lesson.input,parameters);
    measurements[key]+=1;
    assert.equal(verifyExperiment({kind,parameters,measurements}).ok,false);
  }
});

test("光伏选址先找整米可行边界，再在该处找最小整千瓦时增容",()=>{
  const s={hour:20,season:0,latitude:30,height:14,gap:17,capacity:30};
  const d=eveningDesign(s);
  assert.equal(d.gap,18);
  assert.equal(d.capacity,35);
  const demand=(gap,capacity)=>solarRoofModel({...s,gap,capacity}).readings.evening;
  assert.ok(demand(17,100)>4);
  assert.ok(demand(18,34)>0);
  assert.equal(demand(18,35),0);
  assert.equal(eveningDesign({...s,height:30,latitude:55}),null);
});

test("平移平面族的分段面积与三维求交吻合，其他法向不套用",()=>{
  for(const a of [.5,2,7]){
    const lab=conceptLab("棱长为"+a+"厘米的正方体，平面 x+y+z=t 截面积何时最大？");
    assert.ok(lab.input.diagonalFamily);
    for(let i=0;i<=100;i++){
      const u=3*a*Math.min(i,100-i)/100;
      const area=Math.sqrt(3)/2*(u*u-3*Math.max(0,u-a)**2);
      assert.ok(Math.abs(sliceReadings({...lab.defaults,position:i}).area-area)<1e-8);
    }
  }
  assert.ok(!conceptLab("棱长为2的正方体，平面2x+y+z=t截面积何时最大？"));
});

test("区分教学场景、非目标光路和受限机构",()=>{
  assert.equal(conceptLab("Transformer 翻译实验，为什么解码器需要因果掩码？")?.kind,"transformer");
  assert.equal(instrumentIntent("主虹与副虹的颜色顺序为何相反？画出光的折射和内反射。"),undefined);
  assert.equal(conceptLab("曲柄摇杆两个换向点为什么不是相隔半圈？雨刮器的急回现象怎么产生的？")?.kind,"linkage");
  assert.ok(!conceptLab("偏置曲柄滑块的急回特性如何计算"));
});
