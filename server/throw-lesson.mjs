import { models } from "../physics-mcp/models.mjs";
import { flightMarks } from "../physics-mcp/studio/projectile.mjs";

// Only a parameter-free demonstration may use examples. Partial exercises
// must never silently acquire a height, angle, launch speed or gravity.
function sampleFlight(q){
  const topic=q.match(/斜抛|平抛/g);
  if(topic?.length!==1)return;
  const horizontal=topic[0]==="平抛";
  const residue=q.replace(topic[0],"")
    .replace(/可视化|演示|模拟|展示|描绘|画出|画图|画|动图|动画|图解|图像|做|搭建|看看|想看|想要|看|动态|可调节|可调|可拖动|互动|交互|实验|过程|飞行|运动|轨迹|方向|小球|物体|一个|一下|一次|举例|示例|讲解|讲讲|讲|解释|请|帮我|给我|让我|来|可以|能不能|能|怎么|如何|用|我|个|图|的|吗|吧|呢|[,.?!。]/g,"");
  if(residue)return;
  const params=horizontal?{height:5,vx:10,vy:0,g:10}:{height:0,vx:12,vy:9,g:10};
  return {parameters:params,v:Math.hypot(params.vx,params.vy),angle:Math.atan2(params.vy,params.vx)*180/Math.PI,example:true};
}

