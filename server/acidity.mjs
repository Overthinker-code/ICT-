// Definition: https://goldbook.iupac.org/terms/view/P04524
// 25 °C model: https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh
const phValue = n => String(Number(n.toFixed(3)));
const factor = distance => {
  const exponent = Math.abs(distance);
  return Number.isInteger(exponent) && exponent>4 ? "10^{"+exponent+"}" : Number((10**exponent).toPrecision(5)).toString();
};
const comparison = (a,b) => "从 pH "+phValue(a)+" 到 "+phValue(b)+"，氢离子活度"+
  (b>a?"降为原来的 $1/"+factor(b-a)+"$":"升为原来的 $"+factor(b-a)+"$ 倍")+"。";

export function acidityLesson(query) {
  let q=query.normalize("NFKC").replaceAll("−","-").trim();
  if (!/pH(?![a-z])/i.test(q) || q.length>220 ||
      /盐酸|硫酸|醋酸|氨水|酸碱混合|混合|滴定|缓冲|稀释|强酸|弱酸|强碱|弱碱|浓溶液|活度系数|非理想|离子强度|解离度|电离度|溶解度|大气|二氧化碳|加热|冷却|温度变化|摄氏度以外|生理|血液|海水|自来水|药|饮用|实验步骤|加[入水]|毫升|体积|摩尔|mol|pKa|pKb|NaOH|HCl|代码|翻译|不用图|不想看图|不画图|只要文字|求证/i.test(q)) return null;
  // Remove chemical subscripts before scanning for numerical constraints.
  q=q.replace(/H3O\+?/gi,"水合氢离子").replace(/H2O/gi,"水").replace(/H\+/gi,"氢离子").replace(/OH-/gi,"氢氧根");
  const temps=[...q.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(?:°\s*C|摄氏度|度)/gi)];
  if (temps.length>1 || temps.length && Number(temps[0][1])!==25 || /零下|华氏|沸水|冰水/.test(q)) return null;
  if (temps.length) q=q.replace(temps[0][0],"");
  const step=q.match(/pH\s*值?\s*每?\s*(?:增加|升高|增大|提高|降低|减少|下降)\s*(1(?:\.0+)?|一)(?![\d.])/i);
  if (step) q=q.replace(step[0],"");
  const pair=q.match(/pH\s*值?\s*(?:范围|区间)?\s*(?:在|是|为|从|由|=|:)?\s*(\d+(?:\.\d+)?)\s*(?:到|至|~|–|—|-|变为|升至|降至|升到|降到|变到)\s*(?:pH\s*)?(\d+(?:\.\d+)?)/i);
  const single=pair?null:q.match(/pH\s*值?\s*(?:为|等于|是不是|是|=|:)?\s*(\d+(?:\.\d+)?)/i);
  const neutral=/纯水|中性|中性点|中和点|水的?\s*pH|水在.{0,12}pH|pH.{0,8}纯水/i.test(q);
  if (/中和点|并非|是否相同|一定等于|一[到至]|[二三四五六七八九十]+(?:点|[到至])/.test(q)) return null;
  if (!neutral && !single && !pair && !step && !/氢离子|浓度|酸碱性|对数|数量级|活度|pOH|酸性|碱性/i.test(q)) return null;
  const leftover=q.replace(pair?.[0]??single?.[0]??"","");
  if (/[\d=<>%]|pH\s*值?\s*(?:为|等于|是|从|在|由)?\s*[零一二三四五六七八九十]/i.test(leftover)) return null;
  const increase=step&&!/降低|减少|下降/.test(step[0]);
  const start=Number(pair?.[1]??single?.[1]??(neutral?7:increase?4:step?8:7));
  const end=pair?Number(pair[2]):null;
  if (pair && Math.abs(start-end)<.01-1e-9 || [start,end].some(n=>n!==null&&(n<1||n>13||Math.abs(n*100-Math.round(n*100))>1e-7)))return null;
  if(pair && (/降[到至]/.test(pair[0]) && end>start || /升[到至]/.test(pair[0]) && end<start))return null;
  if (/纯水/.test(q) && (pair||start!==7))return null;
  const water=neutral && !pair && start===7;
  const min=pair?Math.min(start,end):Math.min(2,start);
  const max=pair?Math.max(start,end):Math.max(12,start);
  const difference=end!==null?Math.sign(end-start):step?(increase?1:-1):start>=max?-1:1;
  const neighbor=Number((start+difference*Math.min(1,max-min)).toFixed(2));
  if (neighbor<min || neighbor>max) return null;
  const definition="严格地说，$\\mathrm{pH}=-\\log_{10}a(\\mathrm{H^+})$，这里的活度没有单位。图中用 25 ℃ 稀水溶液近似，把 $10^{-\\mathrm{pH}}$ 当作水合氢离子浓度的数值，单位为 mol/L。";
  const neutralNote="25 ℃ 时水的离子积约为 $10^{-14}$。纯水自电离生成等量的 $\\mathrm{H_3O^+}$ 和 $\\mathrm{OH^-}$，因此两者浓度都约为 $10^{-7}\\,\\mathrm{mol/L}$，pH 约为 7。";
  const opening=water?neutralNote+"温度改变时，离子积也会变，中性对应的 pH 不一定是 7。":
    (step&&!increase?"pH 每降低 1，氢离子活度变为原来的 10 倍。":"pH 每升高 1，氢离子活度变为原来的十分之一。")+
    "稀溶液中，浓度也近似按这个比例变化。"+(pair?comparison(start,end):"以 25 ℃ 为例，pH "+start+" 的溶液呈"+(start===7?"中性":start<7?"酸性":"碱性")+"，水合氢离子浓度约为 $10^{-"+start+"}\\,\\mathrm{mol/L}$。");
  return {
    kind:"acidity",title:water?"纯水为什么呈中性":"pH 与离子浓度的数量级",
    defaults:{ph:start},input:{min,max,stops:[start,neighbor,end??7]},
    quantities:{hydronium:{label:"H₃O⁺ 约为",unit:"mol/L"},hydroxide:{label:"OH⁻ 约为",unit:"mol/L"},poh:{label:"pOH",unit:""}},
    opening,steps:[
      ["begin",water?"看交点的两个浓度":"读懂对数刻度",definition],
      ["step","沿横轴移动读数线",comparison(start,neighbor)+"纵轴每相邻两个数量级相差 10 倍。橙线表示水合氢离子，蓝线表示氢氧根。"],
      ["end",pair?"比较区间两端":"找到中性点",pair?comparison(start,end)+"在相同温度下，氢氧根的变化方向相反。":
        "25 ℃ 时 $\\mathrm{pH}+\\mathrm{pOH}\\approx14$。两线交点表示离子浓度相等，往左看溶液呈酸性，往右看呈碱性。离开交点后，画面表示其他水溶液。"],
    ],
  };
}
