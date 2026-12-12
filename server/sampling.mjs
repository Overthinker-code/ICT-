import { createSamplingRun, maxSamples, maxTrials, populationLabels, populationModel } from "../labs/sampling.mjs";

const number=String.raw`(?:\d+|[一二两三四五六七八九十百千万零]+)`;
function count(word) {
  if(/^\d+$/.test(word))return Number(word);
  let sum=0,last=0;
  const units={十:10,百:100,千:1000,万:10000};
  for(const c of word.replaceAll("两","二")){
    if(units[c]){sum+=(last||1)*units[c];last=0;}
    else last="零一二三四五六七八九".indexOf(c);
  }
  return sum+last;
}
const pretty=n=>Number(n.toFixed(4));
const meanPrompt=/均值|平均|正面比例|samplemeans?/i;
const dicePrompt=/骰|色子|dice|die\b/i;
const coinPrompt=/硬币|抛币|正面比例|伯努利|coin|bernoulli/i;
const exclusions=/推导|证明|置信区间|显著性|假设检验|相关系数|自相关|相互依赖|不独立|非独立|非同分布|不放回|无放回|加权|抽球|条件概率|至少|至多|恰好|点数和|点数之和|众数|中位数|最大值|最小值|柯西|无穷方差|方差无穷|重尾|泊松|指数分布|连续均匀|高斯总体|总体服从|身高|代码|编程|写一|翻译|出题|不要图|只用文字|不画图|只要答案|几率多大|概率是?多少|概率多大|超过|低于|小于|大于|[<>≤≥]|withoutreplacement/i;

