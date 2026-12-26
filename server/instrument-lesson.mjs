import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { instruments, instrumentSteps, slitSweep } from "../shared/instrument-scenes.mjs";
import { models, readLight, opticalFields } from "../physics-mcp/models.mjs";
import { isLight, lightDefaults } from "../physics-mcp/studio/light.mjs";

const coverSlit=/(?:遮|挡|堵|关|盖)(?:住|掉|上|闭|去|起|起来)?(?:其中的?|另外的?|另)?(?:任意|任|某)?(?:[上下](?:边|方|面|侧)?的?那?)?(?:一|1)?(?:条|根|边|侧|个)?(?:狭|窄)?缝|只(?:开|留|剩|有|让).{0,4}缝|单(?:狭|窄)?缝衍射/;
const pathLabel=/标记路径|路径标记|区分路径|探测.{0,6}哪条缝|哪条缝.{0,6}标记/;

// Counts refer to distinct components in the same experiment. Two settings
// of one dial, reference values and repeated observations need no extra slots.
const capacities = {
  polarization: { filter: 1 },
  stress_optics: { filter: 2, sample: 1 },
  refraction: { boundary: 1, medium: 2 },
  double_slit: { slit: 2, screen: 1 },
  photoelectric: { tube: 1 },
  duality: { slit: 2, screen: 1, tube: 1 },
  gas: { chamber: 1 },
  piston: { chamber: 1, piston: 1 },
  wave: { wave: 1 },
};
const components = {
  filter: "偏振片|偏光片|偏振器|起偏器|检偏器|偏振膜|太阳镜",
  sample: "样品|塑料片|薄膜",
  medium: "介质|透明层",
  boundary: "界面|分界面|折射面",
  screen: "光屏|接收屏",
  slit: "狭缝|窄缝|缝隙",
  tube: "光电管|光电池",
  chamber: "气缸|气室|气柱|气腔|气体",
  piston: "活塞|注射器|针筒",
  wave: "(?:简谐)?(?:横波|行波|波列)|简谐波",
};
const countPatterns = Object.fromEntries(Object.entries(components).map(([role, noun]) => [
  role, new RegExp("(?:第)?(\\d+|[一二两三四五六七八九十百多几双])(?:个|枚|只|片|块|根|道|条|层|种|组|列|支|台|束|团|份)?(?:相同的?|不同的?|理想的?|透明的?|薄的?|平行的?|线|相互垂直的?){0,3}(?:"+noun+")","g"),
]));
function count(token) {
  return Number(token) || ({一:1,二:2,两:2,双:2}[token] ?? 3);
}
export function exceedsInstrument(type, text) {
  if (!Object.hasOwn(capacities,type) || typeof text!=="string" || text.length>2200) return false;
  const q=text.normalize("NFKC").replace(/\s/g,"");
  const slots=capacities[type];
  for (const [role,limit] of Object.entries(slots)) {
    for (const m of q.matchAll(countPatterns[role])) if (count(m[1])>limit) return true;
  }
  // Numbered parameter assignments must fit the actual published schema.
  // A sweep of one parameter through several values is still one parameter.
  const fields = Object.keys(models[type]?.fields ?? {});
  for (const [,base,index] of q.matchAll(/(?:^|[^A-Za-z])([A-Za-z]+)_?(\d+)(?=[=为是])/g)) {
    if (fields.some(k=>k.replace(/\d+$/,"")===base) && !fields.includes(base+index)) return true;
  }
  if (slots.filter) {
    for (const [,n] of q.matchAll(/第(\d+|[一二两三四五六七八九十])片/g)) if (count(n)>slots.filter) return true;
    if (slots.filter===1 && /自然光|非偏振光|非偏光|串联|级联|叠放|叠加|正交偏振片|交叉偏振片|起偏器.*检偏器|检偏器.*起偏器|(?:加|插入|放入|转动|旋转)(?:另|中间|第二)一?片|(?:另|再)(?:穿过|经过|放入|插入|加|放)?[一1]片/.test(q)) return true;
  }
  if (slots.boundary && /多层|平行玻璃板|[多二两三2-9]次折射|折射[两三2-9]次|再次折射|再(?:次)?射(?:入|出)|(?:进入|射入).{1,14}(?:离开|穿出|射出)/.test(q)) return true;
  if (slots.chamber && /循环过程|热力学循环|串联|级联|(?:压缩|膨胀|吸热|放热).{0,18}(?:再|接着|随后|然后|之后).{0,12}(?:压缩|膨胀|吸热|放热)/.test(q)) return true;
  return false;
}

