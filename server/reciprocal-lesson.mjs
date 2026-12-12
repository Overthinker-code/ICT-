import { presentationMode } from "./subject-tools.mjs";

const decimal=String.raw`(?:\d+(?:\.\d{1,5})?|\.\d{1,5})`;
const value=String.raw`(?:${decimal}|[akhb])`;
const equation=new RegExp(String.raw`(?:y|f\(x\))=([+-]?${value})/(?:\(x([+-]${value})?\)|x)([+-]${value})?`,"i");
const assignment=new RegExp(String.raw`([akhb])=([+-]?${decimal})`,"gi");
const probeNumber="[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?";
const focus=new RegExp("x(?:的?值)?(?:=|等于|取为|取)("+probeNumber+"|零)","gi");
const qualifier="(?:非常|无限|越来越|很|逐渐|不断|慢慢|再|更|向|往|地)*";
const approach=new RegExp("x(?:的?值|坐标)?(?:从(?:左|右|两)(?:侧|边|面))?"+qualifier+
  "(?:逼近|逐步接近|接近|靠近|趋近于?|趋于|趋向|→)(?:于)?("+probeNumber+"|零|原点)","gi");
const namedNumber=value=>value==="零"||value==="原点"?0:Number(value);
const measureTex=value=>Number(value.toPrecision(10)).toString().replace(/e([+-]?\d+)$/,(_,power)=>"\\times10^{"+Number(power)+"}");
const format=x=>Number(x.toFixed(5)).toString();
const add=x=>x===0?"":(x>0?"+":"")+format(x);

