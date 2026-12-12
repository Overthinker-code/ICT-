import { inclineModel, limitingAngle } from "../physics-mcp/studio/incline.mjs";
import { independentExplanation,presentationMode,shortAnswerRequested } from "./subject-tools.mjs";

const number="([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const assign="(?:大小)?(?:分别)?(?:取值为|取为|为|是|取|=|:|等于)?";
const fmt=n=>Math.abs(n)<1e-10?"0":String(Number(n.toPrecision(5)));

function parse(question){
  if(typeof question!=="string"||question.length>300||presentationMode(question)==="text"||
     !independentExplanation(question)||shortAnswerRequested(question))return null;
  let q=question.normalize("NFKC").toLowerCase().replaceAll("−","-").replace(/\s+|\$|\\,/g,"")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/\\mu/g,"μ").replace(/\^?\{?\\circ\}?/g,"°")
    .replace(/(?:忽略|无|不计|不考虑)(?:空气阻力|空气的阻力)/g,"");
  // A slowly raised board acts as an incline. A moving board needs two bodies.
  if (/木板|平板|板子/.test(q)&&/抬高|倾斜|抬起|垫高/.test(q)&&/下滑|滑动|滑下/.test(q)&&
      !/两[块个]|加速|抽出|滑离|脱离|相对速度|平板车|木板质量|滑出|木板长|木板运动|旋转/.test(q))
    q=q.replace(/木板|平板|板子/g,"斜面");
  const ramp=/斜面|斜坡|坡面|坡角|倾角|沿坡|坡道/.test(q);
  if(/勿.{0,6}(画|图|动|实验)|纯文字|文字即可|不使用|不用任何|不必生成|禁止出图|条件不足|缺少|未给|未知|未提供|没有.{0,8}(条件|数据|参数|给出)|信息不足|相撞|碰上|相碰|碰到|碰后|撞上|相连|连接|粘连|黏连|叠在|叠置|[甲乙丙]|另一个|先.{0,12}再|两段|分段|台面|圆轨|竖直面|竖直墙|梯子|自行|自由落体|释放后又|左高|右低|可滑动的斜面|不固定|第二次|相遇|受到.{0,4}阻力|滑多远|多久|多长时间|几秒|绷紧|斜向下推|斜面受力.{0,6}与其他|加速的斜面/.test(q))return null;
  if(!ramp&&/生活|刹车|车轮|走路|跑步|脚|穿鞋|人和|人在|自行车|为什么要|生热|发电|流体/.test(q))return null;
  if(!ramp&&!/静摩擦|滑动摩擦|最大摩擦|摩擦力|水平面.{0,15}支持力/.test(q))return null;
  if(!/物体|物块|木块|滑块|小块|箱子|摩擦|受力|支持力|法向力|加速度|下滑|上滑|动起来|临界|滑动/.test(q))return null;
  if(/不(?:用|要|必|需要)?(?:配图|画|图|可视化|演示)|只(?:给|要|用|看)|仅(?:用|需)|无需|别画|禁止|不允许|不做|写诗|英语|翻译|编程|代码|题目改编|出一道|判断题|选择题|命题|真题|例题|证明|数据拟合|原图|图中|如图|上一|刚才|之前|换成|改为|改成|再加|变为|增加到|先别|只说|不要解释|多问|空气阻力|滚动|圆柱|小球|球体|滑轮|绳|弹簧|传送带|转动|滑板|滑雪|坡长|斜面长|足够短|圆弧|碰撞|摩擦生热|功率|机械能|动能|做功|动量|电场|磁场|电梯|小车|车轮|自行车|汽车|木板|叠放|楔形|斜面体|可移动|加速运动的斜面|粗糙程度不同|突然|撤去|撤销|撤除|反复|往复|先后|相对滑动的距离|最大初速|最小(?:推|拉|外)力|两个|两块|两物|三个|多物|物块[ab]|[ab]物块/.test(q))return null;
  if(/分之|根号|√|[一二两三四五六七八九十百半]+(?:千克|克|牛|度|秒|米|倍)|[αβθ]|\\(?:alpha|theta|beta)|[a-z]轴|[<>]|恰能|倒推|反求|求.{0,8}(?:摩擦因数|外力大小|拉力大小|推力大小)/.test(q))return null;
  const numerical=/\d/.test(q);
  if(!numerical&&/计算|多大|多少|求(?:出)?(?:支持力|加速度|摩擦力|速度)|是否足够/.test(q))return null;
  let rest=q;
  function take(pattern){
    const m=rest.match(new RegExp(pattern));
    if(!m)return undefined;
    rest=rest.replace(m[0],"#");
    return Number(m[1]);
  }
  const g=take("(?:重力加速度(?:g)?|g)"+assign+number+"(?:m/s\\^?\\{?2\\}?|n/kg|米每二次方秒|米每秒平方)?(?![\\d.])");
  let mass=take(number+"(?:kg|千克)(?![a-z/])");
  if(mass===undefined){
    const grams=take(number+"(?:克|g)(?![a-z/])");
    if(grams!==undefined)mass=grams/1000;
  }
  const force=take(number+"(?:牛顿|牛|n)(?![/a-z])");
  const staticMu=take("(?:静摩擦(?:因数|系数)(?:μ_?[s静])?|μ_?[s静])"+assign+number);
  const kinetic=take("(?:(?:动摩擦|滑动摩擦)(?:因数|系数)(?:μ(?:_?[k动])?)?|μ_?[k动])"+assign+number);
  const both=take("(?:摩擦(?:因数|系数)(?:μ)?|μ)"+assign+number);
  const angleF=take("(?:与|跟|相对)(?:斜面|坡面|斜坡)(?:向上方向)?(?:的)?(?:夹角|成|呈)"+assign+number+"(?:°|度)");
  let angle=take("(?:斜面倾角|倾角|坡角|斜面角度)"+assign+number+"(?:°|度)")??
    take(number+"(?:°|度)(?:的)?(?:光滑|粗糙)?(?:斜面|斜坡|坡面)")??
    take("(?:斜面|斜坡)(?:与水平面成|与水平夹角|角度)?"+assign+number+"(?:°|度)");
  if(ramp&&angle===undefined&&angleF===undefined&&!/力.{0,8}(?:角|水平成|水平夹)/.test(rest))
    angle=take(number+"(?:°|度)");
  const time=take(number+"(?:秒|s)(?![a-z\\d/])");
  const speed=take(number+"(?:m/s|米每秒|米/秒)(?![a-z²\\d^])");
  if(/[\d=°√/]|受力为#|负载|静摩擦力为#|摩擦力(?:大小)?(?:为|是|取|=)#|支持力(?:为|是|取|=)#|重力(?:为|是|取|=)#|(?:半径|长度|距离|路程)|向心|失重|匀速|施加两个|另一|多次/.test(rest))return null;
  if(both!==undefined&&(kinetic!==undefined||staticMu!==undefined))return null;
  const smooth=/光滑|不计摩擦|忽略摩擦|没有摩擦/.test(q);
  if(smooth&&(staticMu||kinetic||both||/粗糙/.test(q)))return null;
  if(numerical&&(ramp&&angle===undefined&&!/临界/.test(q)||mass===undefined&&(force||/支持力|摩擦力|法向力/.test(q))))return null;
  const right=/水平(?:方向)?向右|向右(?:的)?水平|向右推|向右拉/.test(q);
  const left=/水平(?:方向)?向左|向左(?:的)?水平|向左推|向左拉/.test(q);
  const up=/(?:沿着?|平行于?)(?:斜面|斜坡|坡面|坡)(?:向上|上拉|上推)|沿上坡|沿坡向上/.test(q);
  const down=/(?:沿着?|平行于?)(?:斜面|斜坡|坡面|坡)(?:向下|下拉|下推)|沿下坡|沿坡向下/.test(q);
  const normalUp=/垂直(?:于)?斜面(?:向上|向外)|沿法线向外/.test(q);
  const normalDown=/垂直(?:于)?斜面(?:向下|压|向内)|沿法线向内/.test(q);
  const verticalUp=/竖直向上|垂直向上/.test(q),verticalDown=/竖直向下|垂直向下/.test(q);
  if(right&&left||up&&down||normalUp&&normalDown||verticalUp&&verticalDown)return null;
  let direction=0,horizontal=0;
  if(angleF!==undefined){
    if(!force||angleF<0||angleF>90||!/(?:向上拉|上方|斜向上|斜向下|向下压|下方|沿斜面向上拉)/.test(q))return null;
    direction=/下方|斜向下|向下压/.test(q)?-angleF:angleF;
  }else if(normalUp||normalDown)direction=normalUp?90:-90;
  else if(verticalUp||verticalDown){horizontal=1;direction=verticalUp?90:-90;}
  else if(right||left){horizontal=1;direction=left?180:0;}
  else if(down)direction=180;
  else if(force&&!up&&ramp)return null;
  const hasPush=/施加|恒力|拉力|推力|外力|水平推|水平拉|推着|拉着/.test(q);
  if(force!==undefined&&!hasPush&&!/拉|推|压/.test(q))return null;
  if(numerical&&force===undefined&&hasPush&&!/无外力|不施加/.test(q))return null;
  const fromRest=/从静止|由静止|初始静止|开始静止|原来静止/.test(q);
  const movingUp=/冲上|上滑|上冲|向上滑|向上运动|向右(?:滑|运动)|向上滑动|向上抛/.test(q);
  const movingDown=/滑下|下滑|下冲|向下滑|向下运动|向左(?:滑|运动)/.test(q);
  if(speed!==undefined&&speed!==0&&(fromRest||movingUp===movingDown||speed<0))return null;
  if(speed===undefined&&/初速度|初速率|给定速度|初始速度/.test(q)&&!/速度为零|初速为零/.test(q))return null;
  const statedMotion=/正在|已经沿|正沿|匀加速|已知.{0,5}滑动|沿.{0,9}(?:斜面|斜坡|坡面|坡)(?:上滑|下滑|向[上下]滑)|向[左右](?:滑动|运动)/.test(q)&&
    !/能否|会不会|会下滑|滑不滑|是否|才能|保持静止|静止时/.test(q);
  const sliding=!fromRest&&speed===undefined&&statedMotion&&(movingUp!==movingDown);
  if(sliding&&/时间|位置|位移|停点|多久|滑多远|在哪|滑行多远|求速度/.test(q))return null;
  const velocity=(movingDown?-1:1)*(speed??(sliding?1:0))||0;
  const supportOnly=/支持力|法向力/.test(q)&&!/摩擦力|加速度|速度|是否|能否|静止|运动|位移|滑动/.test(q);
  if(!smooth&&numerical&&both===undefined&&!supportOnly){
    if(staticMu===undefined&&!velocity&&!/开始下滑|已经滑动|恰好滑动/.test(q))return null;
    if(kinetic===undefined&&velocity)return null;
  }
  const example=!numerical||mass===undefined||ramp&&angle===undefined||
    !smooth&&both===undefined&&(kinetic===undefined||staticMu===undefined)||sliding;
  if(example&&/禁止示例|不要示例|不许假设|不要假设/.test(q))return null;
  const muS=smooth?0:staticMu??both??kinetic??.45;
  const muK=smooth?0:kinetic??both??Math.min(.3,muS);
  const p={
    mass:mass??2,angle:angle??(ramp?20:0),g:g??9.8,
    force:force??(!numerical&&(hasPush||!ramp&&!sliding&&!/静止|没有推|是零|不推/.test(q))&&!/不施加|无外力/.test(q)?5:0),
    horizontal,direction,velocity,staticFriction:muS,friction:muK,duration:time??3
  };
  if(muK>muS||Object.entries(inclineModel.fields).some(([k,f])=>!(p[k]>=f.min&&p[k]<=f.max)))return null;
  const track=inclineModel.solve(p);
  if(!smooth&&numerical&&kinetic===undefined&&both===undefined&&!track.holds&&!supportOnly)return null;
  if(velocity&&staticMu===undefined&&kinetic!==undefined&&track.stopTime!==null&&track.stopTime<=p.duration)return null;
  const notes=[];
  if(example)notes.push("用可调示例补全未给定的量。");
  if(supportOnly&&example&&!smooth)notes.push("摩擦因数只作演示，不影响法向受力。");
  if(kinetic!==undefined&&staticMu===undefined)notes.push("未给静摩擦因数，图中暂取它与动摩擦因数相同。");
  if(both!==undefined)notes.push("题中只给一个摩擦因数，演示时静、动取同值。");
  if(sliding)notes.push("仅为演示，初速大小设为 1 m/s。");
  return {p,track,notes:notes.join("")};
}

