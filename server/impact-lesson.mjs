import { models } from "../physics-mcp/models.mjs";

// The mass ratio determines both velocities when the target starts at rest.
function labeledMass(text, id) {
  const object="(?:小车|小球|滑块|物块|球|车)?"+id;
  const mass="(\\d+(?:\\.\\d+)?|\\.\\d+)(?:kg|千克)";
  return text.match(new RegExp(object+"(?:的)?(?:质量|重)(?:为|是|=)?"+mass)) ??
    text.match(new RegExp("(?:质量(?:为|是)?)?"+mass+"(?:的)?"+object));
}
export function impactLesson(question) {
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  if(q.length>180 || !/小车|滑块|物块|小球|两球/.test(q) || !/碰撞|撞上|撞向|正碰|相撞/.test(q) ||
     !/水平|直线|一维|正碰/.test(q) || !/速度|速率|运动|轨迹|演示|画图|画一/.test(q) ||
     /粗糙|斜面|倾斜|外力|摩擦|多次|再次|弹簧|碰墙|墙壁|反弹|两次|三个|第三|方向未知|不确定|反向|向左|损失|动能|动量|求.{0,10}时间|冲量|功率|不完全|假设|改为|不一定|不是|不能|能否|若为|如果.*和/.test(q))return null;
  const equal=/等质量|质量(?:都|均)?相等|质量相同|质量一样|质量均为|质量皆为|质量都是/.test(q);
  const ma=labeledMass(q,"A"), mb=labeledMass(q,"B");
  if(!equal && (!ma || !mb))return null;
  if ((ma||mb) && equal && (!ma || !mb || +ma[1]!==+mb[1]))return null;
  if (/质量比|不等质量|质量不相等|质量不同|质量不一样/.test(q))return null;
  const stationary=/静止(?:不动)?(?:的)?(?:小车|滑块|物块|小球)?B|B(?:车|球)?(?:原来|起初|初始|保持|开始时|是)?静止/;
  const source=mb?q.replace(mb[0],"B"):q;
  if (!stationary.test(source))return null;
  const joined=/完全非弹性|粘在一起|黏在一起/.test(q);
  const elastic=/(?<!非)弹性(?:正碰|碰撞)|完全弹性/.test(q);
  if (elastic===joined)return null;
  const motionText=ma?source.replace(ma[0],"A"):source;
  const speed=motionText.match(/A(?:车|球)?[,，]?(?:以|的初速度为|速度为|初速为)(?:向右)?(\d+(?:\.\d+)?|\.\d+)(?:m\/s|米每秒)(?![²^a-z])/);
  if (!speed)return null;
  const mass=q.match(/质量(?:均为|皆为|都是|都为|同为)(\d+(?:\.\d+)?|\.\d+)(?:kg|千克)/);
  const left=motionText.replace(speed[0],"").replace(mass?.[0]??"","");
  if (/\d|[=+−-]|分之|千克|秒|牛顿|间距|电荷|小车C|滑块C|物块C|小球C/.test(left))return null;
  const u=+speed[1],m=ma?+ma[1]:mass?+mass[1]:1,other=mb?+mb[1]:m;
  if(!(u>0 && u<=100 && m>=.001 && m<=1000 && other>=.001 && other<=1000))return null;
  const parameters={m1:m,m2:other,u1:u,u2:0,gap:u,restitution:elastic?1:0,duration:2};
  const motion=models.collision_1d.solve(parameters);
  const final=motion.at(motion.end);
  const result=m!==other && elastic?"碰后 A "+(final.v1<0?"向左反弹":"继续向右")+"，B 向右。":
    elastic?"两物体交换速度。A 停下，B 以 **"+u+" m/s** 向右运动。":
    "两物体一起向右运动，速度均为 **"+Number(final.v2.toPrecision(7))+" m/s**。";
  const given=ma?"A、B 的质量依次为 "+m+" kg、"+other+" kg。":mass?"两物体质量均为 "+m+" kg。":"两物体等质量，速度比与质量大小无关。图上各取 1 kg 作示意。";
  const momentum=m===other?"约去相同质量，得到 $v_A+v_B="+u+"$。":
    "代入质量和初速度，得到 $"+m+"v_A+"+other+"v_B="+m+"\\times "+u+"$。";
  const body=[
    result,
    "**碰前**　向右为正，$u_A="+u+"\\,\\mathrm{m/s}$，$u_B=0$。"+given+"为了看清接触前后，图中取 "+u+" m 的示意间距，让它们在第 1 秒接触。",
    "**接触**　水平方向忽略外力冲量，动量守恒。"+momentum+(elastic?"完全弹性正碰的分离相对速度等于接近相对速度，即 $v_B-v_A="+u+"$。":"完全非弹性碰撞后两个物体不再分开，所以 $v_A=v_B$。"),
    "**碰后**　解得 $v_A="+Number(final.v1.toPrecision(7))+"\\,\\mathrm{m/s}$，$v_B="+Number(final.v2.toPrecision(7))+"\\,\\mathrm{m/s}$。拖动时间或点播放，比较速度箭头与下方的速度曲线。"
  ].join("\n\n");
  return {args:{type:"collision_1d",parameters,output:"canvas",source:{originalText:question, scaleNote:"图中间距仅用于展示接触过程。"+(mass||ma?"":"等质量时各取 1 kg 作示意。")}},body};
}