// Separate the instrument's topic from its ability to express this request.
export function instrumentRoute(text, previous) {
  const type = instrumentTopic(text,previous);
  if (!type) return;
  return exceedsInstrument(type,text) ? { assembly:true } : { type };
}
export function instrumentIntent(text,previous) {
  return instrumentRoute(text,previous)?.type;
}
function instrumentTopic(text,previous) {
  if (!independentExplanation(text)||shortAnswerRequested(text)||presentationMode(text)==="text" ||
    /编程|写代码|写.{0,4}(?:诗|文案|论文)|修辞|小说|教案|设计题目|只要(?:结论|结果)|只画.{0,5}(?:曲线|图表)|只列|数据拟合|误差分析/.test(text))return;
  const q=text.replace(/\s/g,"");
  if(/电子束|电子.{0,6}(?:双缝|波粒)|中子|德布罗意|物质波|康普顿|量子擦除|晶体衍射|光栅|多光子|光电二极管|光伏|粒子物理|X射线|光电传感器|激光器原理/.test(q))return;
  const dual=/波粒[二两2]象性|波动性.{0,10}粒子性|粒子性.{0,10}波动性|光.{0,8}(?:像|是|作)波.{0,10}粒子|光.{0,8}粒子.{0,8}(?:像|是)波|光的(?:性质|特性|本性|属性).{0,14}(?:实验|场景|演示)|wave[-–]?particleduality/i.test(q);
  const tube=/光电效应|光电子|光电管|遏止电压|截止频率|逸出功|光的粒子性|光.{0,16}(?:照|打|射).{0,24}电子|光.{0,5}(?:强|亮).{0,12}电子.{0,8}(?:快|速|跑|飞)|photoelectriceffect/i.test(q);
  const slit=/双[狭]?缝|单[个颗]?光子.{0,8}(?:干涉|落点|条纹|经过|哪条|积累|累积)|杨氏.{0,5}干涉|doubleslit/i.test(q) ||
    (coverSlit.test(q)||pathLabel.test(q)) && (previous?.type==="double_slit"||/光子|干涉|衍射|条纹|光屏/.test(q));
  if ((dual||slit||tube)&&/偏振|折射|色散|透镜/.test(q)||/偏振/.test(q)&&/折射/.test(q))return;
  if (dual || tube&&slit) return "duality";
  if (tube)return "photoelectric";
  if (slit)return "double_slit";
  if(/光弹性|应力双折射|(?:偏振|太阳镜|偏光镜|偏光片).{0,25}(?:塑料|薄膜|透明|彩色|应力|玻璃纸)|(?:透明|塑料|薄膜|胶带|玻璃纸).{0,26}(?:太阳镜|偏振|偏光镜|偏光片)/.test(q))return "stress_optics";
  if (/凸透镜|凹透镜|棱镜|主虹|副虹|双虹|望远镜|显微镜|彩虹|偏振相机|平面镜/.test(q))return;
  if (/全反射|光.{0,6}折射|折射角|折射线|斯涅尔|折射率|折射定律|^折射[？?]?$/.test(q) ||
    /折射/.test(q) && exceedsInstrument("refraction",q))return "refraction";
  if (/偏振|马吕斯|检偏器/.test(q))return "polarization";
  // A pressure-equilibrium keyword alone is not evidence for a sealed
  // gaseous working medium. Keep incompressible systems in open construction.
  const compressible = !/液压|不可压缩|忽略.{0,12}压缩|液体|油管|油缸|水缸|水管/.test(q);
  if (compressible && /注射器|针筒/.test(q) && /活塞|回弹|顶回|弹回/.test(q) && /空气|气体|封闭|堵住|封住/.test(q) &&
      !/漏气|抽水|液体|针头|通气|放气|开口|开放|未堵|没堵|不堵|不封|等温|缓慢|打针|药物|抽气泵|液压/.test(q))return "piston";
  if (compressible && /活塞.{0,10}(?:回复力|简谐)|绝热活塞|活塞.{0,8}平衡/.test(q))return "piston";
  if (/打气筒|压缩气体|压缩空气/.test(q) && /快|急|迅速/.test(q) && /慢|缓慢|缓缓/.test(q) && /热|温度|升温|发烫/.test(q))return "gas";
  if (/绝热.{0,14}(?:压缩|膨胀|气体|等温)|等温.{0,12}绝热|气体.{0,12}绝热/.test(q))return "gas";
  if (/简谐横波|一列横波|横波.{0,12}(?:质点|传播)|简谐行波|行波.{0,10}传播|绳.{0,24}(?:波峰|横波|波形)|波峰.{0,17}绳/.test(q)&&!/叠加|驻波|干涉|反射|波包|脉冲|边界/.test(q))return "wave";
  if (isLight(previous?.type) && /上面|这个|前面|刚才|再|也|继续|换|调|变|搭建/.test(q) && /光子|缝距|波长|条纹|光源|光频率|光强|路径标记|电子逸出/.test(q))
    return previous.type;
}

