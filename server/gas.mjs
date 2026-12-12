import { gasReading, formatGas } from "../labs/gas.mjs";

// One closed sample, absolute pressures, equilibrium states. Numeric inputs
// must uniquely determine the two axes. Multistage/adiabatic questions use MCP.
const kinds={
  pressure:{label:"压强",symbol:"p",unit:"kPa"},
  volume:{label:"体积",symbol:"V",unit:"L"},
  temperature:{label:"绝对温度",symbol:"T",unit:"K"}
};
const units={
  K:["temperature",1,"K"],"°C":["temperature",1,"K"],摄氏度:["temperature",1,"K"],开尔文:["temperature",1,"K"],
  kPa:["pressure",1,"kPa"],KPa:["pressure",1,"kPa"],千帕:["pressure",1,"kPa"],Pa:["pressure",.001,"Pa"],帕:["pressure",.001,"Pa"],帕斯卡:["pressure",.001,"Pa"],
  MPa:["pressure",1e3,"MPa"],兆帕:["pressure",1e3,"MPa"],atm:["pressure",101.325,"atm"],标准大气压:["pressure",101.325,"atm"],
  L:["volume",1,"L"],升:["volume",1,"L"],mL:["volume",.001,"mL"],毫升:["volume",.001,"mL"],
  m3:["volume",1000,"m³"],立方米:["volume",1000,"m³"],cm3:["volume",.001,"cm³"],立方厘米:["volume",.001,"cm³"]
};
const number="([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const suffix="("+Object.keys(units).sort((a,b)=>b.length-a.length).join("|")+")";
const pair=new RegExp(number+"(到|至|~|→|升到|升至|降到|降至|增大到|变为|变到|变成|压缩到|压缩至|膨胀至|膨胀到)"+number+suffix,"g");
const typed=new RegExp(number+suffix,"g");
const fmt=formatGas;
function readings(text) {
  const q=text.replace(pair,"$1$4$2$3$4");
  const groups={pressure:[],temperature:[],volume:[]};
  const axes={};
  let converted=false;
  for(const entry of q.matchAll(typed)) {
    const [,raw,unit]=entry, [kind,factor,shown]=units[unit];
    const celsius=unit==="°C" || unit==="摄氏度";
    const axis=axes[kind]??={...kinds[kind],unit:shown,factor};
    const v=Number(raw)*factor/axis.factor+(celsius?273.15:0);
    if (!(v>0&&v<=1e8) || v<1e-5 || /[.\d×^]/.test(q[entry.index-1]??"")) return;
    const list=groups[kind];
    if(list.length===2)return;
    if(list.length) {
      const between=q.slice(list[0].end,entry.index);
      if ((/下降|降[到至为]|压缩|缩小|减小/.test(between)&&v>=list[0].v) ||
          (/升[到至为]|升高|增大|膨胀/.test(between)&&v<=list[0].v)) return;
    }
    list.push({v:Number(v.toPrecision(12)),end:entry.index+entry[0].length,
      initial:/初|原|起始|开始|(?:压强|压力|温度|体积)(?:从|由)$/.test(q.slice(0,entry.index).split(/[,。;?!]/).at(-1))});
    converted ||= celsius;
  }
  if (/\d|[一二两三四五六七八九十百千万]倍|一半|翻倍|分之|百分|%|\/|×|半升|摄氏|开尔文|千帕|兆帕/.test(q.replace(typed,"")))return;
  return {axes, groups, converted};
}

