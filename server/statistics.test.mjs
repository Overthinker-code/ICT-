import assert from "node:assert/strict";
import test from "node:test";
import { summarizeSample } from "../labs/statistics.mjs";
import { statisticsLesson } from "./statistics.mjs";

test("one edit preserves the original scores and recomputes both statistics",()=>{
  const lesson=statisticsLesson("一组考试成绩为 52、75、78、80、95，如果 52 改成 15，中位数和均值分别怎么变？画图比较。");
  assert.equal(lesson.kind,"statistics");
  assert.deepEqual(lesson.input,{values:[52,75,78,80,95],unit:"分",modified:true});
  assert.deepEqual(lesson.defaults,{index:0,value:15});
  assert.match(lesson.opening,/76分.*68\.6分.*78分/);
  assert.match(lesson.steps[0][2],/380分.*343分.*-7\.4/);
  const read=value=>summarizeSample(lesson.input.values.with(0,value));
  assert.equal(read(15).median,78);
  assert.equal(read(90).median,80);
  assert.equal(read(90).mean,83.6);
  assert.equal(lesson.input.values[0],52);
});

test("supports repeated observations, consistent units and even samples",()=>{
  const lesson=statisticsLesson("气温 -12.4℃、-7.2℃、-7.2℃、-7.2℃、-5.1℃、0.1℃，将 -12.4℃ 改为 5.5℃，平均数和中位数怎么变？");
  assert.equal(lesson.input.unit,"°C");
  assert.equal(lesson.defaults.value,5.5);
  assert.equal(summarizeSample(lesson.input.values).mean,-6.5);
  assert.equal(summarizeSample(lesson.input.values.with(0,5.5)).median,-6.15);
  const input=statisticsLesson("10cm、20cm、30cm，20 cm 换成 25 cm 求中位数");
  assert.deepEqual(input.defaults,{index:1,value:25});
  assert.equal(input.input.unit,"cm");
  assert.equal(statisticsLesson("画图讲 [1，1，1，1] 的平均值和中位数。").input.modified,false);
  assert.equal(summarizeSample([0.1,0.2,0.3,-0.6]).mean,0);
});

test("unsupported units, additional data or unclear edits fall back without fabricating numbers",()=>{
  for (const prompt of [
    "可视化一下均值和中位数是什么？", "看 1、2、3 和 4、5、6 的均值", "平均数 [1,3,5,x]",
    "均值 1,2,3,?","均值 [1,2,3,4/9]", "成绩 1,2,3,4，把 8 改成 9，均值如何？",
    "1、4、8、9，把1改为3，8改成4，均值如何？", "2、3、4，加入一个5，平均值变多少？",
    "平均数 2cm,5cm,8m", "求 20,30,50 的加权平均数", "1、2、3的平均数和标准差", "2、3、4 求均值，不要画图",
    "平均数怎么计算 1.11111、2、3", "3、6、9000000，求平均数", "1.3，2，3，问中位数和众数",
    "求1、2、3、四、五的均值", "[1,1,2,3,7] 把两个1改成 0，平均值如何变？",
    "小明跑了1秒、2秒、5秒、10秒，求平均速度和中位数", "求 2,3,4 的偏度和平均数"
  ]) assert.equal(statisticsLesson(prompt),null,prompt);
});

test("mean and median match independently sorted data across changed ranks",()=>{
  for(let count=3;count<=20;count++) {
    const data=Array.from({length:count},(_,i)=>(i*17%9)-3);
    for(let value=-8;value<=12;value++){
      const next=data.with(0,value);
      const expected=[...next].sort((a,b)=>a-b);
      const middle=count/2;
      const actual=summarizeSample(next);
      assert.equal(actual.mean,next.reduce((x,y)=>x+y)/count);
      assert.equal(actual.median,count%2 ? expected[Math.floor(middle)] : (expected[middle]+expected[middle-1])/2);
      assert.deepEqual(actual.sorted,expected);
    }
  }
});

test("人数、次数和观测值分开读取，保留重复值和极值选择",()=>{
  const q="8 个人的分数是 5、6、6、8、8、9、9、10。想改最小值比较平均数和中位数，画张图。";
  const a=statisticsLesson(q);
  assert.deepEqual(a.input.values,[5,6,6,8,8,9,9,10]);
  assert.equal(a.defaults.index,0);
  assert.equal(statisticsLesson(q.replace("最小值","最大值")).defaults.index,7);
  assert.equal(statisticsLesson(q.replace("8 个人","7 个人")),null);
  const b=statisticsLesson("某班 5 次测验成绩为 60、60、70、80、90。把一个 60 换成 100，给图看平均数和中位数怎么变。");
  assert.deepEqual(b.defaults,{index:0,value:100});
  assert.match(b.opening,/80分/);
});

test("positional edits retain the original sample index, units, duplicate values and order",()=>{
  const series = "抽取 6 个样本，8、-5、6、-5、0、12，";
  for(const [verb, index, target] of [
    ["最后一个数调成 -3",5,-3],
    ["将第四个数据改为 18",3,18],
    ["把第 2 项调整到 -1",1,-1],
    ["倒数第三个点换成 0",3,0],
    ["最高分改为 22",5,22],
    ["最后一项变为 2.15",5,2.15],
  ]) {
    const q = series + verb + "，平均数和中位数如何变化？";
    assert.deepEqual(statisticsLesson(q)?.defaults,{index,value:target},q);
  }
  for (const edit of ["第0个数改为 2", "第七个数据换成 2", "排序后第一个数换成 5", "第一项改为 2，第三项调为 1", "最后两个数替换为 1"]) {
    const q=series+edit+"，中位数怎么变？";
    assert.equal(statisticsLesson(q),null,q);
  }
  assert.equal(statisticsLesson("12cm、8cm、4cm，把第一项改为 3m，中位数怎么变？"),null);
});