function opticalInputs(text,kind,previous) {
  const q=text.normalize("NFKC").replace(/[\s$]/g,"").replace(/\\times/g,"×");
  const entered={};
  let rest=q.replace(/W_?0/g,"W").replace(/ν_?0/g,"");
  function read(key,pattern,scale=1){
    const m=rest.match(pattern);
    if(!m)return;
    entered[key]=Number(m[1])*scale;
    rest=rest.replace(m[0]," ");
  }
  if(kind==="double_slit"){
    const prediction=rest.match(/(?:条纹|亮纹|暗纹)(?:间隔|间距|距离)(?:是|为|=)(\d+(?:\.\d+)?)(?:mm|毫米)(?=吗|么|对吗|\?)/i);
    if(prediction)rest=rest.replace(prediction[0],"求条纹间距");
  }
  read("wavelength",/(\d+(?:\.\d+)?)(?:nm|纳米)/i);
  const other=kind==="double_slit"&&rest.match(/(\d+(?:\.\d+)?)(?:nm|纳米)/i);
  if(other&&entered.wavelength!==undefined)rest=rest.replace(other[0]," ");
  read("slitWidth",/(?:缝宽度?|缝的宽度|a)(?:=|是|为)?(\d+(?:\.\d+)?)(?:mm|毫米)/i);
  if(entered.slitWidth===undefined)read("slitWidth",/(?:缝宽度?|缝的宽度|a)(?:=|是|为)?(\d+(?:\.\d+)?)(?:μm|um|微米)/i,.001);
  read("separation",/(?:缝距|缝间距|双缝间隔|双缝隔|两缝隔|缝的间距|两缝相距|双缝距离|双缝相距|d)(?:=|是|为)?(\d+(?:\.\d+)?)(?:mm|毫米)/i);
  read("distance",/(?:屏距|屏幕?在|到屏(?:的距离)?|距屏|屏幕?距(?:离)?双缝|缝屏(?:距离)?|相距|L)(?:=|是|为)?(\d+(?:\.\d+)?)(?:m(?!m)|米)/i);
  read("frequency",/(\d+(?:\.\d+)?)(?:×|\*|x|·)10\^?\{?14\}?(?:Hz|赫兹)/i);
  if(entered.frequency===undefined)read("frequency",/(\d+(?:\.\d+)?)THz/i,.01);
  read("work",/(?:逸出功|脱出功|功函数|W)(?:为|=|是)?(\d+(?:\.\d+)?)(?:eV|电子伏)/i);
  let photonEnergy=false;
  if(kind==="photoelectric"){
    if(entered.frequency===undefined){
      const perEV=1/(6.62607015e-34/1.602176634e-19*1e14);
      read("frequency",/(?:光子(?:的)?能量|光子能|单光子模型(?:中|里)(?:的)?能量|单光子|每个光子|入射光子)(?:为|=|是|只有|仅有|携带)?(\d+(?:\.\d+)?)(?:eV|电子伏)/i,perEV);
      if(entered.frequency===undefined)read("frequency",/(\d+(?:\.\d+)?)(?:eV|电子伏)(?:的)?(?:光子|单色光)/i,perEV);
      photonEnergy=entered.frequency!==undefined;
      if(photonEnergy&&(!entered.frequency||entered.frequency<1e-4))return;
    }
    rest=rest.replace(/(光强(?:度)?|光子通量|光照强度)翻(?:一|1)?倍(?!数)/,"$1变为两倍");
    const match=rest.match(/(?:光强(?:度)?|光子通量|光照强度)(?:提高到?|增大到?|增加到?|变为|变成|增至|调至|调到|改成|是)(?:原来(?:的)?)?(\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)倍/);
    if(match){
      const digits={二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,一百:100};
      const n=digits[match[1]]??Number(match[1]);
      if(!(n>1&&n<=100))return;
      entered.fluxFactor=n;
      rest=rest.replace(match[0]," ");
    }
    if(/(?:光强|光照强度|通量).{0,12}倍/.test(rest))return;
    // This instrument indicates collection, not calibrated current. Only
    // accept qualitative meter questions with a known energy balance.
    if(/电流表/.test(rest)&&entered.frequency!=null&&entered.work!=null&&
       !/多大|多少|读数为|求.*电流|测量范围|量程|灵敏度|内阻|安培|增至|几倍|接法|接线/.test(rest)){
      rest=rest.replace(/电流表(?:指针|示数)?(?=.{0,6}(?:变化|变大|变小|偏转|转动|为零|归零|有无|有没有|是否有|会动))/,"");
    }
  }
  read("reverse",/(?:反向电压|反压|反向偏压|反向电势差)(?:大小)?(?:为|=|是)?(\d+(?:\.\d+)?)(?:V|伏)/i);
  if(kind==="photoelectric"&&entered.wavelength!==undefined){
    if(entered.frequency!==undefined || /折射率|介质中/.test(q))return;
    entered.frequency=2997.92458/entered.wavelength;
    delete entered.wavelength;
  }
  const halfGap=kind==="double_slit"&&/缝(?:间)?距减半/.test(rest);
  if(halfGap)rest=rest.replace(/缝(?:间)?距减半/,"");
  // Unparsed values, unknowns and symbolic constraints stay with the model.
  if (/\d|[+\-−=<>]|求证|从图|严谨证明|严格推导|相位差|光程差为|材料未知|题给|第二步只|分别求|不确定度|最大速度|电子速度|频率之比|证明|动量|求出射角|电流大小|最大波长|增至|改成|增大到|下降到|翻倍|几倍|减半|各是|各为|有没有错误|选项|电流表|求普朗克|题设|根据图/.test(rest))return;
  const allowed=kind==="duality"?Object.keys(opticalFields):kind==="photoelectric"?["work","frequency","reverse","fluxFactor"]:["separation","wavelength","distance","slitWidth"];
  if(Object.keys(entered).some(k=>!allowed.includes(k)||entered[k]<opticalFields[k].min||entered[k]>opticalFields[k].max))return;
  const reuse=isLight(previous?.type) && /原来|上[面个]|刚才|保持|换|再|接着|继续|同样|调|这个|那种/.test(q);
  const base=lightDefaults(reuse?previous:{type:kind});
  const required=kind==="photoelectric"?["work","frequency"]:["separation","wavelength","distance"];
  const incomplete=required.some(k=>entered[k]===undefined && !(reuse&&previous.parameters?.[k]!==undefined));
  if(incomplete && (photonEnergy||entered.fluxFactor||/几毫米|几厘米/.test(q)))return;
  if(incomplete && /求|多少|能否|可否|能不能|计算|测得|为多大|是多少|算出|能打出/.test(q)&&
      (Object.keys(entered).length||!/实验|演示|给我看|搭建/.test(q)))return;
  if(kind==="photoelectric" && ((/红光|绿光|紫光|蓝光|紫外线|激光笔|波长为/.test(q)&&!entered.frequency) ||
    /钠|锌|铯|铝|铜|白金|铁板|铂|银板/.test(q)&&!entered.work))return;
  if(/增大|改变|减小|降低|提高/.test(rest)&&Object.keys(entered).length&&/到|至/.test(rest))return;
  const p={...base,...entered};
  if(kind==="photoelectric" && !reuse && entered.frequency===undefined &&
    /打不出|照不出|没有电子|不逸出|看不到.{0,4}电子|电子.{0,6}(?:出不来|不出来)|低于.{0,5}(?:阈值|截止)/.test(q))
    p.frequency=+(.8*readLight(p).threshold/1e14).toPrecision(5);
  const shutter=kind!=="photoelectric"&&coverSlit.test(q);
  const mark=kind!=="photoelectric"&&pathLabel.test(q);
  if((shutter||mark)&&/近场|菲涅耳|不等宽|不等强|部分遮|遮住一半|只遮一半|两条缝都遮|两缝都遮|水波|声波/.test(q))return;
  const compare=shutter&&/(?:先|逐个|一个一个|一个个|双缝全开|光子累积).{0,42}(?:再|然后|接着|之后)|对比|比较/.test(q);
  const particle=/单光子|一个一个|单个光子|逐个|一个个|一颗颗|一次一个/.test(q);
  const panel=kind==="photoelectric"?2:mark||particle||compare?1:0;
  const duality=Number(kind==="duality"&&(!shutter||/光电|逸出|遏止/.test(q)));
  const params=Object.fromEntries(allowed.filter(k=>["work","frequency","wavelength","separation","distance","reverse"].includes(k)).map(k=>[k,p[k]]));
  if(entered.fluxFactor)Object.assign(params,{fluxFactor:entered.fluxFactor,brightness:100/entered.fluxFactor});
  if(shutter||mark||entered.slitWidth!=null||reuse&&base.slitWidth&&kind!=="photoelectric"){
    if(entered.slitWidth===0||entered.slitWidth!=null&&entered.slitWidth<.001)return;
    if(entered.slitWidth>=p.separation && !entered.separation && !reuse && /单缝衍射/.test(q))
      params.separation=Math.min(10,entered.slitWidth*4);
    params.slitWidth=p.slitWidth||params.separation/4;
    if(params.slitWidth>=params.separation)return;
    const side=/(?:遮|挡|堵|关|盖).{0,3}下.{0,4}缝|只(?:开|留|剩).{0,2}上/.test(q)?2:1;
    params.blocked=shutter&&!compare?side:!mark&&!shutter&&reuse&&!/重新打开|双缝全开|都打开/.test(q)?base.blocked:0;
    params.marked=Number(mark&&!shutter);
    if(compare&&side===2)params.nextSlit=2;
  }
  const parameters={...params,panel,duality};
  const compareFringes=slitSweep({type:kind,parameters,source:{originalText:text}});
  if(other&&!compareFringes?.some(s=>s.key==="colour"))return;
  if(halfGap&&!compareFringes?.some(s=>s.key==="gap"&&s.separation===parameters.separation/2))return;
  if(compareFringes)parameters.wavelength=compareFringes[0].wavelength;
  return {parameters,compareFringes,example:incomplete || !!duality || !!params.slitWidth&&!entered.slitWidth&&!reuse};
}