function parse(query,previous){
  let q=query.normalize("NFKC").replace(/\s+/g,"");
  if(exclusions.test(q)||/[-−]\d|正态总体|服从正态分布的总体|总体为正态|圆周率|标准差是多少|题库|方案设计/.test(q))return null;
  const prior=previous?.kind==="sampling"?previous:null;
  const follow=prior && /改|换|再|调|那么|那|保持|接着|同一|同样|之前|沿用|呢|继续/.test(q) &&
    /每组|样本量|重复|轮数|组数|种子|骰|硬币|抽样|[nR]=/i.test(q);
  const dice=dicePrompt.test(q),coin=coinPrompt.test(q);
  const theorem=/中心极限定理|中央极限定理|centrallimittheorem|\bCLT\b/i.test(q);
  const experiment=/钟形|正态|分布|直方图|重复采样|重复抽样|模拟|实验|样本量|抽样误差|标准误|bellcurve|normaldistribution/i.test(q);
  if(!follow&&!theorem&&!(experiment && (meanPrompt.test(q) || coin&&/比例/.test(q)) &&
      (dice||coin||/样本|抽样/.test(q))))return null;
  if((dice&&coin)||dice&&/不公平|有偏|不均匀|非均匀|偏向|灌铅|作弊|不等概率/.test(q))return null;
  const old=follow?prior.defaults:null;
  const target={};
  let invalid=false;
  function assign(field,x){
    if(!Number.isFinite(x) || (target[field]!==undefined && target[field]!==x))invalid=true;
    target[field]=x;
    return "#";
  }
  let probability=follow?prior.input?.probability??.1:.1;
  let population=dice?0:coin?1:old?.population??0;
  if(!dice&&!coin&&/偏斜|偏态|右偏|左偏/.test(q)){
    population=2;
    probability=/左偏/.test(q)?.9:.1;
  }
  let explicitP=false;
  q=q.replace(/(\d+(?:\.\d+)?)%概率(?:为|是|出现)?正面/g,"正面概率$1%");
  q=q.replace(/(?:正面(?:朝上)?(?:的)?概率|成功概率|中奖概率|概率p|p)(?:设为|改为|是|为|=|:)?(\d+(?:\.\d+)?)(%?)/gi,(_,v,percent)=>{
    if(dice||explicitP){invalid=true;return "";}
    probability=+v/(percent?100:1);explicitP=true;
    population=probability===.5?1:2;
    return "#";
  });
  if(!(probability>0&&probability<1)||!explicitP && /有偏|偏的硬币|不公平|不均匀|不等概率/.test(q))return null;
  if(population===1)probability=.1;
  const spec="(?:设(?:置)?为|调到|设成|改成|换成|改为|调成|变成|为|取|是|=|:)?";
  const action="(?:随机|独立|投掷|扔|投|抛|掷|抽样|抽取|取样|取|抽|摇|骰子|硬币|色子)*";
  // Keep named comparison sizes in their requested order. Exclude a second
  // number followed by 组/轮: it is a repetition count, not another n.
  let comparison;
  q=q.replace(/(?:每组(?:投掷|掷|扔|抛|抽)?|样本量(?:分别)?(?:为|取|从|=)?|n(?:=|取|从))(\d+(?:次?(?:、|,|和|与|到|增至|增加到|→)(?:n=)?\d+(?![\d组轮])){1,3})次?/i,
    (_,series)=>{
      comparison=series.match(/\d+/g).map(Number);
      if(comparison.some(n=>n<1||n>maxSamples)||new Set(comparison).size!==comparison.length)invalid=true;
      return assign("sampleSize",comparison[0]);
    });
  q=q.replace(/(?:小学|初中|高中)?(?:1[012]|[1-9])年级|(?:初|高)[123](?!\d)/g,"")
    .replace(/(?:六|(?<!\d)6)面(?:的)?(?:骰子?|色子)/g,"骰子")
    .replace(/(?:正面(?:记为|是|为|记)?1|反面(?:记为|是|为|记)?0)/g,"")
    .replace(/(?:随机)?种子(?:为|设为|改为|=|:)?(\d+)/g,(_,n)=>assign("seed",+n))
    .replace(new RegExp("(?:重复(?:做|试验|实验|抽样|取样|模拟)?|实验轮数|试验轮数|重复组数|组数|轮数|R=)"+spec+"("+number+")(?:次|组|轮)?","gi"),(_,n)=>assign("trials",count(n)))
    .replace(new RegExp("("+number+")(?:组|轮)(?!的?样本量)","g"),(_,n)=>assign("trials",count(n)))
    .replace(new RegExp("(?:每组|每轮|每份样本|每次抽样|样本量|样本大小|样本容量|n=)"+spec+action+"("+number+")(?:次|枚|个|颗|粒)?","gi"),(_,n)=>assign("sampleSize",count(n)))
    .replace(new RegExp("("+number+")(?:枚|个|颗|粒)(?:公平|均匀|独立|相同|普通|的)*(?:骰子?|色子|硬币)","g"),(_,n)=>{
      const size=count(n);
      if(size===1 && /次|每组/.test(q))return "";
      return assign("sampleSize",size);
    })
    .replace(new RegExp("(?:扔|投掷|掷|投|抛|骰子|色子|硬币|计算)("+number+")次","g"),(_,n)=>assign("sampleSize",count(n)));
  if(invalid||/\d|[一二两三四五六七八九十百千万零]+(?:面骰|个样本|次|枚硬币)|[=±%]/.test(q))return null;
  const sampleSize=target.sampleSize??old?.sampleSize??10;
  const trials=target.trials??old?.trials??1200;
  const seed=target.seed??old?.seed??2027;
  if(![sampleSize,trials,seed,population].every(Number.isInteger)||sampleSize<1||sampleSize>maxSamples||
    trials<1||trials>maxTrials||seed<0||seed>2147483647||population<0||population>2)return null;
  return {defaults:{sampleSize,trials,seed,population},probability,comparison};
}

