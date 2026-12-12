import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceLesson } from "./balance.mjs";
import { balanceLayout,balanceReading,balanceLimit } from "../labs/balance.mjs";

const q="为什么拿着一根尺子沿桌边一点点往外推，推到一定位置就会掉下去？请画出支点、重心和力矩，能让我自己拖动吗？";
const start=balanceLesson(q).defaults;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" ≠ "+b);

test("直尺的临界伸出量为一半，重力矩随参考桌沿变号，越界时不编造支持力",()=>{
  const lab=balanceLesson(q);
  assert.equal(lab.kind,"balance");
  assert.deepEqual(lab.steps.map(x=>x[0]),["support","critical","tip"]);
  for(const sign of [-1,1]){
    const read=offset=>balanceReading({...start,offset:offset*sign});
    const m=read(9);close(m.maxLeft,15);close(m.maxRight,15);
    close(m.weight,.98);close(m.support,.98);
    close(m.overlap,22.5);close(m.margin,7.5);
    close(m.moment,-sign*.0735);
    const critical=read(16.5);
    assert.equal(critical.state,"critical");
    close(critical.overlap,15);close(critical.moment,0);
    close(critical.support,.98);
    const tipped=read(17);
    assert.equal(tipped.state,"tip");
    close(tipped.moment,sign*.0049);assert.equal(tipped.support,null);
    assert.equal(read(31.5).state,"tip");
    const free=read(31.51);
    assert.equal(free.state,"free");assert.equal(free.moment,null);close(free.support,0);
  }
});

test("给定的尺长、砝码质量、相对位置和伸出长度进入平衡计算",()=>{
  const a=balanceLesson("一把长30cm的均匀直尺，质量100g，右端放一个50g的砝码，伸出桌边最多多少厘米？");
  const r=balanceReading(a.defaults);
  close(r.center,20);close(r.maxRight,10);close(r.maxLeft,20);
  const b=balanceLesson("左端再放一块50g砝码",a);
  assert.equal(b.defaults.loadCount,2);
  close(balanceReading(b.defaults).center,15);
  const c=balanceLesson("一把60cm长的直尺，重120g，伸出桌边20cm，在右端放60g砝码，会倾覆吗？");
  assert.equal(balanceReading(c.defaults).state,"critical");
  assert.match(c.opening,/临界平衡/);
  const d=balanceLesson("桌上有一块长1m、自重100g的木板，在距左端20cm处放一个40g砝码，可以伸出右边多少厘米？");
  close(d.defaults.loadAt1,20);
  close(balanceReading(d.defaults).center,(50*100+20*40)/140);
});

test("任意三个集中载荷的合力矩等于分力矩之和，投影和实际接触段决定状态",()=>{
  for(const L of [10,30,120])for(const W of [.2*L,.7*L,1.5*L])
    for(const n of [0,1,2,3])for(const f of [0,.5,.9,1])for(const k of [-1.3,-.5,-.01,0,.32,1,1.4]){
      const s={...start,beamLength:L,deskWidth:W,offset:k*L,loadCount:n,loadAt1:f*L,loadAt2:L/2,loadAt3:(1-f)*L,load2:22,load3:660};
      const r=balanceReading(s);
      assert.ok(r.overlap>=0&&r.overlap<=Math.min(L,W)+1e-9);
      if(r.state!=="free"){
        let torque=s.beamMass*(s.offset-r.edge);
        for(let i=1;i<=n;i++)torque+=s["load"+i]*(s.offset-L/2+s["loadAt"+i]-r.edge);
        close(r.moment,torque*s.gravity/100000);
      }
      if(r.state==="stable"||r.state==="critical"){
        assert.ok(r.contactAt<=r.high+1e-9&&r.contactAt>=r.low-1e-9);
        close(r.moment-r.support*(r.contactAt-r.edge)/100,0);
      }
      for(const offset of [r.leftLimit,r.rightLimit])assert.equal(balanceReading({...s,offset}).state,"critical");
      const geo=balanceLayout(294,327,s);
      assert.ok(geo.a>0&&geo.b<294);
      for(let i=1;i<geo.tags.length;i++)assert.ok(geo.tags[i].x-geo.tags[i-1].x>37);
    }
  assert.equal(balanceReading({...start,loadCount:2,loadAt2:-.01}),null);
  assert.equal(balanceReading({...start,loadCount:4}),null);
});

test("不拦截杠杆、动态下落、其他桌上实验和条件不完整的计算题",()=>{
  for(const prompt of ["把尺子伸出桌边弹拨，为什么会振动","一把尺子沿桌边外推，多久落地？",
    "桌子上的非均匀木板会翻倒吗？","杠杆支点和力臂能不能演示一下",
    "尺子能伸出桌边多少厘米？","不要画图，解释尺子为什么会从桌上掉下",
    "一辆小车上放着半杯水，刹车会洒吗","尺子伸出桌面，帮我编程实现",
    "尺长40厘米，另有50g砝码，最长可伸出桌边多少厘米？"])assert.equal(balanceLesson(prompt),null,prompt);
});

test("刻度尺端点加码时保留题设长度与伸出量，质量缺失只给可调示例",()=>{
  const prompt="一把30cm的均匀刻度尺在桌面上，右端悬出12cm，给最右端再加一个砝码，重心会跑到哪？请演示。";
  for(const side of [-1,1]){
    const lab=balanceLesson(side===1?prompt:prompt.replaceAll("右","左"));
    const s=lab.defaults,m=balanceReading(s);
    assert.equal(s.beamLength,30);
    assert.equal(s.loadCount,1);
    assert.equal(s.loadAt1,side>0?30:0);
    close(side>0?m.rightOver:m.leftOver,12);
    close(m.center,side>0?20:10);
    assert.equal(m.dir,side);
    assert.match(lab.opening,/还需要知道.*质量比/);
    assert.match(lab.opening,/可调示例/);
    assert.match(lab.steps[1][2],/25%/);
    const limit=balanceLimit(s);
    close(limit.ratio,.25);
    close(limit.grams,25);
    const read=n=>balanceReading({...s,load1:n});
    assert.equal(read(24).state,"stable");
    assert.equal(read(25).state,"critical");
    assert.equal(read(26).state,"tip");
  }
  const provided=balanceLesson("桌面上一把长50厘米的刻度尺，质量160克，右端悬出15厘米，给最右端加个砝码，演示重心如何移动。");
  assert.equal(provided.defaults.beamMass,160);
  assert.equal(provided.defaults.loadAt1,50);
  assert.match(provided.opening,/可调示例取砝码/);
  const other=balanceLesson("桌面上的均匀刻度尺长度30cm，左端悬出10cm，最右端放20g的砝码。请给我画出来，演示重心移动。");
  assert.equal(other.defaults.loadAt1,30);
  assert.equal(other.defaults.load1,20);
  assert.equal(balanceLimit(other.defaults),null);
  const solved=balanceLesson("桌面上一把长30厘米的刻度尺，质量100克，右端悬出12厘米，最右端最多能放多少克砝码？");
  assert.equal(solved.defaults.load1,25);
  assert.equal(solved.input.sampleMass,false);
  assert.match(solved.opening,/临界砝码质量约为 25 g/);
  assert.equal(balanceReading(solved.defaults).state,"critical");
  assert.equal(balanceLesson(prompt.replace("请演示。","")),null);
  assert.equal(balanceLesson("一把尺子压着纸在桌沿，质量没给出。先判断能否算出临界伸出长度，别假设，也不用画图。"),null);
  assert.equal(balanceLesson("刻度尺在桌面上，加一个砝码，没给质量，先判断能否算出重心的位置，别假设。"),null);
});