// Read the ordered media on either side of one flat interface. Air and
// vacuum may supply n≈1, other media require a supplied refractive index.
function boundaryInputs(text){
  let q=text.normalize("NFKC").toLowerCase().replace(/\s/g,"").replace(/根号/g,"√");
  if(/双折射|光纤|棱镜|曲面|多层|平行板|求折射率|界面成|与界面|反向|改变|图中|射出后|再射|波长|颜色|频率|光速|偏振|[+\-−/]/.test(q))return;
  const incident=q.match(/(?:入射角?|[和与]法线(?:的夹角|成)?)(?:为|是|=|:)?(\d+(?:\.\d+)?)(?:°|度)/);
  if(!incident)return;
  q=q.replace(incident[0],"");
  const sides=q.split(/射向|射入|射到|射进|进入|传入|到/);
  if(sides.length!==2)return;
  const indices=sides.map((s,i)=>{
    const n=s.match(/(?:折射率|n_?[12]?)(?:为|是|=|:)?(√?)(\d+(?:\.\d+)?)/);
    const rest=n?s.replace(n[0],""):s;
    if(/[\d=√°]|[一二三四五六七八九十]+度/.test(rest))return;
    const air=/空气|真空/.test(s);
    if(!n)return air?1:undefined;
    if(/^n_?[12]/.test(n[0])&&!n[0].startsWith("n"+(i+1)+"=")&&!n[0].startsWith("n_"+(i+1)+"="))return;
    const x=n[1]?Math.sqrt(+n[2]):+n[2];
    return air&&Math.abs(x-1)>.01?undefined:x;
  });
  const p={n1:indices[0],n2:indices[1],angle:+incident[1]};
  if(Object.entries(models.refraction.fields).every(([k,f])=>p[k]>=f.min&&p[k]<=f.max))return p;
}

