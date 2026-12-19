import assert from "node:assert/strict";
import test from "node:test";
import {rollingRaceLesson,rollingComparison,verifyRollingTurns} from "./rolling-race.mjs";
import {stripCanvasCues} from "../shared/canvas-lesson.mjs";
import {rollingRaceReadings,surfaceSnapshot,rollingAnglePatch} from "../labs/rolling-race.mjs";
import {conceptLab,conceptLesson,buildConceptArtifact} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";

const original="两个半径一样的圆盘和圆环一起沿斜面滚下，谁先到底？请在同一条斜面上让我比较它们的转动、位移和用时。";
const all="均匀实心球、实心圆柱和薄壁圆筒沿斜面一起滚下，倾角30度，坡长5米，半径20厘米，取g=10m/s²。";
const near=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps*Math.max(1,Math.abs(b)),a+" ≠ "+b);
const sample=(lab,params={})=>rollingRaceReadings({...lab.defaults,...params},lab.input);

test("a race produces linked analytic snapshots, not constant-speed or sliding tracks",()=>{
  const plan=conceptLab(original);
  assert.equal(plan.kind,"rollingRace");
  assert.deepEqual(plan.input.bodies,["disk","ring"]);
  const race=sample(plan);
  const frame=sample(plan,{raceProgress:race.bodies[0].finishProgress});
  assert.equal(frame.bodies[0].distance,plan.defaults.slopeLength);
  near(frame.bodies[1].distance,plan.defaults.slopeLength*.75);
  near(frame.bodies[0].turns/frame.bodies[1].turns,4/3);
  near(frame.distanceGap,1);
  near(frame.first/frame.last,Math.sqrt(3/4));
  assert.equal(frame.bodies[1].arrived,false);
  assert.match(plan.opening,/圆盘先到底/);
  assert.match(plan.steps[1][2],/圆环还差 1 m/);
  const lab=conceptLesson(plan,"rolling");
  assert.deepEqual(lab.steps.map(step=>step.actions[0].key),["initial","first","end","friction"]);
  const artifact=buildConceptArtifact(plan);
  assert.equal(artifact.scene.type,plan.kind);
  for(const key of Object.keys(plan.defaults))assert.ok(artifact.quantities[key]?.label,key);
  const obs=deriveObservation(plan,{raceProgress:race.bodies[0].finishProgress});
  near(obs.raceTime,race.first);
  near(obs.arrivalGap,race.last-race.first);
});

test("one shared clock freezes early finishers at the speed and angle on crossing",()=>{
  const plan=rollingRaceLesson(all);
  assert.deepEqual(plan.input.bodies,["sphere","disk","ring"]);
  assert.equal(plan.defaults.slopeLength,5);
  assert.equal(plan.defaults.wheelRadius,.2);
  assert.equal(plan.defaults.slopeAngle,30);
  assert.equal(plan.defaults.accelG,10);
  const m=sample(plan,{raceProgress:100});
  const k=[.4,.5,1];
  m.bodies.forEach((b,i)=>{
    near(b.arrival,Math.sqrt(2*(1+k[i])));
    near(b.acceleration,5/(1+k[i]));
    near(b.turns,25/(2*Math.PI));
    near(b.omega,5*b.speed);
    near(b.spin/m.energy,k[i]/(1+k[i]));
    near(b.translation/m.energy,1/(1+k[i]));
    assert.equal(b.arrived,true);
  });
  const midway=sample(plan,{raceProgress:85});
  near(midway.bodies[0].speed,m.bodies[0].speed);
  near(midway.bodies[0].distance,5);
  assert.deepEqual(midway.bodies.map(b=>b.arrived),[true,false,false]);
  near(midway.bodies[1].distance,.5*5/1.5*1.7**2);
});