export function gasLesson(question) {
  const q=question.normalize("NFKC").replaceAll("−","-").replace(/\s+/g,"");
  if (/(?:增加|减少|升高|降低|下降|上升|增大|减小|变化量)(?:了|的)?(?:压强|体积|温度)?(?:为|是|=)?[+-]?\d|求原|推回|初(?:态|始)?(?:压强?|温度?|体积).{0,3}多少|分子数|气体质量|温差|动能之比|分子速率/.test(q))return null;
  if(q.length>220 || !/气体|气缸|汽缸|空气|气罐|硬罐|密闭|理想气|氮气|氧气|氦气|气球|玻意耳/.test(q) ||
     /绝热|多方|内能|做功|功率|吸热|放热|摩尔|mol|漏气|泄漏|开放|开口|表压|压差|相对压强|大气压强|外压|压强计|混合|质量改变|反应|液化|沸腾|爆炸|爆裂|危险|摩擦|证明|代码|翻译|只用文字|不用图|不要画|末(?:态)?(?:压强?|温度?|体积)(?:为|是|=|:)?\d|初态未知|求初|倒推/i.test(q))return null;
  const modes=[
    /定容|等容|恒容|(?:体积|容积)(?:保持|维持)?(?:不变|固定|恒定)|刚性容器|硬罐/.test(q),
    /定压|等压|恒压|(?:压强|压力)(?:保持|维持)?(?:不变|固定|恒定)/.test(q),
    /等温|恒温|定温|温度(?:保持|维持)?(?:不变|固定|恒定)|玻意耳/.test(q)
  ];
  if(modes.filter(Boolean).length!==1)return null;
  const inverse=modes[2], fixed=["volume","pressure","temperature"][modes.indexOf(true)];
  const parsed=readings(q);
  if(!parsed)return null;
  const {groups,axes,converted}=parsed;
  if(groups[fixed].length>1)return null;
  let xKey=inverse?"volume":"temperature";
  let yKey=modes[1]?"volume":"pressure";
  if(groups[yKey].length===2 || inverse && /体积随压|压强.{0,10}体积|调节压强|改变压强/.test(q)&&!groups[xKey].length)
    [xKey,yKey]=[yKey,xKey];
  const xs=groups[xKey],ys=groups[yKey],example=!xs.length&&!ys.length&&!groups[fixed].length;
  if (!example && (xs.length!==2||ys.length>1))return null;
  if (!example && ys.length && ys[0].end>xs[1].end && !ys[0].initial)return null;
  if (!example && !ys.length && !/倍|比例|之比|相对变化|比值|变化率/.test(q))return null;
  if (example && /求出|是多少|多大|算出|[一二三四五六七八九十]+(?:升|开|帕|度)/.test(q))return null;
  const ratio=!example&&!ys.length;
  const x=axes[xKey]??kinds[xKey];
  const y=ratio?{...kinds[yKey],label:kinds[yKey].label+"相对初值",unit:"倍"}:axes[yKey]??kinds[yKey];
  const start=xs[0]?.v??(xKey==="temperature"?300:xKey==="pressure"?100:2);
  const end=xs[1]?.v??(xKey==="temperature"?450:xKey==="pressure"?200:/压缩/.test(q)?1:4);
  if (inverse && (/压缩/.test(q)&&/膨胀/.test(q) ||
    /压缩/.test(q)&&(xKey==="volume"?end>=start:end<=start) ||
    /膨胀/.test(q)&&(xKey==="volume"?end<=start:end>=start)))return null;
  const reference=ys[0]?.v??(ratio?1:yKey==="volume"?2:100);
  if(start===end || Math.max(start,end)/Math.min(start,end)>50)return null;
  const label=modes[0]?"定容":modes[1]?"定压":"等温";
  const relation=inverse?"pV":y.symbol+"/"+x.symbol;
  const input={x,y,fixed,inverse,start,end,ratio,label,
    fixedLabel:kinds[fixed].label+(groups[fixed].length?" "+fmt(groups[fixed][0].v)+" "+axes[fixed].unit:"不变")};
  const defaults={position:end,gasReference:reference};
  const result=gasReading(input,defaults);
  const unit=inverse?x.unit+"·"+y.unit:y.unit+"/"+x.unit;
  const operation=inverse?fmt(start)+"/"+fmt(end):fmt(end)+"/"+fmt(start);
  const explanation=modes[0]?"体积不变时，升温使分子平均动能增加。分子撞壁更频繁，平均每次传给壁面的动量也更大，压强随之升高。":
    modes[1]?"外界压强保持不变时，升温会使活动活塞向外移动。气体占据更大体积，直到内外压强重新平衡。":
    "温度不变时，分子的平均动能不变。体积减小，单位体积中的分子数增多，单位时间、单位面积上的碰撞次数增加，压强升高。";
  const conversion=converted?"先把摄氏温度加上 273.15 换成开尔文。":"";
  const leading=example?"以一组示例数据说明。":ratio?"题目没有给出"+kinds[yKey].label+"初值，图中按初值为 1 倍比较。":"";
  return {kind:"gas",title:label+"过程中的"+kinds[yKey].label+"变化",input,defaults,
    quantities:{gasValue:{label:y.label,unit:y.unit},...(!ratio&&{gasFactor:{label:"相对初值",unit:"倍"}}),gasConstant:{label:ratio?"归一化常数":relation,unit}},
    opening:leading+conversion+"一定量理想气体在"+label+"条件下，"+x.label+"从 "+fmt(start)+" "+x.unit+" 变到 "+fmt(end)+" "+x.unit+"，"+
      kinds[yKey].label+(ratio?"变为初值的 **":"从 "+fmt(reference)+" "+y.unit+" 变为 **")+fmt(result.gasValue)+" "+y.unit+"**。"+
      (ratio?"":"相较初值"+(result.gasValue>=reference?"增加 ":"减少 ")+fmt(Math.abs(result.gasValue-reference))+" "+y.unit+"。"),
    steps:[
      ["initial","读出初态","比较平衡状态，压强取绝对压强，温度用开尔文。根据 $pV=nRT$，"+input.fixedLabel+"时，$"+relation+"$ 保持不变。"],
      ["process","沿曲线拖动读数点",explanation+(inverse?"图中横纵两量成反比，乘积不变。":"图中横纵两量成正比，看到的是过原点的直线的一段。")],
      ["final","代入末态核对读数","用初始"+kinds[yKey].label+"乘以"+x.label+"的"+(inverse?"初值与末值":"末值与初值")+"之比，得到 $"+fmt(reference)+"\\times("+operation+")\\approx "+fmt(result.gasValue)+"$ "+y.unit+"。图中的分子和容器是示意，横轴表示状态，不表示时间。"]
    ]};
}