export function instrumentPlan(q,prior) {
  const kind=instrumentIntent(q,prior);
  if(!kind||q.length>240 || /我自己做|别演示|不必演示|别搭建|不要搭建|只看(?:公式|答案|结果|数据)|对不对|判断正误|用英文|分别画|解释图片|测试题|真题|选择题|不使用示例|禁止.{0,5}示例|只给.{0,4}公式|只用表格|(?:不要|不讲|不想看).{0,6}(?:光电|双缝|干涉|波粒)/.test(q))return;
  let parameters,example=true,compareFringes;
  const type=kind==="duality"?"double_slit":kind;
  if(isLight(type)){
    const inputs=opticalInputs(q,kind,prior);
    if(!inputs)return;
    ({parameters,example,compareFringes}=inputs);
  }else if(type==="refraction"&&/[\d√]/.test(q)){
    parameters=boundaryInputs(q);
    if(!parameters)return;
    example=false;
  }else if(type==="stress_optics"){
    if(/\d|计算|求|方程|题设|圆偏振|实测|定量/.test(q))return;
    parameters={axis:45,analyzer:/偏振片平行|平行放置/.test(q)?0:90,retardation:500};
  }else{
    if(/\d|=|求|几倍|多少|向左|负方向|反向传播|给定|这道|这题|原题|图中|推导|证明|水中|水面|水到|水里|入水|水射|垂直入射|非偏振|自然光|两片|三片|多个|串联|双折射|散射|复色|光纤|波速为|气缸内有|摩擦|弹簧|定容/.test(q))return;
    parameters={
      refraction:{n1:1.5,n2:1,angle:/全反射/.test(q)?50:35},
      polarization:{angle:45,intensity:10},
      wave:{amplitude:.25,wavelength:2,frequency:1,x:.25},
      gas:{pressure:100000,volume:.004,ratio:/膨胀/.test(q) ? 1.5 : .5,gamma:1.4},
      piston:{pressure:100000,volume:2,area:50,gamma:1.4,displacement:/压缩|推入|往里推|推拉|回弹|顶回/.test(q)?-2:2}
    }[type];
    if(!parameters)return;
  }
  const source={...(example&&{scaleNote:"未指定的量采用可调演示值。"}),...(compareFringes&&{originalText:q})};
  return {args:{type,parameters,output:"canvas",...(Object.keys(source).length&&{source})},instrument:true,linkedPlot:true};
}

const f=n=>String(+n.toPrecision(5));

function compareSpacing(q,sweep){
  const stages=sweep.map(entry=>{
    const spacing=readLight({...q,...entry}).spacing;
    return {...entry,spacing};
  });
  const [first]=stages;
  const parts={
    slits:"双缝到屏的距离为 "+f(q.distance)+" m，两缝相距 "+f(first.separation)+" mm。"+
      "中央亮纹处光程差为零，旁边第一条亮纹处恰好相差一个波长。近轴下 $\\Delta y=\\lambda L/d$。"+
      "用 "+first.wavelength+" nm "+first.label+"照射，拖动白色探针，从中央移到相邻亮纹，读出的距离约为 "+f(first.spacing)+" mm。",
  };
  for(let i=1;i<stages.length;i++){
    const now=stages[i],prev=stages[i-1];
    const [long,short]=now.wavelength>prev.wavelength?[now,prev]:[prev,now];
    const name=s=>s.label==="单色光"?s.wavelength+" nm 单色光":s.label;
    if(now.key==="colour"){
      parts.colour="保持缝距和屏距不变，换用 "+now.wavelength+" nm "+now.label+"，条纹间距约为 "+f(now.spacing)+" mm。"+
        name(long)+"的波长更长，要走到离中央更远的位置，光程差才够一个波长。因此"+name(long)+"的条纹间距比"+name(short)+"更大。";
    }else{
      const wider=now.separation>prev.separation;
      parts.gap="保持 "+now.wavelength+" nm 的波长和屏距不变，把缝距从 "+f(prev.separation)+" mm "+(wider?"增大":"减小")+"到 "+
        f(now.separation)+" mm，条纹间距从 "+f(prev.spacing)+" mm "+(wider?"减小":"增大")+"到 "+f(now.spacing)+" mm。"+
        "缝距越大，沿屏幕移动相同距离时光程差变化越快，明暗条纹就越密。";
    }
  }
  return parts;
}