// A numerical instance with a single vertical asymptote. Do not invent values for
// unspecified coefficients or discard additional equations, intervals or tasks.
export function reciprocalLesson(question) {
  if (typeof question!=="string" || question.length>200 || /\d\s+\d/.test(question) || presentationMode(question)==="text" ||
      /[⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉]|不要图|不要画|不用图|别画|纯文字|只(?:讲|说|用|要)|证明|求导|导数|微分|积分|切线|极值|反函数|求解|方程|不等式|单调|交点|零点|区间|分段|最值|题目|练习|编程|代码|平移到|变换为|给出表|列表|再画/.test(question)) return null;
  const q=question.normalize("NFKC").replace(/[−–]/g,"-").replaceAll("÷","/")
    .replace(/\s+/g,"").replace(/\\[()[\]]|\$/g,"").toLowerCase()
    .replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,"$1/($2)");
  if (!/图|画|演示|可视化|间断|断点|渐近|连线|不连续|左右极限/.test(q)) return null;
  const match=q.match(equation);
  if (!match) return null;
  const symbols=new Map(),used=new Set();
  let rest=q.replace(match[0]," ");
  for(const [,key,n] of rest.matchAll(assignment)) {
    if(symbols.has(key))return null;
    symbols.set(key,Number(n));
  }
  function read(token) {
    if(token===undefined)return 0;
    if(Number.isFinite(Number(token)))return Number(token);
    const name=token.at(-1);
    used.add(name);
    return (token.startsWith("-")?-1:1)*symbols.get(name);
  }
  const a=read(match[1]),shift=read(match[2]),h=shift===0?0:-shift,k=read(match[3]);
  if (!a || ![a,h,k].every(Number.isFinite) || Math.abs(a)>1000 || Math.abs(h)>999 || Math.abs(k)>1000 ||
      used.size!==symbols.size || [...used].some(key=>!symbols.has(key))) return null;
  rest=rest.replace(assignment,"");
  const approaches=[...rest.matchAll(approach)];
  if(approaches.some(m=>namedNumber(m[1])!==h))return null;
  rest=rest.replace(approach,"");
  const probeWords=[...rest.matchAll(focus)].map(m=>m[1]);
  if(probeWords.some(s=>/e/i.test(s)&&Number(s)===0&&Number(s.split("e")[0])!==0))return null;
  const positions=probeWords.map(namedNumber);
  if(positions.some(x=>!Number.isFinite(x)||Math.abs(x)>1000))return null;
  const finiteProbes=positions.filter(x=>x!==h);
  if(finiteProbes.length&&/无定义|定义域外|分母为零|不可取/.test(rest))return null;
  const gap=finiteProbes.length?Math.abs(finiteProbes[0]-h):.1;
  if(finiteProbes.some(x=>Math.abs(Math.abs(x-h)-gap)>8*Number.EPSILON*Math.max(gap,Math.abs(h),Math.abs(x))))return null;
  rest=rest.replace(focus,"").replace(/(?:函数值)?y(?:的值|值)?(?=会|将|究竟|到底|是|怎么|怎样|如何|有多大|有什么|变|趋|的变化|随之)/g,"");
  const paired=approaches.length>0||finiteProbes.length>0||/(?:两[个条]?(?:分支|支曲线)|左右两?侧|对照两侧|从两侧)/.test(rest);
  if(/比较|对比/.test(rest)&&!paired)return null;
  if (/[\da-z=+*/^(){}[\]<>≤≥≠π∞\\\-]/.test(rest)) return null;
  if (/其他|其它|另外|并求|再求|以及|拟合|编写|验证|应用题|代数|极限值|实际例子|例题|顺便|考试|写出|填空|象限|最小|最大|(?<!拖)动画|平移|几何|奇偶|对称|垂线|之和|面积|体积|长度|翻译|总结|写一|写首|列[表值]|取值|取样|斜率|应用|极限定义|练习|测验|出题|分数|斜渐近线/.test(rest)) return null;
  const startsLeft=/从左(?:侧|边|面)/.test(q)&&!/从右(?:侧|边|面)/.test(q);
  const probe=paired?(finiteProbes[0]??Number((h+(startsLeft?-gap:gap)).toPrecision(13))):Number(format(h>998?h-2:h+2));
  if(!Number.isFinite(a/(probe-h)+k))return null;
  const pole=format(h),horizontal=format(k);
  const f="\\frac{"+format(a)+"}{x"+add(-h)+"}"+add(k);
  const left=a>0?"-\\infty":"+\\infty",right=a>0?"+\\infty":"-\\infty";
  const showAsymptotes=paired||/渐近线|断点|间断|趋近|极限/.test(q);
  const body=[
    "看绿色实线 $y="+f+"$。在 $x="+pole+"$ 处，分母为零。若这里存在有限的函数值，把分母乘回去就会得到 $0="+format(a)+"$，这不成立。所以两支曲线不能跨过 $x="+pole+"$ 连线。",
    "**从两侧分别靠近。** 当 $x="+format(h-.1)+"$ 时，$y="+format(k-10*a)+"$。当 $x="+format(h+.1)+"$ 时，$y="+format(k+10*a)+"$。与断点的距离再缩小十倍，函数值偏离 $"+horizontal+"$ 的距离就扩大十倍。",
    "从左侧趋近时，$y\\to "+left+"$。从右侧趋近时，$y\\to "+right+"$。直线 $x="+pole+"$ 是竖直渐近线。往两边远处看，分式趋近于零，曲线逐渐靠近水平渐近线 $y="+horizontal+"$。",
    paired?"**拖动等距探针。** 当前 $x="+measureTex(probe)+"$，$y="+measureTex(a/(probe-h)+k)+"$。另一支上的探针与竖线保持同样的距离。把距离缩小十倍，读出两侧函数值各自怎样变化；将横坐标设为 $"+pole+"$，此处函数值无定义。":
    showAsymptotes?"**自己试一试。** 把探针的横坐标改成 $"+pole+"$，观察为什么这里没有函数值。再把它放在竖直虚线两侧，对照读数。拖动画布或缩放，查看绿色曲线怎样靠近两条标了方程的虚线。":
      "**自己试一试。** 拖动探针 $T$，或把「切点横坐标」改成 $"+pole+"$，观察函数值和切线消失。再把探针放到另一侧，核对读数的变化。蓝色虚线表示导函数，不能把它当成原函数的延续。",
  ].join("\n\n");
  return {args:{type:"reciprocal",parameters:{a,h,k,level:k,probe},inputs:showAsymptotes?{focus:"asymptotes",...(paired&&{compareSides:true})}:{},output:"canvas"},body};
}