export function inclineLesson(question){
  const parsed=parse(question);
  if(!parsed)return null;
  const {p,track,notes}=parsed;
  const m=track.at(0),last=track.at(track.end);
  const {mass,angle,force,direction,horizontal,staticFriction,friction,g}=p;
  const initial=p.velocity?"初速度 "+fmt(p.velocity)+" m/s":"从静止释放";
  const bearing=horizontal?"水平向右":"沿坡向上";
  const setup=notes+"取沿坡向上为正，"+initial+"。质量 "+mass+" kg，倾角 "+angle+"°，取 $g="+g+"\\,\\mathrm{m/s^2}$。"+
    (force?"外力 "+force+" N，"+(direction===0?"方向"+bearing:"从"+bearing+"方向"+(direction<0?"顺":"逆")+"时针量 "+Math.abs(direction)+"°")+
      "。以面外为正，外力的法向分量为 "+fmt(track.outward)+" N。":"");
  const first=setup+(track.airborne?"物块已失去接触，支持力为零。":
    "支持力 $N=mg\\cos\\theta-F_\\perp\\approx "+fmt(m.normal)+"\\,\\mathrm{N}$，方向垂直斜面向外。");
  const part="不计摩擦时，沿坡合力 $D=F_\\parallel-mg\\sin\\theta\\approx "+fmt(m.drive)+"\\,\\mathrm{N}$。";
  const limit="最大静摩擦力 $\\mu_sN\\approx "+fmt(track.maxStatic)+"\\,\\mathrm{N}$。";
  const still=!p.velocity&&track.holds;
  const threshold=limitingAngle(p);
  const middle=track.airborne?part+"物块脱离表面后，摩擦力也为零。":
    part+limit+(still?(track.critical?"此刻刚好达到临界，仍可静止。":"所需摩擦力没有超过上限，物块保持静止。")+
      "静摩擦力 $f=-D\\approx "+fmt(m.frictionForce)+"\\,\\mathrm{N}$。它会随受力变化，并不总等于上限。":
      (!p.velocity?"所需静摩擦超过上限，物块开始"+(m.drive<0?"下滑。":"上滑。"):"物块已经滑动。")+
      "滑动摩擦与滑动方向相反，$\\mu_k="+friction+"$，沿坡摩擦力为 "+fmt(m.frictionForce)+" N。");
  const stop=track.stopTime;
  let result=still?"沿坡加速度为零。"+(angle===0&&force&&direction===0&&m.maxStatic>0?"把沿坡拉力调到超过 "+fmt(m.maxStatic)+" N，再看摩擦力转为滑动摩擦。":threshold===null?"在当前外力下，未找到可切换的临界倾角。":
    (force?"保持外力设置，":"没有外力时 $\\tan\\theta_c=\\mu_s="+staticFriction+"$。")+"从静止释放的临界倾角约为 "+fmt(threshold)+"°。")+"拖动斜面右端，观察静摩擦何时不足。":
    "初始沿坡加速度 $a=(D+f)/m\\approx "+fmt(m.acceleration)+"\\,\\mathrm{m/s^2}$。";
  if(stop!==null&&stop<=track.end)result+="在 "+fmt(stop)+" s 时沿坡速度降为零，"+(track.holds?"静摩擦足够，随后保持静止。":"无法静止，随后反向运动。");
  if(!still)result+="观察到第 "+fmt(track.end)+" s，沿坡位移 "+fmt(last.x)+" m，沿坡速度 "+fmt(last.v)+" m/s。"+
    (track.airborne?"离面距离为 "+fmt(last.height)+" m。":"拖动速度图回看，注意摩擦力方向。");
  return {args:{type:"incline_forces",parameters:p,output:"canvas"},linkedPlot:true,body:[first,middle,result].join("\n\n")};
}