// The generic planner may select a real instrument by capability. It cannot
// send executable content or replace problem data with guessed parameters.
export const apparatusGuide="如果可直接在真实装置上观察问题中的变化，优先选 {layout:'instrument',type,parameters}，用双引号写纯 JSON。每个量都需有值。仅适用于没有给定数值的原理演示，取合理示例。可选 "+
  Object.keys(instruments).map(k=>k+" "+models[k].title+"("+Object.entries(models[k].fields).filter(([,v])=>!v.optional)
    .map(([name,v])=>name+(v.unit?" "+v.unit:"")).join(", ")+")").join("、")+"。参数放在 parameters 对象内。题意不符合时不套用。";
export function suggestedInstrument(spec,q){
  if(spec?.layout!=="instrument" || !Object.hasOwn(instruments,spec.type) || !spec.parameters ||
    typeof spec.parameters!=="object" || Array.isArray(spec.parameters) || /\d|[=＝]|算出|求解|求证|证明|题图|公式推导|波粒|多光子|电子双缝|物质波|量子擦除|题设|哪一项/.test(q) ||
    presentationMode(q)==="text" || !independentExplanation(q))return;
  const {type,parameters}=spec;
  if (exceedsInstrument(type,q)) return;
  const model=models[type],fields=Object.entries(model.fields).filter(([,f])=>!f.optional);
  if(Object.keys(parameters).length!==fields.length || fields.some(([k,{min,max}])=>
    !Number.isFinite(parameters[k]) || parameters[k]<min || parameters[k]>max))return;
  if(type==="gas"&&parameters.ratio===1 || type==="wave"&&parameters.amplitude===0 ||
    type==="polarization"&&/塑料|应力|波片|色散|颜色|双折射/.test(q) ||
    type==="piston"&&parameters.displacement===0 || type==="photoelectric"&&!parameters.frequency)return;
  try{model.solve(parameters);}catch{return;}
  return {args:{type,parameters,output:"canvas",source:{scaleNote:"模型选取的实验演示值。"}},instrument:true,linkedPlot:true};
}

