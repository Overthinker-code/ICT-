import { expansionAt } from "../labs/expansion.mjs";

const fmt=v=>Number(v.toPrecision(5));
const unsupported=/体温计|测体温|量体温|水银|煤油|汞|用水|装水|水做|水制|水的|水柱|水温计|水温表|盐水|气体|双金属|电子|电阻|数字温度计|热电偶|红外|气压|压力|压强|接触角|毛细现象的原理|浸入|放入|取出|拿出|刚放|刚插|一下子|冷水|热水|沸腾|沸水|冰水|结冰|凝固|蒸发|汽化|安全|破碎|破裂|断柱|裂纹|缩口|不均匀|先(?:升|降|上|下)|先.*再|为什么不升|不动|没动|时长|用法|使用方法|如何使用|怎么用|操作步骤|步骤设计|自制|制作|实验方案|设计实验|证明|推导|量程|零点|校准|校正|偏差|失准|不准|误差|示数不变|分度值|实际温度|高考|考试题|试题|第.{0,3}题|如图|上图|下图|读图|给出答案|(?<!要)求|算一下|计算|算出|几倍|多少|多高|多长|多粗|只要|只说|只给|文字即可|仅用文字|不要图|不要画|不用画|不画图|别画|不用图|不要演示|不要动画|不要可视化|纯文字|翻译|代码|编程|写一|教案/;

function parse(question,previous) {
  if(typeof question!=="string"||question.length>170)return null;
  const q=question.normalize("NFKC").replace(/\s/g,"");
  const context=previous?.kind==="expansion" &&
    /细管|管径|内径|毛细管|温度计|液面|液柱|玻璃泡|液温/.test(q) &&
    /改|换|调|升到|降到|升至|降至|继续|加粗|变粗|变细|变窄/.test(q);
  const topic=/温度计|寒暑表|测温管/.test(q) ||
    /玻璃泡|玻璃球泡/.test(q) && /毛细管|细管|液柱|液面/.test(q);
  const intent=/为什么|怎么|如何|原理|讲解|解释|升高|上升|变高|升温|降温|热胀|膨胀|灵敏|细管|毛细|液柱|液面|可视化|变化|液体|红液|演示|动画|图解|剖面|结构|图示|画个/.test(q);
  if(!context && !(topic && intent) || unsupported.test(q))return null;
  const compareBore=/(?:毛细管|细管|管径|内径).{0,7}(?:粗细|不同|不一样|一细一粗|一粗一细)/.test(q)&&
    !/液体不同|体积不同|玻璃泡.{0,7}(?:不同|不一样|大小)|材质|种类|两个不同温度/.test(q);
  if(!compareBore&&/两支|两只/.test(q))return null;
  if(/发烧|测量|热缩冷胀|温差|热胀冷缩.*例子|温标换算|华氏|开尔文|刻度不均|反常|分子运动速度|升高了|上升了|降低了|液面差|折射|液柱长度|甲乙|常压|标准大气压|实验报告/.test(q))return null;
  const defaults=context?{...previous.defaults}:{temperature:35,bore:.30};
  let temperature,bore;
  const rest=q
    .replace(/(?:内径|管径|内直径)(?:为|是|改成|换成|改为|调到|调成|=)?(\d+(?:\.\d+)?)(?:毫米|mm)/i,(_,n)=>{
      bore=Number(n);return "";
    })
    .replace(/(\d+(?:\.\d+)?)(?:°C|摄氏度|度)/i,(_,n)=>{
      temperature=Number(n);return "";
    });
  // Delegate calculations, comparisons and unmodelled conditions in full.
  if(/[\d+−=%‰×^-]|[零一二三四五六七八九十百两半]+(?:摄氏度|度|米|毫米|倍|厘米|格|分之)|一半|加倍|翻倍|减半|倍数|给定|题设|一段|增量|升高至原|升高到原|降低到原/.test(rest))return null;
  if((temperature!=null||bore!=null) && !context && !/调|动画|图|可视|演示|展示|动起来|看看|观察/.test(q))return null;
  if(temperature!=null)defaults.temperature=temperature;
  else if(/降温|遇冷|冷却|受冷|天冷/.test(q)&&!/升温|受热/.test(q))defaults.temperature=10;
  if(bore!=null)defaults.bore=bore;
  else if(context && /变细|变窄|换细管/.test(q))defaults.bore=.24;
  else if(context && /变粗|加粗|换粗管/.test(q))defaults.bore=.48;
  if(!(defaults.temperature>=0 && defaults.temperature<=50 && defaults.bore>=.24 && defaults.bore<=.48))return null;
  if(Math.abs(defaults.temperature*10-Math.round(defaults.temperature*10))>1e-8 ||
     Math.abs(defaults.bore*100-Math.round(defaults.bore*100))>1e-8)return null;
  return defaults;
}

