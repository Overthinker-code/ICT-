import { curveLesson } from "./curve-lesson.mjs";

const months = { 年:12, 季度:3, 月:1 };
const canonical = unit => unit === "日" ? "天" : unit==="年度" ? "年" : unit;
const format = value => String(Number(value.toPrecision(10)));

// Only constant factors with one starting amount, one rate and one horizon.
// A quoted annual rate with monthly compounding needs a separate convention.
export function growthLesson(query) {
  const q=query.normalize("NFKC").replace(/\s+/g,"").replace(/每一(?=个?(?:季度|年|月|天|日|次|期|步))/g,"每");
  if (!/每|复利|利率/.test(q)) return null;
  if (/单利|连续复利|定投|追加|还款|贷款|提取|取出|税|手续费|先.{0,9}再|变动利率|反推|翻倍|百分点/.test(q)) return null;
  if (/复利[两二三四五六七八九十]|每隔|(?:按|每)[半两一二三四五六七八九十]|每周|负|[-−+]\d/.test(q)) return null;
  const numbers=[...q.matchAll(/\d+(?:\.\d+)?/g)];
  if (numbers.length!==3 || /[\d.]\.\.|[^\d]\.\d|\d,\d{3}\b/.test(q)) return null;
  const rate=q.match(/(乘以?|乘上|×|利率|增长率?|增加|递增|上升|衰减率?|减少|递减|下降|降低)(?:了|为|是|:|=)?(\d+(?:\.\d+)?)(%?)/);
  const duration=q.match(/(\d+)(?:个)?(季度|年|月|天|日|次|期|步)/);
  if (!rate || !duration) return null;
  const multiplier=/^(?:乘|×)/.test(rate[1]), loss=/衰减|减少|递减|下降|降低/.test(rate[1]);
  const interest=/复利|利率/.test(q);
  if ((!rate[3] && !multiplier) || (interest && (!/复利/.test(q) || multiplier || loss))) return null;
  const cadence=[...q.matchAll(/(?:每个?|按)(季度|年|月|天|日|次|期|步)|(年度?|月|季度|日)(?=利率)/g)]
    .map(m=>canonical(m[1]??m[2]));
  if (!cadence.length || new Set(cadence).size!==1) return null;
  const period=cadence[0], unit=canonical(duration[2]);
  const periods=period===unit ? Number(duration[1]) : Number(duration[1])*months[unit]/months[period];
  if (!Number.isInteger(periods) || periods<1 || periods>600) return null;
  const rateIndex=rate.index+rate[0].indexOf(rate[2]);
  if (!numbers.some(m=>m.index===duration.index) || !numbers.some(m=>m.index===rateIndex)) return null;
  if (/[倍次]/.test(q[rate.index+rate[0].length]??"")) return null;
  const initial=numbers.find(m=>m.index!==duration.index && m.index!==rateIndex);
  if (!initial || /(?:最后|最终|变成|变为|达到|剩下|降至|增加到|总共|共计|终值|本息合计|本息|利息)(?:为|是|:|=)?$/.test(q.slice(0,initial.index))) return null;
  const tail=q.slice(initial.index+initial[0].length);
  const amountUnit=tail.match(/^(万元|元|件|个|人|台|毫克|千克|克|吨|升|米|kg|mg|g)/)?.[1]??"";
  const knownStart=/(?:从|起点|初始(?:产量|值|量|数量)?|起始值|第一项|本金|原有|起初有|最初有|首项)(?:为|是|:|=)?$/.test(q.slice(0,initial.index));
  if ((!knownStart && !/^(?:万元|元)/.test(tail)) || (interest && !/^(万元|元)$/.test(amountUnit))) return null;
  if (!amountUnit && !/^(?:开始|出发|[,。;]|每|$)/.test(tail)) return null;
  if (/^(?:[/·²³]|[a-zA-Z]|克拉)/.test(tail.slice(amountUnit.length)) || /\d(?:米每秒|克拉)/.test(q)) return null;
  const amount=Number(initial[0]), k=Number(rate[2])/(multiplier && rate[3]?100:1);
  if (!(amount>0 && amount<=1e8 && k>0) || loss && k>=100) return null;
  const factor=multiplier?k:1+(loss?-1:1)*k/100;
  if (factor===1 || !Number.isFinite(factor) || amount*factor**periods<1e-12) return null;
  const maxFactor=(1e11/amount)**(1/periods);
  const max=loss?Math.min(99.99,Math.max(20,k*2)):multiplier?
    Math.min(maxFactor,Math.max(1.5,k*2)):Math.min((maxFactor-1)*100,Math.max(10,k*2));
  if (max<k) return null;

  const parameter=multiplier?"每"+period+"乘数":interest?period+"利率":loss?"减少率":"增长率";
  const label=interest?"本息合计":/产量/.test(q)?"模型产量":amountUnit?"数量":"数值";
  const durationUnit=period==="月"?"个月":period==="季度"?"个季度":period;
  const result=amount*factor**periods;
  const display=amountUnit==="元" && result>=.01 ? result.toFixed(2) : String(Number(result.toPrecision(7)));
  const formula=amount+"*"+(multiplier?"k":loss?"(1-k/100)":"(1+k/100)")+"^x";
  const rule=multiplier?"乘 "+format(k): (loss?"减少 ":"增长 ")+format(k)+"%，相当于乘 "+format(factor);
  const lab=curveLesson({
    layout:"curve",title:interest?"复利与本息变化":multiplier?"等比数列的逐步变化":label+"的逐期变化",
    opening:"从 "+amount+(amountUnit?" "+amountUnit:"")+" 开始，每"+period+rule+"。"+
      "经过 "+periods+" "+durationUnit+"后约为 "+display+(amountUnit?" "+amountUnit:"")+"。"+
      "这是离散变化，每完成一个周期才更新一次读数。"+
      (/件|人|台|个/.test(amountUnit)?"小数表示模型估算值。":""),
    x:{label:period==="步"?"步数":period==="年"||period==="月"||period==="天"?"经过时间":"周期数",unit:durationUnit,min:0,max:periods,initial:0},
    y:{label,unit:amountUnit},formula,
    parameter:{label:parameter,unit:multiplier?"":"%",min:0,max,initial:k},
    steps:[
      {label:"确认初值",at:0,text:"横坐标为零时，图上标出的是起始值。"},
      ...(periods>1?[{label:"看一次变化",at:1,text:"把上一个值乘以 "+format(factor)+"，得到下一个值。"}]:[]),
      {label:"对照终点",at:periods,text:"连续乘 "+periods+" 次，得到 $"+amount+"\\times "+format(factor)+"^{"+periods+"}$。调整"+parameter+"，比较两条曲线的终点。"},
    ],
  });
  if (!lab) return null;
  lab.input.discrete=true;
  lab.input.x.step=1;
  return lab;
}
