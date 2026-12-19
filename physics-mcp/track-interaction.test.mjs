import { test } from "node:test";
import assert from "node:assert/strict";
import { captureRig, solveTrack } from "./track-rig.mjs";
import { solveSpringRamp } from "./spring-ramp.mjs";
import { captureProjection, captureTangent, compressionWindow, dragInterval, springEndpoints, timeAtCompression, timeOnLeg } from "./track-canvas.mjs";

const exam={incoming:1.2,common:1,peakTime:1,travelA:.36,slopeSin:.6,symbolic:1};
const close=(actual,expected,eps=1e-7)=>assert.ok(Math.abs(actual-expected)<eps,actual+" ≠ "+expected);

test("双圆弧切点速度竖直，黏连时图标相切，拖动位置与分段比例互逆",()=>{
  const p={massIncoming:1,massTarget:1,massMate:1,radius:.5,launchSpeed:5,stiffness:40,g:9.8};
  const fields=Object.fromEntries(Object.keys(p).map(key=>[key,{label:key,min:.001,max:100}]));
  const result=solveTrack(captureRig(p,fields),p);
  const {path,corner,duration}=result.entry;
  close(captureTangent(path,0),0);
  close(captureTangent(path,corner),Math.PI/2);
  close(captureTangent(path,duration),0);
  assert.ok(captureTangent(path,corner/2)>0);
  for(const [w,h] of [[332,169],[674,217],[840,250]]){
    const {X,Y,inverse,half}=captureProjection(w,h,p.radius,6);
    close(X(0)-X(-1),Y(0)-Y(1));
    close(X(.32,1)-X(.32),2*half);
    for(const t of [0,corner,duration,result.events[2].t,result.end]){
      const frame=result.at(t);
      frame.x.forEach((x,i)=>close(inverse(X(x,i),i),x));
      assert.ok(X(frame.x[2],2)-X(frame.x[1],1)>2*half);
    }
  }
});

test("同一位置在斜面上往返经过，只能在当前运动段内回看",()=>{
  const lab=solveSpringRamp(exam);
  const [foot,peak,back]=lab.events.slice(3,6).map(e=>e.t);
  const outgoing=dragInterval(lab.frames,0,foot);
  const returning=dragInterval(lab.frames,0,peak);
  assert.equal(outgoing.direction,1);
  assert.equal(returning.direction,-1);
  const target=(lab.at(peak).x[0]+lab.ramp.foot)/2;
  const up=timeOnLeg(lab,0,outgoing,target,foot);
  const down=timeOnLeg(lab,0,returning,target,peak);
  assert.ok(foot<up&&up<peak&&peak<down&&down<back);
  close(lab.at(up).x[0],target);
  close(lab.at(down).x[0],target);
  assert.ok(lab.at(up).v[0]>0&&lab.at(down).v[0]<0);
  close(timeOnLeg(lab,0,returning,target+1e6,down),peak);
  const idle=[{t:0,x:[0]},{t:2,x:[0]}];
  assert.equal(dragInterval(idle,0,1),null);
  assert.equal(timeOnLeg(lab,0,null,10,peak),peak);
});

test("两次弹性碰撞都能按放大图反推时刻，角频率、能量和分离位置一致",()=>{
  for(const p of [exam,{...exam,attached:1},{mass:1,incoming:.101,common:.1,peakTime:.01,slopeSin:.6,g:.5}]){
    const lab=solveSpringRamp(p);
    const mass=p.mass??1, mB=lab.readings.massB;
    for(const second of [false,true]){
      const peak=lab.events[second?7:1].t;
      const interval=compressionWindow(lab.events,peak);
      assert.equal(interval.second,second);
      const {from,to}=interval;
      assert.ok(lab.frames.filter(f=>f.t>=from&&f.t<=to).length>=128);
      close(lab.at(to).compression,0);
      close(lab.at(from).compression,0);
      close((to-from)/2,p.peakTime);
      close(lab.at(peak).v[0],lab.at(peak).v[1]);
      for(const fraction of [0,.12,.5,.89,1])for(const releasing of [true,false]){
        const t=timeAtCompression(fraction,interval,releasing);
        const point=lab.at(t);
        close(point.compression,lab.at(peak).compression*fraction);
        close(point.kinetic+point.springEnergy,lab.at(from).kinetic);
        const momentum=f=>mass*f.v[0]+mB*f.v[1];
        close(momentum(point),momentum(lab.at(from)));
        close(point.x[0]-point.x[1],lab.springs[0].rest-point.compression);
        assert.ok(releasing?t>=peak-1e-8:t<=peak+1e-8);
      }
      assert.equal(compressionWindow(lab.events,to+.00001),null);
    }
  }
});

test("摩擦达到静止阈值时不生成第二次碰撞，仍能回溯第一次",()=>{
  for(const rampFriction of [.75,.85]){
    const lab=solveSpringRamp({...exam,rampFriction});
    assert.ok(lab.stoppedByFriction);
    assert.equal(lab.readings.maxCompression2,null);
    assert.equal(lab.events.length,5);
    assert.equal(compressionWindow(lab.events,lab.end),null);
    assert.equal(compressionWindow(lab.events,0).second,false);
    close(lab.at(lab.end).v[0],0);
  }
});

test("单向弹簧脱离后自由端回到原长，锚点与随车端各自固定",()=>{
  const anchored={mode:"compression",a:0,b:null,anchor:1,rest:1.5};
  assert.deepEqual(springEndpoints(anchored,[4]),{base:1,tip:2.5,detached:true,compression:0});
  assert.deepEqual(springEndpoints(anchored,[0]),{base:1,tip:0,detached:false,compression:.5});
  assert.equal(springEndpoints({...anchored,mode:"attached"},[4]).tip,4);
  const rig=solveTrack({duration:5,bodies:[{id:"X",mass:1,position:0,velocity:1},{id:"Y",mass:2,position:2.6,velocity:0}],
    springs:[{a:"Y",b:"X",restLength:.4,k:50,mode:"compression"}]},{});
  assert.deepEqual(rig.events.map(e=>e.label),["弹簧 1 开始压缩","弹簧 1 最大压缩","弹簧 1 恢复原长"]);
  const [touch,peak,leave]=rig.events.map(e=>e.t);
  close(touch,2.2,.001);
  close(leave-touch,Math.PI/Math.sqrt(75),.001);
  close(rig.at(peak).springEnergy,1/3,.001);
  for(const {t} of rig.events)assert.ok(rig.frames.some(f=>f.t===t));
  for(const t of [0,rig.end]){
    const state=rig.at(t);
    const spring=springEndpoints(rig.springs[0],state.x);
    assert.ok(spring.detached);
    close(spring.base,state.x[1]);
    close(spring.tip,state.x[1]-.4);
    close(state.springEnergy,0);
    close(state.kinetic,.5,.0001);
  }
});
