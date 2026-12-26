import { ions } from "../labs/neutralization.mjs";
// A bare demonstration gets a named strong-acid/strong-base example.
// Never infer reagents for a question with data or an unknown analyte.
function sampleTitration(question){
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  const topic=q.match(/强酸(?:中和|滴定)强碱|强碱(?:中和|滴定)强酸|强酸强碱(?:中和)?滴定|酸碱(?:中和)?滴定|酸碱中和|中和滴定/);
  if(!topic)return;
  const residue=q.replace(topic[0],"")
    .replace(/等当点|当量点|等量点|附近|一滴|就让|突然|为什么|跳变|突跃|跳|很大|这么大|这么快|急剧|很快|剩余|过量|离子|浓度变化|物质的量|一起|同时|出来|和|把|与/g,"")
    .replace(/可视化|演示|模拟|展示|动画|动图|图解|描绘|画出|图像|画|做|搭建|看看|想看|想要|看|动态|互动|交互|实验|反应|过程|原理|曲线|变化|ph值?|一个|一下|一次|举例|示例|讲解|讲讲|讲|解释|请|帮我|给我|让我|来|可以|能不能|能|怎么|如何|用|我|个|图|的|吗|吧|呢|[,.?!。]/gi,"");
  if(residue)return;
  return /^强酸(?:滴定|中和)强碱/.test(topic[0]);
}

// An explicit series requires one analyte volume and BOTH concentrations
// (or a single value and an explicit equality). Never complete a partial
// numerical problem with the demonstration's 25 mL default.
function specifiedTitration(q) {
  const text=q.normalize("NFKC").replace(/\s/g,"");
  if(!/滴定/.test(text)||/弱酸|弱碱|混合|浓盐酸|指示剂|误差|缓冲|多元|未知|温度|摄氏|操作步骤|一半|加水|稀释|纯度|百分|过量加入|[-−±%]/.test(text))return;
  const reagents=[...text.matchAll(/NaOH|HCl|氢氧化钠|盐酸/gi)];
  const samples=[...text.matchAll(/(\d+(?:\.\d+)?)m[lL]|(\d+(?:\.\d+)?)毫升/gi)];
  const strengths=[...text.matchAll(/(\d+(?:\.\d+)?)(?:mol\/l|M(?![a-z])|摩尔每升)/gi)];
  if(reagents.length!==2||samples.length!==1||strengths.length<1||strengths.length>2)return;
  const acid=r=>/HCl|盐酸/i.test(r[0]);
  if(acid(reagents[0])===acid(reagents[1]))return;
  const between=text.slice(reagents[0].index+reagents[0][0].length,reagents[1].index);
  if(!/^(?:溶液)?(?:来|去|缓慢|逐滴)?滴定/.test(between)||samples[0].index<reagents[0].index)return;
  if(strengths[0].index>reagents[0].index||strengths.at(-1).index>reagents[1].index)return;
  if(strengths.length===2&&strengths[1].index<reagents[0].index)return;
  if(strengths.length===1&&!/同浓度|等浓度|相同浓度|浓度相同|浓度相等/.test(text))return;
  const concentration=Number(strengths[0][1]);
  const volume=Number(samples[0][1]||samples[0][2]);
  if(strengths.some(m=>+m[1]!==concentration) || !(concentration>=.001&&concentration<=.2)
    ||!Number.isInteger(volume)||volume<5||volume>100)return;
  let rest=text;
  for(const item of [...samples,...strengths])rest=rest.replace(item[0],"");
  if(/[\d.]/.test(rest))return;
  return {acid:acid(reagents[0]),volume,concentration};
}
export function neutralizationLesson(q){
  const specified=specifiedTitration(q);
  if(specified)return titration(specified);
  const sample=sampleTitration(q);
  if(sample===undefined&&(!/盐酸|HCl/i.test(q)||!/氢氧化钠|NaOH/i.test(q)||!/中和|滴定|滴入|逐滴|等当|终点/.test(q)||
     /\d|强弱|算出|求|浓盐酸|实际操作|指示剂|有机|硫酸|醋酸|氨|混合物|配制|步骤|规程|安全|反过来|先加|反向|判断|选择题|多少|几毫升|计算|未知|多大|测得|浓度为|体积为|毫升|摩尔|等于|滴定误差/.test(q)))return;
  // “向盐酸中加入碱” identifies the beaker first. “用盐酸滴定碱”
  // identifies the titrant first, even with the same noun order.
  const into=q.match(/(?:向|往|在)(盐酸|HCl|氢氧化钠|NaOH)(?:溶液)?(?:中|里)?(?:逐滴|缓慢)?(?:滴入|加入|滴加)(盐酸|HCl|氢氧化钠|NaOH)/i);
  const acidFirst=sample??/(?:盐酸|HCl).{0,6}(?:滴入|滴进|加入|滴定|滴到|滴加).{0,6}(?:氢氧化钠|NaOH)/i.test(q);
  const base=/(?:氢氧化钠|NaOH).{0,6}(?:滴入|滴进|加入|滴定|滴到|滴加).{0,6}(?:盐酸|HCl)/i.test(q);
  if(sample===undefined&&acidFirst===base&&!into)return;
  const acid=into?/盐酸|HCl/i.test(into[2]):acidFirst;
  return titration({acid});
}

function titration(input){
  const {acid,volume:v=25,concentration:c=.1}=input;
  const substance=acid?"盐酸":"氢氧化钠溶液";
  const before=v-1,left=v-.01,right=v+.01;
  const pH=ml=>ions(ml,acid,input).pH.toFixed(2);
  return {kind:"neutralization",title:"中和点附近，为什么 pH 变化很快",defaults:{addedVolume:before},input,
    quantities:{pH:{label:"pH"},excess:{label:"过量离子的物质的量",unit:"mmol"}},
    opening:"用"+substance+"滴定"+(acid?"氢氧化钠溶液":"盐酸")+"。演示取 25 ℃、两种溶液浓度均为 "+c+" mol/L，起始液体积为 "+v+" mL。氢离子和氢氧根按一比一消耗。等量点附近，一小滴就可能改变过量离子的种类，pH 因此迅速变化。",
    steps:[
      ["before","先看哪种离子过量","加入 "+before+" mL "+substance+"后，仍有 "+c+" mmol "+(acid?"氢氧根":"氢")+"离子过量。图中的钠离子和氯离子没有参与净反应。"],
      ["equal","把滑杆移到恰好中和","加入 "+v+" mL 时，酸和碱各为 "+Number((v*c).toPrecision(8))+" mmol。水仍会自偶电离，氢离子和氢氧根离子浓度相等，pH 为 7。"],
      ["after","在两侧各移动一点","比较 "+left+" mL 和 "+right+" mL，pH 从 "+pH(left)+(acid?" 降到 ":" 升到 ")+pH(right)+"。点按曲线下方的三个体积，观察哪一种离子开始过量。"]
    ]};
}