test("all parameter edges preserve energy, rolling constraints and finish ordering",()=>{
  const plan=rollingRaceLesson(all);
  for(const slopeAngle of [1,8,22,45,75])
    for(const wheelRadius of [.005,.18,2])
      for(const slopeLength of [.1,4.5,100])
        for(const accelG of [.5,9.81,30])
          for(const raceProgress of [0,1,44.2,84,90,99,100]){
            const m=sample(plan,{slopeAngle,wheelRadius,slopeLength,accelG,raceProgress});
            near(m.minFriction,.5*Math.tan(slopeAngle*Math.PI/180));
            near(m.last,Math.sqrt(4*slopeLength/(accelG*Math.sin(slopeAngle*Math.PI/180))));
            for(const b of m.bodies){
              near(b.speed,wheelRadius*b.omega);
              near(b.rotation*wheelRadius,b.distance);
              near(b.translation+b.spin+b.potential,m.energy);
              assert.ok(b.distance>=0&&b.distance<=slopeLength&&b.potential>=0);
              assert.equal(b.arrived,raceProgress>=b.finishProgress-1e-10);
            }
          }
});

test("insufficient static friction blocks the race without making up a winner",()=>{
  const low=rollingRaceLesson(all+"静摩擦系数取0.2");
  const m=sample(low);
  assert.equal(m.blocked,true);
  assert.deepEqual(m.bodies.filter(b=>b.slips).map(b=>b.id),["ring"]);
  assert.equal(m.first,undefined);
  assert.equal(m.bodies[1].arrival,undefined);
  assert.doesNotMatch(low.opening,/先到底/);
  assert.equal(sample(low,{slopeAngle:low.input.testAngle}).blocked,false);
  assert.deepEqual(Object.keys(deriveObservation(low,{})),["minFriction"]);
  assert.equal(sample(rollingRaceLesson(original+"坡角45°，μs=0.5")).blocked,false);
  assert.equal(sample(rollingRaceLesson(original+"坡角45°，μs=0.49999")).blocked,true);
  const zero=rollingRaceLesson(original+"静摩擦因数=0");
  assert.equal(zero.input.testAngle,undefined);
  assert.equal(sample(zero,{slopeAngle:1}).blocked,true);
});

test("a smooth incline gives identical translating trajectories and no spin",()=>{
  const q="薄圆环、实心球、实心圆柱从同一光滑斜面顶端静止释放，不打滑吗？想比较谁先下去。";
  const lab=conceptLab(q);
  assert.equal(lab.kind,"rollingRace");
  assert.equal(lab.defaults.smooth,1);
  assert.match(lab.opening,/同时到底/);
  assert.equal(lab.input.staticFriction,undefined);
  assert.deepEqual(lab.steps.map(([key])=>key),["initial","glide","end","contrast"]);
  for(const raceProgress of [0,10,43,91,100]){
    const s={...lab.defaults,raceProgress};
    const free=sample(lab,s);
    assert(!free.blocked);
    assert.equal(free.arrivalGap,0);
    assert.equal(free.distanceGap,0);
    for(const b of free.bodies){
      near(b.acceleration,s.accelG*Math.sin(s.slopeAngle*Math.PI/180));
      near(b.distance,s.slopeLength*(raceProgress/100)**2);
      assert.equal(b.omega+b.turns+b.spin,0);
      near(b.translation+b.potential,free.energy);
      assert.equal(b.slips,raceProgress>0);
      assert.equal(b.contactSpeed,b.speed);
    }
    const alternate=surfaceSnapshot(s,lab.input,0);
    const rolling=sample(lab,alternate);
    near(rolling.raceTime,free.raceTime);
    for(const b of rolling.bodies){
      near(b.distance,free.bodies[0].distance/(1+b.k));
      near(b.omega*s.wheelRadius,b.speed);
      assert.equal(b.contactSpeed,0);
    }
    near(surfaceSnapshot({...s,...alternate},lab.input,1).raceProgress,raceProgress);
    near(deriveObservation(lab,alternate).raceTime,free.raceTime);
  }
  const changed=rollingRaceLesson("改成坡角30°，坡长5m，g=10呢？",lab);
  near(sample(changed).last,Math.sqrt(2));
  assert.equal(sample(rollingRaceLesson("如果换成粗糙斜面纯滚动呢？",changed)).smooth,false);
});

test("only explicit zero friction licenses the frictionless comparison",()=>{
  for(const surface of ["光滑斜面","无摩擦的斜面","摩擦因数为零的坡道","斜面上，μ=0，"]){
    const lab=rollingRaceLesson("实心球和薄环在"+surface+"从静止滑下，谁先到底？");
    assert.equal(lab?.defaults.smooth,1,surface);
  }
  for(const other of ["坡角30°，μs=0","静摩擦因数为0","静摩擦系数为0.01"]){
    const result=sample(rollingRaceLesson(original+other));
    assert.equal(result.blocked,true,other);
    assert.equal(result.raceTime,undefined);
  }
  for(const other of ["斜面不光滑","光滑斜面，μs=0.1","从光滑斜面滑入粗糙斜面","光滑斜面，带有转速","光滑斜面，初速度3m/s"])
    assert.equal(rollingRaceLesson(original+other),null,other);
});

