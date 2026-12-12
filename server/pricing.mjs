export function pricingLesson(q){
  if(!/降价|提价|涨价|打折|价格变化|价格弹性|改变价格/.test(q)||!/营业额|销售额|营收|收入|薄利多销/.test(q)||
    /\d|售价为|已知|个点|成本|求解|计算|股票|利润|税收|供给|工资|债券|投资|价格歧视|半价|买一送一/.test(q))return;
  const drinks=/奶茶|咖啡|果汁|饮料/.test(q);
  const item=drinks?"杯":"件";
  return {kind:"pricing",title:"降价后，营业额一定会变少吗",defaults:{unitPrice:10,response:15},input:{drinks},
    quantities:{quantity:{label:"销量",unit:item},revenue:{label:"营业额",unit:"元"},gain:{label:"比原来多收",unit:"元"}},
    opening:"要看新增销量带来的收入，能不能补回原来那些顾客少付的钱。图中把一笔销售画成一个小格，格子越高，单价越高。假设原价 12 元卖出 100 "+item+"。这是演示数据，不代表实际市场。",
    steps:[
      ["price","先算原有顾客少付的钱","把单价从 12 元降到 10 元，原来 100 "+item+" 每"+item+"少收 2 元，合计少收 200 元。浅色虚线框标出了原来的营业额。"],
      ["volume","新增销量能补回来吗","按图中示例，每降 1 元多卖 15 "+item+"，两元就多卖 30 "+item+"。按新价共多收 300 元，弥补 200 元后还多出 100 元。看右侧新增的色块。"],
      ["balance","找到刚好持平的位置","保持新价 10 元，调节销量对价格的反应。营业额等于单价乘销量，要追平原来的 1200 元，就需要卖出 120 "+item+"。再减少销量，结论就会反转。这里还没有扣成本。"]
    ]};
}
