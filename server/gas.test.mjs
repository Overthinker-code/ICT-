import test from "node:test";
import assert from "node:assert/strict";
import { models } from "../physics-mcp/models.mjs";
import { gasLesson } from "./gas.mjs";
import { gasReading } from "../labs/gas.mjs";

const close=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b)),a+" ≠ "+b);
const final=q=>{const l=gasLesson(q);assert.ok(l,q);return gasReading(l.input,l.defaults);};

test("fixed volume keeps absolute pressure proportional to Kelvin temperature",()=>{
  const q="教室里一个密闭、体积不变的硬罐，里面的理想气体从 300 K 升到 450 K。初压 80 kPa，画图看压强如何变。";
  const l=gasLesson(q);
  assert.equal(l.kind,"gas");
  assert.deepEqual(l.defaults,{position:450,gasReference:80});
  assert.match(l.opening,/120 kPa/);
  assert.equal(l.input.fixed,"volume");
  for(const t of [240,300,375,450,545]) {
    const r=gasReading(l.input,{...l.defaults,position:t});
    close(r.gasValue,80*t/300);
    close(r.gasConstant,80/300);
  }
  close(final("密闭气体定容从0℃升到100℃，初压80千帕，末压是多少？").gasValue,80*373.15/273.15);
  close(final("一定量气体定容从0℃加热到100℃，压强从80kPa变到多少？").gasValue,80*373.15/273.15);
  close(final("定容下气体从300升至600K，起始压强0.1MPa").gasValue,.2);
  close(final("气体定容，原温度300 K，压强从100千帕降到75千帕，求末温。").gasValue,225);
});

test("the isothermal branch matches the physics MCP for independent input values",()=>{
  for(const pressure of [60,101.325,175])for(const volume of [2,8])for(const end of [.5,1,1.5,3]){
    const q="理想气体等温，初压 "+pressure+" kPa，体积从 "+volume+" L 变为 "+end+" L。";
    const result=final(q);
    const ref=models.gas.solve({pressure:pressure*1000,volume:volume/1000,ratio:end/volume,gamma:1.4});
    close(result.gasValue,ref.at(1).isothermal/1000);
    close(result.gasConstant,pressure*volume);
  }
  close(final("等温理想气体压强从0.1 MPa升到200 kPa，初始体积500 mL，体积多少？").gasValue,250);
  close(final("等温气体，体积从 0.004 m³ 压缩到 2 L，压强为初压的几倍？").gasValue,2);
});

test("constant pressure uses the gas volume, with no fabricated numeric givens",()=>{
  close(final("一定量气体在恒压下从 320 K 加热到 400 K，初体积 2 L，画图。").gasValue,2.5);
  assert.match(gasLesson("为什么加热后气体会膨胀？画出定压时体积随绝对温度变化的曲线。").opening,/示例/);
  const question=gasLesson("温度不变，气体体积随压强增加怎样变化？用一个可以调节的曲线解释反比关系。");
  assert.equal(question.input.x.symbol,"p");
  assert.equal(question.input.y.symbol,"V");
  for(const q of [
    "理想气体先等温再绝热，画图对比。","密闭气体定容从0 K到300 K，初压100 kPa。",
    "气体定容，从300 K升到200 K，初压80 kPa。","密闭气体体积恒定，升到450K，求末压。",
    "气体在恒压和恒温条件下体积如何变","气体等温，从1L压缩到2L，初压3千帕。",
    "气体定容，从300到400K，初始表压80kPa。","定压下2mol气体从300K到600K，初体积30L。",
    "理想气体等温压缩 3L 变成 1L，末压为200kPa。","气体定容，升温一倍，初压80kPa，末压多少？",
    "定容气体从300K升至450K，压强增加了80kPa，初态压强多少？",
    "空气定温，体积从6L变为2L，此时压强120kPa，求原压强。","气体等温压缩，变为原体积的三分之一，压强多少倍？",
    "理想气体等温压缩，初压80kPa，体积从200mL变到0.5L。"
  ])assert.equal(gasLesson(q),null,q);
});
