import { test } from "node:test";
import assert from "node:assert/strict";
import { driveLesson } from "./drive.mjs";
import { driveLayout,driveReading } from "../labs/drive.mjs";

const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+" ≠ "+b);

test("由主动端识别齿数顺序，保留实际角速度、符号和追问",()=>{
  const q=driveLesson("一大一小两个外啮合齿轮，大的36齿小的12齿，让我摇小齿轮，看大齿轮转向和转速。");
  assert.deepEqual(q.defaults,{teethIn:12,teethOut:36,rpmIn:24,turnIn:0});
  assert.match(q.opening,/输入转速为示例值/);
  const m=driveReading(q.input,{...q.defaults,turnIn:360});
  close(m.turnOut,-120);
  close(m.rpmOut,8);
  close(m.ratio,3);
  close(m.omegaOut,-8*Math.PI/30);
  const changed=driveLesson("把从动轮换成48齿，其他不变",q);
  assert.deepEqual(changed.defaults,{...q.defaults,teethOut:48});
  const reverse=driveLesson("外啮合齿轮主动轮36齿，从动轮12齿，主动轮每秒转2圈，逆时针转两圈。");
  assert.deepEqual(reverse.defaults,{teethIn:36,teethOut:12,rpmIn:120,turnIn:-720});
  const r=driveReading(reverse.input,reverse.defaults);
  close(r.turnOut,2160);
  close(r.omegaOut,12*Math.PI);
  close(r.passed,72);
  const direct=driveLesson("A 齿轮、B 齿轮的齿数分别为 20 和 35，A 每分钟转 100 圈，求 B 的角速度。");
  assert.deepEqual(direct.defaults,{teethIn:20,teethOut:35,rpmIn:100,turnIn:0});
  const b=driveLesson("外啮合齿轮甲 30 齿，乙 20 齿，乙带动甲转，演示一下");
  assert.equal(b.defaults.teethIn,20);
});

test("自行车只有正踩时才连接后轮，一般链传动保留两只独立链轮",()=>{
  const bike=driveLesson("自行车脚踏是怎样把踩踏变成车轮转动的？我想拖动脚踏，看到链条和后轮同时动。");
  assert.equal(bike.input.bicycle,true);
  assert.match(bike.opening,/齿数为示例值/);
  const c=driveLesson("自行车前面牙盘48齿后飞轮16齿，脚踏每分钟踩60圈，车轮每分钟转多少圈？");
  const {turnOut,omegaOut,rpmOut}=driveReading(c.input,{...c.defaults,turnIn:720});
  close(omegaOut,6*Math.PI);
  close(turnOut,2160);
  close(rpmOut,180);
  const chain=driveLesson("链传动主动轮22齿，从动轮46齿，画一下");
  assert.equal(chain.input.bicycle,false);
  assert.equal(chain.input.driveType,"chain");
});

test("所有齿数组合的节圆相切，两轮线速度一致，链条两直段与两圆弧均相切并连续",()=>{
  for(const [w,h] of [[250,248],[314,248],[573,424],[850,248]]){
    for(const m of [8,12,32,60,120])for(const n of [8,17,36,80,120]){
      const state={teethIn:m,teethOut:n,rpmIn:51,turnIn:360/m};
      const g=driveLayout(w,h,false,state);
      close(g.a+g.r,g.b-g.s);
      assert.ok(g.a-g.r>0&&g.b+g.s<w);
      const f=driveReading({driveType:"gear"},state);
      close(g.r*f.omegaIn,-g.s*f.omegaOut);
      close(f.turnOut,-360/n);
      for(const bike of [false,true]){
        const p=driveLayout(w,h,true,state,bike);
        const u=driveReading({driveType:"chain"},state);
        close(p.r*u.omegaIn,p.s*u.omegaOut);
        close(u.turnOut,360/n);
        assert.ok(p.a-p.r>p.b+p.s);
        const {length,at,span,rightArc}=p.path;
        for(const [distance,x,r] of [[0,p.b,p.s],[span,p.a,p.r],[span+rightArc,p.a,p.r],[span*2+rightArc,p.b,p.s]]){
          const [cx,cy]=at(distance),eps=1e-5;
          close(Math.hypot(cx-x,cy-p.y),r);
          close(cx,at(distance+length)[0]);
          close(cy,at(distance+length)[1]);
          const [a,b]=at(distance-eps),[c,d]=at(distance+eps);
          close(Math.hypot(c-a,d-b)/(2*eps),1,1e-5);
          close(((c-a)*(cx-x)+(d-b)*(cy-p.y))/(2*eps),0,1e-4);
        }
      }
    }
  }
});

test("已有数值不能被演示参数替换，拒绝多机构、未知数据、非传动问题和明确不要图的提问",()=>{
  for(const q of [
    "主动轮有 12 齿，两个齿轮外啮合，求角速度比。",
    "一个自行车脚踏转一圈，后轮转几圈？",
    "一对齿轮，主动轮24齿，从动轮60齿，轴距有多大？",
    "汽车的雨刷为什么能把电机的旋转变成来回摆动？让我拖一拖曲柄看看连杆怎么带动它。",
    "行星齿轮是怎样实现变速的，画一下",
    "两个内啮合齿轮怎样传动？","齿轮的摩擦力怎么画？","齿轮和皮带传动比较，画一下",
    "自行车倒踩的时候，为什么后轮没转？","齿轮啮合的道理，只用文字解释",
    "画出3个齿轮组成的轮系","两个齿轮都转动，分别有15齿和180齿，画一下",
    "齿轮传动，已知角速度和轨道长度，条件不足吗",
  ])assert.equal(driveLesson(q),null,q);
});