test("unit conversions, follow-ups and the radius invariant",()=>{
  const initial=rollingRaceLesson("圆环和实心球一起从斜坡滚下，坡长=250厘米，直径300mm，坡角=35°。");
  assert.equal(initial.defaults.slopeLength,2.5);
  assert.equal(initial.defaults.wheelRadius,.15);
  assert.equal(initial.defaults.slopeAngle,35);
  const resized=rollingRaceLesson("把半径改为3分米呢？",initial);
  assert.deepEqual(resized.input.bodies,initial.input.bodies);
  near(resized.defaults.wheelRadius,.3);
  const before=sample(initial,{raceProgress:44}),after=sample(resized,{raceProgress:44});
  near(before.first,after.first);
  near(before.bodies[0].turns,2*after.bodies[0].turns);
  const extra=rollingRaceLesson("再加上实心圆柱比较呢？",resized);
  assert.deepEqual(extra.input.bodies,["ring","sphere","disk"]);
  assert.equal(extra.defaults.slopeLength,2.5);
  assert.equal(rollingRaceLesson("把半径改为2米呢？",{kind:"referenceFrames"}),null);
});

test("narrow matching leaves cycloids, slip, mixed systems and malformed givens to their own solvers",()=>{
  for(const q of [
    "硬币匀速滚动，边缘为什么画出一条摆线？",
    "圆盘沿斜面滚下时边缘一点的摆线怎么画？",
    "弹簧连接一个圆环和圆盘，沿斜面滚动。",
    "比较滑块、圆环和圆盘从斜面滚下的时间。",
    "实心球和空心球沿斜面滚下，谁先到？",
    "圆盘和圆环直径不一样，放在光滑斜面上，谁先到底？",
    "球和圆环的面积有何不同？",
    "圆柱体和圆盘的半径相同，在斜面上滚下，哪个更快？",
    "实心圆柱和圆环边滚边滑，沿斜面哪个先到底？",
    "圆环、圆盘先后释放，比较沿斜面滚下的快慢。",
    ...["只用文字，不要可视化","坡长0米","半径=0厘米","半径-3cm","坡角负20°","坡角90°","坡角30弧度","坡角30米","倾角45%，坡长10米",
      "半径30厘米，半径5厘米","半径为2","坡长两米","坡长2m，长度3m","前者初速度1m/s","μs=-.2","g=0","半径不等","滑动摩擦因数0.1"].map(x=>original+x)
  ])assert.equal(rollingRaceLesson(q),null,q);
});

test("同一时刻的位置题保留题给里程、坡长和单位，按加速度比暂停",()=>{
  for(const q of ["让一个圆环和实心圆盘在同一斜面上从静止纯滚动，算圆盘走完 8 米时圆环走了多少米。",
    "均质实心圆盘与薄圆环同坡静止释放无滑滚动，盘到8 m时环行多远？",
    "坡长12米，圆盘和铁环从静止沿斜面纯滚动，当圆盘滚过800厘米时圆环走了多少米？"]){
    const plan=conceptLab(q);
    assert.equal(plan?.kind,"rollingRace",q);
    assert.equal(plan.defaults.slopeLength,q.startsWith("坡长")?12:8);
    assert.match(plan.opening,/圆盘走完 8 m 时，圆环走了 6 m/);
    for(const b of sample(plan).bodies)near(b.distance,b.id==="disk"?8:6);
    near(deriveObservation(plan,{}).distanceGap,2);
  }
  const switched=rollingRaceLesson("圆盘与薄环从静止在斜面滚下，圆环运动3米时圆盘走多远？");
  assert.match(switched.opening,/圆环走完 3 m 时，圆盘走了 4 m/);
  for(const extra of ["坡长6米","坡长200米","初速1米每秒","同时还受推力","坡角100°","在不同斜面上"]){
    assert.equal(rollingRaceLesson("圆盘和圆环沿斜面纯滚动，圆盘滚过8m时圆环走了多少？"+extra),null,extra);
  }
});

