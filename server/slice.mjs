import { diagonalSlice, sliceReadings, sliceModel } from "../labs/slice.mjs";
import { chineseNumber } from "./experiment-input.mjs";
export { sliceReadings };

const number="(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const unit="(?:厘米|毫米|分米|米|cm|mm|dm|m)";
const units={毫米:"mm",厘米:"cm",分米:"dm",米:"m",mm:"mm",cm:"cm",dm:"dm",m:"m"};
const meters={mm:.001,cm:.01,dm:.1,m:1};
const value="(?:设置为|换成|换为|改成|改到|改为|调到|调成|调为|设为|设成|取为|等于|为|是|约|=|:)?";
const quantities=(u)=>({vertices:{label:"交集顶点数",unit:"个"},
  area:{label:u?"截面积":"截面积（平方单位）",unit:u?u+"²":""},
  perimeter:{label:u?"截面周长":"周长（长度单位）",unit:u||""}});
const outOfScope=/中点|分点|线段|[A-H][′'₁1]?[A-H]|过.{0,5}[A-H](?![a-z])|平面[αβ]|平面方程|法向量(?:为|是)|方程|坐标|三点|面心|三条棱上的点|等分|对角平面|面对角线|体对角线|底面中心|侧面中心|[xyz]\s*[+*=]|内切|外接|棱锥|球体|圆柱|圆锥|四面体|杰森|上底|下底|最大|最小|最值|概率|最短|二面角|体积|已知面积|面积(?:为|是|等于)(?:[0-9一二三四五六七八九十]|\\\\|√)|截去|切去|分成两|过(?:两个|三个|顶点|某条|一条|面对角)|经过(?:三个|顶点|某条|一条)|斜对角线|沿(?:着)?棱|指定棱|比例|平行于(?:一条棱|对角)|穿过(?:某|指|第)|(?:过|沿|经|含).{0,8}(?:一条棱|同一条棱|指定顶点|这条棱)|垂直于.{0,6}对角|只要答案|只(?:要|需|用)文字|不用图|不要图|不画|纯文字|翻译|编题|出题|考我|剖面图的定义/;
const present=/演示|画|拖|滑|调|改变|变化|观察|看|动态|互动|如何|怎样|怎么|从.{1,7}(?:到|变)|平移|旋转|研究|探索|比较|试/;
const tidy=x=>x.normalize("NFKC").replace(/\s+/g,"").replaceAll("−","-").replaceAll("°","度")
  .replace(/([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)(?=毫米|厘米|分米|米|度|格|%)/g,
    (word)=>{const n=chineseNumber(word);return Number.isFinite(n)?String(n):word;});

function parseParameters(text,shape,prior){
  const lengths=[],angle={},seen=new Set();let q=text.replace(/[23](?:d|维)/ig,"");
  function take(key,n,u){if(seen.has(key))return;seen.add(key);lengths.push({key,value:Number(n),unit:units[u]});}
  let duplicate=false;
  function record(k,n,u){if(seen.has(k))duplicate=true;else take(k,n,u);}
  if(shape==="box"){
    const axis=["length","width","height"];
    const group=new RegExp("(?:长[、,，]?宽[、,，和与]?高(?:分别)?"+value+")?("+number+")("+unit+")?(?:[×x*、,，])("+number+")("+unit+")?(?:[×x*、,，])("+number+")("+unit+")?","i");
    const triple=q.match(group);
    if(triple){
      const n=[triple[1],triple[3],triple[5]],u=[triple[2],triple[4],triple[6]];
      n.forEach((val,i)=>record(axis[i],val,u[i]??u[2]));q=q.replace(triple[0],"");
    }
  }
  const axes=shape==="cube"?[["side","(?:棱长|边长)"]]:[["length","(?:盒长|长度|长(?!方体))"],["width","(?:盒宽|宽度|宽)"],["height","(?:盒高|高度|高)"]];
  for(const [key,axis] of axes){
    const rule=new RegExp(axis+value+"("+number+")("+unit+")?","gi");
    q=q.replace(rule,(all,n,u)=>{record(key,n,u);return "";});
  }
  for(const [key,pattern,lo,hi] of [
    ["azimuth","(?:法向(?:水平)?方位(?:角)?|方位角)",-180,180],
    ["tilt","(?:倾角|倾斜角(?:度)?|与(?:底面|水平面)(?:的)?(?:夹角|成)|截面角度)",0,90],
    ["position","(?:截(?:平面|面)(?:位置)?|切面位置|位置|平移到|移到|移至|移到全程)",-15,115],
  ]){
    const suffix=key==="position"?"%":"(?:度)";
    const rule=new RegExp(pattern+value+"([+-]?"+number+")"+suffix,"gi");
    q=q.replace(rule,(all,num)=>{const v=Number(num);if(key in angle||v<lo||v>hi)duplicate=true;angle[key]=v;return "";});
  }
  if(/(?:移到|移至|经过|放在|移向|通过|位于|过)(?:盒子|正方体|立方体|长方体)?(?:的)?(?:正中|正中心|中心)/.test(q)){
    if("position" in angle&&angle.position!==50)return null;angle.position=50;
  }
  if(/(?:切面|截平面|平面)(?:与底面平行|平行于(?:底面|水平面))|水平(?:截面|切平面)/.test(q)){
    if("tilt" in angle&&angle.tilt!==0)return null;angle.tilt=0;
  }
  if(/(?:切面|截平面|平面)(?:与底面垂直|垂直于(?:底面|水平面))|竖直(?:截面|切平面)/.test(q)){
    if("tilt" in angle&&angle.tilt!==90)return null;angle.tilt=90;
  }
  if(duplicate||/\d|[=+*/]|[a-zA-Z]|半(?:米|度)|[零〇一二两三四五六七八九十百千点](?:毫米|厘米|分米|米)/.test(q))return null;
  const modelUnit=prior?.input?.unit||lengths.find(item=>item.unit)?.unit||"";
  const params=shape==="cube"?{side:prior?.defaults.side??2}:
    {length:prior?.defaults.length??4,width:prior?.defaults.width??3,height:prior?.defaults.height??2};
  for(const entry of lengths){
    const converted=entry.value*(entry.unit&&modelUnit?meters[entry.unit]/meters[modelUnit]:1);
    if(!(converted>=.001&&converted<=1000))return null;
    params[entry.key]=Number(converted.toPrecision(12));
  }
  return {params,modelUnit,angle,explicitLengths:lengths.length,hasAny:lengths.length>0||Object.keys(angle).length>0};
}

// Each distinct support level is a possible change in the intersected
// edges. Choose two interior, slider-reproducible positions on one side
// of the centre, and recompute both sections before asserting a contrast.
function compareArea(defaults,unitArea){
  const {levels,n}=sliceModel(defaults);
  const bounds=[...levels.filter(v=>v<50),50];
  const fmt=v=>Number(v.toPrecision(5));
  if(n.filter(v=>v!==0).length===1){
    const middle=sliceReadings({...defaults,position:50});
    return {text:"平面平行于一个面。在盒内沿法向平移，各截面都是全等的矩形，边数为 4，面积也始终是 "+fmt(middle.area)+unitArea+"。"};
  }
  for(let i=bounds.length-1;i>0;i--){
    const lo=bounds[i-1],hi=bounds[i];
    const here=defaults.position;
    const to=hi===50?50:Math.round((lo+.8*(hi-lo))*10)/10;
    const from=here>lo&&here<to-.1?here:Math.round((lo+.3*(hi-lo))*10)/10;
    if(!(lo<from&&from<to&&to<=hi))continue;
    const [first,last]=[from,to].map(position=>sliceReadings({...defaults,position}));
    if(first.vertices<3||first.vertices!==last.vertices||!(fmt(first.area)<fmt(last.area)))continue;
    return {
      positions:[from,to],
      text:"面积变大，边数不一定增加。固定方向，只把位置从 "+from+"% 移到 "+to+
        "%，截面积从 "+fmt(first.area)+" 增至 "+fmt(last.area)+unitArea+
        "，两次截面都有 "+first.vertices+" 条边。",
    };
  }
  return {text:"截面积可以连续变化。只要切面仍穿过同一组棱，边数就保持不变。"};
}

export function sliceLesson(query,previous){
  if(typeof query!=="string"||query.length>330)return null;
  // A translation along the body diagonal fixes the normal. Other plane
  // equations and unconstrained extrema need a different solver.
  const clean=tidy(query);
  const family=/(?<![a-z0-9+*/-])(?:平面方程(?:为|是)?)?x\+y\+z=t(?![a-z0-9+*/-])/i;
  if(/正方体|立方体/.test(clean) && family.test(clean) && /截|切/.test(clean)){
    const residual=clean.replace(family,"").replace(/(?:截面)?面积(?:何时|什么时候|在哪|在何处|达到|取到)?最大|最大截面积/g,"");
    if(outOfScope.test(residual)||/体心|原点|平移到|周长|范围限制|偏移|参数取/.test(residual))return null;
    const read=parseParameters(residual,"cube");
    if(!read || read.explicitLengths!==1 || Object.keys(read.angle).length)return null;
    const {side:a}=read.params,u=read.modelUnit;
    const defaults={side:a,...diagonalSlice(a,a,a),position:50,stage:0};
    const max=Number(sliceReadings(defaults).area.toPrecision(6));
    return {kind:"slice",input:{shape:"cube",unit:u,topologyTour:true,diagonalFamily:true},
      title:"平移截面 · 从三角形到正六边形",defaults,quantities:quantities(u),
      opening:"以一个顶点为原点，三条棱沿坐标轴正向，棱长 $a="+a+"$。沿 $x+y+z=t$ 这一族平面平移，截面积在 $t=3a/2="+Number((1.5*a).toPrecision(9))+"$ 时最大，约为 "+max+(u?u+"²":" 平方单位")+"。此时截面恰好穿过六条棱的中点。",
      steps:[
        ["plane","固定方向，只移动平面","位置条从 0% 到 100% 对应 $t$ 从 0 到 $3a$。把两侧对称的截面放在一起看，令 $u=\\min(t,3a-t)$，只需研究靠近一个顶角的半程。"],
        ["polygon","三条新边从哪里来","当 $0<u\\le a$ 时，从较近的顶角沿三条棱量得的截距都为 $u$，截面是边长 $\\sqrt2 u$ 的等边三角形。超过 $a$ 后，三个角分别越过正方体的三个面。每个角被切掉一个边长 $\\sqrt2(u-a)$ 的小三角形，余下六条边。"],
        ["area","把三个角的面积扣掉","前一段面积随 $u^2$ 增长。后一段面积为 $S=\\frac{\\sqrt3}{2}[u^2-3(u-a)^2]$。配方得 $S=3\\sqrt3 a^2/4-\\sqrt3(u-3a/2)^2$。当平方项为零，正视图中的六边形六边等长，面积达到这一方向的最大值。"]
      ]};
  }
  // A centre plane perpendicular to any body diagonal of an unlabelled
  // cube is the same section up to symmetry. Boxes do not have this property
  // relative to diagonalSlice's reciprocal-length normal.
  const perpendicular=/(?:与|和)(?:一条)?体对角线(?:相互|相)?垂直|垂直于(?:一条)?体对角线/;
  const centerCut=perpendicular.test(clean) && /(?:过|通过)(?:正方体|立方体)?的?(?:正中|正中心|中心)/.test(clean);
  const q=centerCut?clean.replace(perpendicular,""):clean;
  if(outOfScope.test(centerCut?q:query))return null;
  if(centerCut && /不|非|斜|平行|倾角|夹角|方位|法向|移动到|水平|竖直|垂直|证明|求证|棱上/.test(q))return null;
  const cube=/正方体|立方体/.test(q),box=/长方体|长方盒|矩形盒/.test(q);
  if(cube&&box)return null;
  const old=previous?.kind==="slice"&&["box","cube"].includes(previous.input?.shape)&&previous.defaults?previous:null;
  const follow=old&&/^(?:请|把|帮我|再|改|换|调|设|如果|继续|现在|那|仍|位置|倾角|方位角)/.test(q)&&
    (!cube&&!box||/这[个只]|仍|继续|原来|刚才|之前|改|换|调(?:为|到|成)/.test(q));
  const shape=cube?"cube":box?"box":follow?old.input.shape:null;
  if(!shape || (centerCut && !cube))return null;
  const compare=/面积/.test(q)&&/边数|顶点数|几条边|边越多|边的数量|边会|多边形的边/.test(q);
  if(!follow&&(!/切|截/.test(q)||!present.test(q)&&!compare))return null;
  if(/正[五六]边形|等腰三角形/.test(q)&&/证明|必然|恒|求证|所有|恰好|当且仅当/.test(q))return null;
  const prior=follow&&old.input.shape===shape?old:undefined;
  const read=parseParameters(q,shape,prior);
  if(!read||(!cube&&!box&&follow&&!read.hasAny))return null;
  const {params,modelUnit:u,angle}=read;
  const asksForTour=/(?:三角形|三边形).{0,15}(?:到|变).{0,8}六边形/.test(q)&&
    !Object.hasOwn(angle,"position")&&!Object.hasOwn(angle,"tilt")&&!Object.hasOwn(angle,"azimuth");
  const lengths=shape==="cube"?Array(3).fill(params.side):[params.length,params.width,params.height];
  const normal=diagonalSlice(...lengths);
  if(centerCut){
    if(angle.position!==50||Object.keys(angle).length!==1)return null;
    Object.assign(angle,normal);
  }
  const topologyTour=asksForTour&&(!prior||Math.abs(prior.defaults.azimuth-normal.azimuth)+Math.abs(prior.defaults.tilt-normal.tilt)<1e-6);
  const defaults={...params,azimuth:prior?.defaults.azimuth??normal.azimuth,tilt:prior?.defaults.tilt??normal.tilt,
    position:prior?.defaults.position??(topologyTour?18:43),...angle,stage:0};
  const word=shape==="cube"?"正方体":"长方体";
  const size=shape==="cube"?"棱长 "+params.side+(u?" "+u:""):
    "长、宽、高分别为 "+lengths.join("、")+(u?" "+u:"");
  const current=sliceReadings(defaults);
  const unitArea=u?u+"²":" 平方单位";
  const initial=current.vertices<3?(current.vertices===0?"当前平面没有切到盒子。":current.vertices===1?"当前平面只触及一个顶点。":"当前平面只触及一条棱。"):"当前截面有 "+current.vertices+" 个顶点，面积为 "+Number(current.area.toPrecision(5))+unitArea+"。";
  const fullySpecified=read.explicitLengths===(shape==="cube"?1:3);
  const setup=(fullySpecified?"按题设，":prior?"沿用上次的":"用来演示的")+word+size+"。";
  const cubeTour=topologyTour&&shape==="cube";
  if(compare&&!centerCut&&!asksForTour){
    const {text,positions}=compareArea(defaults,unitArea);
    return {kind:"slice",input:{shape,unit:u,...(positions&&{areaComparison:positions})},
      title:word+"截面 · 面积与边数",defaults,quantities:quantities(u),
      opening:setup+text,
      steps:[
        ["plane","固定方向，沿法向平移","保持倾角和方位角不变。"+(positions?"把位置调到 "+positions[0]+"%，在立体图上找出切到的棱。":"沿着位置条移动绿色切面。")+"每个交点对应正视图中的一个顶点。"],
        ["polygon","观察边数何时改变",(positions?"移动到 "+positions[1]+"%，对照两次正视图。":"")+"平面经过盒体顶点时，原来的交点可能合并或分开，边数才可能改变。位置轨上的刻度标出了这些临界位置。"],
        ["area","固定边数，比较面积","相交的棱没换，交点仍能沿棱滑动。把截面分成三角形，底和高都可能改变。边数只记录边界有几段，算面积还要看每一块三角形的尺寸。"],
      ]};
  }
  return {kind:"slice",input:{shape,unit:u,topologyTour},title:word+"的平面截面",defaults,quantities:quantities(u),
    opening:setup+(centerCut?
      "截面是正六边形。空间图里的六个交点恰好落在六条棱的中点，沿体对角线看，右图显示它的真实形状。"+initial:
      topologyTour?"先让平面从一个顶角切进去，再平移到盒子中心。留意三条新棱什么时候开始和截平面相交。":initial+"拖动截平面的位置，再改变倾角，对照右侧的真实截面。"),
    steps:[
      ["plane","确定截平面的位置",centerCut?
        "从一个顶点沿三条棱建坐标轴，棱长记作 $a$。以该顶点为起点的体对角线方向为 $(1,1,1)$，过中心且垂直于它的平面为 $x+y+z=3a/2$。拖动切面时，观察右边的变化。":cubeTour?
        "沿一个顶角伸出的三条棱建坐标轴。以 $a$ 表示棱长，起始示例中的截平面是 $x+y+z=t$。拖动绿色切面，相当于改变 $t$，法向保持不变。":
        "拖动绿色切面或下面的位置轨。保持方向时，各顶点到平面的有向距离随平移一起改变。轨上的刻度是截平面经过盒体顶点的位置。"],
      ["polygon","跟踪交点与边数",centerCut?
        "把 $(0,a/2,a)$ 的三个分量作全排列，得到六个交点。它们到中心等距，相邻两点的距离也相等，所以中心截面是正六边形。平移一点，六条边还会一样长吗？":cubeTour?
        "当 $0<t<a$ 时，平面只交靠近原点的三条棱。到 $t=a$ 时经过三个顶点；继续到 $a<t<2a$，它会截到六条棱，截面变为六边形。":topologyTour?
        "保持示例方向，移到中心后，平面与六条棱相交。靠近角时只有三条棱相交；跨过顶点的瞬间，同一个交点只数一次。":
        "逐条检查十二条棱的两端。两端在平面异侧时求交点，整条棱落在平面内时保留两个端点。将不同交点沿边界依次连接。转动空间图，右边沿法线观察的形状保持不变。"],
      ["area","从正面量出面积",cubeTour||centerCut?
        "中心截面对应 $t=3a/2$，六个顶点是六条棱的中点。正六边形边长为 $a/\\sqrt2$，面积为 $3\\sqrt3\\,a^2/4$。改动倾角后，用图中三角剖分重新求面积。":
        "将截面从一个顶点分成不重叠的三角形，再把面积相加。三维中每块面积为 $\\tfrac12\\lVert(\\mathbf b-\\mathbf a)\\times(\\mathbf c-\\mathbf a)\\rVert$。沿法线正视，边长和面积都保持原值。"],
    ]};
}