function parseFlight(question) {
  if (typeof question!=="string" || question.length>240) return null;
  let q=question.normalize("NFKC").toLowerCase().replace(/\s+/g,"")
    .replaceAll("−","-").replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1")
    .replace(/\\,|\$/g,"").replace(/\^?\{?\\circ\}?/g,"°")
    .replace(/(?:忽略|不计|不考虑|无)(?:空气的?|风的?)?阻力(?:的影响)?/g,"")
    .replace(/(?:不计|忽略|不考虑)空气影响/g,"")
    .replace(/斜向上抛/g,"斜抛").replace(/(m\/s|米每秒)的初速度(?=斜抛)/g,"$1");
  const sample=sampleFlight(q);
  if(sample)return sample;
  if (/(?:最高点|最高处|顶点|落点|着地点|障碍物|门槛)(?:的)?(?:离地|距地|高)|只(?:告诉|需|求|看)|仅(?:求|需|画)|别给|别说|着地.{0,5}速|落地.{0,5}速|曲率|轨迹方程|曲线方程|切线|夹角变化|半径|出一道|变式/.test(q)) return null;
  q=q.replace(/(\d+(?:\.\d+)?)\s*(?:km\/h|千米每小时|公里每小时)/g,(_,n)=>String(Number(n)/3.6)+"m/s")
    .replace(/(\d+(?:\.\d+)?)(毫米|厘米|分米|mm|cm|dm)(?![a-z每/])/g,(_,n,u)=>
      String(Number(n)/({毫米:1000,厘米:100,分米:10,mm:1000,cm:100,dm:10})[u])+"m");
  if (!/(?:斜抛|平抛|抛出|抛射|投出|扔出)/.test(q) ||
      !/(?:轨迹|最高点|顶点|最高处|落地|落点|射程|飞行时间|水平位移|最大高度|画布|运动图)/.test(q))
    return null;
  if (/(?:水平|竖直|垂直|落地|末)(?:的|向)?(?:初)?(?:速度|速率|初速)|(?:速度|速率)分量|不同高度|不相同|高低不同|撞击|台阶|抛到|落在高|地面以下|光滑|滑轮|抛出后受|给出条件|仅文字|不要配图|不需要图/.test(q)) return null;
  if (/不(?:画|要画|用图)|只(?:用文字|给|要)|不要答案|不要解|不用算|提示|先别|自测|翻译|编程|代码|英语|一句话|上次|之前|刚才|原来|原题|对比|比较|换成|改成|变为|调成|保持.*不变|推测|假设.*不|不等高|并非|不在|不是|哪个|哪种|真假|是否|正误|判断|为什么|证[明实]|最远|最大射程|最小|最优|极值|落地速度|末速|落地时的?速|动量|功率|动能|势能|能量|阻力|阻尼|风|浮力|推力|升力|外力|空气|弹簧|摩擦|碰|反弹|转动|旋转|旋球|磁|电场|斜面|斜坡|墙|网前|过网|篮筐|目标|障碍|两[球个次]|第二|向左|竖直方向成|水平面以下|向下|下抛|俯角|向右下|斜下|地球曲率|重力变化/.test(q)) return null;

  const take=pattern=>{
    const match=q.match(pattern);
    if(!match)return null;
    q=q.replace(match[0],"#");
    return Number(match[1]);
  };
  const g=take(/(?:重力加速度(?:g)?|g)(?:取值为|取为|取|为|等于|是|=|:)?(\d+(?:\.\d+)?)(?:m\/s\^?\{?2\}?|米每二次方秒|米每秒平方|米\/秒2)?(?![\da-z.\/^])/);
  const v=take(/(?:初速(?:度|率)?(?:v_?0)?|初始速度|v_?0|以|速度|速率)(?:大小)?(?:为|是|=|:)?(\d+(?:\.\d+)?)(?:m\/s|米每秒|米\/秒)(?![a-z\d^]|平方)/);
  const horizontal=/平抛|水平抛出|水平向右抛出|沿水平方向(?:以?#)?(?:抛出|扔出|投出)/.test(q);
  const angle=take(/(?:仰角|抛射角|发射角|与水平(?:方向|面|线)(?:的)?(?:成|夹角|呈)?)(?:为|是|=|:)?(\d+(?:\.\d+)?)(?:°|度)/)
    ??take(/(\d+(?:\.\d+)?)(?:°|度)(?:的)?(?:仰角|抛射角)/)
    ??(horizontal ? 0 : null);
  const assumed=/斜抛/.test(q)&&/射程/.test(q)&&/拖|调节|演示|动画/.test(q)&&
    !/台|离地|距地|高度|高处|下落|山|楼|墙|地面|落地|水面|斜面|落点|悬崖|竖直|等高/.test(q);
  const same=assumed||/等高|同一高度|同高|同一水平(?:面|线)|相同高度|从(?:水平)?地面|在(?:水平)?地面(?:上)?(?:以|向|抛|斜抛)/.test(q);
  const height=take(/(?:离地(?:面)?(?:高度)?|距地(?:面)?(?:高度)?|初始高度|抛出(?:点)?高度|起始高度|从高|从高度|台高|楼高|h=)(?:为|=|是|:)?(\d+(?:\.\d+)?)(?:米|m)(?![a-z\/每])/)
    ??take(/(?:从|在)(\d+(?:\.\d+)?)(?:米|m)高(?:的|处|台)/)
    ??(same?0:null);
  if (/[\d=°√/]|[零一二两三四五六七八九十百半]+(?:厘米|毫米|米|度|秒|分|牛|千克)|初速|水平速度|垂直速度|竖直速度|仰角|抛射角|另一|落在台|回到平台|#(?:米|公里|秒|牛|千克|克|厘米|毫米)/.test(q) ||
      ![g,v,angle,height].every(Number.isFinite) || !(v>0 && angle>=0 && angle<90) ||
      (horizontal && angle!==0) || (same && height!==0) || (angle===0 && height===0)) return null;

  const rad=angle*Math.PI/180;
  const parameters={height,vx:v*Math.cos(rad),vy:v*Math.sin(rad),g};
  for(const [key,field] of Object.entries(models.projectile.fields)){
    const value=parameters[key];
    if(!Number.isFinite(value)||value<field.min||value>field.max)return null;
  }
  return {parameters,v,angle,assumed};
}

export function throwLesson(question) {
  const flight=parseFlight(question);
  if(!flight)return null;
  const {parameters,v,angle}=flight;
  const {height,vx,vy,g}=parameters;
  const {top,apex,end,landing}=flightMarks(parameters,models.projectile.solve);
  // Avoid giving a rounded-zero time or coordinate for an unusually small shot.
  const readings=[vx,vy,top,apex.x,apex.y,end,landing.x];
  if(readings.some(n=>!Number.isFinite(n)||n>0&&n<.005))return null;
  const f=n=>String(Number(n.toFixed(2)));
  const note=flight.example?"本次演示以"+(height?"距地 "+height+" 米处水平抛出":"起落点等高的斜抛")+"为例。初速 "+v+" 米每秒，仰角"+(angle?"约 "+f(angle):" 0")+"°，重力加速度取 "+g+" m/s²。":"";
  const body=[
    note+(flight.assumed?"为比较不同角度的射程，演示假设起落点等高。高度不同时结论会改变。":"")+"最高点约为 $("+f(apex.x)+", "+f(apex.y)+")$，落点约为 $("+f(landing.x)+", 0)$，坐标单位为米。飞行时间约为 "+f(end)+" 秒。",
    "取"+(height?"抛出点正下方的地面":"抛出点")+"为原点，水平向前为 $x$ 轴正向，竖直向上为 $y$ 轴正向。忽略空气阻力，取 $g="+g+"\\,\\mathrm{m/s^2}$。",
    "**分解初速度**",
    "初速"+(Number(f(v))===v?"为 ":"约为 ")+f(v)+" 米每秒，与水平方向夹角"+(flight.example&&angle?"约为 "+f(angle):"为 "+angle)+"°。水平方向匀速，竖直方向只受重力作用。",
    "$$v_x=v_0\\cos\\theta\\approx "+f(vx)+",\\qquad v_{y0}=v_0\\sin\\theta\\approx "+f(vy)+"$$",
    "速度分量的单位都是米每秒。设初始高度 $h="+height+"\\,\\mathrm{m}$，位置随时间变化为",
    "$$x=v_xt,\\qquad y=h+v_{y0}t-\\frac12gt^2.$$",
    "**定位最高点**",
    vy>0?"竖直速度 $v_y=v_{y0}-gt$ 降为零时，物体到达最高点，水平速度仍为 $v_x$。":
      "平抛时初始竖直速度为零，随后立即向下运动，所以抛出点就是最高点。",
    "$$t_H=\\frac{v_{y0}}{g}\\approx "+f(top)+"\\,\\mathrm{s},\\qquad y_H=h+\\frac{v_{y0}^2}{2g}\\approx "+f(apex.y)+"\\,\\mathrm{m}.$$",
    "代入 $x_H=v_xt_H$，得到最高点的水平位置约为 "+f(apex.x)+" 米。",
    "**确定落点**",
    "落地时 $y=0$。"+(height?"在竖直位移方程中取正根，得到":"舍去起点对应的 $t=0$，得到"),
    "$$T="+(height?"\\frac{v_{y0}+\\sqrt{v_{y0}^2+2gh}}{g}":"\\frac{2v_{y0}}{g}")+"\\approx "+f(end)+"\\,\\mathrm{s}.$$",
    "射程 $R=v_xT\\approx "+f(landing.x)+"\\,\\mathrm{m}$。计算时保留了未取整的速度和时间。",
    vy>0?"在画布上点「最高点」核对竖直速度，再点「落地」查看水平位移。":
      "在画布上点「起点」核对初始高度，再点「落地」查看水平位移。",
  ];
  return {args:{type:"projectile",parameters,output:"canvas",...(note&&{source:{scaleNote:note}})},body:body.join("\n\n")};
}

// Reuse a verified flight only for an explicit angle edit in its own thread.
export function angleRevision(question,previous,scene,ref) {
  if(scene?.type!=="projectile" || !ref || !previous || typeof question!=="string" || question.length>140)return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"");
  const angle=q.match(/(?:仰角|抛射角|方向角|角度)(?:换成|换为|改为|改成|变为|调成|调到|调整为|变成|设为)(\d+(?:\.\d+)?)(?:°|度)/);
  if(!angle || !/轨迹|射程|高度|最高点|落点/.test(q))return null;
  const rest=q.replace(angle[0],"");
  // Limit the deterministic revision to an angle change and a visual comparison.
  // Retain follow-ups with a new force, extra question, or output constraint for the model.
  const remainder=rest.replace(/(?:原来的|原先的|原有的|原始的|保持|让|使)?(?:初速度|初速|速率|其他条件|其他参数|其余条件|其他)(?:大小)?(?:保持|仍然)?(?:不变|不动|一样|相同|照旧)/g,"")
    .replace(/[，,。？！!?、；;：:\s]/g,"");
  if(remainder.replace(/请|帮我|可以|能否|能不能|能|吗|呢|吧|只把|只将|把|将|再|如果|我想|想|下|沿用上题|沿用原图|在哪|在|原图|原来|原先|之前|刚才|同一张图|同一幅图|上|中|里|画出|画|展示|可视化|看看|看|比较|对比|叠加|对照|两条|两次|两种|前后|新旧|新的|原有的|这次|新|旧|飞行|轨迹|射程|最高点|最大高度|高度|落点|水平距离|水平位移|时间|坐标|和|及|与|的|会|有|什么|怎样|如何|怎么|变化|变成|变|多少|哪里|区别|差别|差异|多远|多高|相同|一样|是否/g,""))return null;
  if(/[\d=°]|阻力|风|反弹|斜坡|碰撞|速度图|速度曲线|速度方向|改成|改为|增加|减少|更大|减半|功|加速|加倍|单位|倍速|另一个|额外/.test(rest))return null;
  const old=parseFlight(previous);
  const a=Number(angle[1]);
  if(!old || !(a>0&&a<90) || a===old.angle || !scene.parameters ||
     scene.original && (!scene.original.parameters || scene.original.type!=="projectile"))return null;
  for(const [k,v] of Object.entries(old.parameters)) {
    if(!Number.isFinite(scene.parameters[k]) || Math.abs(scene.parameters[k]-v)>1e-7 ||
      (scene.original?.parameters && (!Number.isFinite(scene.original.parameters[k]) || Math.abs(scene.original.parameters[k]-v)>1e-7)))return null;
  }
  const rad=a*Math.PI/180;
  const changes={vx:old.v*Math.cos(rad),vy:old.v*Math.sin(rad)};
  if(Object.entries(changes).some(([key,v])=>v>models.projectile.fields[key].max))return null;
  const proposed={...old.parameters,...changes};
  const first=flightMarks(old.parameters,models.projectile.solve),next=flightMarks(proposed,models.projectile.solve);
  if([next.top,next.apex.y,next.range,next.end,changes.vx,changes.vy].some(n=>!Number.isFinite(n)||n<.005))return null;
  const fmt=n=>String(+n.toFixed(4));
  const delta=(before,after,unit)=>Math.abs(after-before)<1e-9?"不变":(before>after?"减少":"增加")+"约 "+fmt(Math.abs(after-before))+" "+unit;
  const {g,height}=old.parameters;
  const body=[
    "把仰角从 "+old.angle+"° 改为 **"+a+"°**，最高点高度"+delta(first.apex.y,next.apex.y,"m")+"，射程"+delta(first.range,next.range,"m")+"。虚线保留原轨迹。",
    "**保持初速不变**　初速大小仍为 "+old.v+" m/s，分解后，$v_x=v_0\\cos\\theta\\approx "+fmt(changes.vx)+"$，$v_y=v_0\\sin\\theta\\approx "+fmt(changes.vy)+"$，单位均为 m/s。",
    "**比较最高点**　初始高度为 "+height+" m，取 $g="+g+"\\,\\mathrm{m/s^2}$。竖直速度减到零时，$H=h+v_y^2/(2g)$。最高点从约 $("+fmt(first.apex.x)+", "+fmt(first.apex.y)+")$ 移至约 $("+fmt(next.apex.x)+", "+fmt(next.apex.y)+")$，坐标单位为米。",
    "**比较射程**　"+(height===0?
      "落点与起点等高，$R=v_0^2\\sin(2\\theta)/g$。"+(Math.abs(a+old.angle-90)<1e-9?"两次仰角互余，二倍角互补，正弦值相同。":""):
      "从高度 $h$ 起飞，到达地面要用 $T=(v_y+\\sqrt{v_y^2+2gh})/g$，横向射程 $R=v_xT$。")+
      "飞行时间从 "+fmt(first.end)+" s 变为 "+fmt(next.end)+" s。两次水平射程分别约 "+fmt(first.range)+" m 和 "+fmt(next.range)+" m。",
  ].join("\n\n");
  return {args:{type:"projectile",parameters:proposed},revision:{sceneRef:ref,changes,output:"canvas"},body};
}
