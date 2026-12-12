// Equal additions at discrete instants. No interest, withdrawals or continuous
// inflow. Do not infer a month length or transaction dates from a calendar.
export function accumulationLesson(question){
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  if(q.length>190||/计息|复利|利率|利息|定投|贷款|取出|扣除|交替|向上取整|负数|四舍五入|不等式|导数|连续性证明|递减|存款建议|收支|风险|每[天周月日]初|期初|月初|周初|年初|期中|起初|初始|一次性|翻译|不要画|出题|单调性|求出|求解|最少|最多|程序|编程|写一|多少[天周月年]|定积分|闰年/.test(q))return;
  const money=/存钱|存款|存入|存进|余额|元钱/.test(q);
  const points=/积分/.test(q)&&/签到|奖励|打卡/.test(q);
  const stock=/入库|库存|进货|货物/.test(q);
  const math=/向下取整|取整函数|阶梯函数|floor\(/i.test(q)&&/阶梯|跳变|台阶|楼梯/.test(q);
  const period=q.match(/每(?:个|一)?(周|星期|天|日|月|年|小时|分钟)/)?.[1];
  if(+money + +points + +stock>1||!(period&&(money||points||stock)||math)||!/(?:演示|展示|阶梯|为什么|图解|曲线|可视化|画|拖动|台阶|不连续|跳变|楼梯)/.test(q))return;
  const stepUnit=period==="星期"?"周":period==="日"?"天":period??"期";
  const suffix=money?"元":points?"分":stock?"件":"";
  const name=money?"余额":points?"积分":stock?"库存":"累计量";
  let increment=money?100:points?5:stock?10:1,provided=false;
  const rest=q.replace(/(?:存入|存进|存|增加|加|入库|进货|奖励|得|领)(\d+)(元|分|件)(?!钟)/,(raw,n,u)=>{
    if(u!==suffix)return raw;
    increment=Number(n);provided=true;return "";
  });
  if((money||points||stock)&&!period||increment<1||increment>1000||/[\d=+-]|[二两三四五六七八九十百千半]+(?:元|天|周|年|次|件|个|分)|不同金额|不一样多|越来越多/.test(rest))return;
  const initial=.94;
  const fmt=n=>n+suffix;
  return {kind:"accumulation",input:{stepUnit,suffix,name},title:name+"为什么呈阶梯状",
    defaults:{elapsed:initial,increment,continuous:1},
    quantities:{count:{label:"已完成期数",unit:""},total:{label:name,unit:suffix},difference:{label:"均匀累积多出的量",unit:suffix}},
    opening:"只有到了约定的时刻，"+name+"才会跳到下一级。两次增加之间，时间在走，"+name+"保持不变。图中从零开始，每"+stepUnit+"末增加"+fmt(increment)+(provided?"。":"作为示例。")+(money?"忽略利息和支出。":""),
    steps:[
      ["before","先停在变化之前","把时间拖到第 1 "+stepUnit+"结束前。第一笔还没有计入，实心点在底部。右侧空心点表示这个区间不包含右端点。"],
      ["jump","到达期末，增加一次","恰好到 1 "+stepUnit+"时，新的一笔计入。上层实心点才是这一刻的取值。每个色块表示一次增加，拖动时间条可以逐次核对。"],
      ["compare","对照均匀增加的情形","记每次增加量为 $a$，时间 $t$ 以"+stepUnit+"为单位。实线上的值是 $a\\lfloor t\\rfloor$，虚线上的值是 $at$。例如 $t=2.5$ 时已增加两次，按初始设置是 "+fmt(2*increment)+"，匀速累积则会达到 "+fmt(2.5*increment)+"。两条线在每个周期末相遇。"]
    ]};
}
