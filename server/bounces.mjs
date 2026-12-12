import {bounceAt} from "../labs/bounces.mjs";

export function bouncesLesson(text,previous){
  const q=text.replace(/\s/g,"");
  const follow=previous?.kind==="bounces"&&/改成|换成|调到|改为/.test(q);
  if(!follow && (!/球/.test(q)||!/反弹|回弹|弹起|弹回|弹跳/.test(q)||!/反复|每次|不断|多次|无限|一直|反弹到|来回/.test(q)))return;
  if(/水平|斜面|向上抛|竖直上抛|平抛|抛出|初速度|初速|天花板|阻力|非匀|摩擦|运动的|升降|蹦床|弹簧|斜抛|另|两球|相遇|质量|动量|功率|压力|测量误差|估计误差|冲量|接触时间|碰撞时间|停留|损失|降低|下降了|减少|下降到|不反弹|第二|第[一二三四五六七八九十\d]|第n|动能|速度[为是]/i.test(q))return;
  const defaults=follow?{...previous.defaults,progress:0}:{drop:2,bounceRatio:64,accelG:9.8,progress:0};
  const seen=new Set();
  const remainder=q.replace(/(?:g|重力加速度)(?:取|是|约为|为|=)?(\d+(?:\.\d+)?)(?:m\/s\^?2|米每二次方秒)?|(\d+(?:\.\d+)?)(cm|厘米|米|m)(?!\/)|(\d+(?:\.\d+)?)%|(?:原高度|上次高度|原高|前一次高度|原来高度)(?:的)?(\d+(?:\.\d+)?)倍|(?:恢复系数|碰撞系数|e)(?:取|为|=)?(0?\.\d+|1)/gi,
    (full,g,h,unit,percent,factor,coefficient)=>{
      const key=g?"accelG":h?"drop":"bounceRatio";
      if(seen.has(key))return full;
      seen.add(key);
      defaults[key]=g?Number(g):h?Number(h)*(/cm|厘米/.test(unit)?.01:1):percent?Number(percent):factor?100*Number(factor):Number(coefficient)**2*100;
      return "";
    });
  if(/[\d×÷%+−\-^=]|[一二三四五六七八九十]分之|[一二三四五六七八九十]米|[半两三四五六七八九]倍|一半|一成|[二三四五六七八九]成|速度比|正比|反比|负/.test(remainder) ||
    /(?:速度|动能|恢复系数).{0,10}%/.test(q) || !follow&&/多少|计算|求/.test(q)&&seen.size&&!seen.has("bounceRatio"))return;
  const {drop,bounceRatio,accelG}=defaults;
  if(!(drop>=.05&&drop<=20&&bounceRatio>=0&&bounceRatio<=100&&accelG>=1&&accelG<=25))return;
  const {first,totalTime,e,totalDistance}=bounceAt(defaults);
  const f=n=>Number(n.toPrecision(5));
  return {kind:"bounces",title:"反弹越来越低，时间怎样累加",defaults,input:{},
    quantities:{heightNow:{label:"离地高度",unit:"m"},elapsed:{label:"已经过",unit:"s"},first:{label:"首次落地",unit:"s"},totalTime:{label:"总时间极限",unit:"s"}},
    opening:"每次弹起的高度比是 "+f(bounceRatio)+"%，对应的飞行时间比是它的平方根 "+f(e)+"。"+(e===1?"理想条件下每次都回到原高，过程不会结束。":"从松手开始计，理想模型的总运动时间约为 **"+f(totalTime)+" 秒**。")+
      (seen.has("drop")&&seen.has("bounceRatio")?"":"图中缺省的量取演示值。")+"小球从 "+drop+" m 高处静止释放，取重力加速度 "+accelG+" m/s²，忽略空气阻力、球的大小和接触地面的时间。",
    steps:[
      ["drop","先看第一次落地","小球只往下走一次。由 $h=gt_0^2/2$，得到 $t_0=\\sqrt{2h/g}\\approx "+f(first)+"\\,\\mathrm{s}$。图左看小球，图右横向表示时间。"],
      ["apex","为什么高度比要开方","设每次弹起的高度是前一次的 $r$ 倍。飞行时间正比于高度的平方根，首次反弹的上升时间是 $\\sqrt r\\,t_0$，"+(e===0?"此时高度比为零，小球不会再弹起。":"约 "+f(e*first)+" 秒。每一轮反弹都有上升、下降两程，所以本轮耗时是它的两倍。")],
      ["limit","把往返时间相加",e===1?"每一轮都要 $2t_0$，无穷多项相加发散。把高度比调低，观察每段时间怎样缩短。":"令 $e=\\sqrt r$，则 $T=t_0+2t_0(e+e^2+\\cdots)=t_0(1+e)/(1-e)$。总路程按高度比 $r$ 累加，约 "+f(totalDistance)+" m。真实小球最终会因形变和能量损耗而停止，末尾的无限次碰撞是理想化。"]
    ]};
}