export function samplingLesson(question,previous) {
  if(typeof question!=="string"||question.length>220)return null;
  const plan=parse(question,previous);
  if(!plan)return null;
  const {defaults,probability,comparison}=plan;
  const {sampleSize:n,trials,population}=defaults;
  const model=populationModel(population,probability);
  const {mean,variance}=model;
  const example=createSamplingRun(probability)(defaults);
  const name=population===2?"取值为 1 的概率是 "+pretty(probability*100)+"% 的 0/1 总体":populationLabels[population];
  const draw=population===0?"掷骰子":"抽样";
  const alternate=n<25?36:4;
  const rounds=trials<300?3000:40;
  const many=Math.max(1200,trials);
  const cases={initial:defaults};
  if(comparison){
    for(const sampleSize of comparison.slice(1))cases["size"+sampleSize]={...defaults,sampleSize};
  }else{
    cases.single={...defaults,sampleSize:1,trials:many};
    cases.grouped={...defaults,sampleSize:population===0?2:5,trials:many};
    cases.resize={...defaults,sampleSize:alternate,trials:many};
  }
  cases.repeat={...defaults,trials:rounds};
  const theorem="独立同分布、方差有限且大于 0 时，组均值的标准差为 $\\sigma/\\sqrt n$。"+
    "大数定律说均值趋近总体期望。随着 $n$ 增大，中心极限定理说明标准化后的均值 $\\sqrt n(\\bar X-\\mu)/\\sigma$ 的分布趋近标准正态分布。图中有限次抽样所得均值仍是离散的。";
  const opening="趋近钟形的是许多组平均值的分布。这里用"+name+"演示。"+
    (population===1?"正面记为 1，反面记为 0。":"")+
    "每组独立"+draw+" "+n+" 次，算一个平均值。重复 "+trials+" 组，就有 "+trials+" 个平均值。"+
    "每组的样本量增大时，高低偏差更容易相互抵消，均值更集中。只增加组数，改变的是实测频率的稳定程度。";
  return {
    kind:"sampling",title:"中心极限定理 · 样本均值",defaults,input:{probability,cases,comparison},opening,
    quantities:{empiricalMean:{label:"各组均值的平均"},empiricalSD:{label:"实测标准差"},standardError:{label:"理论标准误"}},
    steps:[
      ["initial","一组只留下一个平均值","第 "+trials+" 组的总和为 "+example.total+"，除以 "+n+" 得到 "+pretty(example.last)+"。这组只给直方图中的一根柱子增加一次计数。点按柱子，可以比较实测频率和理论概率。"],
      ...(comparison ? comparison.slice(1).map((size,i)=>[
        "size"+size,"改为每组 "+size+" 次",
        "种子和组数不变。样本量从 "+comparison[i]+" 改为 "+size+"，理论标准误从 "+
          pretty(Math.sqrt(variance/comparison[i]))+" 变为 "+pretty(Math.sqrt(variance/size))+"。"+
          (i===comparison.length-2?theorem:"观察靠近 "+pretty(mean)+" 的柱子。"),
      ]) : [
      ["single","每组只取一次",population===0?"六个点数等可能。即使重复很多组，六根柱子也只会趋于等高，不会变成钟形。":
        "每组只有一个 0 或 1。一组的平均值也只能取这两个数，柱子有多高，取决于各自出现的概率。"],
      ["grouped",population===0?"中间的数为什么更常见":"一组出现几个 1",population===0?"每组掷两次。平均值为 1 只有 (1,1) 一种组合，平均值为 3.5 却有 6 种。现在比较柱顶附近的理论刻度。":
        "每组抽 5 次，平均值等于这一组中 1 所占的比例。均值的取值不再只有两个，分布也可能仍然不对称。"],
      ["resize","改变每组样本量","一次抽样的期望为 "+pretty(mean)+"，方差为 "+pretty(variance)+"。现在每组取 "+alternate+" 次，理论标准误约为 "+pretty(Math.sqrt(variance/alternate))+"。"+theorem],
      ]),
      ["repeat","只改变重复组数","回到每组 "+n+" 次，把组数从 "+trials+" 改成 "+rounds+"。理论宽度仍为 "+pretty(example.standardError)+"，实测柱高会波动。"+
        "绿色是各区间的实测频率，深色短线是逐次合并所有可能结果算出的精确概率，橙线是正态近似落入同宽区间的概率。样本量较小时，两者可能差得很远。"],
    ]};
}
