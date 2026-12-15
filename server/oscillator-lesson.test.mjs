import assert from "node:assert/strict";
import test from "node:test";
import { oscillatorLesson as plan } from "./oscillator-lesson.mjs";
import { evaluate } from "../physics-mcp/service.mjs";

test("hanging at rest requires an explicit intervention for motion; the explanation marks it as an example",()=>{
  const s=plan("物体挂在竖直弹簧下静止，为什么振动时不能从原长算位移？画运动看看。");
  assert.equal(s.args.parameters.vertical,1);
  assert.equal(s.body.split("\n\n").length,3);
  assert.match(s.body,/不会自行振动/);assert.match(s.body,/示例再将它拉开/);
  const result=evaluate(s.args);
  assert.equal(result.status,"ok");assert.match(result.html,/data-oscillator/);
});

test("natural length, static equilibrium and given amplitude are distinct initial conditions",()=>{
  const base="1kg物块挂在竖直弹簧下，劲度系数200N/m，g=10m/s²，";
  assert.equal(plan(base+"从原长静止释放，观察振动。").args.parameters.displacement,-.05);
  assert.equal(plan(base+"从平衡位置向下拉2cm后释放，观察振动。").args.parameters.displacement,.02);
  assert.ok(Math.abs(plan(base+"从原长向下拉2cm后释放，观察振动。").args.parameters.displacement+.03)<1e-10);
  assert.equal(plan(base+"从平衡位置静止释放，观察振动。").args.parameters.displacement,0);
  const horizontal=plan("水平弹簧振子，m=1kg，k=100N/m，振幅10cm，求周期和能量。");
  assert.equal(horizontal.args.parameters.vertical,0);
  assert.equal(horizontal.args.parameters.displacement,.1);
  assert.match(horizontal.body,/0\.5 J/);
});

test("unsupported and contradictory questions stay out of the one-body oscillator",()=>{
  for(const q of ["水平弹簧振子，振幅10cm，求周期","水平弹簧振子，m=1kg，k=100N/m，振幅-10cm",
    "斜面上的弹簧有摩擦，求振动周期","两个弹簧振子耦合振动，展示受力",
    "画水平弹簧振子的碰撞和能量变化","竖直弹簧振子不要画布，只用文字","水平弹簧振子，m=1kg，k=100N/m，原长4cm，振幅12cm",
    "弹簧与木块不连接，观察原长处分离后的动能","水平弹簧振子，m=1kg，k=100N/m，求动能"])
    assert.equal(plan(q),null,q);
});

test("水平理想弹簧的任意两项独立读数反推其余量，质量只用于演示时明确标出",()=>{
  for(const facts of ["k=300 N/m，压缩4厘米","劲度系数300牛每米，拉力12牛","k=300N/m，储能0.24J",
    "伸长40mm，弹力12N","形变量0.04米，弹性势能0.24焦耳","弹力12N，势能0.24J"]){
    const p=plan("理想弹簧，"+facts+"，讲解形变量、弹力和储能。");
    assert.ok(p,facts);
    const s=evaluate(p.args);
    assert.equal(s.status,"ok");
    assert.ok(Math.abs(s.defaults.stiffness-300)<1e-8);
    assert.ok(Math.abs(s.defaults.displacement-(facts.includes("压缩")?-.04:.04))<1e-10);
    assert.match(p.body,/12 N.*0\.24 J/);
    assert.match(p.body,/画布另取 1 kg/);
    assert.ok(Math.abs(s.samples[0].elastic-.24)<1e-9);
  }
});
test("周期依赖质量，禁止通过默认质量求周期或通过默认形变求能量",()=>{
  const p=plan("水平弹簧振子，m=2kg，k=200N/m，x=3cm，求回复力、周期和储能。");
  assert.match(p.body,/6 N.*0\.09 J/);
  assert.match(p.body,/0\.628319/);
  assert.doesNotMatch(p.body,/画布另取/);
  for(const text of ["弹簧k=200N/m伸长3cm，求周期","弹簧劲度系数200N/m，求弹力","弹簧压缩2cm，求储能",
    "弹簧k=10000N/m，压缩3cm，求弹力","弹簧伸长0米，弹力12N，求劲度系数","竖直弹簧伸长3cm，弹力6N，求周期",
    "水平弹簧振子，m=1kg，k=100N/m，弹性势能多少？","两个弹簧串联，劲度系数100N/m，伸长2cm，求弹力"])
    assert.equal(plan(text),null,text);
});
