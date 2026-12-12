import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { pivotLimits,pivotModel } from "../labs/pivot.mjs";

const fmt=n=>String(Number(n.toPrecision(5)));
const metric=(label,unit)=>({label,unit});
const units={m:1,米:1,cm:.01,厘米:.01,dm:.1,分米:.1,mm:.001,毫米:.001};
const positive=n=>Number.isFinite(n)&&n>0;

function parameters(question,previous){
  if(typeof question!=="string"||question.length>230||!independentExplanation(question)||
    presentationMode(question)==="text"||shortAnswerRequested(question))return null;
  let q=question.normalize("NFKC").toLowerCase().replace(/[\s$]/g,"")
    .replace(/\\(?:text|mathrm)\{([^{}]+)\}/g,"$1")
    .replace(/(?:不计|忽略|没有|无)(?:空气阻力|阻力|阻尼|摩擦(?:力)?|绳重|空气阻力和摩擦)+/g,"")
    .replace(/初速(?:度)?(?:等于|为|是|=)?(?:零|0(?![.\d]))(?:m\/s)?/g,"");
  const prior=previous?.kind==="pivot"?previous:null;
  const follow=prior&&/改成|改为|变为|移到|上移|下移|提高|降低|调到|换成|再把|其他不变|加长|缩短|增大|减小|再看|会怎样/.test(q)&&
    /钉|摆长|摆角|释放角|悬点|°/.test(q);
  const peg=/钉|挡销|挡杆|固定销|光滑销|小销/.test(q);
  if(!follow&&!(peg&&/摆线|摆长|摆球|摆锤|单摆|悬点|摆动|钉摆|伽利略|绳|细线|丝线/.test(q)))return null;
  if(/右侧.{0,8}(?:释放|静止|放开)|(?:向右|到右)(?:拉|摆开)|钉子在上方|比悬点高|正上方|初始速度|砸到钉|碰钉弹回|绕钉多周/.test(q))return null;
  if(/滚动|滚轮|轮子|轮胎|旋轮线|圆周上的点|车轮|单摆.{0,4}(?:伤人|击中)|摆线钢筋|螺钉|损失|图示|两个小球|双球|左右两边|另一钉|第二颗钉|(?:上|下)方偏|非竖直|不在.{0,7}正下方/.test(q))return null;
  if(/代码|编程|比喻|翻译|故事|历史|如图|图中|未知|题设不足|信息不足|没有给|勿画|不画|只要|别画|不假设|摆线运动|滚轮|齿轮|圆柱|圆盘|摆钟|小角近似|空气阻力|摩擦|阻尼|电场|磁场|弹簧|电梯|非弹性|碰撞系数|做功损失|刚性杆|木杆|轻杆|杆长|有质量的绳|绳子有质量|断裂|断开|断绳|绳断|剪断|两球|两个球|两个摆|两只摆|两摆|另一个球|相碰|双摆|小车|两根钉|两个钉|多根钉|钉子半径|钉子移动|运动的钉|偏离竖直线|左下|右下|水平距离|水平方向相距|摆球直接|(?:球|锤)(?:恰好|直接)?(?:撞|碰|打)(?:上|到)?(?:了)?(?:小|铁|这根)?钉|初速|初动能|向下抛|随手抛|向上抛|圆周上的钉|碰墙|偏心|第二次绷紧|再次绷紧|落地/.test(q))return null;
  q=q.replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=(?:厘米|分米|毫米|米|千克|公斤|度|°))/g,n=>String(chineseNumber(n)));
  const state=follow?{...prior.defaults,progress:0}:{length:1,pegRatio:45,releaseAngle:50,gravity:9.8,mass:.2,progress:0};
  if(/[-−+][\d.]|[~～×]|√|(?:与|和|从)水平.{0,9}(?:成|角|°|度)|[左右]侧.*另一侧.{0,3}钉/.test(q))return null;
  const horizontal=/水平.{0,6}(?:释放|放开|松手|放手)|拉至水平|拉到水平|绳(?:子)?水平|摆线水平|与悬点等高|平齐/.test(q);
  let rest=q;
  let mass,gravity,angle,length,pegLength,pegRatio,remaining=false;
  const g=rest.match(/(?:重力加速度|g)(?:取值为|取|约为|为|是|=|:)?(\d*\.?\d+)(?:m\/s\^?2|米每秒平方|n\/kg)?/);
  if(g){gravity=+g[1];rest=rest.replace(g[0],"#");}
  const weight=rest.match(/(\d*\.?\d+)(kg|千克|公斤|克|g(?![a-z/]))/);
  if(weight){mass=+weight[1]*(/^(?:克|g)$/.test(weight[2])?.001:1);rest=rest.replace(weight[0],"#");}
  const alpha=rest.match(/(\d*\.?\d+)(?:度|°)/);
  if(alpha){angle=+alpha[1];rest=rest.replace(alpha[0],"#");}
  if(horizontal){
    if(angle!==undefined&&angle!==90)return null;
    angle=90;
  }
  rest=rest.replace(/(\d+)l\/(\d+)/g,"$1/$2l");
  const ratio=rest.match(/(\d*\.?\d+)(?:%|l(?![a-z]))|(?:l\/(\d+)|(\d+)\/(\d+)l)|一半|中点|二分之一|三分之一|三分之二|四分之一|四分之三/);
  if(ratio){
    const around=rest.slice(Math.max(0,ratio.index-16),ratio.index+ratio[0].length+6);
    if(!/钉|悬点|绳长|摆长|摆线|销|最低点/.test(around))return null;
    const fractions={"一半":.5,"中点":.5,"二分之一":.5,"三分之一":1/3,"三分之二":2/3,"四分之一":.25,"四分之三":.75};
    const value=ratio[1]?+ratio[1]*(ratio[0].endsWith("%")?.01:1):
      ratio[2]?1/+ratio[2]:ratio[3]?+ratio[3]/+ratio[4]:fractions[ratio[0]];
    const short=/最低点|剩余|有效摆长|缩短后|碰(?:到)?钉后(?:的)?摆长/.test(around);
    pegRatio=100*(short?1-value:value);
    rest=rest.replace(ratio[0],"#");
  }
  const sizes=[...rest.matchAll(/(\d*\.?\d+)(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/])/g)];
  let last=0;
  for(const token of sizes){
    const prefix=rest.slice(last,token.index).split(/[,。;!?、]/).at(-1);
    const after=rest.slice(token.index+token[0].length).split(/[,。;!?、]/)[0];
    const value=+token[1]*units[token[2]];
    const initialLength=/(?:原?摆长|绳长|线长|长度|l)(?:为|是|=|取)?$/.test(prefix)&&!/有效摆长|碰(?:到)?钉后|剩余/.test(prefix);
    const pegSide=!initialLength&&(/钉|销|(?:悬点|o点).{0,6}(?:下|距)|(?:距|离)(?:悬点|o点)|最低点|碰(?:后|到)|有效摆长/.test(prefix)
      ||/^(?:处)?(?:有|设置|安放|固定|放置|装)?(?:一根|一颗|一个)?(?:小|铁)?钉/.test(after));
    if(pegSide){
      if(pegLength!==undefined||pegRatio!==undefined)return null;
      remaining=/最低点|剩余|短摆长|碰(?:到)?钉后|有效摆长/.test(prefix);
      pegLength=value;
    }else if(initialLength||/摆长|绳长|线长|长(?:为|是|度)?|l=/.test(prefix)||/^长?的?(?:细?绳|摆|细线)/.test(after)){
      if(length!==undefined)return null;
      length=value;
    }else return null;
    last=token.index+token[0].length;
  }
  rest=rest.replace(/(\d*\.?\d+)(厘米|毫米|分米|米|cm|mm|dm|m)(?![a-z/])/g,"#");
  if(/[\d%°π]|一半|分之|半米|米半|倍|[半两三四五六七八九十百千](?:个|次|秒|圈)|摆角为[a-z]|(?:线长|摆长|绳长|质量|钉距)(?:为|是|=)?[a-zθ]/.test(rest))return null;
  if(length!==undefined)state.length=length;
  if(angle!==undefined)state.releaseAngle=angle;
  if(gravity!==undefined)state.gravity=gravity;
  if(mass!==undefined)state.mass=mass;
  if(pegLength!==undefined){
    if(!length&&!follow)return null;
    if(/上移|下移/.test(q)){
      if(!follow||remaining)return null;
      pegRatio=state.pegRatio+(/下移/.test(q)?1:-1)*100*pegLength/state.length;
    }else pegRatio=100*(remaining?1-pegLength/state.length:pegLength/state.length);
  }
  const critical=/恰好.{0,6}(?:一周|圆周|一圈|过顶)|临界.{0,7}钉|钉.{0,8}临界位置/.test(q);
  if(pegRatio!==undefined)state.pegRatio=Number(pegRatio.toPrecision(12));
  else if(follow){
    if(/上移|下移/.test(q))state.pegRatio+=/下移/.test(q)?10:-10;
    else if(!/°|度/.test(q)&&!sizes.length)return null;
  }else if(critical){
    if(!angle)return null;
    state.pegRatio=100*(1-.4*(1-Math.cos(angle*rad)));
  }else if(!angle&&/绕.{0,8}(?:一周|整圈)|竖直圆周/.test(q)){
    state.releaseAngle=90;state.pegRatio=65;
  }else if(!angle&&/松弛|松绳|松掉/.test(q))state.releaseAngle=80;
  const wantsNumber=/(?:求出|求解|算出|计算|是多少|多大|多少|几米|几牛|几秒|多长|求.{0,12}(?:速度|速率|张力|拉力|角度|周期|半径|用时)|求.{0,6}(?:力|能量|高度))/.test(q);
  if(wantsNumber&&!follow&&(!angle||!length||pegRatio===undefined&&!critical||
    /张力|拉力|动能|势能/.test(q)&&!mass))return null;
  for(const [key,[min,max]] of Object.entries(pivotLimits)){
    if(!positive(state[key])||state[key]<min||state[key]>max)return null;
  }
  if(critical&&Math.abs((1-Math.cos(state.releaseAngle*rad))/(1-state.pegRatio/100)-2.5)>1e-8)return null;
  return state;
}

