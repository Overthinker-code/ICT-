import { chineseNumber } from "./experiment-input.mjs";
import { summarizeSample, displayNumber } from "../labs/statistics.mjs";

const numeric = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const unit = "(?:厘米|毫米|千米|千克|公斤|分钟|小时|摄氏度|毫秒|毫克|克|米|秒|元|岁|分(?!钟|别|布|组|析)|°C|cm|mm|kg|km|ms|mg|[gms](?![a-z]))";
const item = numeric + "\\s*" + unit + "?";
const series = new RegExp(item + "(?:\\s*[,、;]\\s*" + item + "){2,}", "gi");
const replaceVerb = "(?:改[为成到]|换[为成]|替换[成为]|变[为成]|调(?:整)?[为成到]|修正为|更正为|→|->)";
const change = new RegExp("(" + item + ")\\s*" + replaceVerb + "\\s*(" + item + ")", "gi");
const position = new RegExp(
  "(?:(倒数)?第\\s*([一二三四五六七八九十\\d]+)\\s*(?:项|个(?:数据|样本|数值|数字|点|数)?)|最后(?:一项|一个(?:数据|样本|数值|数字|点|数)?))" +
    "\\s*" + replaceVerb + "\\s*(" + item + ")","gi",
);

function describeMedian(values, suffix) {
  const { sorted, median } = summarizeSample(values);
  const i = Math.floor(sorted.length/2);
  return sorted.length%2 ? "正中间是第 "+(i+1)+" 个数，值为 "+displayNumber(median)+suffix
    : "中间两项是 "+sorted[i-1]+" 和 "+sorted[i]+"，取两者的平均值 "+displayNumber(median)+suffix;
}

export function statisticsLesson(query) {
  const q = query.normalize("NFKC").replaceAll("−","-");
  if (q.length>330 || !/均值|平均数|平均值|中位数/.test(q) ||
    /加权|几何平均|调和平均|移动平均|平均速|方差|标准差|极差|众数|偏度|峰度|分位数|频数|频率|箱线|正态|概率/.test(q) ||
    /代码|编程|证明|推导|翻译|仅用文字|不要(?:画|图)|不想看图|只要答案|两组|多组|新增|再加|加入|去掉|删除|剔除|移除|漏记|缺失|未知|求原|反推|分别替换|都改|全部改|翻倍|百分|[%‰/]|[a-zA-Z]\s*=/.test(q)) return null;

  return oneChange(q);
}

