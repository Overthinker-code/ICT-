import { electricAt, electrostaticModel, fieldZero } from "../physics-mcp/studio/electrostatic.mjs";
import { independentExplanation, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";

const num=String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?`;
const chargeUnit={C:1e9,mC:1e6,"μC":1000,uC:1000,nC:1,pC:.001,库仑:1e9,毫库:1e6,微库:1000,纳库:1,皮库:.001};
const lengthUnit={m:1,cm:.01,mm:.001,米:1,厘米:.01,毫米:.001};
const units=Object.keys(chargeUnit).sort((a,b)=>b.length-a.length).join("|");
const distance=Object.keys(lengthUnit).join("|");
const decimal=v=>Number(v.toPrecision(11));

// Parse only origin, midpoint, perpendicular bisector, or explicitly named
// Cartesian positions. A lone distance to one charge does not locate P.
function parse(question){
  let q=question.normalize("NFKC").replace(/[−﹣]/g,"-").replace(/\s|\$/g,"")
    .replace(/\\(?:text|mathrm)\{([^{}]+)\}/g,"$1").replace(/\\mu/g,"μ")
    .replace(/(?:×|\\times|·|\*)10\^?\{?([+-]?\d+)\}?/g,"e$1")
    .replace(/(微|毫|纳|皮)库仑/g,"$1库");
  // First recognise quantity and polarity as separate attributes. A phrase
  // such as “大小相同的” must not hide the charge sign that follows it.
  if (/(?:只有|仅知|其中|有)一(?:个|枚|颗|只)(?:是|为|带|带有|的电荷为)?[正负]/.test(q) &&
      !/另一个|其余|同号|异号/.test(q)) return null;
  const pairDescription=q
    .replace(/(?:电荷量|带电量|电量|大小|绝对值)(?:不相等|不等|不一样|不同|有差异)的?/g,"不等量")
    .replace(/(?:电荷量|带电量|电量|大小|绝对值|电荷量大小)?(?:完全|恰好|都|均)?(?:相等|相同|一样|一致)的?/g,"等量")
    .replace(/(?:二|2|两)(?:个|枚|粒|颗|只|处)?(?:都是|全是|都为|均为|均是|都是带|都带有?|均带有?)?/g,"两")
    .replace(/(?:负的|带负电的|带负的)(?=点?电荷)/g,"负")
    .replace(/(?:正的|带正电的|带正的)(?=点?电荷)/g,"正");
  const signs = [...pairDescription.matchAll(/([正负])(?:点)?电荷/g)].map(m=>m[1]);
  const opposed=/异号|异种|一正一负|一负一正|正负(?:点)?电荷|电偶极子|±|左正右负|左负右正/.test(q) ||
    signs.length===2 && signs[0]!==signs[1];
  const explicitPair=/(?:两|一对)(?:等量的?|不等量的?|同号的?)?[正负]点?电荷|(?:等量|同号)的?[正负]点?电荷/.test(pairDescription) || signs.length===2;
  const carries=sign=>new RegExp("(?:[均都全](?:带有?|是|为)?|同为)"+sign+"(?:的?点)?电").test(q) ||
    (!opposed && explicitPair && signs.length>0 && signs.every(s=>s===sign));
  const positives=carries("正"),negatives=carries("负");
  const same=positives||negatives||/同号|同种/.test(q);
  const unequal=/不等量|(?:电荷量|电量|大小|绝对值)不(?:相)?(?:等|同|一样)/.test(pairDescription);
  const equal=/(?<!不)等量|电偶极子/.test(pairDescription);
  if (equal && !same && !opposed && !/\d/.test(q) && !/例如|举例|对照|对比|比较/.test(q))return null;
  if(equal&&unequal || same&&opposed&&!/对比|比较|切换|变化|区别|不同|两种|同号和异号|同号与异号/.test(q))return null;
  const reverse=negatives||opposed&&signs.length===2&&signs[0]==="负"||/左负右正|一负一正|左[侧边]?(?:的)?(?:电荷)?(?:为|是)?负/.test(q);
  if(positives&&negatives || /电荷量之比|大小之比|点电荷数|未知电荷|不能使用示例/.test(q))return null;
  const sign=reverse?-1:1;
  let q1=2*sign,q2=(unequal?1:2)*(same&&!opposed?sign:-sign);
  // A sign or magnitude stated for just one member is not enough to
  // infer the other. Leave it to clarification rather than a default pair.
  if (!opposed && !same && (signs.length || /带[正负]电/.test(q)) &&
      !new RegExp(num+"(?:"+units+")").test(q))return null;
  const pair=q.match(new RegExp("("+num+")(?:和|与|及|、|,)("+num+")("+units+")(?![a-zA-Z])"));
  if(pair)q=q.replace(pair[0],pair[1]+pair[3]+"和"+pair[2]+pair[3]);
  const charges=[];
  q=q.replace(new RegExp("([qQ][12](?:为|是|=|:)?)?(±?)("+num+")("+units+")(?![a-zA-Z])","g"),
    (_,key,pm,value,u)=>{
      charges.push({index:key?Number(key[1]):null,pm,n:decimal(+value*chargeUnit[u])});return "#";
    });
  if(charges.length>2 || charges.length&&same&&opposed)return null;
  if(charges.length===2){
    const [a,b]=charges;
    if(a.pm||b.pm||a.index&&a.index===b.index)return null;
    [q1,q2]=a.index===2||b.index===1?[b.n,a.n]:[a.n,b.n];
  }else if(charges.length===1){
    const {index,pm,n}=charges[0];
    if(index || (!pm&&!/分别为[正负]|均|都是|各|等量|同为|相等|大小为|大小是/.test(q)))return null;
    if(!same&&!opposed&&!pm&&!/两个相同/.test(q))return null;
    q1=pm||opposed?sign*Math.abs(n):n;
    q2=pm||opposed?-q1:q1;
  }
  if(!q1||!q2||equal&&Math.abs(q1)!==Math.abs(q2)||unequal&&Math.abs(q1)===Math.abs(q2) ||
      (charges.length&&(same&&q1*q2<0||opposed&&q1*q2>0||positives&&q1<0||negatives&&q1>0)))return null;
  q=q.replace(/(?:为|等于|=)0(?![\d.a-zA-Z])/g,"为零");
  let unit=1;
  q=q.replace(new RegExp("(?:坐标)?单位(?:为|是|用|:)?("+distance+")"),(_,u)=>{unit=lengthUnit[u];return "";});
  const coords=[];
  q=q.replace(new RegExp("([ABPabp]|[qQ][12])?(?:点|位于|坐标|在|为|=|:)*\\(("+num+"),("+num+")\\)("+distance+")?","g"),
    (_,label,x,y,u)=>{
      coords.push({label:label?.toUpperCase(),x:decimal(+x*(lengthUnit[u]??unit)),y:decimal(+y*(lengthUnit[u]??unit))});
      return "@";
    });
  const left=coords.find(pt=>/^(?:A|Q1)$/.test(pt.label));
  const right=coords.find(pt=>/^(?:B|Q2)$/.test(pt.label));
  const named=coords.find(pt=>pt.label==="P");
  const free=coords.filter(pt=>!pt.label);
  if(coords.length!==[left,right,named,...free].filter(Boolean).length || !!left!==!!right || !left&&free.length===1&&!named)return null;
  const a=left??free.shift(),b=right??free.shift(),probe=named??free.shift();
  if(free.length || !!a!==!!b)return null;
  const parseLength=prefix=>{
    const m=q.match(new RegExp(prefix+"("+num+")("+distance+")(?![a-zA-Z])"));
    if(!m)return null;
    q=q.replace(m[0],"~");return decimal(+m[1]*lengthUnit[m[2]]);
  };
  const sep=parseLength("(?:相距|间距|相隔|距离|AB)(?:为|是|=|:)?");
  const height=parseLength("(?:距(?:离)?(?:连线)?中点|离中点|中点(?:正)?[上下]方)(?:为|是|=|:)?");
  if(sep!==null&&(sep<=0||a)||height!==null&&(height<0||probe||a||!/中垂线|垂直平分线|中点[正]?[上下]方/.test(question)))return null;
  const midpoint=height===null&&/中点|正中间|正中央|中心点|连线中央/.test(q);
  const bisector=/中垂线|垂直平分线/.test(q);
  const origin=/原点/.test(q);
  const d=sep??2;
  const x1=a?.x??-d/2,x2=b?.x??d/2,y1=a?.y??0,y2=b?.y??0;
  const mx=(x1+x2)/2,my=(y1+y2)/2;
  const asksNull=/(?:电场强度|场强|电场)(?:大小)?(?:等于|为|=)(?:零|0)|零场点/.test(q);
  const target=asksNull && !probe && !origin && !midpoint && !bisector && height===null && charges.length && (sep||a)
    ? fieldZero({q1,q2,x1,y1,x2,y2}) : null;
  const x=target?.x??probe?.x??(origin?0:mx);
  const y=target?.y??probe?.y??(origin?0:my+(height!==null?(/下方|下侧/.test(question)?-height:height):0));
  if(x1===x2&&y1===y2 || midpoint&&Math.hypot(x-mx,y-my)>1e-10 || origin&&(x||y) ||
      bisector&&Math.abs((x-mx)*(x2-x1)+(y-my)*(y2-y1))>1e-10)return null;
  const quantitative=/计算|求出|多大|多少|求.{0,18}(?:电场强度|场强|电势|合场)|数值/.test(q);
  const previousPoint=/上个|刚才|上一|上面|保持不变|其他不变|其余不变|仍用|沿用|改成|改为|调到|再将/.test(q);
  if(previousPoint||(quantitative||charges.length||a||probe||sep||height!==null)&&
      (!charges.length||(!a&&!sep)||!target&&!probe&&!midpoint&&!origin&&height===null))return null;
  if(/[\d=<>^%]|根号|√|[零一二三四五六七八九十百千万半]+(?:倍|分之|米|厘米|微库|纳库)|Q[₁₂]|正方形|三角形|圆心|夹角|垂直距离|在[两二]者之间|某点|靠近.{0,4}一侧|中点以外/.test(q.replace(/2(?:个|枚|粒)(?=点?电荷)/g,"")))return null;
  const p={q1,q2,x1,y1,x2,y2,x,y};
  for(const [name,{min,max}] of Object.entries(electrostaticModel.fields))
    if(!Number.isFinite(p[name])||p[name]<min||p[name]>max)return null;
  return {p,example:!charges.length||!a&&!sep||!target&&!probe&&!midpoint&&!origin&&height===null,bisector,target};
}

const fmt=n=>String(Number(n.toPrecision(6)));
function pair(x,y){return "("+fmt(x)+", "+fmt(y)+")";}
function fieldDirection(ex,ey){
  if(!ex&&!ey)return "没有确定方向";
  if(!ey)return ex>0?"方向向右":"方向向左";
  if(!ex)return ey>0?"方向向上":"方向向下";
  return "指向"+(ex>0?"右":"左")+(ey>0?"上":"下")+"方";
}

export function electrostaticLesson(q){
  if(typeof q!=="string"||q.length>260||!independentExplanation(q)||shortAnswerRequested(q)||presentationMode(q)==="text")return null;
  if(/只(?:用|要|讲|看|给|列|需)|纯文|不要(?:演示|画布|画|实验)|不用(?:演示|画布|画|实验)|不需要(?:演示|画布|画|实验)|不要示例|不能假设|只问|条件不足|条件不够|信息不足|数据不足|缺少|缺失|条件是否|未知|无法确定|不确定|表格|连线外|连线延长线|几倍|球壳|弹簧|重力|碰撞|速度|力学|摆球|绳|棱镜|干涉|偏振|折射|微分|积分|电介质|两对|第三|多组|多电荷|多个|电荷阵列|等边|等腰|电荷分布|电荷面密度|沿轴|沿直线移动|公式推导|写一|作文|试题|提示|先别|质点|只作|不需要可视化/.test(q))return null;
  if(!/点电荷|等势线|电场线|电偶极子|[两双]个?[^。，？！]{0,19}电荷|同号.{0,6}电荷|异号.{0,6}电荷/.test(q) ||
     !/电场|场强|电势|等势|电偶极子/.test(q))return null;
  if(/匀强|均匀电场|运动|轨迹|电场力|受力|加速度|偏转|动力学|动能|电势能|做功|电势差|电压|粒子|磁场|电磁|电流|电路|导体|接地|电容|平行板|平板|金属|带电球|绝缘体|介质|电通量|高斯|镜像|势垒|三维|立体|感应|屏蔽|电解|势函数|偶极矩|电子|质子|库仑力|负试探|正试探|示意题|证明|编程|代码|题图|如图|选项|命题|出题|诗歌|对错|禁止.{0,4}示例|只给|不要示例|推导|单个|孤立|一个点电荷|[三四五六七八九十3-9](?:个|枚|粒).{0,5}电荷/.test(q))return null;
  const parsed=parse(q);
  if(!parsed)return null;
  const {p,example,bisector}=parsed;
  const m=electricAt(p);
  const center={x:(p.x1+p.x2)/2,y:(p.y1+p.y2)/2};
  const same=p.q1*p.q2>0,equal=Math.abs(p.q1)===Math.abs(p.q2);
  const zero=fieldZero(p);
  const location=example?"以下数值取自演示设置。":"";
  const setup="把 "+fmt(p.q1)+" nC 放在 "+pair(p.x1,p.y1)+"，"+fmt(p.q2)+" nC 放在 "+pair(p.x2,p.y2)+"，探针 P 位于 "+pair(p.x,p.y)+"。坐标单位为米。";
  const perpendicular=/垂直|正交/.test(q)&&/等势/.test(q);
  const first=m.field===null?"P 与一个非零点电荷重合，这里的场强和电势都无定义。":
    (perpendicular?"**等势线上电势不变。** 沿线方向的场强分量为零，所以非零场强只能垂直于等势线。":
      m.potential===0&&m.field?"**电势为零，场强不为零。** ":m.field===0&&m.potential?"**场强为零，电势不为零。** ":"")+
    "P 处的场强大小为 **"+fmt(m.field)+" N/C**，"+fieldDirection(m.ex,m.ey)+"，电势为 **"+fmt(m.potential)+" V**。";
  const vector=m.field===null?"不要把距离为零代入分母。先把 P 拖离电荷，再比较两个分量。":
    "沿向右的 $x$ 轴和向上的 $y$ 轴拆开，两份场强分别为 $"+pair(m.ex1,m.ey1)+"$ 和 $"+pair(m.ex2,m.ey2)+"$，相加得到 $"+pair(m.ex,m.ey)+"$，单位均为 N/C。";
  const potential=m.potential===null?"拖开探针后再读电势。":
    "P 处两份电势分别为 "+fmt(m.v1)+" V 和 "+fmt(m.v2)+" V，相加得到 "+fmt(m.potential)+" V。";
  const contrast=equal?
    "等量同号时，中点的两个场强方向相反，电势却同号。等量异号时，中点的两个场强同向，电势却异号。"+
    (bisector?"沿中垂线移动 P。等量异号时，P 到两电荷的距离始终相等，电势始终为零。":""):
    "电荷量的绝对值不同，中点的两份场强不会抵消。"+
    (zero?"零场点约在 "+pair(zero.x,zero.y)+" m，位于"+(same?"两电荷之间。":"连线延长线上，靠近电荷量较小的一侧。"):"");
  const body=[
    (parsed.target?"**零场点在 "+pair(p.x,p.y)+" m。** 两个场强必须方向相反、大小相同。两段距离之比等于电荷量绝对值之比的平方根。"+(same?"同号电荷要在两者之间找。":"异号电荷在两者之间的场强同向，要沿连线往弱电荷外侧找。"):"")+location+first+setup+"电场线的箭头表示正试探电荷受力的方向。",
    "**场强按矢量相加**　取 $k=9\\times10^9$，每个点电荷产生 $\\vec E_i=kq_i\\vec r_i/r_i^3$，其中 $\\vec r_i$ 从电荷指向 P，电量换成库仑。"+vector,
    "**电势按带符号的数值相加**　取无穷远为零，$\\varphi=kq_1/r_1+kq_2/r_2$。"+potential+"虚线连接电势相同的位置。电场方向垂直于等势线并指向电势降低的一侧，零场点没有方向。",
    "**点「中点」，切换同号和异号**　中点是 "+pair(center.x,center.y)+"。"+contrast+"拖动 P 看数值是否还成立。",
  ].join("\n\n");
  return {args:{type:"point_charges",parameters:p,output:"canvas"},linkedPlot:true,body};
}