export function instrumentBody(scene) {
  const p=scene.parameters,steps=instrumentSteps(scene);
  if(!steps)return;
  const {type}=scene;
  const q=isLight(type)?lightDefaults(scene):null;
  const r=q&&readLight(q);
  const solve=models[type].solve(p);
  const end=solve.at(solve.end);
  let parts={};
  if(q){
    const limit=f(r.threshold/1e14);
    const energy=r.energy===null?"光子能量低于逸出功，金属没有光电子逸出。即使把光照调亮，电流表仍为零，此时谈不上遏止电压。":
      "逸出后，电子的最大初动能为 $K_{\\max}=h\\nu-W_0\\approx "+f(r.energy)+"\\,\\mathrm{eV}$。"+(r.energy===0?"恰在阈值上，电子没有剩余动能。":"");
    parts={
      slits:"在左侧放置波长 "+f(q.wavelength)+" nm 的单色光源。光通过相距 "+f(q.separation)+" mm 的两条狭缝，到达 "+f(q.distance)+" m 外的屏。两束相干光在同一点相遇，光程差为整数个波长时相长，相差半个奇数波长时相消。近轴下 $\\delta\\approx dy/L$，所以相邻亮纹相距 $\\Delta y=\\lambda L/d\\approx "+f(r.spacing)+"\\,\\mathrm{mm}$。拖动缝距，看看条纹会向哪边移动。",
      hits:"把光源调到每次只发出一个光子的情形。先清屏，点「发射 1 个」，每次只会在探测屏上增加一个点。再累积一千个，亮纹位置的点明显更密。单次探测是局域事件，许多次的落点分布却表现出干涉。这里按理论分布抽样，无法从一个亮点倒推出它经过了哪条缝。",
      marker:"两条路径不可区分时，先把概率幅相加，再取模平方，即 $P\\propto |\\psi_1+\\psi_2|^2$。点「标记路径」让两条路径留下完全可区分的物理标记。重新累积时，中间给出同样数量的无标记对照，右屏只剩两份概率之和，干涉项消失。关键在于路径信息能否区分，与有没有人去看记录无关。",
      eject:"用频率 $"+f(q.frequency)+"\\times10^{14}\\,\\mathrm{Hz}$ 的光照射金属阴极"+(q.frequency>0?"，对应的真空波长约为 "+f(2997.92458/q.frequency)+" nm":"")+"。一个光子能提供 $h\\nu\\approx "+f(r.photon)+"\\,\\mathrm{eV}$，金属逸出功为 "+f(q.work)+" eV。"+energy+"截止频率为 $\\nu_0=W_0/h\\approx "+limit+"\\times10^{14}\\,\\mathrm{Hz}$。",
      flux:(p.fluxFactor?"按光强变为原来的 "+p.fluxFactor+" 倍演示。频率不变，相对光子通量从 "+f(p.brightness)+"% 增至 100%。在单光子光电效应模型中，":"保持频率不变，把光子通量提高。")+"单位时间打到金属上的光子更多，但每个光子的能量没变。"+(r.energy===null?"当前频率低于阈值，增加通量也打不出电子。把反向电压调至零，再把光频率升到 "+f(r.threshold/1e14*1.2)+" ×10¹⁴ Hz，比较两种通量下飞出的电子数。":"先把反向电压调至零，比较不同通量下电子的数量和最大初动能。再把光频率降到 "+f(r.threshold/1e14*.8)+" ×10¹⁴ Hz，观察增加通量能否使电子逸出。"),
      stop:(r.energy===null?"先把光频率调到截止频率以上，再逐渐加大反向电压。":"给收集极加负电压，电子在飞行中克服电场力做功。最快电子的动能恰好耗尽时，$eU_c=K_{\\max}$，这里 $U_c\\approx "+f(r.stopping)+"\\,\\mathrm V$。"+
        (q.reverse?("当前反向电压大小为 "+f(q.reverse)+" V，"+(r.arrival?"最快的电子仍能到达。":"收集极已收不到电子。")):""))+
        "区分两种零电流情形。频率太低时电子没有飞出，反向电压足够大时，电子飞出后又被挡回。"+(p.duality?"双缝揭示概率幅如何干涉，光电效应揭示能量如何一份份转移。":"")
    };
    if(r.firstZero){
      const side=q.blocked===2||p.nextSlit===2?"下":"上";
      const spot=q.panel===1?"点「累积 1,000 个」，看屏上落点怎样聚成一条宽亮带。":"上下拖动探针，观察中央亮带和两侧较弱的次极大。";
      parts.hits="双缝全开时，单个光子只留下一个点。点「发射 1 个」，再点「累积 1,000 个」。两缝中心相距 $d="+f(q.separation)+"\\,\\mathrm{mm}$，亮点逐渐排成细条纹，干涉间距约为 $\\lambda L/d="+f(r.spacing)+"\\,\\mathrm{mm}$。每次探测是局域事件，分布却由两条路径的概率幅叠加决定。";
      parts.single="遮住"+side+"缝后，**双缝干涉的细条纹消失，单缝衍射仍在**。"+spot+"波长 "+f(q.wavelength)+" nm，屏距 "+f(q.distance)+" m，单缝宽 $a="+f(q.slitWidth)+"\\,\\mathrm{mm}$。远场近轴下，中央到第一暗纹的距离为 $\\lambda L/a\\approx "+f(r.firstZero)+"\\,\\mathrm{mm}$。把缝调窄，中央亮带会变宽。";
      parts.marker="再让两缝都通光，只给路径加上完全可区分的标记。两种情况下都没有细条纹，但中央光强不同。以等强双缝未标记时的中央为 1，若一缝的振幅是 $A$，双开为 $|2A|^2$，遮一缝为 $|A|^2$，标记后为 $2|A|^2$，相对值依次是 **1、1/4、1/2**。光点按探测数抽样，比较亮度请把探针归中，读相对光强。";
    }
  }else if(type==="refraction"){
    parts={incidence:"入射侧折射率取 "+f(p.n1)+"，透射侧折射率取 "+f(p.n2)+"。所有角都从界面的法线量起。拖动光源，反射光线与入射光线始终分居法线两侧，反射角等于入射角。",
      snell:"界面两侧的波前必须沿界面保持相位连续，因而 $n_1\\sin i=n_2\\sin r$。入射角为 "+p.angle+"° 时，"+(end.refraction===null?"发生全反射，没有传播进入另一侧的折射光。":"折射角约为 "+f(end.refraction)+"°。"+(end.refraction===90?"折射光沿界面传播。":!p.angle||p.n1===p.n2?"传播方向不变。":p.n1<p.n2?"折射光靠近法线。":"折射光远离法线。")),
      critical:"当 $n_1>n_2$，把折射角推到 90° 就达到临界状态，$i_c=\\arcsin(n_2/n_1)$。"+(end.critical?"这里临界角约为 "+f(end.critical)+"°。再增大入射角，透射侧不再有传播光线。":"交换两种介质再试。")};
  }else if(type==="polarization"){
    parts={axis:"让线偏振光通过检偏器，圆盘上的轴表示允许通过的电场方向。转动检偏器，观察出射光的亮度。",
      projection:"夹角为 $\\theta$ 时，透射电场是入射电场沿轴的分量 $E_0\\cos\\theta$。转到 90°，投影刚好为零。继续转到 180°，投影反向但大小恢复。",
      intensity:"光强正比于电场振幅的平方，因此 $I=I_0\\cos^2\\theta$。入射光强为 "+p.intensity+" W/m²，夹角为 "+p.angle+"° 时，透射光强为 "+f(end.transmitted)+" W/m²。"};
  }else if(type==="stress_optics"){
    parts={polarizers:"点「零光程差」，先看不产生相位延迟的均匀片。第一片偏振片只让沿其透振轴的电场分量通过。把第二片转到与第一片正交，理想情况下视野变暗。这里的太阳镜假设带有线偏振滤光片。",
      plate:"点「恢复题设」，观察受力条纹。透明塑料在拉伸、弯曲或带有残余应力时，可能沿两个主轴有不同的折射率。入射光在两轴上的分量通过薄片后出现光程差 $\\Delta$。同一块薄片对不同波长造成的相位差 $2\\pi\\Delta/\\lambda$ 不同。检偏器把两个分量投影到同一方向，就能看到它们的干涉。",
      colors:(p.analyzer===0||p.analyzer===180?"两片平行时，透射比为 $1-\\sin^2(2\\theta)\\sin^2(\\pi\\Delta/\\lambda)$。":"两片正交时，透射比为 $\\sin^2(2\\theta)\\sin^2(\\pi\\Delta/\\lambda)$。")+"其中 $\\theta$ 是薄片主轴相对起偏器的角度。按初始 "+p.analyzer+"° 检偏方向，650、530、460 nm 三种光的透射比分别约为 "+[end.red,end.green,end.blue].map(v=>f(v*100)+"%").join("、")+"。不同位置的应力和厚度会改变光程差，形成色带。正交时均匀薄片只转主轴，三种光的透射比会一起按同一倍数变化。这里用三种波长示意显色，不预测照片的实际颜色。"};
  }else if(type==="wave"){
    parts={source:"在绳上固定一个标记。波沿正方向传播，标记只在原位置上下振动。波长为 "+p.wavelength+" m，频率为 "+p.frequency+" Hz，波形传播速度 $v=\\lambda f="+f(end.waveSpeed)+"\\,\\mathrm{m/s}$。",
      quarter:"波形向右移动四分之一波长。波峰依次经过不同的质点，原来的质点没有跟着向右跑。换一个观察点，比较质点位移随时间的变化。",
      period:"经过 $T=1/f="+f(1/p.frequency)+"\\,\\mathrm{s}$，标记回到原来的位置和运动状态。波峰已经向右走过一个波长，质点的水平位移仍为零。"};
  }else if(type==="gas"){
    parts={initial:"两只气缸从相同的压强 "+f(p.pressure/1000)+" kPa、体积 "+f(p.volume*1000)+" L 出发。上方与恒温热源接触，下方绝热。",
      process:"快速压缩时，热量较难及时传出，气体更接近绝热升温。缓慢压缩且气缸散热良好时，过程更接近等温。图中把两种理想极限并排比较。改变同样的体积，等温过程通过交换热量保持温度不变。绝热过程没有热量交换，"+(p.ratio<1?"外界压缩气体做功，气体升温，同体积下压强更高。":"气体膨胀对外做功，气体降温，同体积下压强更低。"),
      final:"理想气体准静态等温时 $pV$ 不变，可逆绝热时 $pV^\\gamma$ 不变。末体积 "+f(end.volume*1000)+" L 时，等温压强为 "+f(end.isothermal/1000)+" kPa，绝热压强约为 "+f(end.adiabatic/1000)+" kPa。"};
  }else if(type==="piston"){
    parts={equilibrium:"先封住筒口，让筒内气体的质量保持不变。如果筒口敞开，气体能自由进出，压差就难以维持。活塞平衡时，气体压力与外部载荷平衡。以向外为正，忽略摩擦，合力为 $F=(p-p_0)S$。",
      offset:"向外拉，体积增加而压强下降，外部载荷把活塞推回。向内推，压强增大，气体把活塞向外顶。两种情况下合力都指向平衡位置。",
      compare:"准静态绝热模型中 $p=p_0(1+Sx/V_0)^{-\\gamma}$，小位移时 $F\\approx-\\gamma p_0 S^2 x/V_0$。位移 "+p.displacement+" cm 时，净力约 "+f(end.force)+" N，线性近似值 "+f(end.linear)+" N。拖得越远，近似误差越明显。"};
  }
  const sweep=slitSweep(scene);
  if(sweep)parts=compareSpacing(q,sweep);
  return steps.map(([key],i)=>(!i&&scene.source?.scaleNote?"以下用可调的示例条件演示。":"")+parts[key]).join("\n\n");
}

