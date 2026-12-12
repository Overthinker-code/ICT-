import test from "node:test";
import assert from "node:assert/strict";
import { capillaryLesson } from "./capillary.mjs";
import { capillaryLayout,capillaryReadings,contactTangent,meniscus,water } from "../labs/capillary.mjs";
import { conceptLab,conceptLesson,buildConceptArtifact,readConceptScene } from "./concept-lab.mjs";
import { deriveObservation } from "./scene-observation.mjs";

const q="我想看毛细管里水面为什么会升高，能换不同的内径并看到液面弯曲的形状吗？";
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+" ≠ "+b);

test("水槽、接触角和两种管径使用同一组静态数据",()=>{
  const lab=conceptLab(q);
  assert.equal(lab.kind,"capillary");
  assert.deepEqual(lab.defaults,{bore:.5,reference:1,contact:30});
  const art=buildConceptArtifact(lab),saved=readConceptScene(art.html);
  assert.deepEqual(saved.input,lab.input);
  assert.deepEqual(conceptLesson(lab,"bridge").steps.map(x=>x.actions[0].key),["surface","narrow","wide","reverse"]);
  for(const s of [saved.defaults,...Object.values(saved.input)]){
    assert.deepEqual(deriveObservation(saved,s),capillaryReadings(s));
  }
  const {narrow,wide,reverse}=saved.input;
  const a=capillaryReadings(narrow),b=capillaryReadings(wide);
  near(a.rise,2*b.rise);near(a.pressure,2*b.pressure);near(2*a.sag,b.sag);
  assert.equal(wide.bore,reverse.bore);
  assert.ok(capillaryReadings(reverse).rise<0);
  assert.match(lab.steps[2][2],/曲率更大.*高.*?差更小|曲率更大.*落差更小/);
});

test("静水平衡和有符号拉普拉斯压差相符，90° 时严格为零",()=>{
  for(let i=30;i<=150;i+=3)for(let contact=0;contact<=180;contact++){
    const bore=i/100,d=bore/1000,s={bore,contact,reference:.8};
    const r=capillaryReadings(s);
    const force=water.sigma*Math.PI*d*Math.cos(contact*Math.PI/180);
    const weight=water.density*water.g*Math.PI*(d/2)**2*r.rise/1000;
    near(force,weight,1e-12);
    near(r.pressure,water.density*water.g*r.rise/1000);
    near(r.referenceRise*.8,r.rise*bore);
    near(r.sag,meniscus(bore,contact,0));
    assert.equal(Math.sign(r.rise),Math.sign(90-contact));
    assert.equal(Math.sign(r.sag),Math.sign(90-contact));
    if(contact===90)assert.deepEqual(r,{rise:0,referenceRise:0,pressure:0,sag:0});
  }
  for(const bore of [0,.29,1.501,NaN,Infinity]){
    assert.deepEqual(capillaryReadings({bore,reference:.5,contact:35}),{});
  }
});

test("等比例的截面为圆弧，切线和向下管壁经过液体量角",()=>{
  for(const diameter of [.3,.75,1.5])for(const angle of [0,10,30,45,60,89.99999,90,90.0001,120,135,150,179,180]){
    const v=contactTangent(angle),a=angle*Math.PI/180,r=diameter/2;
    near(Math.hypot(v.x,v.y),1);near(v.y,Math.cos(a));assert.ok(v.x<=0);
    near(meniscus(diameter,angle,1),0);near(meniscus(diameter,angle,-1),0);
    for(let i=-20;i<=20;i++){
      const x=i/20,y=meniscus(diameter,angle,x)/r;
      near(meniscus(diameter,angle,-x)/r,y);
      // The meridian has radius r/|cos θ| and centre y = −r tan θ
      // in coordinates measured downwards from the contact line.
      near((x*Math.cos(a))**2+(y*Math.cos(a)+Math.sin(a))**2,1);
    }
    // Direction from the right wall toward a neighbouring surface point.
    const dx=-1e-9*r,dy=meniscus(diameter,angle,1-1e-9);
    near(dx/Math.hypot(dx,dy),v.x,3e-5);
    near(dy/Math.hypot(dx,dy),v.y,3e-5);
  }
});

test("窄窗和宽窗显示范围覆盖最湿润及最疏水的细管，放大镜不改变两轴比例",()=>{
  for(const [w,h] of [[290,415],[320,445],[458,475],[499,336],[620,388],[860,410]]){
    for(const bore of [.3,.5,1.5])for(let contact=0;contact<=180;contact+=5){
      const s={bore,reference:.4,contact},g=capillaryLayout(w,h,s);
      const {rise,sag}=capillaryReadings(s);
      const level=g.middle-rise*g.vertical;
      assert.ok(level>g.gripY+12&&level<g.height-24);
      assert.ok(g.knobY>=g.top+43&&g.knobY<=g.top+g.rh-42);
      assert.ok(g.knobX>g.right+8&&g.knobX<w-8);
      near(2*g.radius/g.scale,bore);
      const center=g.detailY+sag*g.scale;
      assert.ok(center>=g.top+32&&center<=g.top+g.rh-45);
    }
  }
});

test("接续修改保留给定直径与角度，血管、温度计、浸润速度或其它液体不套水的参数",()=>{
  const sample="两根毛细管内径分别为0.4 mm 和0.08厘米，接触角是40°，我想看水面升降和形状对比。";
  const s=capillaryLesson(sample);
  assert.deepEqual(s.defaults,{bore:.4,reference:.8,contact:40});
  const hydrophobic=capillaryLesson("那把接触角调到一百二十度",s);
  assert.deepEqual(hydrophobic.defaults,{bore:.4,reference:.8,contact:120});
  const swap=capillaryLesson("把 A 管内径加倍",hydrophobic);
  assert.deepEqual(swap.defaults,{bore:.8,reference:.8,contact:120});
  assert.equal(capillaryLesson("那把 B 管的内径调为1.1毫米",swap).defaults.reference,1.1);
  assert.deepEqual(capillaryLesson("让第二根管的内径减半",swap).defaults,{bore:.8,reference:.4,contact:120});
  assert.equal(capillaryLesson("那换成完全不浸润的管壁",swap).defaults.contact,180);
  assert.equal(capillaryLesson("那换成完全浸润的管壁",swap).defaults.contact,0);
  for(const prompt of [
    "演示毛细血管里血液的流动","讲解植物根毛的毛细现象","只用文字说明毛细管里水面为什么升高",
    "毛细管内径为1mm，水的上升速度多快？","展示两支温度计的毛细管变化","毛细管插进水银中为什么液面下降",
    "油的毛细现象如何演示","换一根方管会有怎样的毛细效果？","毛细管里酒精的液面为什么上升",
    "内径0.1mm毛细管，接触角是60°，演示水柱升高","已知半径，计算毛细升高的最大高度",
    "调一下接触角到200度","把接触角调为30°，换疏水表面","接触角不变，那改成接触角80°行吗？",
    "水受到压强后，密封细管内水柱为什么升高？","再把毛细管内径调成5毫米","毛细作用和虹吸的区别是什么？"
  ])assert.equal(capillaryLesson(prompt,s),null,prompt);
  assert.equal(conceptLab("两支液体温度计只是毛细管粗细不一样，升高相同温度后为什么读数都一样？演示给我看。").kind,"expansion");
});
