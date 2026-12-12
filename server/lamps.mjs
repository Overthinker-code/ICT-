export function lampsLesson(q,previous) {
  const bulbs=/灯泡|小灯|电灯/.test(q);
  const prior=previous?.kind==="lamps"&&/改成|换成|还是|刚才|改为|换为|只把/.test(q);
  if(!prior&&(!/串联|并联/.test(q)||!bulbs&&!/电阻/.test(q)))return;
  if(/额定|短路|混联|三个|三只|三盏|四只|三支|多盏|多个|若干|滑动|灯丝|内阻|电容|电感|交流|电流表|电压表|二极管|电机|电动势|电路图中|功率为|接错|不同规格|未知|求|多大|多少|计算|串并联电路的等效|故障分析|补充|实验报告|发光二极管|LED/i.test(q))return;
  if(/[\d=＋+]/.test(q.replace(/2(?:[个只盏支枚]|电阻|灯泡)/g,"")))return;
  const lamps=bulbs || (prior&&previous.input.lamps) || false;
  const series=/串联/.test(q);
  const parallel=/并联/.test(q)&&(!series||q.indexOf("并联")<q.indexOf("串联"));
  const single=series!==/并联/.test(q);
  const noun=lamps?"小灯泡":"电阻";
  const defaults={...(prior?previous.defaults:{supply:6,ohmsA:12,ohmsB:lamps?12:24}),parallel:+parallel,removedA:0,removedB:0};
  const unplug=lamps&&/拧|断|暗|不亮|熄|掉|取下|接触不良/.test(q);
  const split=["divide","串联时电压怎样分配","两处流过的电流相同。由 $U=IR$ 可知，电阻越大，分到的电压越高。闭合时，两处电压之和恰好等于电源电压。"];
  const share=["share","并联时电流在哪分开","两支路跨接同一对端点，各自得到完整的电源电压。电阻小的支路电流大。看分叉点，流入的总电流等于两路电流之和。"];
  const remove=["remove","取下 A，检查回路","看 A 两侧断开的触点。"+(parallel?"B 所在支路仍与电源首尾相接，在理想电源下电流不变。":"串联只有一条通路。即使 B 完好，电荷也无法持续沿回路流动，所以两处电流同时归零。")];
  const compare=["compare","保持缺口，切换接法",parallel?"切到串联，B 也没有了闭合的通路。再接回 A，才会重新有电流。":"换成并联，沿 B 和电源描一圈，能绕开 A 的缺口。保持电源电压不变，B 两端仍得到完整电源电压。"];
  return {kind:"lamps",title:unplug?"少一只灯，另一只还能亮吗":"串联分压与并联分流",defaults,input:{lamps},quantities:{totalCurrent:{label:"总电流",unit:"A"},powerA:{label:"A 消耗功率",unit:"W"},powerB:{label:"B 消耗功率",unit:"W"}},
    opening:(unplug&&single?(parallel?"并联时取下一只小灯，另一条支路仍可独立导通。":"两盏灯串联时，共用唯一一条通路。拧下其中一盏就切断了整条回路。"):"先沿导线走一圈，看看电流有没有岔路。串联时电流相同，并联时两端电压相同。")+"图中以 "+defaults.supply+" V 理想直流电源和两只"+noun+"为例。"+(lamps?"用定值电阻近似灯丝，亮度只示意功率大小。":""),
    steps:unplug?[parallel?share:split,remove,compare]:[parallel?share:split,parallel?split:share,
      ["resist","只改变电阻 A","把 A 的电阻加倍。串联分压的比例随之改变，总电流减小。并联时 A 的电流减半，另一条支路的电流保持不变。"]]};
}
