import { stringModes } from "../labs/strings.mjs";

export function stringsLesson(q,previous) {
  const compact=q.replace(/\s/g,"");
  const revisit=previous?.kind==="strings" && /张力|线密度|弦长|谐波|波节/.test(compact);
  if(!/弦[上长振乐的]|琴弦|吉他弦|一根弦|两端固定的绳|弦波|弦驻波|驻波.{0,10}弦|standingwave.{0,12}string/i.test(compact)&&!revisit)return;
  if(/横截|纵波|空气柱|两根|两条|弦论|和弦|弦图|圆|弧|正弦|余弦|正切|拨片|一端自由|能量|阻尼|泛音|音阶|弦乐器|钢琴|倍频|拍频|品格|分成|温度|质量为|求|一半|[一两二三四五六七八九]倍/.test(compact))return;
  const defaults=revisit?{...previous.defaults,clock:0}:{tension:64,lineMass:4,span:60,harmonic:2,clock:0,parts:1,probe:25};
  const frequency=/拉紧|音高|高低|音调|声音|调音|频率/.test(compact)&&!/波节|驻波|相消/.test(compact);
  if(frequency&&!revisit)Object.assign(defaults,{harmonic:1,parts:0,probe:50});
  const notes=[];
  const rest=compact.replace(/(?:弦长|长度|长|线密度|张力|拉力|绷紧力|第|n|L|T)?(?:取|为|是|=|改成|调到|改为)?(\d+\.?\d*)(kg\/m|g\/m|cm|厘米|m|米|N|牛顿|阶|次谐波)/g,(all,v,u)=>{
    const key=/kg|g/.test(u)?"lineMass":/牛|N/.test(u)?"tension":/谐波|阶/.test(u)?"harmonic":"span";
    if(notes.includes(key))return all;
    notes.push(key);defaults[key]=Number(v)*(u==="kg/m"?1000:/^(m|米)$/.test(u)?100:1);
    return "";
  });
  if(/[\d=负+−\-×^]|第[一二三四五六七八九]|[一二三四五六七八九十](?:米|厘米|牛顿|赫兹)/.test(rest))return;
  const {span,tension,lineMass,harmonic}=defaults;
  if(!(span>=10&&span<=150&&tension>=1&&tension<=200&&lineMass>=.5&&lineMass<=15&&Number.isInteger(harmonic)&&harmonic>=1&&harmonic<=6))return;
  const {speed,pitch}=stringModes(defaults);
  const setup="这里用两端固定的理想均匀弦，弦长 "+span+" cm、张力 "+tension+" N、线密度 "+lineMass+" g/m。";
  const steps=[
    ["waves","沿相反方向传播","弦上的波遇到固定端反射，位移反相。把两列等幅、同频的行波上下对齐，同一位置的瞬时位移相加，就得到下方的弦形。"],
    ["node","把探针放到波节","两端始终静止，相邻波节间隔半个波长。波节处两个分量时刻相消。波腹也会经过零位移，但随后会继续振动。试着拖动探针，再暂停做比较。"],
    ["harmonics","改变振动模式","两端必须同时是波节，所以长为 $L$ 的弦恰好排下 $n$ 个半波，$\\lambda_n=2L/n$。增加阶数，波节变多，波长缩短。"],
    ["tension","拉紧弦，比较音高","小振幅下波速 $v=\\sqrt{T/\\mu}$，频率 $f_n=nv/(2L)$。固定长度、线密度与阶数，张力变为四倍，波速和频率都翻倍。慢放只缩放时间，不改变读数。"]
  ];
  if(frequency)steps.unshift(steps.pop());
  return {kind:"strings",title:frequency?"拉紧琴弦，音调为什么升高":"两列行波如何合成驻波",defaults,
    input:{frequency,order:steps.map(([k])=>k)},steps,
    opening:(frequency?"拉得越紧，扰动沿弦传得越快。同一振动模式下波长不变，频率因此升高。":"不动的点叫波节。波仍在传播，只是两列波在这些位置的位移始终大小相等、方向相反。")+setup+"初始波速约 "+Number(speed.toFixed(2))+" m/s，第 "+harmonic+" 阶频率约 "+Number(pitch.toFixed(2))+" Hz。",
    quantities:{pitch:{label:"振动频率",unit:"Hz"},speed:{label:"传播速度",unit:"m/s"},wavelength:{label:"波长",unit:"cm"},nodes:{label:"含端点的波节数"}}};
}