// A tool that cannot even represent a dimension explicitly supplied in the
// question is not a complete model. Check the published schema, not the topic
// name. This is a routing hint for fresh, quantitative construction requests,
// never permission to override a user's pinned tool, source or old experiment.
const physicalFamilies = [
  /^(?:[cnμµumk]?m|[毫厘千微纳]?米)$/,
  /^(?:[kμmun]?s|秒|毫秒|min|分钟|h|小时)$/,
  /^(?:[cmk]?m\/s|km\/h|米\/秒|千米\/小时)$/,
  /^(?:[μmk]?N|牛顿)$/,
  /^(?:kg|[μm]?g|千克|克)$/,
  /^(?:[kM]?Pa|帕|千帕)$/,
  /^(?:[mk]?J|焦耳)$/,
];
export function lacksPhysicalDimension(type, question) {
  if (!Object.hasOwn(models,type) || typeof question !== "string" || question.length>2200) return false;
  const {fields,metrics}=models[type];
  const declared=Object.values({...fields,...metrics}).map(v=>String(v.unit??"").normalize("NFKC").replace(/\s/g,""));
  const quantities=question.normalize("NFKC").matchAll(/(?:^|[^\d.eE×^])\d+(?:\.\d+)?\s*([a-zA-Zμµ]+(?:\s*\/\s*[a-zA-Z]+)?|[毫厘千微纳]?米\/秒|千米\/小时|[毫厘千微纳]?米|毫秒|分钟|小时|秒|牛顿|千克|克|千帕|帕|焦耳)(?![a-zA-Z0-9²³^·]|\s*\/)/gu);
  for(const [,raw] of quantities){
    const u=raw.replace(/\s/g,"");
    const dimension=physicalFamilies.find(re=>re.test(u));
    if(dimension&&!declared.some(v=>dimension.test(v)))return true;
  }
  return false;
}