test("口语铁圈和硬币沿坡滚动时按立起的圆盘、薄环建模",()=>{
  const lab=conceptLab("有个斜坡，放下一个铁圈和一枚硬币，滚到底谁赢？请画出来。");
  assert.deepEqual(lab.input.labels,{ring:"铁圈",disk:"硬币"});
  assert.match(lab.opening,/硬币先到底/);
  assert.equal(rollingRaceLesson("斜坡上铁圈和一枚平放的硬币，谁滚到底更快？"),null);
});

test("高度约束下用斜长计时、落差计能量，未知坡角只给示意用时",()=>{
  const races=[
    ["同半径实心球和薄圆环从0.7m高处静止纯滚下斜面，谁先到？慢放转动，g=9.8 m/s²。",.7,9.8],
    ["铁圈和圆盘从同一斜坡滚下，垂直高度为85厘米，坡角20°，取g=10。",.85,10],
    ["实心圆柱跟实心球在同坡上滚下，高度差2.4m，坡长4m。",2.4,9.8],
    ["坡角45度，坡高3分米，实心球、圆盘、圆环沿同一斜面滚下比较先后。",.3,9.8],
  ];
  for(const [q,h,g] of races){
    const lab=conceptLab(q);
    assert.equal(lab?.kind,"rollingRace",q);
    near(lab.input.verticalDrop,h);
    const {slopeAngle,slopeLength}=lab.defaults;
    near(slopeLength*Math.sin(slopeAngle*Math.PI/180),h);
    if(lab.input.exampleAngle)assert.match(lab.opening,/未给坡角/);
    const race=sample(lab,{raceProgress:100});
    near(race.energy,g*h);
    for(const b of race.bodies){
      near(b.speed,Math.sqrt(2*g*h/(1+b.k)));
      near(b.distance,slopeLength);
      near(b.arrival,2*slopeLength/b.speed);
      near(b.omega*lab.defaults.wheelRadius,b.speed);
    }
    near(deriveObservation(lab,{raceProgress:75}).verticalDrop,h);
    assert.equal(buildConceptArtifact(lab).quantities.verticalDrop.unit,"m");
  }
  const plan=rollingRaceLesson(races[0][0]);
  near(plan.defaults.slopeLength,1.4);
  assert.match(plan.opening,/实心球 3\.13 m\/s，圆环 2\.619 m\/s/);
  near(sample(plan).first,Math.sqrt(.8));
  near(sample(plan).last,Math.sqrt(8/7));
});

test("改角度时保持当前落差，改长、重放及可调域边缘不产生虚假能量",()=>{
  const plan=rollingRaceLesson("实心圆柱和铁环沿斜面滚下，落差1米。");
  for(const slopeLength of [.1,.4,3,90,100])for(const slopeAngle of [1,25,67,75]){
    const current={...plan.defaults,slopeAngle,slopeLength};
    const before=rollingRaceReadings(current,plan.input);
    for(const next of [1,16.72,38,75]){
      const patch=rollingAnglePatch(current,next,plan.input);
      assert.ok(patch.slopeLength>=.1&&patch.slopeLength<=100);
      assert.ok(patch.slopeAngle>=1-1e-10&&patch.slopeAngle<=75+1e-10);
      const after=sample(plan,{...patch,raceProgress:100});
      near(after.verticalDrop,before.verticalDrop);
      near(after.energy,before.energy);
      near(deriveObservation(plan,patch).verticalDrop,after.verticalDrop);
    }
  }
  const old=rollingRaceLesson(original);
  assert.deepEqual(rollingAnglePatch(old.defaults,35,old.input),{slopeAngle:35});
  const changed=rollingRaceLesson("坡角改为45度呢？",plan);
  near(changed.defaults.slopeLength,Math.SQRT2);
  near(sample(changed).energy,9.8);
  const replaced=rollingRaceLesson("坡长改成3米呢？",changed);
  near(replaced.defaults.slopeLength,3);
  assert.equal(replaced.input.verticalDrop,undefined);
});

