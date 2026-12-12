import assert from "node:assert/strict";
import { test } from "node:test";
import { pivotLesson } from "./pivot.mjs";
import { pivotLayout,pivotModel } from "../labs/pivot.mjs";
import { finiteAnglePeriod } from "../labs/large-angle.mjs";

const close=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e, a+" ≠ "+b);
const question="伽利略摆球沿弧线释放，摆线碰到下方钉子后轨迹和速度会怎样？";
const setup={length:1,mass:.2,releaseAngle:50,pegRatio:45,gravity:9.8,progress:0};

test("钉摆自然问法、单位、相对钉位、水平释放与追问",()=>{
  const lab=pivotLesson(question);
  assert.equal(lab.kind,"pivot");
  assert.deepEqual(lab.defaults,setup);
  assert.deepEqual(lab.steps.map(s=>s[0]),["release","before","catch","outcome"]);
  const move=pivotLesson("把钉子下移一点会怎样？",lab);
  assert.equal(move.defaults.pegRatio,55);
  assert.equal(pivotLesson("把钉子下移12厘米",lab).defaults.pegRatio,57);
  assert.equal(pivotLesson("把钉子上移8厘米",lab).defaults.pegRatio,37);
  const change=pivotLesson("释放角改成三十度",move);
  assert.deepEqual(change.defaults,{...setup,releaseAngle:30,pegRatio:55});
  const actual=pivotLesson("单摆绳长1.2米，悬点下72厘米有钉子，水平位置松手，g=10m/s²，质量100g，求碰钉后张力");
  assert.deepEqual(actual.defaults,{length:1.2,mass:.1,pegRatio:60,releaseAngle:90,gravity:10,progress:0});
  assert.equal(pivotLesson("摆线中点碰钉子，看看张力怎么变").defaults.pegRatio,50);
  assert.equal(pivotLesson("单摆摆长1米钉距悬点0.5米从60°释放").defaults.pegRatio,50);
  assert.equal(pivotLesson("一个单摆，悬点正下方绳长的3L/5处有小钉，从水平静止释放，演示一下").defaults.pegRatio,60);
  assert.equal(pivotLesson("单摆长2m，距离最低点0.7m处有钉子，从水平释放").defaults.pegRatio,65);
  assert.equal(pivotLesson("摆球由静止释放，钉子钉在距悬点0.4L处，画出轨迹").defaults.pegRatio,40);
  close(pivotLesson("单摆水平释放，钉子在哪个位置恰好绕钉一周").defaults.pegRatio,60);
});

test("只处理摆线碰钉，不误接双球、滚轮摆线或不完整的定量求解",()=>{
  for(const q of ["两个等长摆球先后碰撞，速度和高度如何转移？","两个摆球碰撞，其中一个单摆碰到钉子",
    "摆球直接撞上钉子后能弹多高","摆球碰到钉子反弹，用图表示","轮子上小钉的轨迹是摆线，画它滚动的轨迹",
    "单摆上有固定钉，求第一次碰到小钉时的速度","单摆碰钉，钉子在悬点左下方",
    "摆长1米，钉在悬点下2米，摆球能绕钉子一圈吗","单摆长2m，钉距悬点1m，初速3m/s",
    "摆线碰钉后怎么摆，只用文字，不要画","单摆碰钉，两次绷紧时的机械能损失",
    "从单摆偏角120°释放，让摆线碰钉，绳子会松吗","含空气阻力的摆线碰钉怎么分析",
    "摆线碰钉，绳长1m，钉在悬点下方0.5m，释放角30°，求张力大小"])assert.equal(pivotLesson(q),null,q);
});

test("碰钉瞬间速度连续、径向力跳变，长短弧均按非线性周期计时",()=>{
  for(const [releaseAngle,pegRatio] of [[10,30],[46,45],[60,50],[74,10]]){
    const rig=pivotModel({...setup,releaseAngle,pegRatio});
    assert.equal(rig.mode,"return");
    const before=rig.frame(rig.cues.before),after=rig.frame(rig.cues.catch);
    for(const key of ["x","y","time","speed","vx","vy"])close(before[key],after[key]);
    close(before.radius,rig.L);close(after.radius,rig.R);
    close(after.tension-before.tension,rig.m*rig.bottomSpeed**2*(1/rig.R-1/rig.L));
    close(rig.hit,finiteAnglePeriod(releaseAngle,rig.L,rig.g)/4,1e-10);
    close(rig.feature-rig.hit,finiteAnglePeriod(rig.limit*180/Math.PI,rig.R,rig.g)/4,1e-10);
    close(rig.at(rig.feature).height,rig.h);
    close(rig.at(rig.feature).speed,0);
    close(rig.at(rig.end).x,rig.at(0).x);
    close(rig.at(rig.unhook,"before").vx,-rig.bottomSpeed);
    close(rig.at(rig.unhook).vx,-rig.bottomSpeed);
  }
});

