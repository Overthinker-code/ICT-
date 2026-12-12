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
  assert.match(artifact.explanation,/0\.75 A/);
  assert.match(artifact.explanation,/0\.0135 J/);
  assert.match(artifact.explanation,/0\.027 J/);
  assert.equal(physicsStatementPlan(q.replace("t=2.0s","t=8.0s")),null);
  const reversed=evaluate({...plan,parameters:{...plan.parameters,fieldStart:-.4,fieldRate:.05},output:"canvas"});
  assert.match(reversed.explanation,/方向为顺时针/);
  assert.match(reversed.explanation,/0\.027 J/);
});

test("rough surface starts at release; the same numbers give different speeds if friction starts later",()=>{
  const q="质量为 2 kg 的木块放在粗糙水平面上，劲度系数 200 N/m 的轻弹簧从原长压缩 0.3 m 后，由静止释放，木块与弹簧不相连。动摩擦因数为0.2，g=10 m/s²。画图看木块与弹簧分离时的速度和最终停下的位置。";
  const plan=physicsStatementPlan(q);
  assert.equal(plan.parameters.roughFromStart,1);
  const result=evaluate({...plan,question:q,output:"canvas"});
  assert.equal(result.status,"ok");
  close(result.measurements.exitSpeed,Math.sqrt(7.8));
  close(result.measurements.stopDistance,1.95);
  close(result.measurements.stopPosition,1.95);
  close(result.measurements.totalDistance,2.25);
  close(result.samples[1].t,Math.acos(-1/14)/10);
  close(result.samples[1].heat,1.2);
  close(result.samples[1].kinetic,7.8);
  close(result.samples.at(-1).heat,9);
  assert.match(result.explanation,/1\.95 m.*2\.25 m/);
  assert.doesNotMatch(result.explanation,/光滑段/);
  const revised=evaluate({scene:result.scene,changes:{roughFromStart:0},output:"canvas"});
  close(revised.measurements.exitSpeed,3);
  close(revised.measurements.stopDistance,2.25);
  close(revised.measurements.totalDistance,2.55);
  close(evaluate({scene:revised.scene,reset:true,output:"canvas"}).measurements.stopPosition,1.95);
  const unknown=q.replace("粗糙水平面","水平面");
  assert.equal(physicsStatementPlan(unknown),null);
  assert.equal(evaluate({...plan,question:unknown,output:"canvas"}).status,"needs_clarification");
  const smooth=q.replace("粗糙水平面","光滑水平面，过原长后粗糙的轨道");
  assert.equal(physicsStatementPlan(smooth).parameters.roughFromStart,0);
  const variant=physicsStatementPlan(q.replace("0.3 m","25 cm").replace("2 kg","1.5 kg"));
  close(variant.parameters.compression,.25);
  const newResult=evaluate({...variant,output:"canvas"});
  close(newResult.measurements.exitSpeed,Math.sqrt(200*.25**2/1.5-2*.2*10*.25));
  close(newResult.measurements.stopPosition,200*.25**2/(2*.2*1.5*10)-.25);
});

test("all-rough contact may stall short, just reach the natural length, or never start",()=>{
  const solve=friction=>models.spring_friction_track.solve({mass:2,stiffness:200,compression:.3,friction,g:10,roughFromStart:1});
  const short=solve(2.1),touch=solve(1.5),held=solve(3);
  assert.equal(short.events.some(e=>e.label==="弹簧恢复原长"),false);
  assert.equal(short.at(0).exitSpeed,null);
  close(short.at(short.end).x,-.12);
  close(short.at(short.end).springEnergy,1.44);
  assert.equal(touch.separates,false);
  assert.equal(touch.reaches,true);
  close(touch.at(touch.end).x,0);
  assert.equal(held.end,0);
  close(held.at(0).x,-.3);
  close(held.at(0).heat,0);
  assert.equal(solve(0).at(0).stopPosition,null);
  for (const mu of [0,.2,.63,1.499,1.5,1.501,2.1,3]){
    const trajectory=solve(mu);
    let previous=-.3;
    for(let i=0;i<=120;i++){
      const r=trajectory.at(trajectory.end*i/120);
      close(r.kinetic+r.springEnergy+r.heat,9);
      assert.ok(r.speed>=0 && r.x>=previous-1e-10);
      previous=r.x;
    }
  }
});

test("spring crossing values are re-used only when both exit speeds independently agree",()=>{
  assert.equal(checkedCommonSpeed({incoming:1.2},"v-t图中A曲线终值标为2，B曲线终值标为0.8，t=t₀交点纵坐标为1。"),1);
  assert.equal(checkedCommonSpeed({incoming:1.2},"A曲线终值标为2，B曲线终值标为0.6，交点纵坐标为1。"),undefined);
  assert.equal(checkedCommonSpeed({incoming:1.2},"交点纵坐标为1。"),undefined);
});

