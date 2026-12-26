import { createReadingText } from "../../labs/reading-text.mjs";
import { readFileSync } from "node:fs";
import { domainUtilities } from "./shared.mjs";
import { functionDomains } from "./functions.mjs";
import { probabilityDomains } from "./probability.mjs";
import { statisticsMath, sampleExtent, displayNumber } from "./statistics-core.mjs";
import { statisticsChart } from "./statistics-plot.mjs";
import { discreteDomains } from "./discrete.mjs";
import { planeDomains } from "./plane.mjs";
import { explorationDomains } from "./explorations.mjs";
import { scalarCompiler } from "../scalar-expression.mjs";
import { plotRelations } from "./relations.mjs";
import { constructionFrame } from "./plot-layout.mjs";
import { constructionDomain } from "./construction.mjs";
import { calculusDomain } from "./calculus.mjs";
import { cuboidPathDomain } from "./cuboid-path.mjs";
import { velocityDomain } from "./velocity.mjs";
import { polynomialTools, polynomialDomain } from "./polynomial.mjs";
import { mountMeasureRuler } from "./measure-ruler.mjs";
import { mountDomain } from "./view.mjs";
import { lessonTargets } from "../../shared/canvas-lesson.mjs";

const helpers=domainUtilities();
const families=[functionDomains,probabilityDomains,discreteDomains,planeDomains,explorationDomains];
const domains={},factoryByType={};
for(const make of families){
  const models=make(helpers);
  Object.assign(domains,models);
  for(const type of Object.keys(models))factoryByType[type]=make;
}
const configurable = { constructed_plot: constructionDomain, calculus: calculusDomain, polynomial_monotonicity:polynomialDomain, velocity_integral:velocityDomain, cuboid_surface_path:cuboidPathDomain };
export const domainTypes=[...Object.keys(domains), ...Object.keys(configurable)];
const specs={
  cuboid_surface_path:"正方体或长方体的一对体对角顶点沿表面最短路径，可折叠展开两邻面。正方体 inputs.cube=true 时 parameters.side；长方体给 length,width,height。unfold 从0至100，route 为0自动最短、1长+宽、2长+高、3宽+高；order 为0或1表示镜像面组。可给 inputs.endpoints=[A,G]、notation=letters/subscript/prime 和 unit。",
  velocity_integral:"由题给的一维速度 v(t)=at²+bt+c 求位移、路程及换向。parameters 给 a,b,c,time，inputs.interval=[起始秒,结束秒]。仅当题给速度单位时指定 inputs.unit=m/km/cm（长度单位）。",
  polynomial_monotonicity:"研究数值二、三次多项式 f=ax³+bx²+cx+d 的切线、导数符号、单调区间、驻点与极值。给齐 a、b、c、d（缺项填0），probe 为切点横坐标。只有题给有限闭区间时才传 inputs.domain=[L,R]，省略则在实数范围求解。",
  ellipse_foci:"中心在原点、长轴沿坐标轴的椭圆，rx、ry 分别为 x、y 方向半轴长，angle 为参数角（度）。拖动 P 观察焦半径之和。",
  parabola_line:"y=ax² 与 y=mx+b 的交点及判别式，给 a,m,b。可拖动截距。",
  stopping_distance:"先匀速再匀减速至停止的速度图。v 初速（米每秒），reaction 反应秒数，decel 减速度正值，time 观察时刻。",
  quadratic:"f=ax²+bx+c。必填 a,b,c。",
  reciprocal:"f=a/(x−h)+k。必填 a,h,k，x=h 永远排除。",
  log_criteria:"对 ln[x/(L−x)]+ax+b(x−L/2)³ 反求参数。当 f(x)>h 当且仅当 L/2<x<L 时，必填 target=h，width=L 默认为2。返回必需 a 及 b 范围，也给出 b=0 时 f′≥0 的最小 a。不必猜未知 a、b。",
  log_ratio:"f=ln[x/(L−x)]+ax+b(x−L/2)³，0<x<L。必填 a,b；width 表示 L（默认2）。",
  piecewise_linear:"inputs.pieces 为1–8段，每段 {slope,intercept,min?,max?,includeMin?,includeMax?}；公共端点须有唯一归属。",
  sample_statistics:"给 inputs.values（原始样本，直方图、箱线图与点列联动）或 inputs.points（[x,y] 数组，散点与最小二乘回归）的一项。1至256项。parameters.item 为从1计的原编号，bins 为1至20组。仅 values 可用 parameters.value 改所选一项。inputs.quartiles 默认 excludeMedian（奇数分半去中项），也可 includeMedian 或 linear。",
  sine_wave:"f=A sin(ωx+φ)+d 的曲线、周期、切线与相邻极值。参数 omega（必填或由读图恢复），amplitude、phase（弧度）、offset、probe 可选。由图反求：inputs.extrema=opposite_extrema（相邻峰谷） / same_extrema / consecutive_zeros；间距 gap 或 gapPi:[分子,分母] 及题给的 omegaSign=1/-1。对照两条由题给的正弦曲线时，在 inputs.reference 放固定参照的 {amplitude,omega,phase（弧度）,offset}，主曲线参数用 phasePi（初相/π）控制。",
  circle_line_distance:"点或圆心到原直线 ax+by+c=0 的距离、垂足、圆线交点。直线 a,b,c 必填，点用 cx,cy（若为圆可给 radius），或 inputs.circleEquation=[D,E,F] 表示原圆 x²+y²+Dx+Ey+F=0，自动配方。勿用额外三角形替代原圆和原直线。",
  circle_intersections:"两圆圆心、半径 x1,y1,r1,x2,y2,r2，计算相交/内外切/内含/重合与公共弦。",
  card_match:"双方各持1–8张牌，独立均匀不放回出牌，较大得1分。inputs.cardsA、cardsB 是等长数值数组。threshold 是甲至少得分。",
  urn_sample:"参数 red,blue,draws,threshold,replace（0不放回/1放回），可给 seenRed,seenBlue 作前次观察条件。",
  ap_partition:"非零公差数列删两项后能否精确覆盖。groups 为剩余组数，size 为每组项数（默认4），removeI,removeJ 是从1起的删项序号。最多22项。start、difference 可选。",
  unit_circle:"angle 为角度（°），同时看单位圆和正弦、余弦。",
  vector_complex:"必填 ux,uy,vx,vy；angle 为将 u 逆时针旋转的角度（°），计算旋转像、夹角、数量积与投影。",
  triangle_construction:"仅当题面给定或能推出实际三点时使用，不可用假设三角形代替原圆/直线。必填 ax,ay,bx,by,cx,cy，stage=0原图/1垂足/2内角平分，rotation 为绕 A 旋转的角度（°）。",
  calculus:"可视化微积分选此工具。inputs={expression,mode,domain,title?}。把 x0、h、a、b、n、sample 中当前模式允许的数值放在同级 parameters 中。expression 用 x 写原函数，显式乘法 *，支持 abs、sin、cos、sqrt、ln、exp 等。domain:[可观察下界,上界] 要覆盖题设，未指定函数时可选直观例子。四种 mode：integral（黎曼和、正负面积，参数 a,b 为题给上下限，n 为矩形数，sample 取 0 左、1 中、2 右）；derivative（割线、切线与不可导，参数 x0 为观察点、h 为间隔）；accumulation（专门演示从 a 到 x0 的面积、增量和基本定理，参数 a 为实际累积起点，x0 为当前上限，h 为条带宽度）；relationship（微积分入门或基本原理总览，一张图同时介绍导数、黎曼和、有向积分与累积率，支持全部参数。整体介绍优先选此模式；专门问基本定理、累积量或新增条带时再用 accumulation）。题给区间的端点和累积起点必须在 parameters 填写，勿用展示区间的默认值代替。读数、正负矩形、累积曲线由工具计算。询问路程与位移时用原题位置函数、保留真实时间区间。",
  constructed_plot:"当专用求解器无法完整表达任意函数、组合曲线或平面几何时，按本题构造。parameters 保存原题初值；inputs={title,window:[xmin,xmax,ymin,ymax],controls:{参数名:{label,min,max,step?}},curves:[{label,x?,y,min?,max?}],points:[{label,x,y,dragX?,dragY?}],segments:[{from,to}],readings:[{key,label,expression}]}。坐标和读数可写数字或表达式，显式乘号，支持 + - * / ^、sqrt、abs、ln、exp、sin、cos、tan、pi 等。曲线用 t（或 x）为自变量，省略 x 时横坐标=t；min/max 是该曲线 t 的区间。点的拖动轴必须引用同名参数，例如 x:'u',dragX:'u'；可省略任何用不到的数组。先从原题推导对象与读数，不凭图形近似猜精确等式。",
};
export const domainDescriptions=domainTypes.map(k=>k+" "+specs[k]).join("\n")+"\n四个函数类型均允许 level（水平线，默认0）、probe（探针横坐标）、inputs.relation=eq/gt/ge/lt/le、inputs.domain={min?,max?,includeMin?,includeMax?}。概率工具可指定 trials 和固定 seed。";
function suppliedModel(type,inputs,targets) {
  if(type==="sample_statistics")
    return probabilityDomains(helpers,inputs,{...statisticsMath(),number:displayNumber}).sample_statistics;
  return configurable[type]?.(helpers,inputs,targets)??(type==="sine_wave"?planeDomains(helpers,inputs).sine_wave:domains[type]);
}
export function evaluateDomain(type,parameters={},inputs={}) {
  if(!domainTypes.includes(type))throw Error("请确认所需的数学构造类型。");
  const model=suppliedModel(type,inputs,lessonTargets({type,inputs}));
  const defaults=helpers.readParams(model.fields,model.prepare?model.prepare(parameters,inputs):parameters);
  const state=model.solve(defaults,inputs,type==="calculus"?{verifiedRegions:true}:undefined);
  const readings=state.readings.filter(r=>Number.isFinite(r.value));
  const measurements=Object.fromEntries(readings.map(r=>[r.key,r.value]));
  const quantities={};
  for(const [key,field] of Object.entries(model.fields))quantities[key]={label:field.label,unit:""};
  for(const r of state.readings)quantities[r.key]={label:r.label,unit:r.unit};
  const {diagram,secondary,readings:_readings,zoom,legend,coordinates,...data}=state;
  return {...data,title:model.title,topic:"数学",measurements,defaults,parameterKeys:Object.keys(defaults),preferenceKeys:[],quantities,
    ...(type==="calculus" && {measurementKeys:state.readings.map(r=>r.key)})};
}
let style;
export function renderDomain(type,parameters,inputs={},result) {
  if(!domainTypes.includes(type))throw Error("未知的数学画布。");
  const factory=configurable[type];
  const targets=lessonTargets({type,inputs});
  const model=suppliedModel(type,inputs,targets);
  const samples=type==="sample_statistics";
  const hydrate=samples&&result?.defaults?result.defaults:parameters;
  const initial=!samples&&result?.defaults?result.defaults:helpers.readParams(model.fields,model.prepare?model.prepare(hydrate??{},inputs):hydrate??{});
  const config=JSON.stringify({type,initial,inputs,targets}).replaceAll("<","\\u003c");
  const browserFamily=factory
    ? "{[config.type]:("+factory+")(utilities,config.inputs,config.targets)}"
    : "("+factoryByType[type]+")(utilities"+(samples?",config.inputs,sampleTools":type==="sine_wave"?",config.inputs":"")+")";
  const sampleSupport=samples?"const sampleTools={...("+statisticsMath+")(),number:"+displayNumber+",extent:"+sampleExtent+"};":"";
  const sampleView=samples&&inputs.values?"("+statisticsChart+")(sampleTools,config.inputs.values,config.initial.value)":"null";
  style??=readFileSync(new URL("./view.css",import.meta.url),"utf8");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style></head><body><main><section class="instrument"><div class="caption"><h1 id="title"></h1><div class="view-options"><button type="button" id="reset">恢复题设</button><details><summary aria-label="画布外观" title="画布外观">外观</summary><label>配色 <select id="theme" aria-label="画布配色"><option value="paper">试卷白</option><option value="ink">深色</option></select></label></details></div></div><div class="formula" id="formula"></div><div id="plots"><canvas id="plot" tabindex="0" aria-label="数学交互图，拖动平移，滚动缩放"></canvas><div id="secondary-panel" hidden><p id="secondary-label"></p><canvas id="secondary" aria-label="联动图"></canvas></div></div><div class="tools"><div id="legend"></div><div class="actions"><button type="button" aria-pressed="false" id="animate" hidden></button><div id="zoom" hidden><button aria-label="缩小视野" id="out">−</button><button id="fit" title="恢复适配视野" aria-label="适配视野"><output id="scale"></output></button><button aria-label="放大视野" id="in">＋</button></div></div></div></section><p id="problem" role="status"></p><div id="metrics"></div><section id="controls"></section><details id="notes"><summary>计算依据</summary><div id="basis"></div></details></main><script>const readingText = (${createReadingText})();\nconst utilities=(${domainUtilities})();const config=${config};${(type==="polynomial_monotonicity"||type==="velocity_integral")?polynomialTools:factory?scalarCompiler:""};${type==="constructed_plot"?constructionFrame+";"+plotRelations:""};${sampleSupport}const family=${browserFamily};(${mountDomain})(config,family,utilities,${type==="constructed_plot"?mountMeasureRuler:"null"},${sampleView},readingText);</script></body></html>`;
}

// Return both canonical fields and constraints when the learner changes a dependent quantity.
// The caller keeps the unmodified original snapshot for reset.
export function reviseDomain(type,base,changes={},inputChanges) {
  const parameters={...base.parameters,...changes},inputs={...base.inputs,...inputChanges};
  if(type==="sample_statistics"){
    const replaced=inputChanges&&("values" in inputChanges||"points" in inputChanges);
    if(replaced){
      if(!("values" in inputChanges)){delete inputs.values;if(!("quartiles" in inputChanges))delete inputs.quartiles}
      if(!("points" in inputChanges))delete inputs.points;
      if(!("item" in changes)&&parameters.item>(inputs.values??inputs.points)?.length)parameters.item=1;
    }
    // A new selection reads its own observation. Never apply a previously
    // edited value to a different original index or a replacement sample.
    const moved="item" in changes&&changes.item!==(base.parameters.item??1);
    if((replaced||moved)&&!("value" in changes))delete parameters.value;
  }
  if(type==="sine_wave"){
    if(inputs.reference!==undefined){
      if("phase" in changes && !("phasePi" in changes))delete parameters.phasePi;
      if("phasePi" in changes && !("phase" in changes))delete parameters.phase;
    }
    const newGap=inputChanges&&("gap" in inputChanges||"gapPi" in inputChanges||"extrema" in inputChanges);
    if(newGap){
      if("gap" in inputChanges&&!("gapPi" in inputChanges))delete inputs.gapPi;
      if("gapPi" in inputChanges&&!("gap" in inputChanges))delete inputs.gap;
      if(!("omega" in changes))delete parameters.omega;
    }else if("omega" in changes) {
      for(const k of ["gap","gapPi","extrema","omegaSign"])delete inputs[k];
    }
  }
  if(type==="circle_line_distance"&&base.inputs?.circleEquation){
    const centerKeys=["cx","cy","radius"];
    if(inputChanges?.circleEquation){
      for(const k of centerKeys)if(!(k in changes))delete parameters[k];
    }else if(centerKeys.some(k=>k in changes)){
      const prior=domains[type].prepare(base.parameters,base.inputs);
      for(const k of centerKeys)if(!(k in parameters))parameters[k]=prior[k];
      delete inputs.circleEquation;
    }
  }
  return {parameters,inputs};
}