function oneChange(q, selected = null) {
  // Resolve a named extreme once, keeping the single-edit validation below.
  const extreme = q.match(/(最大值|最高分|最小值|最低分)(?=\s*(?:改[为成到]|换[为成]|变[为成]|调(?:整)?[为成到]))/);
  if (extreme) {
    const samples=[...q.matchAll(series)];
    if(samples.length!==1 || /同时|并列|所有|各自/.test(q) || (q.match(/最大值|最高分|最小值|最低分/g)??[]).length!==1)return null;
    const items=samples[0][0].split(/[,、;]/).map(v=>parseFloat(v));
    const value=(/大|高/.test(extreme[1])?Math.max:Math.min)(...items);
    if(items.filter(n=>n===value).length>1 && !/一个(?:最|最高|最低)/.test(q))return null;
    if (selected !== null) return null;
    return oneChange(q.replace(extreme[0], String(value)), items.indexOf(value));
  }
  // Keep the original index even when two observations have the same value.
  // A rank after sorting and a position in the original list are different.
  const positions = [...q.matchAll(position)];
  if (positions.length) {
    if (selected !== null || positions.length !== 1 || /排序|排好|从小到大|从大到小|按大小/.test(q)) return null;
    const [mention, fromEnd, numeral, target] = positions[0];
    const sequence = [...q.replace(mention,"#").matchAll(series)];
    if (sequence.length !== 1) return null;
    const items = sequence[0][0].split(/[,、;]/);
    const rank = numeral ? (/^\d+$/.test(numeral) ? +numeral : chineseNumber(numeral)) : 1;
    if (!Number.isInteger(rank) || rank < 1 || rank > items.length) return null;
    const index = fromEnd || !numeral ? items.length-rank : rank-1;
    return oneChange(q.replace(mention, () => items[index]+"改为"+target),index);
  }
  // A partial match must never replace an unsupported datum or second series.
  const changes = [...q.matchAll(change)];
  if (changes.length>1) return null;
  const withoutChange = q.replace(change,"#");
  const lists = [...withoutChange.matchAll(series)];
  if (lists.length!==1) return null;
  const [list] = lists;
  const fields = list[0].split(/[,、;]/);
  if (fields.length>20 || fields.some(v=>/^[+-]?0\d/.test(v.trim()))) return null;
  let rest = withoutChange.slice(0,list.index)+"#"+withoutChange.slice(list.index+list[0].length);
  // Sample size is metadata only if it agrees with the actual series.
  rest=rest.replace(/(\d+)\s*(?:个(?:人|学生|同学|样本值?|观测值|数值|数据|数字|数)|名(?:学生|同学)|次(?:测验|考试|测量)|位(?:同学|学生)|人)(?=[^#\d]*#)/g,
    (all,count)=>+count===fields.length?"":all);
  if (/[\d=<>]|改成|改为|变为|变成|替换|调整为|换成|更正|修正|增加|减少|加上|减去|都[加减乘除]/.test(rest) ||
      /[a-zA-Z°]\s*#|#\s*[a-zA-Z°]|[a-zA-Z?？一二三四五六七八九十零]\s*[,、;]\s*#|#\s*[,、;]\s*[a-zA-Z?？一二三四五六七八九十零]/.test(rest)) return null;
  const values = fields.map(v=>parseFloat(v));
  const edits = changes.length ? changes[0].slice(1) : [];
  const tokens = fields.concat(edits);
  if (tokens.some(v=>Math.abs(parseFloat(v))>1e6 || /\.\d{5}/.test(v))) return null;
  const units = new Set(tokens.map(v=>v.replace(new RegExp(numeric),"").trim()).filter(Boolean));
  if (units.size>1) return null;
  const suffix = [...units][0] ?? (/成绩|分数|得分/.test(q)?"分":"");
  const base = summarizeSample(values);
  const index = edits.length ? selected ?? values.indexOf(parseFloat(edits[0])) : values.indexOf((/最大值|最高分/.test(rest)?Math.max:Math.min)(...values));
  if (selected !== null && values[selected] !== parseFloat(edits[0])) return null;
  if (index<0 || edits.length && /所有|每个|每一个|[二两三四五六七八九十]个\s*#/.test(rest)) return null;
  const value = edits.length ? parseFloat(edits[1]) : values[index];
  const updated = values.with(index,value);
  const result = summarizeSample(updated);
  const formatted = n=>displayNumber(n)+suffix;
  const shift = result.mean-base.mean;
  const opening = edits.length
    ? "把 "+formatted(values[index])+" 改为 "+formatted(value)+" 后，平均数"+(shift===0?"仍为 "+formatted(result.mean):"从 "+formatted(base.mean)+" 变为 "+formatted(result.mean))+
      "，中位数"+(base.median===result.median?"仍为 "+formatted(base.median)+"。":"从 "+formatted(base.median)+" 变为 "+formatted(result.median)+"。")
    : "这 "+values.length+" 个数的平均数为 "+formatted(base.mean)+"，中位数为 "+formatted(base.median)+"。";
  const delta = value-values[index];
  const meanNote = edits.length
    ? "总和从 "+formatted(base.sum)+" 变成 "+formatted(result.sum)+"。样本数没有变，平均数的变化量为 $"+displayNumber(delta)+"\\div "+values.length+(Math.abs(+displayNumber(shift)-shift)<1e-10?"=":"\\approx ")+displayNumber(shift)+"$"+suffix+"。"
    : "将 "+values.length+" 个数加起来得到 "+formatted(base.sum)+"，再除以 "+values.length+"。拖动下排的点，观察平均数怎样跟着它移动。";
  return {
    kind:"statistics", title:"平均数与中位数", opening,
    defaults:{ index,value },
    input:{ values,unit:suffix,modified:!!edits.length },
    quantities:{ mean:{label:"平均数",unit:suffix}, median:{label:"中位数",unit:suffix} },
    steps:[
      ["mean","看每个数对平均数的影响",meanNote],
      ["middle","重新排序，观察中间位置","从小到大排列"+(edits.length?"调整后的":"原来的")+"数据，"+describeMedian(updated,suffix)+"。蓝圈标出参与计算的数值。"],
      ["explore","拖动一个点试试","上排保留原数据，下排一次只调整一个点。把最小值往左拖，平均数会被拉低，排在中间的数却不会变。这就是中位数不容易受个别极端值影响的原因。"],
    ],
  };
}