const releaseQuestion="全程粗糙的水平面上，1kg 木块与弹簧不相连，劲度系数为50N/m，压缩8cm后从静止释放。动摩擦因数为0.2，g=10m/s²。问能否分离。";
test("negation before the spring or block keeps the unilateral contact constraint",()=>{
  const setup="质量为 1 kg 的物块在粗糙水平面上，轻弹簧劲度系数 100 N/m，被压缩 0.2 m 后从静止释放。动摩擦因数为 0.1，g=10 m/s²。";
  for (const term of ["物块不和弹簧连接","滑块并未与轻质弹簧相连","弹簧没有跟木块固定在一起","木块与弹簧不连接"]) {
    const question=setup+term+"。画一下运动，说明停点。";
    const plan=physicsStatementPlan(question);
    assert.equal(plan?.type,"spring_friction_track",term);
    const result=evaluate({...plan,question,output:"canvas"});
    assert.equal(result.status,"ok",term);
    close(result.measurements.exitSpeed,Math.sqrt(3.6));
    close(result.measurements.stopPosition,1.8);
  }
  for (const term of ["物块和弹簧连接","弹簧与滑块相连","物块不和弹簧连接，另加水平外力"]) {
    assert.equal(physicsStatementPlan(setup+term+"，求离开弹簧时的速度。"), null, term);
  }
});
test("static friction determines release, kinetic friction determines travel",()=>{
  for(const coefficient of [.2,.35,.4,.5]){
    const statement=releaseQuestion+"静摩擦因数为"+coefficient+"。";
    const plan=physicsStatementPlan(statement);
    assert.equal(plan.parameters.staticFriction,coefficient);
    const result=evaluate({...plan,question:statement,output:"canvas"});
    const held=coefficient>=.4;
    assert.equal(result.duration===0,held);
    close(result.measurements.stopPosition,held?-.08:0);
    close(result.samples.at(-1).heat,held?0:.16);
    if(held)assert.match(result.explanation,/没有超过最大静摩擦力/);
  }
  const aliases=releaseQuestion.replace("动摩擦因数为0.2","μs=0.6，μk=0.2");
  const plan=physicsStatementPlan(aliases);
  assert.equal(plan.parameters.staticFriction,.6);
  const late=aliases.replace("全程粗糙的水平面上","水平面在原长前光滑，恢复原长后才粗糙");
  const result=evaluate({...physicsStatementPlan(late),question:late,output:"canvas"});
  close(result.measurements.exitSpeed,Math.sqrt(.32));
  close(result.measurements.stopDistance,.08);
  assert.equal(physicsStatementPlan(aliases.replace("μs=0.6","μs=0.1")),null);
});

test("reject uncertain transitions, a final rest state and unsupported constraints",()=>{
  for(const q of [
    releaseQuestion.replace("从静止释放","向右运动直至静止"),
    releaseQuestion.replace("从静止释放","初速度为0.5m/s向右运动"),
    releaseQuestion.replace("全程粗糙的水平面上","粗糙水平面上，从原长后0.25m才有摩擦"),
    releaseQuestion.replace("全程粗糙的水平面上","粗糙水平面上，原长右侧0.1米是粗糙路面的起点"),
    releaseQuestion.replace("全程粗糙的水平面上","水平面上，原长处是光滑与粗糙的分界"),
    releaseQuestion.replace("全程粗糙的水平面上","粗糙水平面上有两个木块"),
    releaseQuestion.replace("8cm","-8cm"),releaseQuestion+"受推力2N。",
    releaseQuestion.replace("因数为0.2","因数为0.2和0.3"),
    releaseQuestion+"最大静摩擦力为5N。"
  ])assert.equal(physicsStatementPlan(q),null,q);
  const contradict=releaseQuestion.replace("从静止释放","初速度为0.5m/s向右运动");
  assert.equal(evaluate({...physicsStatementPlan(releaseQuestion),question:contradict,output:"canvas"}).status,"needs_clarification");
  assert.ok(physicsStatementPlan(releaseQuestion.replace("从静止释放","初速度为0m/s")));
  assert.equal(physicsStatementPlan(releaseQuestion.replace("全程粗糙的水平面上","粗糙水平面上，恢复原长后仍有摩擦")).parameters.roughFromStart,1);
});

test("a fully specified compression and return uses the measured event, not guessed contact settings",()=>{
  const q="A 质量 m=0.2 kg，在光滑水平面，B 与轻质弹簧连接，v0=6 m/s，t=0.2s 两块共速，v1=5m/s，xA=0.36m。0.4s 时分离。A 经过粗糙斜面返回再次碰撞，两次最高点相同，sin37°=0.6。";
  const plan=physicsStatementPlan(q);
  assert.equal(plan.type,"spring_ramp_return");
  const answer=evaluate({...plan,question:q,output:"canvas"});
  assert.equal(answer.status,"ok");
  close(answer.measurements.exactCompression,.768);
  close(answer.measurements.firstSpringEnergy,3);
  assert.match(answer.html,/data-track-version/);
  const other=physicsStatementPlan(q.replace("m=0.2","m=0.5").replace("0.2s","0.1s").replace("0.4s","0.2s").replace("0.36m","0.18m"));
  assert.equal(other.parameters.mass,.5);
  assert.equal(other.parameters.peakTime,.1);
  assert.equal(physicsStatementPlan(q.replace("0.4s","0.3s")),null);
  assert.equal(physicsStatementPlan(q.replace("v1=5m/s","")),null);
});
