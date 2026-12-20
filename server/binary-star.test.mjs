import assert from "node:assert/strict";
import test from "node:test";
import { binaryFrame } from "../labs/binary-star.mjs";
import { binaryStarLesson } from "./binary-star.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+" != "+b);
const question="双星质量分别为 2 和 1 倍太阳质量，间距 1 AU，轨道倾角 60°。为什么越重的星转得越慢？同时展示轨道和光谱，能不能从两条速度曲线反推质量比？";

test("双星圆轨道满足质心、径向动量和牛顿引力关系",()=>{
  for (const massA of [.5,2,4])for(const massB of [.5,1,4])for(const separation of [.1,1,5]){
    const frame=binaryFrame({massA,massB,separation,inclination:90,phase:0});
    near(frame.radiusA+frame.radiusB,separation);
    near(frame.radiusA*massA,frame.radiusB*massB);
    near(frame.velocityB*massB,-frame.velocityA*massA);
    near((frame.speedA+frame.speedB)**2*separation/(massA+massB),(2*Math.PI*149597870.7/(365.25*86400))**2);
    near(frame.projectedMass,massA+massB);
  }
});
test("倾角、相位与谱线分辨单元分开处理",()=>{
  const lesson=binaryStarLesson(question);
  const side=binaryFrame({...lesson.defaults,inclination:90,phase:0});
  near(side.period,365.25/Math.sqrt(3));
  near(side.velocityB,-2*side.velocityA);
  near(side.threshold,656.28/18000);
  near(binaryFrame({...lesson.defaults,phase:90}).splitting,0);
  near(binaryFrame({...lesson.defaults,inclination:0}).splitting,0);
  near(binaryFrame({...lesson.defaults,inclination:30,phase:0}).splitting,side.splitting/2);
  assert.ok(side.splitting>side.threshold);
  assert.throws(()=>binaryFrame({...lesson.defaults,massA:0}),RangeError);
});
test("双星问法和带单位的改参，拒绝未支持的定量数据",()=>{
  for(const q of ["两颗恒星绕共同质心公转，线速度为什么不一样？","在双星系统里，两颗恒星质量不同却有相同的公转周期，为什么？画出共同质心、轨道和速度方向。",question])
    assert.equal(binaryStarLesson(q)?.kind,"binaryStar");
  const lesson=binaryStarLesson("双星质量为1.5与3倍太阳质量，间距0.8天文单位，倾角35度，绘制轨道和光谱");
  assert.equal(lesson.defaults.massA,1.5);
  assert.equal(lesson.defaults.massB,3);
  assert.equal(lesson.defaults.separation,.8);
  assert.deepEqual(binaryStarLesson("倾角改为 0°",lesson).defaults,{...lesson.defaults,inclination:0});
  for(const q of ["只用文字说明双星轨道","双星周期为100天，求轨道","双星轨道的偏心率为0.2","双星系统间距 30 AU","双星系统中一颗质量是3倍太阳质量，求另一颗","给我讲月球轨道"])
    assert.equal(binaryStarLesson(q),null);
});