export function expansionLesson(question,previous) {
  const defaults=parse(question,previous);
  if(!defaults)return null;
  const {temperature,bore}=defaults;
  const {displacement,excess,liquidDelta,glassDelta}=expansionAt(defaults);
  const down=temperature<20;
  const change=down?"减小":"增加";
  const detail=temperature===20?"当前恰好在 20 °C 参考线上，体积变化和液柱位移都为零。":
    "温度从 20 °C 变到 "+temperature+" °C，酒精体积"+change+" "+fmt(Math.abs(liquidDelta))+" μL，到原刻度线的玻璃内腔容积"+change+" "+fmt(Math.abs(glassDelta))+" μL。两者相差 "+fmt(Math.abs(excess))+" μL，液面相对原刻度"+(down?"下降":"上升")+"约 "+fmt(Math.abs(displacement))+" mm。";
  const compare=temperature===20?35:temperature;
  const fine=expansionAt({temperature:compare,bore:.24});
  const wide=expansionAt({temperature:compare,bore:.48});
  const opening=/粗细|两支|两只/.test(question)?
    "两支温度计放在同一环境中，等到热平衡且各自标定正确，读数相同。细管中的液面移动得更远，它的刻度间距也更大。保持液温不变，在图上切换两种内径。":down?"降温时，酒精比玻璃内腔收缩得更多，液面便下降。升温时正好相反。":
    "温度升高时，玻璃泡也会膨胀。但里面的酒精膨胀得更多，多出的那部分体积只能沿细管向上延伸，所以液面会上升。";
  return {
    kind:"expansion",title:"液体温度计的剖面与刻度",defaults,input:{},
    quantities:{excess:{label:"体积变化差",unit:"μL"},displacement:{label:"相对 20 °C 位移",unit:"mm"},spacing:{label:"每度刻度间距",unit:"mm/°C"}},
    opening:opening+"以染色酒精为例。左图看整支温度计，右图放大液面附近。温度稳定后，读弯月面最低处对应的刻度。",
    steps:[
      ["surface","液面为何会移动","图中内径为 "+bore+" mm。"+detail],
      ["volume","回到 20 °C 看参照","玻璃泡和细管里的酒精共 100 μL。绿色虚线标出 20 °C 的液面。相对这条线，多出的体积约为 $\\Delta V=(\\beta_l-\\beta_g)V_0\\Delta T$。酒精和普通玻璃的体膨胀系数分别取 $\\beta_l=0.0011\\,\\mathrm{K}^{-1}$、$\\beta_g=0.000027\\,\\mathrm{K}^{-1}$。"],
      ["fine","细管放大了什么","如果管内截面积是 $A$，那么液面位移约为 $\\Delta h=\\Delta V/A$。把温度设为 "+compare+" °C，内径取 0.24 mm，每升高 1 °C，液面约上升 "+fmt(fine.spacing)+" mm。细管放大的是位移，酒精的体积变化不受放大。"],
      ["wide","管径加倍，再读一次","保持温度和酒精用量不变，换成内径 0.48 mm 的管子。截面积变为 4 倍，每度间距缩至 "+fmt(wide.spacing)+" mm，只有原来的四分之一。重新标定刻度后，读数仍是 "+compare+" °C。图中按热平衡下的均匀细管和常数膨胀系数做近似，忽略热传递过程与毛细效应的改变。"],
    ],
  };
}
