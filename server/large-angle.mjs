import { chineseNumber } from "./experiment-input.mjs";
import { finiteAnglePeriod } from "../labs/large-angle.mjs";

const fmt=n=>String(Number(n.toPrecision(6)));
const lengths={厘米:.01,分米:.1,毫米:.001,米:1,cm:.01,dm:.1,mm:.001,m:1};
const scalar="(?:\\d*\\.\\d+|\\d+)";
const lengthUnit="(?:厘米|分米|毫米|米|cm|dm|mm|m)(?![a-z/])";
const angleUnit="(?:°|度)";
const quantity=new RegExp("("+scalar+")("+angleUnit+"|"+lengthUnit+")","g");
const shared=new RegExp("("+scalar+")(和|与|及|、|,|到|变为|增至|改成|改为|和另一个)("+scalar+")("+angleUnit+"|"+lengthUnit+")","g");

export function largeAngleLesson(question) {
  let q=String(question).normalize("NFKC").toLowerCase().replaceAll("−","-").replace(/\s+/g,"");
  if(!/单摆|摆长|摆球/.test(q)||!/°|度/.test(q)||!/周期|往返|快慢|快|慢|用时|摆动|可视化|演示|对比|比较|等时/.test(q))return null;
  q=q.replace(/(?:不计|忽略|无)(?:空气阻力|阻尼|摩擦)/g,"").replace(/初速(?:度)?(?:等于|为|是|=)?(?:零|0)(?:m\/s)?/g,"");
  if(/阻尼|空气阻力|摩擦|初速|角速|受迫|碰撞|复摆|双摆|弹簧|电梯|月球|星球|失重|火星|振动次数|频率|张力|动能|势能|向心|相撞|高度|弧度|水平|总摆角|夹角之和|扫过|分之|半米|米半|周期比(?!较)|比值|°[cf]|不画|不要图|不用图|无需图|只用文字|仅文字|勿画|勿绘/.test(q))return null;
  if(/(?:相差|之差|角度差|比.{0,3}[大小])[\d零〇一二两三四五六七八九十百千点.]+[度°]|[三四五六七八九十百千](?:个|只|根|组)?(?:单摆|摆球)|[两二三四五六七八九十百千]+(?:次|周|圈|个周期)/.test(q))return null;
  let gravity=9.81,hasGravity=false;
  q=q.replace(/(?:重力加速度|g)(?:取值为|取|约为|为|是|=|:)?(\d+(?:\.\d+)?)(?:m\/s\^?2|米每二次方秒|米每秒平方)?/,(_,g)=>{
    gravity=Number(g);hasGravity=true;return " ";
  });
  if(gravity<1||gravity>40||/重力加速度|不同地点|改变重力|重力不同/.test(q))return null;
  q=q.replace(/2(?=个(?:小球|单摆|摆球)|只摆)/g,"两")
    .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=(?:(?:和|与|及|、|,|到)[零〇一二两三四五六七八九十百千点\d.]+)?(?:厘米|分米|毫米|米|cm|dm|mm|m|度|°))/g,word=>String(chineseNumber(word)));
  if(/NaN|\d[*/×÷^~～]|[-+][\d.]|角.{0,2}差|摆幅之差|不需要画|不要画|不用画|无需画|只需文字/.test(q))return null;
  const angles=[],sizes=[];
  const rest=q.replace(shared,"$1$4$2$3$4").replace(quantity,(_,value,unit)=>{
    if(unit==="度"||unit==="°")angles.push(Number(value));
    else sizes.push(Number((Number(value)*lengths[unit]).toPrecision(12)));
    return " ";
  });
  if(/\d|°/.test(rest))return null;
  if(/不同摆长|摆长不同/.test(rest)&&(sizes.length!==2||sizes[0]===sizes[1]))return null;
  if(!angles.length||angles.length>2||angles.some(n=>n<.1||n>90)||sizes.length>2||sizes.some(n=>n<.05||n>10))return null;
  if(sizes.length===2&&sizes[0]!==sizes[1]&&/等长|摆长(?:一样|相同)|长度(?:相同|一样)/.test(q))return null;
  const left=sizes[0]??1,right=sizes[1]??left;
  if(Math.max(left,right)>4*Math.min(left,right))return null;
  const equalAngles=/(?:摆角|振幅|释放角|初始角|角度).{0,3}(?:相同|均为|都是|都为|一样)|(?:单摆|摆球)(?:都是|都为|均为)[\d.]+[°度]/.test(q);
  if(angles.length===2&&equalAngles&&angles[0]!==angles[1])return null;
  const reference=angles.length===1&&sizes.length<2&&!equalAngles;
  const leftAngle=angles[0],rightAngle=angles[1]??(reference?(leftAngle===2?1:2):leftAngle);
  const leftPeriod=finiteAnglePeriod(leftAngle,left,gravity),rightPeriod=finiteAnglePeriod(rightAngle,right,gravity);
  const delta=Math.abs(leftPeriod-rightPeriod),shorter=leftPeriod<rightPeriod?"左摆":"右摆";
  const verdict=delta<1e-12?"两摆周期相同":(leftPeriod>rightPeriod?"左摆":"右摆")+"的周期更长";
  const desc=(angle,length,t)=>fmt(angle)+"°"+(left!==right?"（"+fmt(length)+" m）":"")+" 约 "+fmt(t)+" s";
  const context=(left===right?(sizes.length?"两摆的摆长均为 ":"以等长的两摆为例，摆长取 ")+fmt(left)+" m，":"")+(hasGravity?"按题设取":"取")+" $g="+fmt(gravity)+"\\,\\mathrm{m/s^2}$。";
  const side=left===right?"摆长相同时，摆角越大，实际回复力相对小角近似的偏差越大，往返一次用时越长。":
    "摆长和初始摆角都会影响周期，要分别计算再比较。";
  return {kind:"largeAngle",title:"摆角怎样影响单摆周期",defaults:{left,right,leftAngle,rightAngle,gravity,time:0},
    input:{reference,example:!sizes.length},
    quantities:{leftPeriod:{label:"左摆周期",unit:"s"},rightPeriod:{label:"右摆周期",unit:"s"},deltaPeriod:{label:"周期差",unit:"s"}},
    opening:(reference?"左摆按题设取 "+fmt(leftAngle)+"°，右摆用 "+fmt(rightAngle)+"° 作对照。":"")+context+
      "左摆 "+desc(leftAngle,left,leftPeriod)+"，右摆 "+desc(rightAngle,right,rightPeriod)+"。**"+verdict+"**"+(delta<1e-12?"。":"，相差约 "+fmt(delta)+" s。"),
    steps:[
      ["release","从静止同时释放","摆角从竖直向下的方向量起。忽略阻力，摆球只受重力和绳的拉力，沿圆弧方向的加速度为 $-g\\sin\\theta$。图中两只摆相互独立。"],
      ["cross","看第一次通过最低点","只有摆角很小且用弧度表示时，才有 $\\sin\\theta\\approx\\theta$，此时周期近似为 $T_0=2\\pi\\sqrt{L/g}$。"+side+"下方把瞬时摆角除以各自的初始摆角，方便对齐两个波峰。"],
      ["compare","回到出发点才算一周","按完整方程 $\\ddot\\theta=-(g/L)\\sin\\theta$ 计算。"+(delta<1e-12?"两摆同时完成一周。":shorter+"用 "+fmt(Math.min(leftPeriod,rightPeriod))+" s 完成一周，此时另一只摆还差 "+fmt(delta)+" s 才回到起点。")+"拖动摆球修改释放角，再比较两个周期。"]
    ]};
}
