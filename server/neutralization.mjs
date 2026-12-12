export function neutralizationLesson(q){
  if(!/盐酸|HCl/i.test(q)||!/氢氧化钠|NaOH/i.test(q)||!/中和|滴定|滴入|逐滴|等当|终点/.test(q)||
     /\d|强弱|算出|求|浓盐酸|实际操作|指示剂|有机|硫酸|醋酸|氨|混合物|配制|步骤|规程|安全|反过来|先加|反向|判断|选择题/.test(q))return;
  const acid=/(?:盐酸|HCl).{0,6}(?:滴入|滴进|加入|滴定|滴到|滴加).{0,6}(?:氢氧化钠|NaOH)/i.test(q);
  const base=/(?:氢氧化钠|NaOH).{0,6}(?:滴入|滴进|加入|滴定|滴到|滴加).{0,6}(?:盐酸|HCl)/i.test(q);
  if(acid===base)return;
  return {kind:"neutralization",title:"中和点附近，为什么 pH 变化很快",defaults:{addedVolume:24},input:{acid},
    quantities:{pH:{label:"pH"},excess:{label:"过量离子的物质的量",unit:"mmol"}},
    opening:"强酸和强碱相遇，氢离子和氢氧根离子按一比一消耗。接近恰好中和时，过量的离子本来就极少，再改变一点体积，就可能让它的浓度改变好几个数量级。pH 用对数表示，因而出现陡变。",
    steps:[
      ["before","先看哪种离子过量","演示采用 25 ℃ 的理想稀溶液，两边浓度都取 0.1 mol/L，起始"+(acid?"碱":"酸")+"液 25 mL。加入 24 mL "+(acid?"酸":"碱")+"时仍有 0.1 mmol "+(acid?"氢氧根":"氢")+"离子过量。图中钠离子和氯离子没有参与净反应。"],
      ["equal","把滑杆移到恰好中和","两者各为 2.5 mmol，净反应为 $\\mathrm{H^+ + OH^- \\to H_2O}$。此时水的自偶电离仍使氢离子和氢氧根离子的浓度各为 $10^{-7}\\,\\mathrm{mol/L}$，pH 为 7。"],
      ["after","在两侧各移动一点","比较加入 24.99 mL 和 25.01 mL 时的读数。此时过量的离子换了种类，pH 从约 "+(acid?"9.30 降到 4.70":"4.70 升到 9.30")+"。本图显示理论等量点，不用指示剂变色来判定。"]
    ]};
}