test("拒绝矛盾、超域或不完整的高度，保持摩擦约束",()=>{
  const q="实心球和薄圆环在同一斜面上从静止纯滚动。";
  for(const tail of ["坡高0米","高度差-1m","落差=1米，坡长0.9米","坡高1米，坡长4米，倾角30°","高度差2m，落差1m","坡高2.5","从不同高度滚下","落差1m，圆环滚过3米时圆球在哪里？"]){
    assert.equal(rollingRaceLesson(q+tail),null,tail);
  }
  const blocked=rollingRaceLesson(q+"落差1米，倾角45°，静摩擦因数0.2。");
  assert.equal(sample(blocked).blocked,true);
  const fixed=sample(blocked,rollingAnglePatch(blocked.defaults,blocked.input.testAngle,blocked.input));
  assert.equal(fixed.blocked,false);
  near(fixed.verticalDrop,1);
});

test("比较同一时刻与同一路程。共同半径改变全部圈数，触线时间不变",()=>{
  const plans=[original,all,"薄环和实心球从斜面静止滚下，坡长8米，坡角20度，半径3分米。"].map(q=>rollingRaceLesson(q));
  for(const plan of plans)for(const wheelRadius of [.005,.13,.374,1,1.035,2])
    for(const slopeLength of [.1,4.75,100]){
      const p={...plan.defaults,wheelRadius,slopeLength,raceProgress:73};
      const w=rollingComparison(p,plan.input);
      assert.notEqual(w.resized.radius,wheelRadius);
      assert.equal(w.first.lanes.length,plan.input.bodies.length);
      assert.ok(w.first.lanes.some(b=>b.distance<slopeLength));
      assert.ok(w.first.lanes.some(b=>b.distance===slopeLength));
      for(const [i,b] of w.finish.entries()){
        const before=w.first.lanes[i],after=w.resized.lanes[i];
        assert.equal(before.id,b.id);
        assert.equal(after.id,b.id);
        near(before.turns,before.distance/(2*Math.PI*wheelRadius));
        near(b.turns,slopeLength/(2*Math.PI*wheelRadius));
        near(b.turns,w.finish[0].turns);
        near(after.turns/b.turns,wheelRadius/w.resized.radius);
        near(after.arrival,b.arrival);
      }
    }
});

test("共同半径、累计圈数和对照值进入讲解正文与补充讲解的实际引用范围",()=>{
  for(const q of [original,all,"圆环和圆盘在同一斜坡滚下，圆盘走完8米时圆环走了多远？"]){
    const plan=rollingRaceLesson(q);
    const w=rollingComparison(plan.defaults,plan.input);
    const given=stripCanvasCues(conceptLesson(plan,"race").answer).slice(0,2000);
    assert.match(given,/同一时刻比较/);
    assert.match(given,/半径相同，累计圈数也相同/);
    assert.match(given,/“半径”是所有赛道共用的滑杆/);
    assert.ok(given.includes("共同半径从 "+w.radius+" m 调到 "+w.resized.radius+" m"));
    for (const lane of w.resized.lanes)
      assert.ok(given.includes(lane.name+" "+Number(lane.turns.toPrecision(4))+" 圈"));
    for (const lane of w.first.lanes)
      assert.ok(given.includes(lane.name+"走 "+Number(lane.distance.toPrecision(4))+" m，累计 "+Number(lane.turns.toPrecision(4))+" 圈"));
    if(plan.input.target)assert.match(given,/此时的累计转数/);
  }
});

test("拒绝单路半径、漏转整圈和到达时钟错位；滑动与静摩擦不足不使用纯滚动圈数",()=>{
  const plan=rollingRaceLesson(all);
  const p={...plan.defaults,raceProgress:100};
  for(const corrupt of [
    r=>{r.bodies[0].turns*=2;},
    r=>{r.bodies[1].turns%=1;},
    r=>{r.bodies[1].rotation*=2;},
    r=>{r.bodies[2].omega*=0.5;},
    r=>{r.first=r.last;},
    r=>{r.bodies.reverse();},
  ]){
    const m=rollingRaceReadings(p,plan.input);
    corrupt(m);
    assert.throws(()=>verifyRollingTurns(p,plan.input,m),/累计圈数/);
  }
  for(const input of [{...plan.input,staticFriction:.001},{...plan.input,smooth:true}]){
    assert.equal(rollingComparison(p,input),null);
    const m=rollingRaceReadings(p,input);
    m.bodies[0].turns=1;
    assert.throws(()=>verifyRollingTurns(p,input,m));
  }
});
