import assert from "node:assert/strict";
import test from "node:test";
import {dopplerAt} from "../labs/doppler.mjs";
import {dopplerLesson} from "./doppler.mjs";

const sample={sourceSpeed:30,soundSpeed:340,frequency:680,distance:16,time:-1.2};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol*Math.max(1,Math.abs(b)),a+" != "+b);
const original="站在路边听救护车靠近又远去，声音怎么突然变低？我想调车速看波面间距。";

test("路旁示例区分听到原频和车到最近点的时刻，原声频率恒定",()=>{
  const lesson=dopplerLesson(original);
  assert.equal(lesson.kind,"doppler");
  assert.deepEqual(lesson.defaults,sample);
  assert.match(lesson.opening,/连续/);
  assert.match(lesson.opening,/演示/);
  assert.deepEqual(lesson.steps.map(s=>s[0]),["approach","closest","arrival","recede"]);
  const now=dopplerAt({...sample,time:0});
  near(now.ratio,1/(1-(30/340)**2));
  assert.ok(now.ratio>1);
  const unshifted=dopplerAt({...sample,time:16/340});
  near(unshifted.emittedAt,0);
  near(unshifted.received,680);
  near(unshifted.delayMs,1000*16/340);
  assert.ok(unshifted.carX>0);
  assert.ok(dopplerAt({...sample,time:1}).received<680);
});

test("逐帧反算发声时刻，声程和接收相位导数互相校验",()=>{
  for(const sourceSpeed of [0,.001,30,125,330,339.9])
    for(const distance of [0,.1,8,40])
      for(const time of [-2,-.88,-.12,0,.03,.8,2]){
        const state={...sample,time,distance,sourceSpeed};
        const r=dopplerAt(state);
        const flight=Math.hypot(sourceSpeed*r.emittedAt,distance)/340;
        near(r.emittedAt+flight,time);
        assert.ok(r.delayMs>=0&&r.emittedAt<=time+1e-10);
        near(r.delayMs,flight*1000);
        if(r.ratio===null)continue;
        // Independent check of frequency ratio: count emitted cycles in a
        // small receiver-time interval instead of reusing the angle formula.
        const dt=1e-7;
        const count=t=>sample.frequency*dopplerAt({...state,time:t}).emittedAt;
        near((count(time+dt)-count(time-dt))/(2*dt),r.received,1e-6);
      }
});

test("沿线时音高取两种极限，重合点不伪造读数",()=>{
  const along={...sample,distance:0};
  const before=dopplerAt({...along,time:-.001}),after=dopplerAt({...along,time:.001});
  near(before.received,680*340/310);
  near(after.received,680*340/370);
  near(before.frontSpacing,310/680);
  near(before.backSpacing,370/680);
  near(before.received*before.frontSpacing,340);
  near(after.received*after.backSpacing,340);
  const overlap=dopplerAt({...along,time:0});
  assert.equal(overlap.received,null);
  assert.equal(overlap.ratio,null);
  assert.equal(overlap.delayMs,0);
  assert.equal(dopplerAt({...sample,sourceSpeed:0}).ratio,1);
  for(const changes of [{sourceSpeed:340},{sourceSpeed:-1},{frequency:0},{distance:-2},{soundSpeed:0},{time:NaN}])
    assert.throws(()=>dopplerAt({...sample,...changes}),RangeError);
});

test("按题给的车速、声速、频率、距离、前后时刻建模，并支持换条件",()=>{
  const lesson=dopplerLesson("观察者距轨道 15 m，救护车以 72 km/h 匀速驶过，警笛频率 850 Hz，声速 340m/s，车正对时听到的频率是多少？");
  assert.deepEqual(lesson.defaults,{...sample,sourceSpeed:20,frequency:850,distance:15,time:0});
  assert.deepEqual(dopplerLesson("车速改成 54 公里/小时。",lesson).defaults,{...lesson.defaults,sourceSpeed:15});
  assert.equal(dopplerLesson("把声源频率改成 1.2 kHz",lesson).defaults.frequency,1200);
  assert.equal(dopplerLesson("改成沿线观察。",lesson).defaults.distance,0);
  const approach=dopplerLesson("火车以每秒20米迎面驶来，汽笛频率500Hz，声速为330米每秒，听到多少Hz？");
  assert.deepEqual(approach.defaults,{...sample,distance:0,sourceSpeed:20,frequency:500,soundSpeed:330});
  assert.equal(dopplerLesson("多普勒效应，距道路5m的听者在车经过前1.6秒听到什么音调？").defaults.time,-1.6);
});

test("不接管运动听者、超声速、反射、缺条件的数值题及无关话题",()=>{
  for(const q of [
    "救护车以 340 m/s 迎面驶来，声速340m/s，音调有何变化？",
    "一辆车正在加速，听者也运动，如何理解多普勒效应？",
    "用多普勒效应分析星系红移。","讲一下多普勒雷达的原理。","画出运动的观察者追赶静止声源时的多普勒效应。",
    "路边听救护车靠近，警笛频率 600 Hz，求接收到的声音频率。",
    "听到的频率为700Hz，声源靠近听者，求声源频率。","救护车靠近后声音变高，不要画图。",
    "多普勒效应的波面间距，车辆以 20m/s 然后 30m/s 行驶。",
    "两车相向驶来，喇叭声音频率会发生什么变化？",
    "多普勒效应，车速由原来的两倍变成一半。","写一段代码模拟多普勒效应。",
  ])assert.equal(dopplerLesson(q),null,q);
  assert.equal(dopplerLesson("换成讲三角函数",dopplerLesson(original)),null);
});
