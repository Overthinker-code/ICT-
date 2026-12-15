import { vectorLesson } from "./vector-lesson.mjs";
import { singleSine, fociQuestion } from "./wave-foci.mjs";
import { presentationMode } from "./subject-tools.mjs";
import { explorationDomains } from "../math-mcp/domains/explorations.mjs";
import { cuboidPathDomain } from "../math-mcp/domains/cuboid-path.mjs";
import { velocityDomain } from "../math-mcp/domains/velocity.mjs";
import { sineLesson } from "./sine-lesson.mjs";
import { reciprocalLesson } from "./reciprocal-lesson.mjs";
import { polynomialDomain, polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { domainUtilities } from "../math-mcp/domains/shared.mjs";

const models=explorationDomains(domainUtilities());
const f=x=>String(Number(x.toPrecision(8)));
const number="(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const scalar=number+"(?:/"+number+")?";
function value(raw) {
  if(["","+","-"].includes(raw))return raw==="-"?-1:1;
  const [num,den="1"]=raw.split("/");
  return Number(num)/Number(den);
}
const plan=(type,parameters,paragraphs,inputs)=>({
  args:{type,parameters,...(inputs&&{inputs}),output:"canvas"},body:paragraphs.join("\n\n"),linkedPlot:true
});
const accepted=(type,values)=>Object.entries(values).every(([key,n])=>Number.isFinite(n)&&n>=models[type].fields[key].min&&n<=models[type].fields[key].max);
const decorations=/[\p{P}\s]/gu;

function ellipsePlan(q) {
  if(!/椭圆/.test(q)||!/焦点|焦半径/.test(q))return null;
  const match=q.match(/([xy])\^2\/(\d+(?:\.\d+)?)\+([xy])\^2\/(\d+(?:\.\d+)?)=1/);
  if(!match||match[1]===match[3]||match[0].length===0)return null;
  const tail=q.replace(match[0],"");
  if(/[\d=<>+*/^−-]|过点|经过|离心率|切线|弦长|面积|斜率|直线|准线|最值|最大|最小|轨迹方程|象限|垂直|平行|角度|夹角|之外|以外|位于|另[求画]|并求|椭圆.{0,4}中心|第一问|第二问|求.{0,2}方程|以.+为|再比较|旋转|平移|参数取|范围|周长|弧长|法线|中点|中垂|交点|当.+时|经过/.test(tail))return null;
  const leftover=tail.replace(/画出|学习|请用|帮我|请|已知|给定|求出|求|椭圆|单位|图解|演示|验证|画|出|画图|说明|解释|证明|观察|标出|显示|标|定位|看一下|看看|一下|能不能|能否|可以|是否|让我|使|使得|拖动|拖|滑动|沿着|沿|移动|焦点|焦半径|两段|两|个|的|到|距离|始终|保持|不变|改变|位置|长度|等于|之和|总和|和|及|与|跟|会不会|会|仍|为什么|怎么|多少|一下|图上|图中|能|不能|在|上|下|P/gi,"").replace(decorations,"");
  if(leftover)return null;
  const radii=Object.fromEntries([[match[1],Math.sqrt(+match[2])],[match[3],Math.sqrt(+match[4])]]);
  const params={rx:radii.x,ry:radii.y,angle:48};
  if(!accepted("ellipse_foci",params))return null;
  const {rx,ry}=params,a=Math.max(rx,ry),b=Math.min(rx,ry),c=Math.sqrt((a-b)*(a+b));
  if(c===0)return plan("ellipse_foci",params,[
    "两条半轴同为 $"+f(a)+"$，曲线是圆。两焦点都在圆心，$PF_1=PF_2="+f(a)+"$。",
    "拖动 P，两段长度分别保持不变，因此 $PF_1+PF_2=2a="+f(2*a)+"$。"
  ]);
  const sign=n=>Number.isInteger(n)?"=":"\\approx ";
  const wide=rx>ry,trig=wide?"\\cos\\theta":"\\sin\\theta",other=wide?"\\sin\\theta":"\\cos\\theta";
  const pair=wide?"(-"+f(c)+",0)$、$(" +f(c)+",0)":"(0,-"+f(c)+")$、$(0,"+f(c)+")";
  return plan("ellipse_foci",params,[
    "以原点为中心，两焦点"+(Number.isInteger(c)?"为":"约为")+" $"+pair+"$，到两焦点的距离和 $2a"+sign(2*a)+f(2*a)+"$。注意长轴顶点到中心的距离是 $a$，焦点到中心的距离是 $c$。",
    "长半轴 $a\\approx "+f(a)+"$，短半轴 $b\\approx "+f(b)+"$。半焦距 $c=\\sqrt{a^2-b^2}\\approx "+f(c)+"$，"+(wide?"焦点在横轴上，$F_1=(-c,0)$、$F_2=(c,0)$。":"焦点在纵轴上，$F_1=(0,-c)$、$F_2=(0,c)$。"),
    "拖动 P，参数角 $\\theta$ 从横轴正方向计起。取长轴坐标 $u="+(wide?"x":"y")+"=a"+trig+"$，短轴坐标 $v="+(wide?"y":"x")+"=b"+other+"$。将两式及 $b^2=a^2-c^2$ 代入距离公式，得到 $PF_1^2=(u+c)^2+v^2=(a+c"+trig+")^2$。",
    "由于 $a>c$，两段长度分别为 $a+c"+trig+"$ 和 $a-c"+trig+"$。它们相加得到 $PF_1+PF_2=2a\\approx "+f(2*a)+"$。"
  ]);
}

function linePlan(q) {
  if(!/交点|相切|相交|交几|交两/.test(q))return null;
  const expressions=[...q.matchAll(/(?:y|[fg]\(x\))=([a-z\d.+*/^-]+)/gi)];
  if(expressions.length!==2)return null;
  let curve,line;
  for(const match of expressions){
    const s=match[1],quad=s.match(new RegExp("^([+-]?(?:"+scalar+")?)\\*?x\\^2$"));
    if(quad){if(curve)return null;curve={a:value(quad[1])};continue;}
    const affine=s.match(new RegExp("^([+-]?(?:"+scalar+"|m|k)?)\\*?x(?:([+-])("+scalar+"|b))?$"));
    if(line)return null;
    if(affine){
      if(affine[3]==="b"&&affine[2]==="-")return null;
      line={m:/^[mk]$/.test(affine[1])?affine[1]:value(affine[1]),
        b:affine[3]==="b"?"b":affine[3]?value(affine[2]+affine[3]):0};
    }else if(s==="b"||new RegExp("^[+-]?"+scalar+"$").test(s))line={m:0,b:s==="b"?"b":value(s)};
    else return null;
  }
  if(!curve||!line)return null;
  let rest=q.replace(expressions[0][0],"").replace(expressions[1][0],"");
  const source=rest,assign=new RegExp("([bmk])=([+-]?"+scalar+")","g"),seen=new Set();
  for(const match of source.matchAll(assign)){
    const name=match[1],key=name==="b"?"b":"m";
    if(seen.has(name)||line[key]!==name)return null;
    seen.add(name);line[key]=value(match[2]);rest=rest.replace(match[0],"");
  }
  if(/[0-9=+*/^<>≤≥≠−-]|区间|定义域|象限|限制|取值为|仅在|弦长|面积|垂直|周长|距离|夹角|同时经过|平行|过定点|过点|整数|正数|负数|实根之和|原点以外|另求|并求|第一问|第二问|之外|分数|乘积|积与和/.test(rest))return null;
  const vocab=rest.replace(/什么时候|在什么条件下|什么|怎样|如何|为什么|是否|有无|哪些|需要|可能|可以|让我|自己|亲手|试试|我想|请|帮我|判断|研究|考察|调节|改变|调整|拖动|移动|画出|画图|画|调|看|观察|解释|说明|演示|比较|求出|求|已知|给定|设|斜率|截距|临界值|参数|取值范围|范围|取值|分别|相切|相交|抛物线|二次函数|函数|直线|交点|个数|数目|数量|几个|几|两|一个|两个|交几|交两|关系|与|当|时|为|的|和|有|无|多少|变化|随|情况|并|以及|再|拖|点|个|也|没|可|能|不|在|怎么|何值|对应|何时|图像|图形|图|[bmk]/g,"").replace(decorations,"");
  if(vocab)return null;
  const {a}=curve,adjustSlope=typeof line.m==="string",adjustB=line.b==="b";
  if(adjustB&&adjustSlope)return null;
  const m=adjustSlope?0:line.m,b=adjustB?(a===0?0:-m*m/(4*a)):line.b;
  const params={a,m,b};
  if(!accepted("parabola_line",params))return null;
  const variable=adjustSlope?"m":"b",result=models.parabola_line.solve(params,{variable});
  const {criticalIntercept:critical,criticalSlopeMagnitude:limit}=result.exact;
  const first=a===0?"第一条曲线退化成横轴 $y=0$，交点由 $mx+b=0$ 决定。":
    "联立两式得到 $ax^2-mx-b=0$。判别式 $\\Delta=m^2+4ab$ 大于、等于、小于零时，分别对应两个、一个和零个实交点。";
  const free=adjustSlope||adjustB;
  let second,third;
  if(a===0){
    second="斜率 $m\\ne0$ 时只有一个交点 $(-b/m,0)$。当 $m=0$，若 $b=0$ 两线重合，否则两线平行。";
    third=result.summary;
  }else if(adjustSlope){
    second=limit===null?"这里 $ab>0$，任意实数斜率都给出两个交点。":limit===0?
      "此时 $ab=0$。斜率 $m=0$ 时相切，其他斜率下有两个交点。":
      "令 $\\Delta=0$ 得 $|m|=2\\sqrt{-ab}\\approx "+f(limit)+"$。斜率绝对值低于这个临界值时无交点，高于它时有两个交点。";
    third="画布从水平直线 $m=0$ 开始。移动「直线斜率 m」，直线始终经过题给的纵轴截距。";
  }else{
    second="取 $\\Delta=0$ 得相切截距 $b_*=-m^2/(4a)\\approx "+f(critical)+"$。切点横坐标为 $m/(2a)\\approx "+f(m/(2*a))+"$。";
    third=(free?"已将截距放在临界位置。":result.summary+" ")+"拖动截距 b。$b"+(a>0?">":"<")+"b_*$ 时有两个交点，$b"+(a>0?"<":">")+"b_*$ 时没有实交点。";
  }
  return plan("parabola_line",params,[first,second,third],{variable});
}

function brakePlan(q) {
  if(!/刹车|制动/.test(q)||!/反应时间/.test(q)||!/停车|停下|停止|距离|路程|多远|还要走一段/.test(q))return null;
  const assumed=!/匀减速|恒定减速度|固定减速度/.test(q);
  if(assumed&&(!/急刹车|刹车加速度|制动减速度/.test(q)||!/初速|初速度/.test(q)||!/演示|图像|画图|可视化/.test(q)||/变化|不恒定|逐渐增大|时变/.test(q)))return null;
  const speed=q.match(new RegExp("([+-]?"+number+")(km/h|千米每小时|米每秒|m/s)(?!\\^|2|²|平方)","i"));
  const delay=q.match(new RegExp("反应时间(?:为|是|=)?([+-]?"+number+")(?:s|秒)"));
  const accel=q.match(new RegExp("(加速度大小|减速度大小|减速度|加速度)(?:为|是|=)?([+-]?"+number+")(?:m/s\\^?2|米每(?:二次方秒|秒平方)|米每秒的平方)"));
  if(!speed||!delay||!accel)return null;
  let rest=q.replace(accel[0],"").replace(delay[0],"").replace(speed[0],"").replace(/v[-–]t/gi,"速度时间");
  if(/[0-9=+*/^<>≤≥−-]|坡|阻力|摩擦|追及|追尾|碰撞|阻尼|雨天|路面|能否|能不能(?:在|撞)|安全距离|分段加速|反复|倒车|倒退|突然转向|灯光|另一辆|另外|第二辆|对比|变大|变小|快一倍|翻倍|最低/.test(rest))return null;
  const vocabulary=rest.replace(/为什么|急刹车|初速度|初速|还要走一段|分阶段|一辆|汽车|车辆|司机|驾驶员|行人|发现|障碍物|障碍|开始|完全|最终|减速|匀速|匀减速|均匀|行驶|运动|制动|刹车|停下|停车|停止|停住|随后|然后|之后|期间|过程|反应|再到|速度时间|速度和时间|速度|时间|路程|距离|位移|总共|总|长|多远|多久|多长|图解|示意|图像|图象|曲线|演示|画出|画|一下|图|解释|计算|看|发生|拖动|小车|车|能|我|想|请|用|求|问|从|到|后|前|先|以|为|是|已知|的|和|与|并|到|再|才|等|于|各|有|将|时|多少|全程|坐标系|位置|读数|让|做|场景|把|完整|给|显示|比较|反应段|制动段|\.|,/g,"").replace(decorations,"");
  if(vocabulary)return null;
  const v=+speed[1]/(/km|千米/i.test(speed[2])?3.6:1),reaction=+delay[1],signedAcceleration=+accel[2];
  if((accel[1].includes("大小")&&signedAcceleration<0)||(accel[1]==="加速度"&&signedAcceleration>=0))return null;
  const decel=Math.abs(signedAcceleration),params={v,reaction,decel,time:0};
  if(!accepted("stopping_distance",params))return null;
  const end=v===0?0:reaction+v/decel;
  return plan("stopping_distance",params,[
    (assumed?"按题给的加速度大小，演示假设制动期间减速度恒定。":"")+"初速 $v_0\\approx "+f(v)+"\\,\\mathrm{m/s}$。反应阶段保持这个速度，蓝色矩形的面积为 $s_1=v_0t_0\\approx "+f(v*reaction)+"\\,\\mathrm m$。",
    "制动阶段的速度每秒减小 "+f(decel)+" m/s。所需时间 $v_0/a\\approx "+f(v/decel)+"\\,\\mathrm s$，红色三角形面积为 $s_2=v_0^2/(2a)\\approx "+f(v*v/(2*decel))+"\\,\\mathrm m$。",
    "从发现障碍到停稳，路程为 **"+f(v*reaction+v*v/(2*decel))+" m**，总时间为 "+f(end)+" s。点「回看全程」，或在道路上拖动汽车，对照同一时刻的车速、位置和速度图上的 P。"
  ]);
}

const algebra=polynomialTools();
const realNumber="[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:/\\d+)?";
function normalPolynomial(text){
  return text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,s=>"^"+s.normalize("NFKC")).normalize("NFKC").replace(/[−–]/g,"-")
    .replace(/\\left|\\right|\\[()[\]]|\$/g,"").replace(/\\(?:cdot|times)|[×·]/g,"*")
    .replace(/\\(?:d|t)?frac\{([+-]?\d+)\}\{(\d+)\}/g,"($1/$2)").replace(/\^\{([0-9]+)\}/g,"^$1").replace(/\s+/g,"");
}
const texIntervalNumber=n=>{
  const [v,e]=Number(n.toPrecision(10)).toString().split("e");
  return e===undefined?v:v+"\\times10^{"+Number(e)+"}";
};
export function polynomialLesson(question){
  if(typeof question!=="string"||question.length>300||presentationMode(question)==="text"||
      !/单调|递增|递减|极大|极小|极值|驻点|增减|水平拐点|最大值|最小值|最值/.test(question)||
      /只(?:需|要|给|看)?(?:计算|答案|结果)|参数讨论|含参|设参数|积分|导数定义|割线|弦长|面积|比较两个|第二问|整数解|方程的根|零点个数|与.{0,8}相交|切线过|经过定点|法线|切线夹角|严格证明|另外|另求|开区间|半开|半闭/.test(question))return null;
  const normalized=normalPolynomial(question);
  const all=[...normalized.matchAll(/(?<![a-zA-Z0-9'′])(?:[fg]\(x\)|y)=([x0-9()+*/^.-]+)/g)];
  if(all.length!==1)return null;
  const equation=all[0];
  let rest=normalized.replace(equation[0],""),D,probe;
  const ranges=[...rest.matchAll(new RegExp("\\[("+realNumber+"),("+realNumber+")\\]","g"))];
  if(ranges.length>1)return null;
  if(ranges.length){D=ranges[0].slice(1).map(value);rest=rest.replace(ranges[0][0],"");}
  const spots=[...rest.matchAll(new RegExp("x0?=("+realNumber+")|(?:在|当|取)("+realNumber+")(?=点|处)|在原点","g"))];if(spots.length>1)return null;
  const givenX=spots.length?(spots[0][1]??spots[0][2]??"0"):null;
  if(givenX!==null){probe=value(givenX);rest=rest.replace(spots[0][0],"");}
  const explicitlyTangent=/切线方程/.test(rest);
  if(explicitlyTangent&&probe===undefined&&!/拖动|移动|任一点/.test(rest))return null;
  if(/[\d=<>{}()[\]+*/^≤≥≠]|以外|之外|过点|多条|比较.{0,8}(?:函数|曲线)|顺便|中点|渐近线|函数值之和|几阶|反函数|分段|端点导数|变式|习题|英文|翻译|证明|奇偶|有界性|求根|取值范围|参数|二阶|凹凸|方程/.test(rest.replace(/切线方程/g,"")))return null;
  const words=rest.replace(/什么时候|看一下|大小关系|横坐标|纵坐标|数轴|坐标轴|坐标系|曲线上|坐标|观察点|临界点|变化率|先画|到达|到达了|连起来|带我|切点到|处求|找|曲线|一条|二次|三次|局部|全局|同时|一边|却|仍|自己|试一下|试试|不是|把握|是否有|越过|经过|对于|怎样判断|讲讲|切线水平|长什么样|连在一起|这题|整个|全部|哪个|一直|为什么会|单调性|单调区间|最大值|最小值|最值|闭区间|水平拐点|拐点|驻点|极值点|极值|极大值|极小值|极大|极小|递增|递减|增减|单调|导函数|函数|多项式|切线方程|切线|切点|斜率|导数|符号表|正负|符号|对照|联动|对应|实数集|实数|全体|定义域|拖动|滑动|移动|点处|水平|交互|可视化|邻域|增区间|减区间|区间|端点|一阶|始终|变号|怎样|哪里|为何|为什么|怎么|如何|能否|能不能|一点|哪些|什么|变化|正值|负值|先增后减|先减后增|绘制|画出|解释|说明|演示|讲解|分析|请问|一个|求出|判断|找出|标出|给出|验算|验证|想看|来看|是否|是不是|多少|发生|可以|看看|看懂|看见|观察|图像|图象|绘图|图形|一起|连续|附近|x轴|横轴|纵轴|[在哪里是点处时变正负零求画讲给查我看能想和与或的它这把用让上下图表有没有并及然后再都几个随对请做标中从为全P]/gi,"").replace(decorations,"");
  if(words)return null;
  try{
    const fractions=algebra.parse(equation[1].replace(/\.$/,""));
    const known=fractions.map(f=>algebra.read(f)),coefficients=known.map(algebra.number);
    if(coefficients.slice(0,2).every(n=>n===0)||!coefficients.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e5))return null;
    if(D&&(!D.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||D[1]<=D[0]))return null;
    if(probe!==undefined&&(!Number.isFinite(probe)||Math.abs(probe)>1e6||(D&&(probe<D[0]||probe>D[1]))))return null;
    const roots=algebra.critical(known);
    probe??=D?(D[0]+D[1])/2:roots.length>1?(roots[0].x+roots.at(-1).x)/2:roots.length?roots[0].x+1:0;
    const params={a:coefficients[0],b:coefficients[1],c:coefficients[2],d:coefficients[3],probe};
    const inputs={fractions,...(D&&{domain:D})};
    const result=polynomialDomain(domainUtilities(),inputs).solve(params,inputs);
    const {stationary,monotone,segments,extremes}=result.exact,read=Object.fromEntries(result.readings.map(r=>[r.key,r.value]));
    const df=algebra.expression(algebra.derivative(known),true),poly=algebra.expression(known,true);
    const boundary=(x,left)=>x===null?(left?"-\\infty":"+\\infty"):(stationary.find(r=>r.x===x)?.tex??texIntervalNumber(x));
    const interval=r=>"("+boundary(r.lo,true)+","+boundary(r.hi,false)+")";
    const intervals=monotone.map(r=>"$"+interval(r)+"$ 上"+(r.sign>0?"递增":r.sign<0?"递减":"保持常值")).join("，");
    const types={max:"极大点",min:"极小点",flat:"水平拐点，导数在两侧同号",edge:"区间端点，另行比较函数值"};
    const places=stationary.map(r=>"$x="+r.tex+"$ 处是"+types[r.kind]+(r.kind==="max"||r.kind==="min"?(Number.isSafeInteger(r.y)&&!r.tex.includes("sqrt")?"，函数值为 $":"，函数值约为 $")+texIntervalNumber(r.y)+"$":"")).join("。");
    const valueAndLocation=(label,v,locations)=>v===null?"没有"+label:label+"约为 $"+texIntervalNumber(v)+"$"+
      (Array.isArray(locations)?"，在 "+locations.map(x=>"$x="+boundary(x,true)+"$").join("、")+" 处取得":"");
    const valueInfo=D||/最值|最大值|最小值/.test(question)?(D?"比较闭区间端点和内部极值点，":"在整个实数范围内，")+
      valueAndLocation("最大值",extremes.max,extremes.maxAt)+"。"+valueAndLocation("最小值",extremes.min,extremes.minAt)+"。":"";
    const probeFraction=givenX??(Number.isSafeInteger(probe)?String(probe):null);
    const rationalProbe=probeFraction===null?null:algebra.read(algebra.parse(probeFraction)[3]);
    const tangentAt=rationalProbe&&algebra.tangentAt(known,rationalProbe);
    const probeText=rationalProbe?"="+algebra.texFraction(rationalProbe):"\\approx "+texIntervalNumber(probe);
    const yText=tangentAt?"="+tangentAt.y:"\\approx "+texIntervalNumber(read.functionValue);
    const slopeText=tangentAt?"="+tangentAt.slope:"\\approx "+texIntervalNumber(read.derivative);
    const tangent=explicitlyTangent?(tangentAt?"题给位置的切线方程为 $y="+tangentAt.line+"$。":"当前切线满足 $y-f(x_0)=f'(x_0)(x-x_0)$。"):"";
    return plan("polynomial_monotonicity",params,[
      "对 $f(x)="+poly+"$ 逐项求导得 $f'(x)="+df+"$。当前 $x_0"+probeText+"$，$f(x_0)"+yText+"$，切线斜率 $f'(x_0)"+slopeText+"$。拖动上图的 P，下图 Q 的高度就是切线斜率。"+tangent,
      "令 $f'(x)=0$，"+(stationary.length?"在研究范围内得到 "+stationary.map(r=>"$x="+r.tex+"$").join("、")+"。":"在研究范围内没有实根。")+
        (segments.length>1?"零点把导数符号表分为 "+segments.length+" 段。":"")+"导数为正时函数递增，为负时函数递减。因此在 "+intervals+"。"+
        (stationary.some(r=>r.kind==="flat")?"重根两侧符号相同，两侧的单调区间可以合并。":""),
      (places?places+"。":"导数在内部没有变号，没有内部极值。")+valueInfo+
        "点击符号表中的区间或驻点，比较 P 附近的走势和 Q 与横轴的相对位置。"
    ],inputs);
  }catch{return null;}
}

function velocityLesson(q) {
  if(!/位移|路程/.test(q)||!/速度|v\(t\)/.test(q)||/平均|加速度|速度大小|反求|求根|参数|抛物|二维|碰撞|圆周|单位换算|起点坐标|初始位置|相遇/.test(q))return null;
  const text=normalPolynomial(q);
  const formulas=[...text.matchAll(/v\(t\)=([t0-9()+*/^.-]+)/gi)];if(formulas.length!==1)return null;
  let rest=text.replace(formulas[0][0],""),range;
  const br=new RegExp("\\[("+realNumber+"),("+realNumber+")\\](?:秒|s)?");
  const span=new RegExp("(?:从|在|由|时段)?(?:t=)?("+realNumber+")(?:秒|s)?(?:到|至|~)(?:t=)?("+realNumber+")(?:秒|s)");
  const interval=rest.match(br)??rest.match(span);if(!interval)return null;
  range=interval.slice(1).map(value);rest=rest.replace(interval[0],"");
  let unit="";const lower=rest.toLowerCase();
  for(const [token,name] of [["km/s","km"],["千米每秒","km"],["cm/s","cm"],["厘米每秒","cm"],["m/s","m"],["米每秒","m"]]){
    if(lower.includes(token)){unit=name;rest=rest.replace(token,"");break;}
  }
  if(/[\d=+*/^()[\]<>≤≥≠-]|km|m\/|速度单位未知|反向时刻之外|另外|顺便|证明/.test(rest))return null;
  const leftover=rest.replace(/画出|画|速度时间|速度|给图看|图解|图像|交互|拖动|观察|路程|位移|分别|是多少|各是多少|大小|多少|求出|计算|讲解|解释|物体|沿直线|运动|一维|已知|单位|秒|米|写成|给定|表示|展示|在|从|是|为|的|与|和|给|看|图|请|我|出|上|内|段|求|各|总|全程|做|s|t|∈/gi,"").replace(decorations,"");
  if(leftover||!range.every(v=>Number.isFinite(v)&&v>=0&&v<=1e5)||range[1]<=range[0])return null;
  try{
    const fractions=algebra.parse(formulas[0][1].replaceAll("t","x").replace(/\.$/,""));
    const [cubic,a,b,c]=fractions.map(v=>algebra.number(algebra.read(v)));
    if(cubic!==0||[a,b,c].some(v=>Math.abs(v)>1e5||!Number.isFinite(v)))return null;
    const params={a,b,c,time:range[1]},inputs={interval:range,fractions,boundsFractions:interval.slice(1).map(v=>algebra.parse(v)[3]),...(unit&&{unit})};
    const model=velocityDomain(domainUtilities(),inputs).solve(params,inputs),raw=model.exact;
    const v=Object.fromEntries(model.readings.map(r=>[r.key,r.value])),constUnit=unit?" "+unit:"";
    const bound=n=>raw.events.find(e=>e.t===n)?.tex??(n===range[0]?algebra.texFraction(algebra.read(inputs.boundsFractions[0])):n===range[1]?algebra.texFraction(algebra.read(inputs.boundsFractions[1])):texIntervalNumber(n));
    const subset=raw.segments.map(s=>"$"+bound(s.lo)+"<t<"+bound(s.hi)+"$ 时"+(s.dir>0?"沿正方向运动":s.dir<0?"沿负方向运动":"静止")).join("，");
    const turns=raw.events.filter(r=>r.turn);
    const times=turns.length?"在 "+turns.map(r=>"$t="+r.tex+"$ s").join("、")+" 换向。":raw.rest?"全程静止。":"所给时间段内没有内部换向时刻。";
    const pieces=raw.segments.map(s=>s.exact!==null?"$"+s.exact+"$":"约 $"+texIntervalNumber(s.delta)+"$").join("、");
    const d=raw.distanceTex!==null?"$"+raw.distanceTex+"$":"约 $"+texIntervalNumber(v.totalDistance)+"$";
    return plan("velocity_integral",params,[
      "先看速度的符号。"+subset+"。"+times+"拖动速度图上的 P，观察它何时穿过横轴。",
      "位移累加有方向的面积。速度的一个原函数是 $F(t)="+raw.primitiveTex+"$，逐段用终点的 $F$ 减起点的 $F$，结果依次为 "+pieces+"。全程位移 $F("+texIntervalNumber(range[1])+")-F("+texIntervalNumber(range[0])+")="+raw.displacementTex+"$"+constUnit+"。",
      "路程把每段位移的绝对值相加，合计 "+d+constUnit+"。在下图拖动时刻，蓝色虚线只会增加或保持水平，绿色实线随运动方向升降。"+(!unit?"题目未给长度单位。若速度按 m/s 计，位移和路程的单位都是 m。":"")
    ],inputs);
  }catch{return null;}
}
function aroundPole(q) {
  const n="[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)",clean=q.normalize("NFKC").replace(/[−–]/g,"-");
  const nearby=clean.match(new RegExp("(?:在|当|从|离)\\s*(?:x\\s*=\\s*)?("+n+")\\s*(?:的)?附近"));
  if(!nearby)return null;
  const x=Number(nearby[1]);
  const rewritten=clean.replace(nearby[0],"在 x="+x+" 的断点附近");
  const lesson=reciprocalLesson(rewritten);
  if(!lesson || lesson.args.parameters.h!==x)return null;
  const {a,h,k}=lesson.args.parameters;
  const gap=Math.min(1,Math.max(.1,Math.abs(a)*.35));
  lesson.args.inputs={focus:"asymptotes",compareSides:true};
  lesson.args.parameters.probe=h+gap;
  lesson.body=[
    "在 $x="+f(h)+"$ 处分母为零，函数没有值。读绿色实线，竖直虚线 $x="+f(h)+"$ 是渐近线。左右两支各自靠近它。",
    "取相同的距离 $\\delta>0$，左右横坐标分别为 $"+f(h)+"-\\delta$ 和 $"+f(h)+"+\\delta$。两侧函数值围绕 $"+f(k)+"$ 偏离 $|"+f(a)+"|/\\delta$。初始 $\\delta="+f(gap)+"$，左边约为 $"+f(k-a/gap)+"$，右边约为 $"+f(k+a/gap)+"$。",
    "将探针往竖线拖近，$\\delta$ 越小，两侧偏离得越远。左侧趋向 $"+(a>0?"-\\infty":"+\\infty")+"$，右侧趋向 $"+(a>0?"+\\infty":"-\\infty")+"$。把探针设为 $"+f(h)+"$ 时，两侧距离为零，此处函数值留空。"
  ].join("\n\n");
  lesson.linkedPlot=true;return lesson;
}
function transformSine(q){
  if(!/相对|相较|相比|由.+变|从.+变/.test(q)||!/变换|变化|变形|平移|伸缩/.test(q))return null;
  if(/另|同时求|交点|方程|导数|区间|最值|零点/.test(q))return null;
  const clean=q.replace(/图解/g,"画出").replace(/相对于?|相较于?|相比于?/g,"和").replace(/是?(?:如何|怎样|怎么)?(?:进行)?(?:变换|变化|变形)的?/g,"的图像比较相位");
  const base=sineLesson(clean);
  if(!base)return null;
  const p=base.args.parameters,r=base.args.inputs.reference;
  const scale=r.omega/p.omega,shift=(r.phase-p.phasePi*Math.PI)/p.omega;
  const vertical=p.amplitude/r.amplitude,offset=p.offset-vertical*r.offset;
  const scalar=n=>{
    for(let d=1;d<=120;d++){const a=Math.round(n*d);if(Math.abs(n*d-a)<=8*Number.EPSILON*Math.max(1,Math.abs(a)))return d===1?String(a):(a<0?"-":"")+"\\frac{"+Math.abs(a)+"}{"+d+"}";}
    return texIntervalNumber(n);
  };
  const pi=n=>{const value=n/Math.PI;for(let d=1;d<=120;d++){const k=Math.round(value*d);if(Math.abs(value-k/d)>8*Number.EPSILON*Math.abs(value))continue;if(!k)return "0";const top=(Math.abs(k)===1?"":Math.abs(k))+"\\pi";return(k<0?"-":"")+(d===1?top:"\\frac{"+top+"}{"+d+"}");}return texIntervalNumber(n);};
  const move=shift===0?"无横向平移":(shift<0?"向左移":"向右移")+" $"+pi(Math.abs(shift))+"$";
  base.args.inputs.transformation=true;base.linkedPlot=true;
  base.body=[
    "固定蓝色参照曲线。从蓝线的点 $(u,v)$ 出发，先把横坐标乘 $"+scalar(scale)+"$，再"+move+"。对应点由两式的正弦自变量相等确定。新周期 $T=2\\pi/|\\omega|="+pi(2*Math.PI/Math.abs(p.omega))+"$。",
    "同一个点的纵坐标先乘 $"+scalar(vertical)+"$"+(offset===0?"，无需竖向平移。":"，再"+(offset<0?"向下移":"向上移")+" $"+scalar(Math.abs(offset))+"$。")+"绿线的振幅是 $"+scalar(Math.abs(p.amplitude))+"$，中线是 $y="+scalar(p.offset)+"$。",
    "图上 G₁ 和 F₁ 对应同一自变量 $\\pi/2$。改变初相、角频率和竖直平移时，蓝线始终固定。对照横移与周期的读数，区分初相本身和实际横移量。"
  ].join("\n\n");return base;
}
function cuboidLesson(question) {
  const diagonal=/长方体|正方体|立方体/.test(question) && /(?:直线距离|体对角线|对角线有多长)/.test(question) &&
    /沿表面|表面距离|表面路径/.test(question) && /比较|区别|不同|差别|为什么/.test(question) && !/面内对角|面对角|底面|侧面|各面|空间直线/.test(question);
  if(diagonal)question+=" 体对角顶点最短路径";
  if(!/正方体|立方体|长方体|长方盒|长方箱/.test(question)||!/表面|面上|面走/.test(question)||!/最短|最近/.test(question)||
    /中点|面心|指定|必须经过|避开|禁止经过|一笔画|截面|对角线长度之和|体积|表面积|夹角|铺瓷砖|涂漆|不能展开|展开图有几种|圆柱/.test(question))return null;
  const q=question.normalize("NFKC").replace(/\s+/g,"").replace(/[’']/g,"′");
  const cube=/正方体|立方体/.test(q),symbolic=/[abc]/.test(q);
  const notation=/[A-D](?:_?1|₁)/.test(q)?"subscript":/[A-D]′/.test(q)?"prime":"letters";
  let rest=q.replace(/ABCD(?:-|—|–)?(?:EFGH|A1B1C1D1|A′B′C′D′)/g,"");
  const points=[...rest.matchAll(/[A-H](?:_?1|′)?/g)].map(m=>m[0].replace(/_?1$/,"₁"));
  const ends=[...new Set(points)];rest=rest.replace(/[A-H](?:_?1|′)?/g,"");
  if((ends.length!==0&&ends.length!==2)||(!ends.length&&!/体对角|对面顶点|相对.*顶点|相对.*角|对顶点|对角顶点|相对的两个顶点|对角的另一个顶点/.test(rest)))return null;
  const n="(\\d+(?:\\.\\d+)?|\\.\\d+)",u="(毫米|厘米|分米|米|mm|cm|dm|m)?",units=[],dims={};
  const collect=s=>{if(s)units.push(({毫米:"mm",厘米:"cm",分米:"dm",米:"m"})[s]??s);};
  if(cube){const m=rest.match(new RegExp("(?:棱长|边长|各棱)(?:为|是|等于|=)?"+n+u));if(m){dims.side=Number(m[1]);collect(m[2]);rest=rest.replace(m[0],"");}}
  else{
    const group=rest.match(new RegExp("(?:(?:长、?宽、?高|三条棱|三条边)(?:分别)?(?:为|是|=)?|尺寸(?:为|是|=)?)"+n+u+"(?:、|,|×|和|与|x|\\*)"+n+u+"(?:、|,|×|和|与|x|\\*)"+n+u))
      ??rest.match(new RegExp(n+u+"[×*x]"+n+u+"[×*x]"+n+u));
    if(group){[dims.length,dims.width,dims.height]=[group[1],group[3],group[5]].map(Number);[group[2],group[4],group[6]].forEach(collect);rest=rest.replace(group[0],"");}
    else{
      for(const [word,key] of [["长","length"],["宽","width"],["高","height"]]){
        const m=rest.match(new RegExp(word+"(?:为|是|等于|=)?"+n+u));if(m){dims[key]=Number(m[1]);collect(m[2]);rest=rest.replace(m[0],"");}
      }
      if(Object.keys(dims).length&&Object.keys(dims).length!==3)return null;
    }
  }
  if(/[\d=<>≤≥^+*/]|射影|角度|二面角|另求|绕一周|去掉|剪去|缺口|上表面除外|不经过|只经过|沿棱|只走棱|过.+中心|行走时间/.test(rest.replace(/[-–—]/g,""))||new Set(units).size>1)return null;
  if(!Object.values(dims).every(x=>x>0&&x<=1e12&&Number.isFinite(x)))return null;
  const numberGiven=Object.keys(dims).length>0;
  const size=numberGiven?dims:cube?{side:1}:{length:4,width:3,height:2};
  const unit=units[0]??"",inputs={cube,notation,unit,...(ends.length&&{endpoints:ends})};
  const params={...size,route:0,order:0,unfold:0};
  let shape;try{shape=cuboidPathDomain(domainUtilities(),inputs).solve(params);}catch{return null;}
  const [start,end]=[shape.exact.start,shape.exact.end],min=shape.exact.minimum;
  const textUnit=unit?" "+unit:"";
  const formula=cube?"正方体三类展开全都相同，若棱长为 $a$，每类长度都是 $\\sqrt{(2a)^2+a^2}=a\\sqrt{5}$。":
    "长宽高分别记为 $a,b,c$。三种长度依次为 $\\sqrt{(a+b)^2+c^2}$、$\\sqrt{(a+c)^2+b^2}$、$\\sqrt{(b+c)^2+a^2}$。平方后共同部分是 $a^2+b^2+c^2$，因此相加的两棱取最短的两条。";
  return plan("cuboid_surface_path",params,[
    (diagonal?(cube?"穿过内部的体对角线长度是 $a\\sqrt{3}$。":"穿过内部的体对角线长度是 $\\sqrt{a^2+b^2+c^2}$。")+"表面路径不能穿过内部，必须经过棱。":"")+"从 "+start+" 沿表面前往体对角顶点 "+end+"，必然从含 "+start+" 的三个面进入含 "+end+" 的三个面。记相接棱上的经过点为 P。起点到 P、P 到终点都能在各自的面内走直线，所以比较这样的两面走法就够了。",
    "拖动金色终点，或播放展开。邻面绕公共棱转动，两段路径都留在原来的面上，长度保持不变。摊平后连成矩形的一条对角线，平面内两点间线段最短。"+(cube?"公共棱把展开宽度等分，所以 P 在这条棱的中点。":"P 的位置按两个面的展开宽度分割，通常不在棱的中点。"),
    formula+(numberGiven?"代入题给棱长，最短路径约为 **"+f(min)+textUnit+"**。":cube?"滑杆初始取单位棱长，便于检验上式。":symbolic?"滑杆上的数值用于演示符号关系。":"滑杆初始用 4、3、2 演示。")+" 切换展开方式和镜像面组可复核。"
  ],inputs);
}

export function graphLesson(q){
  if(typeof q!=="string"||q.length>320||presentationMode(q)==="text"||/只(?:给|要|求)(?:最终)?(?:答案|结果|结论)|不用工具|别用工具|只讲文字/.test(q))return null;
  return vectorLesson(q)??singleSine(q)??ellipsePlan(fociQuestion(q)??"")??polynomialLesson(q)??velocityLesson(q)??cuboidLesson(q)??aroundPole(q)??transformSine(q)??linePlan(normalPolynomial(q))??brakePlan(normalPolynomial(q));
}


// Use this direct teaching path only when the givens and all requested operations are covered.
export function plotLesson(question) {
  if(typeof question!=="string"||question.length>320||presentationMode(question)==="text"||/只求|只要|严格证明|变式|反例|错误|是否成立|求证|另求|上一次|请勿/.test(question))return null;
  const q=question.replaceAll("²","^2").normalize("NFKC").replace(/[−–]/g,"-").replace(/\\left|\\right|\\[()[\]]|\$|\s/g,"").replace(/\\(?:d|t)?frac\{([xy](?:\^\{?2\}?)?)\}\{(\d+(?:\.\d+)?)\}/g,"$1/$2").replaceAll("^{2}","^2");
  return graphLesson(question)??ellipsePlan(q)??brakePlan(q);
}
