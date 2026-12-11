import test from "node:test";
import assert from "node:assert/strict";
import { physicsStatementPlan } from "./statement-plans.mjs";
import { checkedCommonSpeed } from "./spring-ramp-source.mjs";
import { models } from "./models.mjs";
import { evaluate } from "./service.mjs";

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

test("verifies magnetic signs and starts at the requested event",()=>{
  const q="正带电粒子 q/m=2 C/kg，沿 x 轴正向以 2 m/s 进入垂直纸面向里的 0.5 T 匀强磁场，停在转过 90 度时。";
  const plan=physicsStatementPlan(q);
  const particle=evaluate({...plan,output:"canvas"});
  assert.equal(particle.status,"ok");
  assert.equal(particle.scene.parameters.field,-.5);
  close(particle.measurements.t,Math.PI/2);
  close(particle.measurements.y,2);
  close(particle.measurements.radius,2);
  close(evaluate({...physicsStatementPlan(q.replace("正带电","负带电")),output:"canvas"}).measurements.y,-2);
  assert.equal(physicsStatementPlan(q+"之后碰管壁"),null);
});

test("flat spring replaces a hypothetical drop and conserves energy through rough track",()=>{
  const q="物块 2 kg 静止释放，光滑段的弹簧劲度系数 80 N/m、压缩量为 0.25 m。离开弹簧后进入动摩擦因数为 0.25 的粗糙水平面，g=10 m/s²。";
  const plan=physicsStatementPlan(q);
  const {exitSpeed,stopDistance}=evaluate({...plan,output:"canvas"}).measurements;
  close(exitSpeed,.25*Math.sqrt(40));
  close(stopDistance,.5);
  const result=models.spring_friction_track.solve(plan.parameters);
  const end=result.at(result.end);
  close(end.heat,2.5);
  close(end.speed,0);
  const withoutFriction=models.spring_friction_track.solve({...plan.parameters,friction:0});
  assert.equal(withoutFriction.at(0).stopDistance,null);
});

test("half-loop force direction and heat reflect actual field/time readings",()=>{
  const q="边长为0.60m的正方形金属框。水平对角线下方有垂直纸面向外的磁场。导线单位长度的电阻为5.0×10^-3Ω/m，t=0到t=4.0s，B(t)=0.40-0.05t。求 t=2.0s 时的安培力和焦耳热。";
  const plan=physicsStatementPlan(q);
  const artifact=evaluate({...plan,output:"canvas"});
  close(artifact.measurements.current,.75);
  close(artifact.measurements.force,-.135*Math.SQRT2);
  close(artifact.measurements.heat,.0135);
  const extended=models.faraday_half_loop.solve({...plan.parameters,fieldRate:0});
  assert.ok(extended.at(2).current===0 && extended.at(2).force===0);
});

test("spring crossing values are re-used only when both exit speeds independently agree",()=>{
  assert.equal(checkedCommonSpeed({incoming:1.2},"v-t图中A曲线终值标为2，B曲线终值标为0.8，t=t₀交点纵坐标为1。"),1);
  assert.equal(checkedCommonSpeed({incoming:1.2},"A曲线终值标为2，B曲线终值标为0.6，交点纵坐标为1。"),undefined);
  assert.equal(checkedCommonSpeed({incoming:1.2},"交点纵坐标为1。"),undefined);
});
