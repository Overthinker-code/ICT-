import { presentationMode } from "./subject-tools.mjs";
import { explorationDomains } from "../math-mcp/domains/explorations.mjs";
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
  const wide=rx>ry,trig=wide?"\\cos\\theta":"\\sin\\theta",other=wide?"\\sin\\theta":"\\cos\\theta";
  return plan("ellipse_foci",params,[
    "长半轴 $a\\approx "+f(a)+"$，短半轴 $b\\approx "+f(b)+"$。半焦距 $c=\\sqrt{a^2-b^2}\\approx "+f(c)+"$，"+(wide?"焦点在横轴上，$F_1=(-c,0)$、$F_2=(c,0)$。":"焦点在纵轴上，$F_1=(0,-c)$、$F_2=(0,c)$。"),
    "拖动 P，参数角 $\\theta$ 从横轴正方向计起。取长轴坐标 $u="+(wide?"x":"y")+"=a"+trig+"$，短轴坐标 $v="+(wide?"y":"x")+"=b"+other+"$。将两式及 $b^2=a^2-c^2$ 代入距离公式，得到 $PF_1^2=(u+c)^2+v^2=(a+c"+trig+")^2$。",
    "由于 $a>c$，两段长度分别为 $a+c"+trig+"$ 和 $a-c"+trig+"$。它们相加得到 $PF_1+PF_2=2a\\approx "+f(2*a)+"$。"
  ]);
}

function linePlan(q) {
  if(!/直线/.test(q)||!/抛物线|二次函数/.test(q)||!/交点|相切|相交|交几|交两/.test(q))return null;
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
  const vocab=rest.replace(/什么时候|在什么条件下|什么|怎样|如何|为什么|是否|有无|哪些|需要|可能|可以|让我|自己|亲手|试试|我想|请|帮我|判断|研究|考察|调节|改变|调整|拖动|移动|画出|画图|画|调|看|观察|解释|说明|演示|比较|求出|求|已知|给定|设|斜率|截距|临界值|参数|取值范围|范围|取值|分别|相切|相交|抛物线|二次函数|直线|交点|个数|数目|数量|几个|几|两|一个|两个|交几|交两|关系|与|当|时|为|的|和|有|无|多少|变化|随|情况|并|以及|再|拖|点|个|也|没|能|不|在|怎么|何值|对应|何时|图像|图形|图|[bmk]/g,"").replace(decorations,"");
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
  if(!/刹车|制动/.test(q)||!/反应时间/.test(q)||!/匀减速/.test(q)||!/停车|停下|停止|距离|路程|多远/.test(q))return null;
  const speed=q.match(new RegExp("([+-]?"+number+")(km/h|千米每小时|米每秒|m/s)(?!\\^|2|²|平方)","i"));
  const delay=q.match(new RegExp("反应时间(?:为|是|=)?([+-]?"+number+")(?:s|秒)"));
  const accel=q.match(new RegExp("(加速度大小|减速度大小|减速度|加速度)(?:为|是|=)?([+-]?"+number+")(?:m/s\\^?2|米每(?:二次方秒|秒平方)|米每秒的平方)"));
  if(!speed||!delay||!accel)return null;
  let rest=q.replace(accel[0],"").replace(delay[0],"").replace(speed[0],"").replace(/v[-–]t/gi,"速度时间");
  if(/[0-9=+*/^<>≤≥−-]|坡|阻力|摩擦|追及|追尾|碰撞|阻尼|雨天|路面|能否|能不能(?:在|撞)|安全距离|分段加速|反复|倒车|倒退|突然转向|灯光|另一辆|另外|第二辆|对比|变大|变小|快一倍|翻倍|最低/.test(rest))return null;
  const vocabulary=rest.replace(/一辆|汽车|车辆|司机|驾驶员|行人|发现|障碍物|障碍|开始|完全|最终|减速|匀速|匀减速|均匀|行驶|运动|制动|刹车|停下|停车|停止|停住|随后|然后|之后|期间|过程|反应|再到|速度时间|速度和时间|速度|时间|路程|距离|位移|总共|总|长|多远|多久|多长|图解|示意|图像|图象|曲线|演示|画出|画|一下|图|解释|计算|看|发生|拖动|小车|车|能|我|想|请|用|求|问|从|到|后|前|先|以|为|是|已知|的|和|与|并|到|再|才|等|于|各|有|将|时|多少|全程|坐标系|位置|读数|让|做|场景|把|完整|给|显示|比较|反应段|制动段|\.|,/g,"").replace(decorations,"");
  if(vocabulary)return null;
  const v=+speed[1]/(/km|千米/i.test(speed[2])?3.6:1),reaction=+delay[1],signedAcceleration=+accel[2];
  if((accel[1].includes("大小")&&signedAcceleration<0)||(accel[1]==="加速度"&&signedAcceleration>=0))return null;
  const decel=Math.abs(signedAcceleration),params={v,reaction,decel,time:0};
  if(!accepted("stopping_distance",params))return null;
  const end=v===0?0:reaction+v/decel;
  return plan("stopping_distance",params,[
    "初速 $v_0\\approx "+f(v)+"\\,\\mathrm{m/s}$。反应阶段保持这个速度，蓝色矩形的面积为 $s_1=v_0t_0\\approx "+f(v*reaction)+"\\,\\mathrm m$。",
    "制动阶段的速度每秒减小 "+f(decel)+" m/s。所需时间 $v_0/a\\approx "+f(v/decel)+"\\,\\mathrm s$，红色三角形面积为 $s_2=v_0^2/(2a)\\approx "+f(v*v/(2*decel))+"\\,\\mathrm m$。",
    "从发现障碍到停稳，路程为 **"+f(v*reaction+v*v/(2*decel))+" m**，总时间为 "+f(end)+" s。点「回看全程」，或在道路上拖动汽车，对照同一时刻的车速、位置和速度图上的 P。"
  ]);
}

// Use this direct teaching path only when the givens and all requested operations are covered.
export function plotLesson(question) {
  if(typeof question!=="string"||question.length>320||presentationMode(question)==="text"||/只求|只要|严格证明|变式|反例|错误|是否成立|求证|另求|上一次|请勿/.test(question))return null;
  const q=question.replaceAll("²","^2").normalize("NFKC").replace(/[−–]/g,"-").replace(/\\left|\\right|\\[()[\]]|\$|\s/g,"").replace(/\\(?:d|t)?frac\{([xy](?:\^\{?2\}?)?)\}\{(\d+(?:\.\d+)?)\}/g,"$1/$2").replaceAll("^{2}","^2");
  return ellipsePlan(q)??linePlan(q)??brakePlan(q);
}
