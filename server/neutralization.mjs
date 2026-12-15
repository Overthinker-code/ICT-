// A bare demonstration gets a named strong-acid/strong-base example.
// Never infer reagents for a question with data or an unknown analyte.
function sampleTitration(question){
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  const topic=q.match(/强酸(?:中和|滴定)强碱|强碱(?:中和|滴定)强酸|强酸强碱(?:中和)?滴定|酸碱(?:中和)?滴定|酸碱中和|中和滴定/);
  if(!topic)return;
  const residue=q.replace(topic[0],"")
    .replace(/可视化|演示|模拟|展示|动画|动图|图解|描绘|画出|图像|画|做|搭建|看看|想看|想要|看|动态|互动|交互|实验|反应|过程|原理|曲线|变化|ph值?|一个|一下|一次|举例|示例|讲解|讲讲|讲|解释|请|帮我|给我|让我|来|可以|能不能|能|怎么|如何|用|我|个|图|的|吗|吧|呢|[,.?!。]/gi,"");
  if(residue)return;
  return /^强酸(?:滴定|中和)强碱/.test(topic[0]);
}

export function neutralizationLesson(q){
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
  return {kind:"neutralization",title:"中和点附近，为什么 pH 变化很快",defaults:{addedVolume:24},input:{acid},
    quantities:{pH:{label:"pH"},excess:{label:"过量离子的物质的量",unit:"mmol"}},
    opening:"本例用"+(acid?"盐酸滴定氢氧化钠溶液":"氢氧化钠溶液滴定盐酸")+"。演示取 25 ℃、两种溶液浓度均为 0.1 mol/L，起始液体积为 25 mL。强酸和强碱相遇，氢离子和氢氧根离子按一比一消耗。接近恰好中和时，过量的离子本来就极少，再改变一点体积，就可能让它的浓度改变好几个数量级。pH 用对数表示，因而出现陡变。",
    steps:[
      ["before","先看哪种离子过量","按理想稀溶液模型，加入 24 mL "+(acid?"酸":"碱")+"时仍有 0.1 mmol "+(acid?"氢氧根":"氢")+"离子过量。图中钠离子和氯离子没有参与净反应。"],
      ["equal","把滑杆移到恰好中和","两者各为 2.5 mmol，净反应为 $\\mathrm{H^+ + OH^- \\to H_2O}$。此时水的自偶电离仍使氢离子和氢氧根离子的浓度各为 $10^{-7}\\,\\mathrm{mol/L}$，pH 为 7。"],
      ["after","在两侧各移动一点","比较加入 24.99 mL 和 25.01 mL 时的读数。此时过量的离子换了种类，pH 从约 "+(acid?"9.30 降到 4.70":"4.70 升到 9.30")+"。本图显示理论等量点，不用指示剂变色来判定。"]
    ]};
}
