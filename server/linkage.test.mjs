import { test } from "node:test";
import assert from "node:assert/strict";
import { linkageLesson } from "./linkage.mjs";
import { linkageLayout,linkageLimits,linkageSolver } from "../labs/linkage.mjs";

const close=(actual,expected,eps=1e-8)=>assert.ok(Math.abs(actual-expected)<eps,actual+" ≠ "+expected);
const wiper="汽车的雨刷为什么能把电机的旋转变成来回摆动？让我拖一拖曲柄看看连杆怎么带动它。";

test("雨刮器、曲柄摇杆和曲柄滑块能区分装置，追问只改对应参数",()=>{
  for(const q of [wiper,"雨刮器来来回回摆动，为什么不用让电机反转？","刮水器的工作原理，给我演示一下"]){
    const lesson=linkageLesson(q);
    assert.equal(lesson.kind,"linkage");
    assert.equal(lesson.input.wiper,true);
    assert.deepEqual(lesson.steps.map(s=>s[0]),["drive","turn","reverse"]);
    assert.match(lesson.opening,/单臂雨刷/);
    const longer=linkageLesson("让曲柄长一点，看看有什么变化",lesson);
    assert.deepEqual(longer.defaults,{...lesson.defaults,radius:4});
    const faster=linkageLesson("电机快一点",longer);
    assert.deepEqual(faster.defaults,{...longer.defaults,rpm:15});
  }
  assert.equal(linkageLesson("画个曲柄摇杆演示一下").input.wiper,false);
  assert.equal(linkageLesson("怎样让曲柄通过连杆推动活塞运动？").input.mechanism,"slider");
  assert.equal(linkageLesson("曲柄滑块的运动和位置曲线能不能一起演示？").input.mechanism,"slider");
});

test("角度和杆长的整个调节范围都满足闭合条件，解析速度与数值微分一致",()=>{
  for(const q of [wiper,"做一个曲柄滑块机构的交互演示"]){
    const {input,defaults}=linkageLesson(q),slider=input.mechanism==="slider";
    const ranges=linkageLimits(input);
    for(const radius of [defaults.radius,...ranges.radius])for(const rod of [defaults.rod,...ranges.rod]){
      const state={...defaults,rod,radius};
      const {turn,reverse,at}=linkageSolver(input,state);
      const output=angle=>at(angle).readings[slider?"position":"rockAngle"];
      const velocity=angle=>at(angle).readings[slider?"speed":"swingSpeed"];
      close(output(0),output(360));
      close(Math.abs(turn.value-reverse.value),at(0).readings[slider?"stroke":"span"]);
      for (const end of [turn,reverse]){
        const a=end.angle,pt=at(a);
        close(output(a),end.value);
        close(velocity(a),0);
        close(pt.x*pt.v-pt.y*pt.u,0);
        assert.ok(velocity(a-.01)*velocity(a+.01)<0);
      }
      for(let angle=0;angle<=360;angle+=.5){
        const pose=at(angle);
        close(Math.hypot(pose.x,pose.y),radius);
        close(Math.hypot(pose.x-pose.u,pose.y-pose.v),rod);
        close(pose.readings.error,0);
        if(slider){close(pose.v,0);close(pose.readings.stroke,2*radius);}
        else{close(Math.hypot(pose.u-input.ground,pose.v),input.arm);assert.ok(pose.v>0);}
        const dt=.00001,delta=dt*6*state.rpm;
        close(velocity(angle),(output(angle+delta)-output(angle-delta))/(2*dt),2e-6);
      }
    }
  }
});

test("杆长不可实现时拒绝求解，最窄视窗的曲柄、刷片和滑块不出界",()=>{
  for(const q of [wiper,"曲柄摇杆如何运动","曲柄滑块"]){
    const {input,defaults}=linkageLesson(q);
    assert.throws(()=>linkageSolver(input,{...defaults,rod:1}),RangeError);
    if(input.mechanism==="rocker")assert.throws(()=>linkageSolver(input,{...defaults,rod:17}),RangeError);
    const ranges=linkageLimits(input);
    for(const radius of ranges.radius)for(const rod of ranges.rod){
      const model=linkageSolver(input,{...defaults,rod,radius});
      for(const [w,h] of [[257,346],[314,346],[573,424],[900,346]]){
        const {ox,oy,scale,top}=linkageLayout(w,h,input);
        if(input.mechanism==="slider")assert.ok((rod-2*radius)*scale>15);
        for(let angle=0;angle<360;angle+=5){
          const {x,y,u,v,readings}=model.at(angle);
          const points=[[x,y],[u,v]];
          if(input.wiper){
            const t=readings.rockAngle*Math.PI/180;
            points.push([input.ground-10.2*Math.cos(t),-10.2*Math.sin(t)]);
          }
          for(const [x,y] of points){
            assert.ok(ox+x*scale>=8&&ox+x*scale<w-8);
            assert.ok(oy+y*scale>=35&&oy+y*scale<top-15);
          }
        }
      }
    }
  }
});

test("不以示例杆长代替定量数据，不拦截文字、非机构和跨主题需求",()=>{
  for(const q of [
    "汽车雨刷摆动的角度能达到多少？","雨刷怎么工作，只用文字解释",
    "图中曲柄摇杆机构长度已知，求摇杆摆角","画一幅画，雨刷在风里摆动",
    "曲柄滑块机构，曲柄长 30 mm，转速1000 rpm，求速度","曲柄半径三厘米，连杆长八厘米，解释曲柄滑块",
    "偏置曲柄滑块的急回特性如何计算","为什么雨刮器不动了，怎样维修","用代码写一个雨刮转动的动画",
    "把雨刷来回运动的画面写成故事","雨刷电机控制电路的工作原理","曲柄摇杆和曲柄滑块各有什么特点",
    "汽车螺旋雨刷推荐","程控雨刷系统工作流程图","曲柄压力机的工作原理",
    "曲柄带动自行车后轮的转动怎么画","活塞带动曲轴转动的过程中气体如何做功",
  ])assert.equal(linkageLesson(q),null,q);
});
