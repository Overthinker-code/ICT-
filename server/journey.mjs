import { z } from "zod";

// The model describes *what* travels and where it changes. It never supplies
// markup, drawing commands or coordinates. The viewer owns the geometry.
const caption = max => z.string().trim().min(1).max(max).regex(/^[^<>\x00-\x1f$\x7f]+$/);
const scene = z.object({
  layout:z.literal("journey"), title:caption(44), opening:caption(280),
  place:z.enum(["ridge","cycle","route"]), tracer:caption(12),
  stops:z.array(z.object({
    label:caption(12), change:caption(20), text:caption(180),
    icon:z.enum(["water","cloud","rain","sun","wind","leaf","earth","heat","heart","lungs","cell","organ","gear","pump","store","light","signal","gate","parcel"]),
  })).min(3).max(8),
});

export const journeyGuide =
  '只返回 JSON 对象 {layout:"journey",title,opening,place,tracer,stops:[{label,change,icon,text}]}。'+
  '选一个可追踪的对象 tracer（不超过8字），按它真实经过的先后设计 4–7 个停靠点，结构性变化必须展现中间机制。'+
  'place 仅选 route（单程）、cycle（确实回到起点的循环，末项不重复起点）或 ridge（空气翻越山脉，固定依次为海面、迎风坡抬升、凝结降雨、背风坡下沉、山脚干燥五站）。'+
  'label 是互不相同的短地点名，最多7字。change 是到此处的变化，最多14字。icon 从 water cloud rain sun wind leaf earth heat heart lungs cell organ gear pump store light signal gate parcel 选最贴切的一个。'+
  'text 用两句简明解释此处机制与下一步，30–65字。必须追踪同一份物质或信息，发生分支只选一条合理路径，禁止把不同分支串起来。不要把肠道残渣与已吸收的葡萄糖串在同一条路线里。注意指尖的静脉血经上腔静脉回流。按问题要求的起点和方向，opening 先用一句话解释核心原因。只用纯文本，禁止代码、角括号、公式语法、外链。不适用就返回 {}。';

export function wantsJourney(q) {
  return !/[0-9＝=]|题设|先别|求解|写作|表格|异同|对照|定义|如何使用|使用教程|攻略|高考|时间轴|(?:按|用).{0,3}流程图/.test(q) &&
    /迎风坡|背风坡|雨影区|地形雨|翻过山|一(?:滴|团|缕|口|颗|股|粒|片|度|杯|块).{1,16}(?:经过|到|进入|去哪|去[了向]|从|旅程)|水循环|碳循环|血液循环|肺循环|体循环|消化过程|食物链|海陆风|水[汽蒸]气?.{0,12}(?:成云|变成雨|凝结)|冷媒|制冷剂|热泵|发电厂|污水处理|营养物质.{0,10}运输|(?:模拟|跟着|想看|追踪|跟踪|演示).{0,16}(?:路径|怎样流|怎么流|传播过程|经过哪些|怎么走|运送|旅程)/.test(q);
}

export function journeyLesson(value,q) {
  // Compact model responses sometimes put the selected topology in layout.
  // Accept that alias only when the geometry is unambiguous.
  if (["cycle","ridge","route"].includes(value?.layout) && (!value.place || value.place===value.layout))
    value={...value,layout:"journey",place:value.layout};
  const parsed=scene.safeParse(value);
  if(!parsed.success)return null;
  const {title,opening,place,tracer,stops}=parsed.data;
  if(new Set(stops.map(s=>s.label)).size!==stops.length)return null;
  if(place==="ridge" && (stops.length!==5 || !/山|坡|地形雨|雨影/.test(q)))return null;
  if(/指尖|手指/.test(q)&&stops.some(s=>/下腔静脉/.test(s.label+s.text)))return null;
  if(/小肠|肠道/.test(q+opening+stops.map(s=>s.label).join(""))){
    const uptake=stops.findIndex(s=>/肝脏|门静脉/.test(s.label));
    if(uptake>=0&&stops.slice(uptake+1).some(s=>/大肠|结肠|直肠/.test(s.label)))return null;
  }
  return {kind:"journey",title,opening,defaults:{progress:0},quantities:{},input:{place,tracer,stops},
    steps:stops.map(({label,text},i)=>["stop"+i,label,text])};
}

// A parcel over one ridge is a useful quantitative special case of a path.
// As in https://cimss.ssec.wisc.edu/wxwise/class/stable.html the two lapse
// rates are teaching approximations. Condensation alone cannot predict rain.
export function ridgeLesson(q) {
  if(!/迎风坡|背风坡|雨影区|地形雨|翻过山/.test(q) || !/雨|干燥|湿润|降水|云/.test(q)
     || /(?:我国|中国|长江|秦岭|南北坡|山脉名称|季风|喜马拉雅|地区|地中海|[0-9°=]|图中|求|绘地图|山脉分布|气候类型|季节)/.test(q))return;
  const stops=[
    ["迎风山脚","水汽随风而来","wind","看左侧的海面。含有水汽的空气被风带向山坡。先把两侧山脚放在相同高度，来流温度取 24 ℃。"],
    ["抬升","气压降低，膨胀冷却","cloud","气团沿坡抬升，外界气压降低，空气膨胀对外做功，温度随之降低。未饱和时每上升 1 km 约降 10 ℃。"],
    ["经过山顶","能否达到凝结高度","rain","到达凝结高度后，水汽凝结释放潜热，继续上升时降温减缓。示例用每千米 6 ℃ 近似，实际数值会变。形成云还需要云滴长大才可能降雨。"],
    ["背风下沉","压缩增温","sun","若凝结水已在迎风坡移走，下沉时可用每千米约 10 ℃ 的干绝热增温率估算。温度升高，空气能容纳的水汽增多，相对湿度降低。"],
    ["背风山脚","在相同高度作比较","earth","初始凝结高度为 1 km。越过 2.5 km 山顶时气温约 5 ℃，降到山脚时约 30 ℃。将凝结高度调到山顶以上，两侧温差会怎样？"]
  ].map(([label,change,icon,text])=>({label,change,icon,text}));
  return {kind:"journey",title:"迎风坡和背风坡的雨量为什么不同",input:{place:"ridge",tracer:"气团",profile:true,stops},
    defaults:{progress:0,cloudBase:1},quantities:{altitudeKm:{label:"相对高度",unit:"km"},airTemp:{label:"气团温度",unit:"℃"},leeDifference:{label:"两侧山脚温差",unit:"℃"}},
    opening:"湿空气翻山时，迎风一侧抬升冷却，容易成云降雨。越过山顶后空气下沉增温，背风一侧较干。关键是来流是否足够湿、山是否足够高。图中追踪同一团空气，不预报降水量。",
    steps:stops.map(({label,text},i)=>["stop"+i,label,text])};
}
