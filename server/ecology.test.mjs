import test from "node:test";
import assert from "node:assert/strict";
import { ecologyLesson } from "./ecology.mjs";
import { energyProfile } from "../labs/ecology.mjs";

test("food-chain energy follows the supplied links and updates only downstream levels",()=>{
  const lesson=ecologyLesson("草→蝗虫→青蛙→蛇→鹰，生产者固定 100000 kJ，相邻营养级传递效率分别为 15%、20%、12%、10%，请解释能量流动。");
  assert.deepEqual(lesson.input.names,["草","蝗虫","青蛙","蛇","鹰"]);
  assert.deepEqual(lesson.defaults,{energy:100000,level:5,eff1:15,eff2:20,eff3:12,eff4:10});
  assert.deepEqual(energyProfile(lesson.defaults,5),[100000,15000,3000,360,36]);
  assert.deepEqual(energyProfile({...lesson.defaults,eff2:30},5),[100000,15000,4500,540,54]);
  assert.match(lesson.opening,/36 kJ/);
  assert.match(lesson.steps[1][2],/并非定律/);
  assert.match(lesson.steps[0][2],/同化量.*一只动物.*生物量/);
});

test("units, ordinal levels and direct predator-prey statements retain inputs",()=>{
  const numeric=ecologyLesson("第一营养级同化量为2000kJ，传递效率是15%，求第三营养级的同化量。");
  assert.match(numeric.opening,/45 kJ/);
  const short=ecologyLesson("用食物链 草→兔→鹰 展示能量金字塔");
  assert.deepEqual(short.input.names,["草","兔","鹰"]);
  assert.match(short.opening,/假设/);
  const variable=ecologyLesson("水草-小鱼-大鱼，每级能量传递效率10%，初始能量2万千焦。");
  assert.equal(variable.defaults.energy,20000);
  assert.match(variable.opening,/200 kJ/);
  assert.equal(ecologyLesson("食物链 A→B→C，生产者固定80 MJ，每级传递效率12.5%，求 C 的能量。").input.unit,"MJ");
  const chain=ecologyLesson("狐狸吃兔子，兔子吃草，演示这条食物链的能量传递。");
  assert.deepEqual(chain.input.names,["草","兔子","狐狸"]);
  assert.match(ecologyLesson("为什么生态系统中的能量传递效率常说是10%～20%？").opening,/常用估计/);
});

test("do not substitute a simple food chain for unsupported energy or consumption problems",()=>{
  for(const q of [
    "生态系统有七个营养级，请画能量金字塔","草→兔→狐，草同化300kJ，狐狸同化3kJ，求传递效率",
    "草→兔→鹰，能量传递效率分别是10%、20%、30%","草→鼠→鹰，能量传递效率为110%",
    "太阳→草→兔→鹰，画能量金字塔","一只狼的摄食量按能量传递效率估计吗？",
    "兔吃草，鼠吃草，请算能量传递","兔→草，求能量传递效率","食物链草→兔→鹰，草固定1000kJ，求鹰同化量",
    "食物网能量流动如何计算","太阳辐射与生态系统的能量输入","物体能量传递与做功","草→兔→狐，狐有10J，效率15%，求草固定的能量。",
    "食物链草→兔→鹰，初始能量为1000 kJ/m²，传递效率10%","草→兔→狐，能量传递效率10%～20%，草同化1000kJ，求终值"
  ])assert.equal(ecologyLesson(q),null,q);
});