const rad=Math.PI/180;
export function pivotLesson(question,previous){
  const s=parameters(question,previous);
  if(!s)return null;
  const z=pivotModel(s),critical=Math.abs(z.ratio-2.5)<1e-10;
  const label=z.mode==="return"?"从短弧折返":z.mode==="loop"?"检查圆顶张力":"何时松绳";
  const opening="摆线刚碰到钉子时，球还在最低点，速度方向水平，速率连续。转轴从悬点移到钉子，半径变小，向心加速度和绳的张力随即增大。"+
    (z.mode==="return"?"这组参数下，球能在另一侧摆回释放高度。":z.mode==="loop"?"这组参数下，球可以绕钉子转一整周。":"这组参数下，绳会提前松弛，球随后离开圆弧。");
  const release="图中未指定的量取示例值。摆长 $L="+fmt(z.L)+"$ m，钉子在悬点正下方 $d="+fmt(z.d)+"$ m。球从偏离竖直方向 "+fmt(s.releaseAngle)+"° 处静止释放，落差 $h=L(1-\\cos\\alpha)="+fmt(z.h)+"$ m。"+
    "按理想轻绳、光滑小钉和质点计算，忽略阻力。演示取质量 "+fmt(z.m)+" kg、重力加速度 "+fmt(z.g)+" m/s²。";
  const before="以最低点为势能零点，$mgh=\\frac12mv^2$，所以 $v=\\sqrt{2gh}$，约为 "+fmt(z.bottomSpeed)+" m/s。此刻绳还绕原悬点摆动，张力 $T_-=mg+mv^2/L$，约 "+fmt(z.before.tension)+" N。";
  const contact="碰钉后新半径 $r=L-d="+fmt(z.R)+"$ m。新旧圆弧在最低点相切，球的速度已经沿新圆弧的切线，不需要突然转向。角速度由 $v/L$ 增至 $v/r$。张力变为 $T_+=mg+mv^2/r$，约 "+fmt(z.after.tension)+" N。对比两个定格，时刻相同。";
  const feature=z.at(z.feature);
  const end=z.mode==="return"?
    "这里 $h\\le r$，球沿短弧上升，动能变回势能，速率在 "+fmt(z.h)+" m 高处降为零。短弧最大偏角约 "+fmt(z.limit/rad)+"°。理想情况下一个往返约需 "+fmt(z.end)+" s。":
    z.mode==="loop"?"圆顶处仍要满足 $T=m(v^2/r-g)\\ge 0$。由机械能守恒，绕一周要求 $h\\ge 5r/2$。这里"+
      (critical?"恰好达到临界，张力为零，仍有足够向心加速度。":"圆顶张力约 "+fmt(feature.tension)+" N，绳仍绷紧。")+"顶点速率约 "+fmt(feature.speed)+" m/s，演示止于绕钉一周。":
      "这里 $r<h<5r/2$。从向下竖直方向算，张力 $T=m(g\\cos\\theta+v^2/r)$ 在约 "+fmt(z.limit/rad)+"° 时减到零。球的速率仍有 "+fmt(feature.speed)+" m/s，绳不能推球，接下来按抛体运动演示到首次最高点。";
  return {kind:"pivot",title:"摆线碰钉 · 速度与张力",input:{},defaults:s,opening,
    quantities:{speed:metric("速率","m/s"),tension:metric("张力","N"),radius:metric("摆动半径","m"),
      height:metric("离最低点高度","m"),kinetic:metric("动能","J"),potential:metric("重力势能","J")},
    steps:[["release","先量释放高度",release],["before","碰钉前",before],["catch","换轴的瞬间",contact],["outcome",label,end]]};
}
