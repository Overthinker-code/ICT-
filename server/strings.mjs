import { stringModes, stringPositions } from "../labs/strings.mjs";

const fmt=value=>Number(value.toPrecision(6));
const count=key=>({一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,十一:11})[key]??Number(key);

// Mixed boundary conditions give quarter-wave modes. Parse a prescribed
// speed independently of tension, never synthesising a fictitious density.
function specifiedString(compact,prior,freeEnd){
  if(/空气柱|声管|纵波|两根|多根|弦论|和弦|阻尼|衰减|悬挂|附加|弹簧|非均匀|线密度变化|能量|受迫|拍频|滑轮|质量为|滑块|强迫|滑动摩擦|波包|脉冲|脉搏/.test(compact))return;
  if(/求.{0,5}(?:张力|拉力|线密度|波速|弦长)|未知|缺少|负|减半|增大到|倍|固定不动的自由端/.test(compact))return;
  const seen={};
  let invalid=false,requested=0;
  const save=(key,value)=>{
    if(seen[key]!=null||!Number.isFinite(value))invalid=true;
    seen[key]=value;
    return "#";
  };
  const rest=compact
    .replace(/(?:波速|传播速度|波的速度|v)?(?:为|是|等于|取|=|改为|调到|改成)?(\d+(?:\.\d+)?|\.\d+)(m\/s|米\/秒|米每秒|m[·⋅]?s(?:\^?[-−]1))/gi,
      (_,v)=>save("waveSpeed",Number(v)))
    .replace(/每秒(\d+(?:\.\d+)?|\.\d+)米/g,(_,v)=>save("waveSpeed",Number(v)))
    .replace(/(弦长|长度|长|线密度|张力|拉力|绷紧力|L|T|μ)?(?:为|是|等于|取|=|改成|调到|改为)?(\d+(?:\.\d+)?|\.\d+)(kg\/m|g\/m|千克\/米|克\/米|cm|厘米|m|米|N|牛顿)/g,
      (_,given,v,u)=>{
        const key=/g|克/.test(u)?"lineMass":/牛|N/.test(u)?"tension":"span";
        if(given&&key!==(/线密度|μ/.test(given)?"lineMass":/力|T/.test(given)?"tension":"span"))invalid=true;
        return save(key,Number(v)*(/^(?:kg|千克)/.test(u)?1000:/^(m|米)$/.test(u)?100:1));
      })
    .replace(/第([1-6一二三四五六])(?:个|种|阶|振型)?(?:和|与|、|,)(?:第)?([1-6一二三四五六])(?:个|种|阶|振型|模态)/g,(_,a,b)=>{
      if(seen.pair||count(a)===count(b))invalid=true;
      seen.pair=[count(a),count(b)];return "#";
    })
    .replace(/前([1-6一二两三四五六])(?:个|种|阶|级)?(?:允许的?|可能的?)?(?:驻波|振型|振动模式|模态|共振频率|固有频率|本征频率|频率)/g,(_,n)=>{
      if(requested)invalid=true;
      requested=count(n);return "#";
    })
    .replace(/(?<!前)第?(1[01]|十一|[1-9一二三四五六七八九十])次谐波/g,(_,n)=>{
      const index=count(n);
      return save("harmonic",freeEnd?(index+1)/2:index);
    })
    .replace(/第([1-6一二三四五六])(?:个|种|阶|级|振型|模态)/g,(_,n)=>{
      return save("harmonic",count(n));
    });
  if([seen.pair,requested,seen.harmonic].filter(Boolean).length>1)return;
  // A named quantity left before a consumed number had mismatched units.
  if(/(?:波速|传播速度|波的速度|弦长|长度|线密度|张力|拉力|绷紧力|L|T|μ|v)#/.test(rest))return;
  if(invalid||/[\d=+−\-×^]|#(?:秒|米|\/|Hz|m|N|克|次)|(?:前|第)[一二两三四五六七八九十]|[一二两三四五六七八九十](?:米|厘米|牛顿|赫兹)|(?:波速|弦长|张力|线密度)(?:为|是|改成|取)(?!#)/.test(rest))return;
  if(seen.waveSpeed!=null&&(seen.lineMass!=null||seen.tension!=null))return;
  const old=prior?.defaults;
  const span=seen.span??old?.span??100,harmonic=seen.harmonic??seen.pair?.[0]??(requested?1:old?.harmonic??1);
  if(!(span>=10&&span<=1000&&Number.isInteger(harmonic)&&harmonic>=1&&harmonic<=6))return;
  const display=stringPositions(harmonic,freeEnd);
  const defaults={span,harmonic,clock:0,parts:0,probe:100*display.antinodes[0]};
  let material;
  if(seen.waveSpeed==null&&(seen.tension!=null||seen.lineMass!=null||old?.tension!=null)){
    const tension=seen.tension??old?.tension,lineMass=seen.lineMass??old?.lineMass;
    if(!(tension>=1&&tension<=200&&lineMass>=.5&&lineMass<=15))return;
    Object.assign(defaults,{tension,lineMass});
    material="由张力 "+tension+" N 和线密度 "+lineMass+" g/m 得 $v=\\sqrt{T/\\mu}$。";
  }else{
    const waveSpeed=seen.waveSpeed??old?.waveSpeed??100;
    if(!(waveSpeed>=1&&waveSpeed<=2000))return;
    defaults.waveSpeed=waveSpeed;
    material=(seen.waveSpeed==null&&old?.waveSpeed==null?"示例取":"")+"波速 "+waveSpeed+" m/s。";
  }
  const input={specified:true,freeEnd};
  const model=n=>stringModes({...defaults,harmonic:n},input);
  const describe=n=>{
    const {pitch}=model(n),{nodes,antinodes}=stringPositions(n,freeEnd);
    const show=points=>points.map(x=>fmt(span*x/100)).join("、")+" m";
    return "第 "+n+" 振型为 "+fmt(pitch)+" Hz，波节在 "+show(nodes)+"，波腹在 "+show(antinodes)+"。";
  };
  const modes=seen.pair??(requested?Array.from({length:requested},(_,i)=>i+1):seen.harmonic!=null?[harmonic]:[...new Set([harmonic,1,2])]);
  const setup=(seen.span==null&&old?.span==null?"示例取":"")+"弦长 "+fmt(span/100)+" m。"+material+"图中从左侧固定端量起。";
  const law=freeEnd
    ?"理想自由端没有横向力，故斜率始终为零。固定端位移为零。设波形正比于 $\\sin(kx)$，则 $\\cos(kL)=0$，即 $L=(2n-1)\\lambda_n/4$。允许频率 $f_n=(2n-1)v/(4L)$，只有基频的奇数倍。"
    :"两端都固定，位移始终为零。$L=n\\lambda_n/2$，允许频率 $f_n=nv/(2L)$。";
  const spacing="相邻波节相隔半个波长，两节正中是波腹。"+(freeEnd?"自由端的波腹距末个波节四分之一波长。":"");
  const steps=modes.map((n,i)=>["mode"+n,"第 "+n+" 振型 · "+fmt(model(n).pitch)+" Hz",(i===0?law:spacing)+describe(n)]);
  steps.push(["node","观察探针的位移","波节在任意时刻都不动。波腹振幅最大，一个周期中也有两次经过平衡位置。切换到波腹再慢放比较。"],
    ["waves","看反射后的两列波","在固定端，入射波与反射波位移相反。"+(freeEnd?"在自由端，两者位移相同，叠加得到波腹。":"在另一固定端，位移同样始终抵消。")]);
  input.order=steps.map(([key])=>key);
  return {kind:"strings",title:freeEnd?"一端自由的弦 · 允许的驻波振型":"两端固定的弦 · 驻波与频率",
    defaults,input,steps,opening:(freeEnd?"**固定端是波节，自由端是波腹。** ":"**两端都是波节。** ")+setup+
      modes.map(describe).join("")+(freeEnd&&modes.includes(2)?"第二个允许振型的频率是基频的三倍。":""),
    quantities:{pitch:{label:"振动频率",unit:"Hz"},speed:{label:"传播速度",unit:"m/s"},wavelength:{label:"波长",unit:"cm"},nodes:{label:"波节数"},antinodes:{label:"波腹数"},relative:{label:"探针振幅 / A"}}};
}

export function stringsLesson(q,previous) {
  const compact=q.normalize("NFKC").replace(/\s/g,"");
  const mixed=/(?:一|左|右|另|两|另一个)?端(?:为|是|可)?自由|自由端/.test(compact);
  const bothFixed=/(?:两端|双端)(?:均|都|同时)?固定/.test(compact);
  const prior=previous?.kind==="strings"&&/波速|线密度|张力|弦长|波节|波腹|振型|谐波|驻波|第.{1,2}阶/.test(compact)?previous:null;
  if(mixed||prior?.input?.specified||/波速|m\/s|米每秒/.test(compact)){
    if(!prior&&(!/弦|绳/.test(compact)||!/驻波|波速|振型|波节|波腹|谐波|共振|固有频率|振动模式/.test(compact)))return;
    if(/两端(?:均|都|同时)?自由|双端自由|(?:左|右)端自由.{0,6}(?:左|右)端自由/.test(compact))return;
    if(mixed&&(bothFixed||!/(?:固定|固支)/.test(compact)&&!prior?.input?.freeEnd))return;
    if(!mixed&&!bothFixed&&!prior)return;
    return specifiedString(compact,prior,mixed||!bothFixed&&!!prior?.input?.freeEnd);
  }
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
