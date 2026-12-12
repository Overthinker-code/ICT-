import { capillaryReadings } from "../labs/capillary.mjs";
import { independentExplanation,presentationIntent,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";
import { chineseNumber } from "./experiment-input.mjs";

const fmt=n=>String(Number(n.toPrecision(3)));
const unsupported=/温度计|测温|酒精|汞|水银|油|饮料|肥皂液|盐水|糖水|肥皂|洗涤|表面活性剂|温度升高|热水|冷水|冰|蒸发|沸腾|温度变化|受热|压强计|气压计|虹吸|活塞|注射器|封口|管口堵|两端封|封闭|密封|倒置|真空|失重|微重力|月球|外太空|倾斜|横放|水平放置|弯管|锥形|楔形|非圆|方管|矩形|平行板|连通器|毛细凝结|毛细冷凝|泡沫|毛细波|毛细长度|u形|u型|毛细血管|细胞|气管|血液|输液|医学|泵|肺|吸管|喝水|墨水|海绵|毛巾|纸|土壤|植物|树木|木质部|根系|根毛(?!细管)|导管|茶壶|不同液体|不同材料|不同材质|不同接触角|混合液|水滴|液滴|肺泡|材料未知|速率|速度|多快|上升过程|刚插入|动态过程|运动过程|多长时间|多久|用时|时间曲线|时间变化|随时间|动力学|振荡|粘度|黏度|滞后|滞回|黏滞|理想气体|表面能|能量|分子动力学|外压变化|光照|电场|电压|光纤|管长|长度有限|溢出|高度限制|测定|设计实验|误差|实验报告|实测|高考|试题|题设|如图|图中|求解|计算|需要什么条件|缺少|条件不足|是否足够|能否确定|推导|证明|几倍|几毫米|几厘米|多高|多大|多少|算出|算一|反推|未知|已知|给定|(?<!要)求|只用|纯文|不要演示|不用演示|别演示|不要画|不画|翻译|英文|写一|程序|编程|代码/i;
const units={mm:1,毫米:1,cm:10,厘米:10};
const setTo="(?:分别)?(?:改成|改为|调到|调为|调成|调至|换成|换为|设成|设为|变为|变成|改到|为|是|=|取|:)?";
const diameter="(\\d+(?:\\.\\d+)?|\\.\\d+)(毫米|mm|厘米|cm)(?![a-z/])";
const toMm=(n,u)=>Number((Number(n)*units[u]).toPrecision(10));

function setup(question,previous){
  const q=presentationIntent(question.normalize("NFKC")).replace(/\s+/g,"").toLowerCase()
    .replace(/([零〇一二两三四五六七八九十百]+(?:点[零〇一二三四五六七八九]+)?)(?=毫米|厘米|mm|cm|度|°)/g,x=>String(chineseNumber(x)));
  if(!independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text"||unsupported.test(q))return;
  if(/乙醇|丙酮|溶剂|硫酸|酸液|牛奶|液氮|气泡|微流控|非牛顿|疏水涂层厚度|真空中|吸附|多孔|抽气|两种液体|化学溶液|不同的液体|不完全(?:润湿|浸润)/.test(q))return;
  const topic=/毛细管|毛细现象|毛细升降|毛细上升|毛细下降|毛细作用|毛细效应/.test(q)||
    /玻璃细管|细玻璃管|很细的玻璃管|细管|细圆管/.test(q)&&/水柱|水面|水位|水槽|插入水|浸入水|水.{0,8}沿|浸润|接触角|弯月面/.test(q);
  const follow=previous?.kind==="capillary"&&/内径|管径|毛细|接触角|润湿|浸润|亲水|疏水|加粗|变细|变粗/.test(q)
    &&/改|调|换|如果|现在|沿用|接着|继续|其余不变|加倍|翻倍|减半|变细|变粗|加粗|^那/.test(q)
    &&!/换一题|新题|另一道|不沿用|重新开始|换话题/.test(q);
  if(!follow&&(!topic||!/毛细现象|毛细作用|毛细效应|升高|上升|升降|下降|降低|变高|变低|爬升|爬上|往上爬|向上爬|凹|弯月|弯曲|浸润|润湿|接触角|液面差|水位差|粗细|液面.{0,6}高|越细/.test(q)))return;
  if(!follow&&/上次|之前|沿用|刚才|其余不变/.test(q))return;
  if(/半径(?:为|是|取|=|改为|调为)|管壁厚度|密度(?:为|改为|升|增|减|变|不同)|表面张力(?:调|为|改|变|增|减|系数为)|重力加速度(?:为|改|变|减)|重力变化|引力|两液|地球以外|压强差为|下降了|只给答案|液面读数|怎样读数|视差|量筒|三根|三支|第三管/.test(q))return;
  const prior=follow?previous.defaults:null;
  let bore,reference,contact,rest=q;
  const duo=rest.match(new RegExp("(?:内径|管径|内直径)"+setTo+"(\\d+(?:\\.\\d+)?|\\.\\d+)(毫米|mm|厘米|cm)?(?:和|与|及|、|,)"+diameter));
  if(duo){
    bore=toMm(duo[1],duo[2]??duo[4]);reference=toMm(duo[3],duo[4]);
    rest=rest.replace(duo[0],"#");
  }else{
    rest=rest.replace(new RegExp("(?:b管?|对照管|第二根管|第二支管)的?(?:内径|管径|内直径)"+setTo+diameter),
      (_,d,u)=>{reference=toMm(d,u);return "#";});
    rest=rest.replace(new RegExp("(?:内径|管径|内直径)"+setTo+diameter),
      (_,d,u)=>{bore=toMm(d,u);return "#";});
  }
  rest=rest.replace(new RegExp("(?:接触角|润湿角|浸润角|θ)"+setTo+"(\\d+(?:\\.\\d+)?)(?:度|°)(?!c)"),
    (_,angle)=>{contact=Number(angle);return "#";});
  if(/[\d=<>:+/×^−%-]|[几一二三四五六七八九十百半]+(?:度|米|毫米|厘米|倍)|分之|半径改|直径与半径|半个|摄氏|一半|大于|小于|不等于/.test(rest))return;
  if(!follow&&/#/.test(rest)&&!/拖|画|演示|可视化|展示|对比|比较|看看|观察|图解|图示/.test(q))return;
  const up=/管径(?:增大|变大|翻倍|加倍)|内径(?:增大|变大|翻倍|加倍)|改粗|变粗|加粗/.test(q);
  const down=/管径(?:变小|减半)|内径(?:变小|减半)|变细|改细/.test(q);
  if(up&&down&&follow||(bore!==undefined||reference!==undefined)&&(up||down))return;
  if((up||down)&&/两管|两根|两支|都加倍|都减半|一起|较粗|较细/.test(q))return;
  if((up||down)&&!prior&&/翻倍|加倍|减半/.test(q))return;
  if((up||down)&&prior){
    const factor=up?2:.5;
    if(/对照|b管|第二(?:根|支)管/.test(q))reference=prior.reference*factor;
    else bore=prior.bore*factor;
  }
  if(/加倍|翻倍|减半/.test(q)&&!up&&!down)return;
  const dry=/疏水|不浸润|不润湿|疏液/.test(q);
  const wet=/亲水|完全润湿|完全浸润/.test(q);
  if(wet&&dry&&!/比较|对比|区别/.test(q))return;
  if(contact!==undefined&&((dry&&contact<=90)||(wet&&contact>=90)))return;
  if(/完全浸润|完全润湿/.test(q)){
    if(contact!==undefined&&contact!==0)return;
    contact=0;
  }
  if(/完全不浸润|完全不润湿/.test(q)){
    if(contact!==undefined&&contact!==180)return;
    contact=180;
  }
  if(contact===undefined&&dry&&!wet)contact=120;
  if(contact===undefined&&wet)contact=30;
  if(prior&&(/接触角不变/.test(q)&&contact!==undefined&&contact!==prior.contact||
    /内径不变/.test(q)&&bore!==undefined&&bore!==prior.bore))return;
  const s={bore:bore??prior?.bore??.5,reference:reference??prior?.reference??1,contact:contact??prior?.contact??30};
  return Number.isFinite(capillaryReadings(s).rise)?s:null;
}

const difference=n=>n===0?"和水槽齐平":(n>0?"高出水槽":"低于水槽")+fmt(Math.abs(n))+" mm";
export function capillaryLesson(question,previous){
  if(typeof question!=="string"||question.length>180)return null;
  const s=setup(question,previous);
  if(!s)return null;
  const {rise,pressure}=capillaryReadings(s);
  const angle=s.contact===90?30:s.contact;
  const start=s.bore>=.6 ? s.bore/2 : s.bore>.3 ? .3 : .5;
  const narrow={bore:start,reference:s.reference,contact:angle};
  const wide={...narrow,bore:start*2};
  const reverse={...wide,contact:s.contact>90?30:120};
  const a=capillaryReadings(narrow),b=capillaryReadings(wide);
  const reason=rise>0?"水润湿管壁，靠近管壁的水面比中心高。表面张力沿接触线向上拉水，直到这股向上的力与高出水槽的水柱重量平衡。":
    rise<0?"水不易润湿这种管壁，靠近管壁的液面比中心低。表面张力的竖直分量向下，管内水面低于水槽。":
    "接触角为 90° 时，表面张力没有竖直分量，水面水平，管内外水位相同。";
  return {kind:"capillary",title:"管径、浸润与毛细升降",defaults:s,input:{narrow,wide,reverse},
    quantities:{rise:{label:"A 平均高差",unit:"mm"},referenceRise:{label:"B 平均高差",unit:"mm"},
      pressure:{label:"A 压差（气−液）",unit:"Pa"},sag:{label:"A 管壁与中心高差",unit:"mm"}},
    opening:reason+"拖动管壁改变内径，再拖动放大图里的橙点改变接触角。这里比较两根竖直、开口、足够长的圆管，管壁材料相同。",
    steps:[
      ["surface","先找管壁与水面相接的地方","从液体一侧量管壁与液面切线的夹角，记作 $\\theta$。球冠近似下，气压减液压为 $\\Delta p=4\\gamma\\cos\\theta/d$。A 管内径 "+fmt(s.bore)+" mm，示例接触角 "+fmt(s.contact)+"°。"+
        (pressure>0?"凹液面下的液压比气压低约 ":pressure<0?"凸液面下的液压比气压高约 ":"两侧压强差为 ")+fmt(Math.abs(pressure))+" Pa，平均水位"+difference(rise)+"。"],
      ["narrow","管壁上的拉力怎样托住水柱","内径为 $d$，接触线长 $\\pi d$，竖直分力为 $\\pi d\\gamma\\cos\\theta$。以水槽表面为零点，水柱等效高差满足 $h=\\frac{4\\gamma\\cos\\theta}{\\rho gd}$。"+
        "示例取水的表面张力 $\\gamma=0.072$ N/m，密度 $1000$ kg/m³，$g=9.8$ m/s²。接触角 "+fmt(angle)+"°、内径 "+fmt(start)+" mm 时，水位"+difference(a.rise)+"。"],
      ["wide","把管径加倍","内径改为 "+fmt(wide.bore)+" mm，水位"+difference(b.rise)+"。接触线长变为两倍，截面积却变为四倍，因此平衡高差减半。注意区分两个量，细管的弯月面曲率更大，但从管壁到中心的竖直落差更小。"],
      ["reverse","让接触角跨过 90°","换成接触角 "+reverse.contact+"° 的管壁，水位"+difference(capillaryReadings(reverse).rise)+"。小于 90° 时水面凹、平均水位升高，大于 90° 时水面凸、平均水位降低。水槽图以平均高度读数，局部弯月面按球冠近似。"]
    ]};
}
