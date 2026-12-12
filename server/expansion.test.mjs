import assert from "node:assert/strict";
import test from "node:test";
import { expansionLesson } from "./expansion.mjs";
import { expansionAt } from "../labs/expansion.mjs";

const original="普通液体温度计的液面为什么会升？给我一个能动的剖面图。";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" != "+b);

test("温度计剖面显示玻璃的膨胀，酒精体积增量不能全部算成液柱位移",()=>{
  const lab=expansionLesson(original);
  assert.equal(lab.kind,"expansion");
  assert.deepEqual(lab.defaults,{temperature:35,bore:.30});
  assert.deepEqual(lab.steps.map(step=>step[0]),["surface","volume","fine","wide"]);
  assert.match(lab.opening,/玻璃泡也会膨胀/);
  assert.match(lab.opening,/弯月面最低处/);
  const result=expansionAt(lab.defaults);
  close(result.liquidDelta,1.65);
  close(result.glassDelta,.0405);
  close(result.excess,1.6095);
  close(result.spacing,1.5179844794453665);
  close(result.displacement*result.area,result.excess);
  assert.ok(result.displacement<result.liquidDelta/result.area);
});

test("各管径的 20 °C 基线由填充量决定，换管重新标定后读数一致",()=>{
  for(let i=24;i<=48;i++){
    const bore=i/100;
    const zero=expansionAt({temperature:20,bore});
    const next=expansionAt({temperature:21,bore});
    close(zero.displacement,0);
    close(zero.height*zero.area,2.8);
    close(next.height-zero.height,zero.spacing);
    for(const temperature of [0,.1,10,18.5,20,25,40,49.9,50]){
      const r=expansionAt({temperature,bore});
      close((r.height-zero.height)/zero.spacing+20,temperature);
      close(r.height*r.area+97.2+r.glassDelta,100+r.liquidDelta);
      assert.ok(r.height>0&&r.height<145);
      assert.equal(Math.sign(r.displacement),Math.sign(temperature-20));
    }
  }
});

test("内径加倍，净增体积不变，每度间距与位移都是细管的四分之一",()=>{
  for(const temperature of [5,20,35,50]){
    const a=expansionAt({temperature,bore:.24}),b=expansionAt({temperature,bore:.48});
    close(b.area,4*a.area);
    close(a.excess,b.excess);
    close(a.displacement,4*b.displacement);
    close(a.spacing,4*b.spacing);
  }
  assert.throws(()=>expansionAt({temperature:60,bore:.25}));
  assert.throws(()=>expansionAt({temperature:20,bore:0}));
  assert.throws(()=>expansionAt({temperature:NaN,bore:.26}));
});

test("支持普通概念、降温、附带演示参数与同一装置的追问",()=>{
  assert.ok(expansionLesson("酒精温度计是怎么利用热胀冷缩测温的？"));
  assert.ok(expansionLesson("温度计的玻璃泡也会膨胀，液柱为什么还能升高？"));
  assert.ok(expansionLesson("温度计为什么要把管子做细？画个图。"));
  assert.ok(expansionLesson("温度计遇冷时液面为什么下降？").defaults.temperature<20);
  const lab=expansionLesson("画液体温度计剖面图，内径 0.36 mm，液温 28.5℃。");
  assert.deepEqual(lab.defaults,{temperature:28.5,bore:.36});
  assert.deepEqual(expansionLesson("只把内径改为 0.24 毫米",lab).defaults,{temperature:28.5,bore:.24});
  assert.deepEqual(expansionLesson("把液温调到 0 度",lab).defaults,{temperature:0,bore:.36});
  assert.deepEqual(lab.defaults,{temperature:28.5,bore:.36});
});

test("数值题、读图校准、特定材料、热传递过程和禁止画图时不替换题设",()=>{
  for(const q of [
    "普通液体温度计的升温原理只用文字解释，不要画图。",
    "液体温度计从 15°C 到 35°C 液面升 2cm，求分度值。",
    "某支温度计读数不准，如何校正？","温度计内径 0.14 mm，请画出热胀冷缩过程。",
    "画一幅液体温度计，温度 101 ℃。","玻璃温度计升温一度，液面要升多少？",
    "两支温度计，内径和玻璃泡不同，哪个更灵敏？","酒精温度计液面先降后升的原因是什么？",
    "体温计为什么甩一下才能用？","水银温度计的原理是什么？","热电偶式温度计是怎么测温的？",
    "如图甲乙温度计液面对应什么温度？","把玻璃管做细，毛细现象的原理是什么？",
    "为什么液体受热膨胀？","把温度改成 40°C，给我演示气体膨胀。",
  ])assert.equal(expansionLesson(q),null,q);
});
