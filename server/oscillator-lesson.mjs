import { springState } from "./spring-state.mjs";
import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";
import { oscillatorModel } from "../physics-mcp/studio/oscillator.mjs";

const number="([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const assign="(?:大小)?(?:取值为|取为|为|是|取|=|:|等于|了)?";
const fmt=n=>Math.abs(n)<1e-11?"0":String(Number(n.toPrecision(6)));
const unit="(?:米|m)(?![a-z每/])";

export function oscillatorLesson(question){
  if(typeof question!=="string"||question.length>300||presentationMode(question)==="text"||
    !independentExplanation(question)||shortAnswerRequested(question))return null;
  const q=question.normalize("NFKC").toLowerCase().replace(/\s+|\$|\\,/g,"").replaceAll("−","-")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1")
    .replace(/([\d.]+)(厘米|分米|毫米|cm|mm|dm)(?![a-z每/])/g,(_,v,u)=>String(Number(v)/({厘米:100,分米:10,毫米:1000,cm:100,mm:1000,dm:10})[u])+"m")
    .replace(/(?:忽略|不计|不考虑|无)(?:空气阻力|阻尼|摩擦力?|阻力)/g,"");
  const state=springState(q);
  if(state)return state;
  if(!/弹簧|弹性振子/.test(q)||!/简谐|周期|频率|振子|振动|振幅|平衡位置|原长.{0,10}位移|能量|势能|动能|回复力/.test(q))return null;
  if(/勿.{0,6}(画|图)|文字|只要|只求|仅需|只给|不要.{0,7}演示|不需要画|不许|无图|代码|出一道|原图|题图|如图|上次|刚才|换成|改为|改成|阻尼|摩擦|粗糙|受迫|简谐驱动|共振|单摆|扭摆|摆球|斜面|斜坡|圆弧|地面反弹|水平抛|绳|碰撞|相碰|撞击|撞上|分离|脱离|不相连|不连接|不粘连|不固定|弹开|弹出|释放后撤|断裂|弹射|串联|并联|耦合|两个|两根|两块|两端各|多根|另一|球[ab]|块[ab]|电场|磁场|电梯|有质量的弹簧|失重|浮力|水中|外力|恒力|拉力|不等高|非线性|振动图像读|未知|不足|没有数据|证明|反求|分之|√|根号|[一二三四五六七八九十百两半]+(?:米|厘米|毫米|千克|牛|秒|次|个周期)/.test(q))return null;
  const hanging=/竖直|垂直|上下|悬挂|挂在|吊着|挂着|挂上|下端|下拉|竖挂|挂一个|最高点|最低点/.test(q);
  const horizontal=/水平|横放|左右振动|向左|向右/.test(q);
  if(hanging&&horizontal)return null;
  const hasNumbers=/\d/.test(q);
  const vertical=Number(hanging);
  let rest=q;
  function take(pattern){
    const m=rest.match(new RegExp(pattern));if(!m)return undefined;
    rest=rest.replace(m[0],"#");return Number(m[1]);
  }
  const g=take("(?:重力加速度(?:g)?|g)"+assign+number+"(?:m/s\\^?\\{?2\\}?|n/kg|米每二次方秒|米每秒平方)?(?![\\d.])");
  let mass=take(number+"(?:kg|千克)");
  if(mass===undefined){const grams=take(number+"(?:g|克)(?![a-z/])");if(grams!==undefined)mass=grams/1000;}
  const k=take(number+"(?:n/m|牛顿/米|牛/米|牛顿每米|牛每米)(?![a-z])");
  const length=take("(?:原长|自然长度)(?:l_?0)?"+assign+number+unit);
  const amplitude=take("(?:振幅(?:a)?|a=)"+assign+number+unit);
  const velocity=take("(?:初速(?:度)?|v_?0)"+assign+number+"(?:m/s|米每秒)(?![a-z\\d^])");
  const duration=take("(?:在|经过|观察|演示|第|t=)"+number+"(?:秒|s)(?![a-z])");
  const direct=take("(?:初始位移|初位移|x=|x_?0=|偏离平衡位置|离开平衡位置)"+assign+number+unit);
  const offset=take("(?:向下|向上|往下|往上|向右|向左|下|上|左|右)(?:拉动|拉长|拉开|拉|移动|压缩|推|移)"+assign+number+unit);
  const extension=take("(?:拉伸量|拉伸|伸长量|伸长|压缩量|压缩)"+assign+number+unit);
  rest=rest.replace(/(?:m|k|a|x_?0)=#/g,"#");
  if(/[\d=°√/]|初相|相位|相同时间|周期比|比值|几倍|求.{0,5}(?:劲度系数|质量|原长)|初动能|最大拉伸|最短|第几次|何时|多少次|v_?0|k=/.test(rest))return null;
  if(hasNumbers&&(mass===undefined||k===undefined))return null;
  if(!hasNumbers&&/多大|多少|求出|几秒|求周期|求加速度/.test(q))return null;
  if(length!==undefined&&length<=0||amplitude!==undefined&&amplitude<0||duration!==undefined&&duration<=0)return null;
  const startNatural=/(?:从|在|拉到|使弹簧处于)(?:弹簧)?(?:原长|自然长)(?:度)?(?:时|处|位置)?(?:由静止|从静止|静止)?(?:释放|松手|放手)|(?:原长|自然长度)时(?:由静止|从静止)释放/.test(q);
  const startBalance=/(?:在|从|处于)平衡位置(?:处)?(?:从静止|静止|由静止)?(?:释放|松手|放手)/.test(q);
  if([direct,amplitude,offset,extension].filter(v=>v!==undefined).length+Number(startNatural)+Number(startBalance)>1)return null;
  if(amplitude!==undefined&&velocity)return null;
  const fromNatural=/(?:原长|自然长)(?:处|位置|度)?(?:再|继续)?(?:向下|向上|往下|往上|下拉|上推|拉伸|压缩|伸长)/.test(q);
  if(offset!==undefined&&hanging&&!fromNatural&&!/平衡|静止后|静止时|静止位置/.test(q))return null;
  if(extension!==undefined&&hanging&&!fromNatural)return null;
  if(offset<0||extension<0||/加速度为|撤去|逐渐|缓慢拉动|再次施力|未知外力|再次经过|第几|先后|从图/.test(q))return null;
  if(velocity!==undefined&&(/静止释放|从静止|由静止/.test(q)&&velocity!==0||/向上|向左|向下|向右/.test(q)))return null;
  const M=mass??1,K=k??100,gravity=g??9.8,sag=vertical*M*gravity/K;
  let x=direct??amplitude;
  if(offset!==undefined)x=(/(?:向上|往上|向左|左拉|左推|上拉|上推)/.test(q)?-1:1)*offset-(fromNatural?sag:0);
  if(extension!==undefined)x=(/压缩/.test(q)?-1:1)*extension-sag;
  if(startNatural)x=-sag;
  if(startBalance)x=0;
  if(velocity!==undefined&&x===undefined&&!/平衡位置/.test(q))return null;
  if(velocity!==undefined&&x===undefined)x=0;
  const demoMotion=x===undefined;
  if(demoMotion&&hasNumbers&&/回复力|弹力|弹性势能|储能|动能|求.{0,8}(?:能量|动能|势能|加速度|位移|速度|振幅)|禁止示例|不要示例|初始|静止释放|由静止/.test(q))return null;
  if(x===undefined)x=hanging?sag*.55:.08;
  const p={mass:M,stiffness:K,vertical,g:gravity,displacement:x,velocity:velocity??0,length:length??0,duration:duration??0};
  if(Object.entries(oscillatorModel.fields).some(([key,f])=>!(p[key]>=f.min&&p[key]<=f.max)))return null;
  let model;
  try{model=oscillatorModel.solve(p);}catch{return null;}
  const mark=model.at(0),last=model.at(model.end);
  const direction=hanging?"竖直向下":"水平向右";
  const start=(hasNumbers?"":"用一组可调参数演示。")+"取"+direction+"为正，质量 "+fmt(M)+" kg，劲度系数 "+fmt(K)+" N/m。";
  const first=start+(hanging?
    "取 $g="+fmt(gravity)+"\\,\\mathrm{m/s^2}$。平衡时，弹簧伸长 $u_e=mg/k="+fmt(sag)+"\\,\\mathrm{m}$。可以从原长量形变 $u$，但此时合力是 $mg-ku$。改用 $x=u-u_e$，回复力才写成 $-kx$。":
    "重力与支持力抵消，平衡位置就是弹簧原长处。用 $x$ 表示相对平衡点的位移，回复力 $F=-kx$ 始终指向平衡位置。");
  const motion=(demoMotion?"物块静止在平衡点时不会自行振动。为观察运动，示例再将它拉开 "+fmt(x)+" m 后松手。":
    (amplitude!==undefined?"为便于观察，从正向端点开始计时。":"")+"初位移 "+fmt(x)+" m，初速度 "+fmt(p.velocity)+" m/s。")+
    "固有周期 $T=2\\pi\\sqrt{m/k}\\approx "+fmt(model.period)+"\\,\\mathrm{s}$，对应频率约 "+fmt(1/model.period)+" Hz。"+
    (model.amplitude?"振幅 "+fmt(model.amplitude)+" m。拖动物块再松手，比较不同振幅下的周期。":"初始合力和速度都为零，物块将保持静止。");
  const energy=(hanging?"弹性势能 $ku^2/2$ 在平衡位置并不为零。把它和重力势能 $-mgu$ 相加，再减去平衡时的总势能，得到 $kx^2/2$。":"弹性势能为 $kx^2/2$。")+
    "振动能量 $E=mv^2/2+kx^2/2$ 恒为 "+fmt(mark.energy)+" J。"+
    (duration?"在 "+fmt(duration)+" s 时，位移 "+fmt(last.x)+" m，速度 "+fmt(last.v)+" m/s，加速度 "+fmt(last.a)+" m/s²，动能 "+fmt(last.kinetic)+" J，弹性势能 "+fmt(last.elastic)+" J。":
      model.amplitude?"查看能量图，物块在端点速度为零，经过平衡点时速率最大。":"拖开物块后才有动能与势能的交换。");
  return {args:{type:"spring_oscillator",parameters:p,output:"canvas"},linkedPlot:true,body:[first,motion,energy].join("\n\n")};
}