test("水平临界折返、松绳后自由飞行、临界绕顶与整圈",()=>{
  const boundary=pivotModel({...setup,releaseAngle:60,pegRatio:50});
  assert.equal(boundary.mode,"return");
  close(boundary.at(boundary.feature).tension,0);
  const critical=pivotModel({...setup,releaseAngle:90,pegRatio:60});
  assert.equal(critical.mode,"loop");
  close(critical.at(critical.feature).tension,0);
  close(critical.at(critical.feature).speed**2,critical.g*critical.R);
  for(const pegRatio of [9,28,44,59.99]){
    const rig=pivotModel({...setup,releaseAngle:90,pegRatio});
    assert.equal(rig.mode,"slack");
    const p=rig.at(rig.feature),end=rig.at(rig.end);
    close(p.tension,0);assert.ok(p.speed>0&&p.vy<0);
    close(end.vy,0);close(end.vx,p.vx);
    assert.equal(end.radius,null);
    assert.ok(end.height<rig.h);
    for(let i=1;i<=41;i++){
      const t=(rig.end-rig.feature)*i/41;
      const f=rig.at(rig.feature+t);
      assert.ok(f.free&&f.x>=0);
      close(f.tension,0);
      close(f.y,p.y+p.vy*t+.5*rig.g*t**2);
      assert.ok(Math.hypot(f.x,f.y-rig.d)<=rig.R+1e-10);
    }
  }
  const loop=pivotModel({...setup,releaseAngle:90,pegRatio:90});
  close(loop.at(loop.end).vx,loop.bottomSpeed);
  assert.ok(loop.at(loop.feature).tension>0);
});

test("独立 RK4 逐步积分核对短弧轨迹、速率和张力",()=>{
  for(const [releaseAngle,pegRatio] of [[5,20],[49,40],[60,50],[88,41],[90,59.99],[90,60],[90,95]]){
    const rig=pivotModel({...setup,releaseAngle,pegRatio});
    const {g,R,m}=rig,stop=rig.mode==="loop"?rig.end:rig.feature;
    const n=4096,dt=(stop-rig.hit)/n;
    let a=0,w=rig.bottomSpeed/R;
    const f=x=>-g/R*Math.sin(x);
    for(let i=1;i<=n;i++){
      const a1=w,w1=f(a),a2=w+dt*w1/2,w2=f(a+dt*a1/2);
      const a3=w+dt*w2/2,w3=f(a+dt*a2/2),a4=w+dt*w3,w4=f(a+dt*a3);
      a+=dt*(a1+2*a2+2*a3+a4)/6;
      w+=dt*(w1+2*w2+2*w3+w4)/6;
      if(i%32===0){
        const t=rig.hit+i*dt,frame=rig.at(t);
        close(frame.x,R*Math.sin(a),2e-8);
        close(frame.y-rig.d,R*Math.cos(a),2e-8);
        close(frame.speed,Math.abs(w*R),2e-7);
        close(frame.tension,m*(w*w*R+g*Math.cos(a)),2e-7);
      }
    }
  }
});

test("不同量纲组合与极值下全时段守恒，张力不为负，轨迹不超出可视范围",()=>{
  for(const length of [.1,1.2,6])for(const gravity of [1,9.81,30])
    for(const pegRatio of [5,27,50,60,83,95])for(const releaseAngle of [5,40,60,75,90]){
      const rig=pivotModel({...setup,releaseAngle,length,pegRatio,gravity});
      const w=310,h=409,{x,y,scale}=pivotLayout(w,h,rig);
      for(let i=0;i<=80;i++){
        const p=rig.frame(100*i/80);
        close(p.kinetic+p.potential,rig.energy,2e-8);
        assert.ok(p.tension>=0&&p.height>=-1e-9);
        if(!p.free)close(Math.hypot(p.x,p.y-(p.shortened?rig.d:0)),p.radius);
        assert.ok(x+p.x*scale>=9&&x+p.x*scale<w-9);
        assert.ok(y+p.y*scale>=36&&y+p.y*scale<h-95);
      }
    }
});
