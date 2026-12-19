import { triangleLesson, seriesLesson } from "./shape-series.mjs";
import { independentExplanation, presentationIntent, presentationMode, shortAnswerRequested } from "./subject-tools.mjs";
import { randomInt } from "node:crypto";
import { binarySearch, marketCeiling, period } from "../labs/models.mjs";
import { curveLesson, halfLifeLesson } from "./curve-lesson.mjs";
import { binaryInputs, doorInputs, recursionInputs } from "./discrete-inputs.mjs";
import { beatInput, brakingInput, pendulumInput, chineseNumber } from "./experiment-input.mjs";
import { attention } from "../labs/models.mjs";
import { statisticsLesson } from "./statistics.mjs";
import { perspectiveLesson } from "./perspective.mjs";
import { divisionLesson } from "./division.mjs";
import { cellMapLesson } from "./cell-map.mjs";
import { leafLesson } from "./leaf.mjs";
import { ecologyLesson } from "./ecology.mjs";
import { osmosisLesson } from "./osmosis.mjs";
import { rainbowLesson } from "./rainbow.mjs";
import { acidityLesson } from "./acidity.mjs";
import { growthLesson } from "./growth.mjs";
import { mirrorLesson } from "./mirror.mjs";
import { diceLesson } from "./dice-lesson.mjs";
import { interferenceLesson } from "./interference.mjs";
import { permutationLesson } from "./permutation.mjs";
import { lensLesson } from "./lens.mjs";
import { lunarLesson } from "./lunar.mjs";
import { lookupLesson } from "./lookup.mjs";
import { largeAngleLesson } from "./large-angle.mjs";
import { gasLesson } from "./gas.mjs";
import { eclipsesLesson } from "./eclipses.mjs";
import { sortingLesson } from "./sorting.mjs";
import { dissectionLesson } from "./dissection.mjs";
import { diffusionLesson } from "./diffusion.mjs";
import { mechanismCandidate } from "./mechanism.mjs";
import { workshopIntent } from "./workshop.mjs";
import { ridgeLesson } from "./journey.mjs";
import { stringsLesson } from "./strings.mjs";
import { lampsLesson } from "./lamps.mjs";
import { hydrogenLesson } from "./hydrogen.mjs";
import { machinesLesson } from "./machines.mjs";
import { bouncesLesson } from "./bounces.mjs";
import { pricingLesson } from "./pricing.mjs";
import { riverLesson } from "./river.mjs";
import { condensationLesson } from "./condensation.mjs";
import { tidesLesson } from "./tides.mjs";
import { neutralizationLesson } from "./neutralization.mjs";
import { projectionLesson } from "./projection.mjs";
import { fluidsLesson } from "./fluids.mjs";
import { progressionLesson } from "./progression.mjs";
import { routeLesson } from "./route-motion.mjs";
import { cartIntent, cartLesson } from "./cart-pendulum.mjs";
import { referenceFramesLesson } from "./reference-frames.mjs";
import { fluxLesson } from "./flux.mjs";
import { driveLesson } from "./drive.mjs";
import { dopplerLesson } from "./doppler.mjs";
import { samplingLesson } from "./sampling.mjs";
import { linkageLesson } from "./linkage.mjs";
import { windowLabLesson } from "./window.mjs";
import { expansionLesson } from "./expansion.mjs";
import { soundLesson } from "./sound.mjs";
import { accumulationLesson } from "./accumulation.mjs";
import { sliceLesson } from "./slice.mjs";
import { pivotLesson } from "./pivot.mjs";
import { liquidLesson } from "./liquid.mjs";
import { opticalBenchLesson } from "./optical-bench.mjs";
import { curveAreaLesson } from "./curve-area.mjs";
import { rollingRaceLesson } from "./rolling-race.mjs";
import { freeSurfaceLesson } from "./free-surface.mjs";
import { balanceLesson } from "./balance.mjs";
import { capillaryLesson } from "./capillary.mjs";
import { stomaLesson } from "./stoma.mjs";
import { unetLesson } from "./unet.mjs";
import { seasonsLesson } from "./seasons.mjs";
import { visualGoal, transformerLesson } from "./architecture.mjs";
import { instrumentIntent } from "./instrument-lesson.mjs";

import { unrelatedTask } from "./diagram-intent.mjs";

export { comparisonOutline } from "./diagram-format.mjs";
export { diagramCandidate } from "./diagram-intent.mjs";
export { planDiagram } from "./diagram-planner.mjs";
export { conceptSource, readConceptScene, refreshConceptView, buildConceptArtifact, conceptLesson } from "./concept-artifact.mjs";

const metric = (label, unit = "") => ({ label, unit });
const demo = (kind, title, defaults, quantities, opening, steps, input = {}) =>
  ({ kind, title, defaults, quantities, opening, steps, input });

function breezeObservations(question) {
  if (!/摄氏|°\s*C|℃|\d\s*度|温度曲线|题给温度|给的数据|按我这组数据|不要演示值/i.test(question)) return /\d/.test(question)?null:undefined;
  const labels = /上午|下午|正午|白天|日间|白昼|中午|深夜|夜晚|凌晨|夜间|晚上/g;
  const boundaries = [...question.matchAll(labels)];
  const sample = {};
  for (const [i, match] of boundaries.entries()) {
    const phase = /深夜|夜晚|凌晨|夜间|晚上/.test(match[0]) ? "night" : "day";
    const clause = question.slice(match.index + match[0].length, boundaries[i+1]?.index);
    const fields = [...clause.matchAll(/(陆地|海面|海水|海洋)(?:温度|气温)?\s*(?:[：:=为是]\s*)?([+\-−]?\d+(?:\.\d+)?)\s*(?:°\s*C|摄氏度|度)/gi)];
    if (!fields.length) continue;
    if (sample[phase]) return null;
    const values = {};
    for (const [, subject, text] of fields) {
      const key = subject === "陆地" ? "land" : "sea";
      if (Object.hasOwn(values,key)) return null;
      values[key] = Number(text.replace("−","-"));
    }
    if (fields.length !== 2) return null;
    sample[phase] = values;
  }
  return sample.day && sample.night ? sample : null;
}

export function conceptLab(question, previous) {
  let q = presentationIntent(question.normalize("NFKC"));
  if (!q || q.length>450 || shortAnswerRequested(q) || /高考|证明题|只要结论|只用文字/.test(q))return null;
  if (unrelatedTask.test(q) || !independentExplanation(q) || presentationMode(q)==="text") return null;
  const cart = cartLesson(q,previous);
  if (cart || cartIntent(q)) return cart ?? null;
  const windowScene=windowLabLesson(q,previous);
  if(windowScene)return windowScene;
  if (instrumentIntent(q)) return null;
  const goal = visualGoal(q,previous);
  if (goal==="transformer") return transformerLesson(q,previous);
  const linkage=linkageLesson(q,previous);
  if(linkage)return linkage;
  const unet=unetLesson(q,previous);
  if(unet)return unet;
  if (goal==="network" || goal==="compare") return null;
  const experiment=stomaLesson(q,previous) ??
    capillaryLesson(q,previous) ??
    balanceLesson(q,previous) ??
    freeSurfaceLesson(q,previous) ??
    progressionLesson(q) ??
    routeLesson(q) ??
    triangleLesson(q) ??
    seriesLesson(q) ??
    curveAreaLesson(question) ??
    rollingRaceLesson(q,previous) ??
    opticalBenchLesson(q,previous) ??
    liquidLesson(q,previous) ??
    pivotLesson(q,previous) ??
    sliceLesson(q,previous) ??
    accumulationLesson(q,previous) ??
    soundLesson(q,previous) ??
    expansionLesson(q,previous) ??
    samplingLesson(q,previous) ??
    dopplerLesson(q,previous) ??
    driveLesson(q,previous) ??
    fluxLesson(q,previous) ??
    referenceFramesLesson(q,previous) ??
    fluidsLesson(q,previous) ??
    projectionLesson(q,previous) ??
    neutralizationLesson(q,previous) ??
    tidesLesson(q,previous) ??
    condensationLesson(q,previous) ??
    riverLesson(q,previous) ??
    pricingLesson(q,previous) ??
    ridgeLesson(q) ?? bouncesLesson(q,previous) ??
    (mechanismCandidate(q)&&workshopIntent(q)&&/绳.{0,4}两端|对重/.test(q)?null:machinesLesson(q,previous)) ??
    hydrogenLesson(q,previous) ??
    lampsLesson(q,previous) ??
    stringsLesson(q,previous) ??
    diffusionLesson(q,previous) ??
    dissectionLesson(question,previous) ??
    sortingLesson(q,previous) ??
    eclipsesLesson(q,previous) ??
    seasonsLesson(q,previous) ?? mirrorLesson(q,previous) ?? lensLesson(q) ?? gasLesson(q) ?? lunarLesson(q) ??
    permutationLesson(q) ?? largeAngleLesson(q) ?? lookupLesson(q);
  if (experiment) return experiment;
  const division=divisionLesson(q);
  if(division)return division;
  const biology=leafLesson(q) ?? ecologyLesson(q) ?? cellMapLesson(q);
  if(biology)return biology;
  if (/均值|平均数|平均值|中位数/.test(q)) return statisticsLesson(q);
  const art=perspectiveLesson(q);
  if(art)return art;
  const rainbow=rainbowLesson(q);
  if(rainbow)return rainbow;
  const acidity=acidityLesson(q);
  if(acidity)return acidity;
  const growth=growthLesson(q);
  if(growth)return growth;
  const searchContext=previous?.kind==="binary" && /继续|上面|同一|列表|沿用|刚才|原来|上一次|还是|上一题|上个|之前|同样|same (?:array|list)/i.test(q) &&
    /查找|找|搜|目标|find|search/i.test(q) && !/[[\]、]|\d\s*,\s*[+-]?\d/.test(q) ? previous.input : null;
  if (previous?.kind==="pendulum" && /摆/.test(q) && /换|改|调/.test(q) && /米|cm|m\b/.test(q) && !/月球|地球|g\s*=/.test(q)) {
    q="单摆摆长，g="+(previous.defaults.gravity??9.81)+"，"+q;
  }
  if (previous?.kind==="attention" && /保留|原来|刚才|沿用|不变/.test(q) && /温度/.test(q) &&
      !/摄氏|°|开尔文|华氏|气体|体积|液体|压强|压力|温差|加热|冷却|放热|相变|热量|沸点|水温|气温|海风|陆风|热力学/.test(q)) {
    const temperature=Number(q.match(/温度\s*(?:改成|改为|调到|设为|降至|=|为)\s*(\d+(?:\.\d+)?)/)?.[1]);
    if (!(temperature>=.1 && temperature<=3) || previous.input.heads>1 || (q.match(/\d+(?:\.\d+)?/g)??[]).length!==1) return null;
    const { tokens,values }=previous.input;
    const scores=tokens.map((_,i)=>previous.defaults["score"+i]);
    const {weights}=attention(scores,values,temperature);
    const lesson=conceptLab("讲讲注意力机制");
    return {...lesson,input:previous.input,defaults:{...previous.defaults,temperature},
      opening:"沿用上张图的初始匹配分数 $["+scores.join(",")+"]$，温度设为 "+temperature+"。对每个分数先除以温度，再做 Softmax，首项的权重为 **"+Number((weights[0]*100).toFixed(3))+"%**。",
      steps:[["temperature","先核对这组权重","温度越小，不同分数经过缩放后的差距越大。"],...lesson.steps.slice(1)]};
  }
  if (!q || q.length > 450 || /(?:另外再|以及.*?的区别|对比.*?和.*?查找|高考|答案是否|证明题)/.test(q)) return null;
  if (/半衰期/.test(q) || previous?.input?.decay && /剩余|剩下|还剩|降至|降到|观察|沿用|调到/.test(q))
    return halfLifeLesson(q,previous);
  const wave=interferenceLesson(q,previous);
  if(wave)return wave;
  if (/蓝天|天空.{0,8}蓝|天为什么.{0,5}蓝|晚霞|夕阳|落日|日落|瑞利散射|blue sky|sky.{0,9}blue|sunset/i.test(q) &&
      /蓝|红|散射|颜色|blue|red|orange/i.test(q) && !/火星|雾霾|偏振|推导|证明|色温|折射|气溶胶|彩虹|mars|rainbow|\d|=/i.test(q)) {
    return demo("sky","天空与落日的颜色",{altitude:52, density:1},
      {air:metric("相对光程"), blue:metric("蓝光直射透过率","%"), red:metric("红光直射透过率","%")},
      "白天看向远离太阳的天空，你接收的主要是空气分子散射过来的光。短波蓝光偏离原路的概率更大。日落时看向太阳，光穿过更厚的大气，留在直射光里的红橙色占比就高了。",
      [["high","抬高太阳，看散射光","瑞利散射强度近似正比于 $1/\\lambda^4$。在这个简化模型中，450 nm 蓝光的散射强度约为 650 nm 红光的 4.4 倍。"],
       ["low","把太阳拖近地平线","斜射时光程变长，蓝光的直射透过率下降得更快。图中用两种波长做比较，天空配色示意变化，未计入云、尘埃和多次散射。"],
       ["vacuum","如果没有大气呢？","把大气密度降到零，两种直射光都能通过，也没有光被散射到其他方向，远离太阳的天空变暗。"]]);
  }
  if (searchContext || /二分查找|二分搜索|二分法.{0,6}(?:找|搜|查)|binary search/i.test(q)) {
    const parsed=binaryInputs(q,searchContext);
    if (!parsed) return null;
    const {target,...input}=parsed;
    const {prediction,english,mode,base,example}=input;
    const edge=mode==="first"?"左":mode==="last"?"右":"";
    const goal=mode==="first"?"first":mode==="last"?"last":"";
    const last=binarySearch(input.items,target,input).at(-1);
    const index=last.found?(last.best??last.mid)+base:null;
    if (english) return demo("binary","Binary search",{target,step:0},{comparisons:metric("Comparisons"),candidates:metric("Candidates")},
      (example?"Example. ":"")+"Search for "+target+" in the sorted array, counting from index "+base+". Each midpoint comparison rules out about half the remaining values."+
        (prediction?"":index===null?" This target is absent.":" The "+(goal?goal+" ":"")+"match is at index "+index+"."),
      [["start","Choose the midpoint",prediction?"Select the middle tile, rounding down when there are two choices.":"Press Next to compare the first midpoint."],
       ["compare","Narrow the interval","If the midpoint is smaller, keep the right half. If it is larger, keep the left half."],
       ["finish","Check the result",edge?"On a match, save the index and search the "+(mode==="first"?"left":"right")+" half for the "+goal+" match.":"Stop on a match. An empty interval without a match means the target is absent."]],input);
    return demo("binary",edge?"二分查找 · 最"+edge+"匹配":"二分查找",{target,step:0},{comparisons:metric("已比较"),candidates:metric("候选数")},
      (example?"用一组示例演示。":"")+"数组按升序排列，下标从 "+base+" 开始。找 "+target+(edge?" 最"+edge+"边的位置，相等时还要继续向"+edge+"查找。":" 时，每次比较都能让搜索范围大致减半。")+
        (prediction?"":index===null?"原数组里没有这个目标。":"本题"+(edge?"最"+edge+"侧":"命中")+"的下标是 "+index+"。"),
      [["start","先看候选区间",prediction?"从高亮范围中选出你预测的中点。若有两个中点，取左边那个。":"当前保留完整数组。按「下一步」做第一次比较。"],
       ["compare","用中点缩小区间","中点比目标小时，连同中点一起排除左侧。比目标大时，连同中点一起排除右侧。"],
       ["finish",edge?"确认最"+edge+"匹配":"命中或排除完毕",edge?"命中时记下下标，继续查"+edge+"半边。区间为空时，返回最后记住的下标。没有记录就说明目标不存在。":"中点等于目标时停止。候选区间为空则查找失败。更换目标可以验证两种结果。"]],input);
  }
  if (/月[球亮]|moon/i.test(q) && /自转|同一[面张]|公转|背面|same (?:side|face)|tidal lock|synchronous rotat/i.test(q) && !/求轨道|偏心率|摄动|日食|月食|eclipse|eccentric/i.test(q)) {
    return demo("moon","月球为什么总以同一面朝向地球",{phase:0,spin:1,earthView:0},{},
      (/阳光|太阳|黑暗|见光|照亮/.test(q)?"月球背面也有昼夜。「背面」指背向地球的一面。靠近新月时，背面的大部分恰好被太阳照亮。图中红点只标示地球能否看见它。":"")+"月球在自转。它绕地球走一圈的同时也转了一圈，所以朝向地球的那一面大致保持不变。这是同步自转。",
      [["half","先看不自转","把月球拨到半圈位置。红点在太空中的朝向不变，此刻却到了地球看不见的一侧。"],
       ["sync","再看同步自转","保持半圈位置，切到同步自转。月面也转了半圈，红点重新朝向地球。演示使用圆轨道，时间和尺寸按示意比例。"]]);
  }
  const coast=/海陆风|海风|陆风|海岸.{0,30}(?:剖面|气流|海陆温差)/.test(q) ||
    (/风向|风.{0,10}吹|吹.{0,5}风/.test(q) && /海面|海洋|海水|海上/.test(q) && /陆地|沙滩|岸边|海岸/.test(q));
  if (coast &&
      /吹|形成|白天|日间|风向|正午|深夜|夜晚|昼夜|晚上|原理|海岸|温差/.test(q) && !/台风|季风|数值预报/.test(q)) {
    const observations = breezeObservations(q);
    if (observations===null) return null;
    const differenceLabel = ({land,sea}) => land>sea?"近地面从海向陆":land<sea?"近地面从陆向海":"该模型下没有温差驱动";
    const observed = observations && Object.entries(observations).map(([slot, point]) =>
      (slot==="day"?"白天":"夜间")+"陆地 "+point.land+" °C、海面 "+point.sea+" °C，"+differenceLabel(point)).join("。");
    return demo("breeze", "海风与陆风", observations?{hour:12}:{hour:14,amplitude:7},
      {land:metric("陆地气温","°C"),sea:metric("海面气温","°C"),difference:metric("陆地减海面","°C")},
      observed ? observed+"。画布按题给的两个时点切换。"
        : "白天陆地通常比海面升温快，近地面从海向陆吹。夜里陆地降温快，海面相对较暖，风向反过来。图中温度来自理想周期模型。",
      [["day","白天：比较陆地和海面",observations?differenceLabel(observations.day)+"。对照图里的近地面风向。":"陆地上方暖空气上升，高空补偿气流由陆返海。"],
       ["night","夜间：重新比较温差",observations?differenceLabel(observations.night)+"。切换时保留题给的两组读数。":"海面相对较暖，抬升的一端换到了海侧。"]],{observations});
  }
  if ((/拍频|声波.*叠加/.test(q) || /音叉|两种声音|两个音/.test(q) && /忽强忽弱|一强一弱|时强时弱|音量.{0,8}(?:起伏|变化)|频率.{0,10}(?:接近|叠加)/.test(q)) && !/相位|振幅比|三列|三个频率/.test(q)) {
    const frequencies=beatInput(q);
    if(!frequencies)return null;
    const [f1,f2]=frequencies;
    const difference=Math.abs(f1-f2);
    return demo("beat","两个频率叠加时的拍频",{f1,f2,detail:0},{frequency:metric("每秒起伏","Hz"),interval:metric("两次强音间隔","s")},
      difference ? f1+" Hz 与 "+f2+" Hz 的频差为 "+difference+" Hz。合波的振幅包络每秒起伏 "+difference+" 次。"+(difference>12?"频差较大时，耳朵不一定能分辨出每一次起伏。":"")
        : "两个声音同为 "+f1+" Hz，相位差保持不变，合振幅不随时间起伏。拍频为 **0 Hz**，没有相邻强音的时间间隔。",
      difference ? [
        ["envelope","先看包络的起伏","绿色边界表示振幅包络。相邻两次最强振动的间隔为 $1/"+difference+"$ 秒。"+(difference>12?"图中截取了六个起伏周期。":"图中展示完整的一秒。")],
        ["carrier","再看放大的声波","切到 12 毫秒窗口，橙线是两波逐时刻相加的结果。两列波的相位差一直在变，拉长观察时间才能看清增强和减弱交替发生。"]
      ] : [
        ["envelope","观察水平的包络","两条绿色边界保持水平。频差为零，没有反复出现的强音峰，所以图中不显示间隔数值。"],
        ["carrier","区分快速振动和响度变化","图中两列波等幅、同相，橙色合波仍以 "+f1+" Hz 振动，振幅始终是单列波的两倍。试着把一个频率改动 2 Hz，再切回包络图看变化。"]
      ]);
  }
  if (/公交|汽车|车上/.test(q) && /刹车|急停/.test(q) && /前倒|往前|惯性|前倾/.test(q) && !/力矩|重心|安全带|车厢长度|数值/.test(q)) {
    const inputs=brakingInput(q);
    if(!inputs)return null;
    const {initialSpeed,deceleration}=inputs;
    const t=Math.min(1,initialSpeed/deceleration);
    return demo("braking","公交车刹车时的惯性",{time:0,initialSpeed,deceleration,busView:0},
      {busSpeed:metric("公交车速度","m/s"),offset:metric("人体相对车的位移","m")},
      "刹车让公交车先减速，人的身体还想保持原有速度。相对于车，人就向前移动。实际站立时，双脚随车减速，上半身更容易向前倾。",
      [["brake","地面上看到两种速度","设初速为 "+initialSpeed+" m/s，减速度为 "+deceleration+" m/s²。忽略人受到的水平力，第 1 秒末，车速为 "+Number((initialSpeed-deceleration*t).toPrecision(6))+" m/s，人体相对车前移 "+Number((initialSpeed*(1-t)+.5*deceleration*t*t).toPrecision(6))+" m。"],
       ["relative","从车内看相对位移","固定公交车的位置再看。减速度越大，相同时间内身体相对车往前移动得越多。画布用于比较平移，站姿倾倒还受脚底摩擦与转动影响。"]]);
  }
  if (/单摆/.test(q) && /摆长|周期|两.{0,2}摆/.test(q)) {
    const setup=pendulumInput(q);
    if(!setup)return null;
    const { left,right,gravity }=setup;
    const seconds=v=>period(v,gravity).toFixed(3);
    return demo("pendulum","摆长怎样改变周期",{left,right,gravity,time:0},
      {leftPeriod:metric("左摆周期","s"),rightPeriod:metric("右摆周期","s"),ratio:metric("右摆 / 左摆")},
      "在小角度近似下，单摆周期是 $T=2\\pi\\sqrt{L/g}$。取 $g="+gravity+"\\,\\mathrm{m/s^2}$，"+left+" m 和 "+right+" m 的两个摆，周期分别约为 "+seconds(left)+" s 和 "+seconds(right)+" s。右摆周期是左摆的 "+Number(Math.sqrt(right/left).toPrecision(5))+" 倍。",
      [["compare","从同一角度释放","拖动摆球改变绳长，观察两条曲线的峰间距。相同时间里，短摆完成的周期更多。"],
       ["after","让右摆走完一个周期","同一地点的重力加速度相同，所以 $T_右/T_左=\\sqrt{L_右/L_左}$。把一个摆的绳长改为另一个的四倍，观察周期比。"]]);
  }
  if (/递归|调用栈/.test(q) && /栈|可视化|交互|怎么|怎样|运行|调用到返回|演示/.test(q)) {
    const request=recursionInputs(q,/斐波那契|\b(?:fibonacci|fib)\b/i.test(q));
    if (!request) return null;
    if (request.kind==="permutation") {
      const {letters}=request;
      const count=[...letters].reduce((product,_,i)=>product*(i+1),1);
      return demo("recursion","全排列与回溯",{step:0},{generated:metric("已找到","种")},
        letters+" 中的 "+letters.length+" 个字符互不相同。每固定一位，就少一个可选字符，所以共有 $"+letters.length+"!="+count+"$ 种排列。",
        [["start","从空前缀开始","栈顶表示当前前缀。按输入顺序尝试每个还没使用的字符。"],
         ["call","做选择并入栈","在前缀末尾添加一个字符，用剩余字符继续递归。"],
         ["base","记录完整排列","没有字符可用时，把栈顶的完整排列记下来。"],
         ["return","回溯，换一个选择","撤销最后一次选择，回到上层试下一个字符。所有选择用尽时，继续向上返回。"]],{algorithm:"permutation",letters});
    }
    if (request.kind==="gcd") {
      const {a,b}=request;
      let x=a,y=b;
      while(y)[x,y]=[y,x%y];
      return demo("recursion","辗转相除的调用栈",{a,b,step:0},{},
        a+" 和 "+b+" 的最大公因数为 **"+x+"**。将第一个数写成第二个数的整数倍加余数。两个数的公因数也整除余数，反过来也成立，所以当 $b>0$ 时，$\\gcd(a,b)=\\gcd(b,a\\bmod b)$。",
        [["start","从原题出发","点击下一步，先展开最外层调用。"],
         ["call","用余数替换","第二个数不为零时执行取余，把第二个数和余数传给下一层。"],
         ["base","余数归零","第二个参数为零时，返回第一个参数。"],
         ["return","逐层返回","每一层直接把最大公因数交给上一层，直到回到原题。"]],{algorithm:"gcd"});
    }
    const {n}=request;
    if (request.kind==="fibonacci") {
      return demo("recursion","Fibonacci 的递归调用栈",{n,step:0},{},
        "这里用 $F(0)=0$、$F(1)=1$。当 $n\u003e1$ 时，先算 $F(n-1)$，再算 $F(n-2)$，把两个返回值相加。",
        [["start","从这一次调用开始","「下一步」逐条运行。栈中只显示还没有返回的调用。"],
         ["call","看父调用如何等待","先进入左子调用。左边返回后，父调用还要等待右子调用。"],
         ["base","到达递归基线","$F(0)$ 返回 0，$F(1)$ 返回 1。"],
         ["return","找出重复计算","同一个参数可能从不同分支进入多次。继续运行，对照每项的调用次数和最终答案。"]],
        {algorithm:"fibonacci"});
    }
    return demo("recursion","递归调用栈",{n,step:0},{},
      "用阶乘演示递归。每一次调用都占一个栈帧，直到 0! 返回 1，随后一层层乘上当前的 n 并释放栈帧。",
      [["start","开始调用","设定 n，按「下一步」观察第一次调用入栈。"],
       ["call","入栈：等待下一层","每一帧保留各自的 n。栈顶继续调用，下面的帧等待回传。"],
       ["base","基线：0! = 1","最深一层遇到基线条件，产生首个返回值 1。"],
       ["return","回传与弹栈","把收到的返回值乘上本层的 n，再弹出本层。最后回传到起点。"]]);
  }
  if(/红绿灯|交通信号灯/.test(q)&&/行人|人行横道/.test(q)&&/车辆|车流|直行|汽车/.test(q)&&
    !/\d|转弯|右转|左转|调度|规则|时间设置|配时|算法|法规|法律/.test(q)){
    return demo("signal","车辆与行人如何错开通行",{time:0},{},
      "把一段直行车道和横穿它的人行横道放在一起。车辆与行人的通行时间不重叠。图中用 12 秒演示一个周期，不代表实际路口配时。",
      [["green","车辆先行","前 5 秒，车辆显示绿灯，行人在路边等待。"],
       ["amber","预留清空时间","接着车辆显示黄灯 2 秒，示例中停止放行新车。等车辆信号转红、人行横道清空后再让行人通行。"],
       ["red","行人过街","第 7.5 秒开始放行行人，第 10.5 秒停止新行人进入，给已经进入的人留出过街时间。下个周期再放行车辆。"]],{crosswalk:true});
  }
  if (/红绿灯|交通信号灯/.test(q) && /循环|切换|状态|暂停|运行|交互|周期|分阶段/.test(q) &&
      !/\d|行人|车道|路口控制|调度|绿波/.test(q)) {
    return demo("signal","交通信号灯的循环",{time:0},{},
      "这个教学模型按绿灯、黄灯、红灯的顺序循环。可以播放观察，并在任意时刻暂停，或按「下一步」跳到灯色切换的时刻。",
      [["green","绿灯","绿灯亮时通行。计时结束后切到黄灯。"],
       ["amber","黄灯","黄灯提示即将进入禁止通行状态。倒计时结束后切到红灯。"],
       ["red","红灯","红灯亮时停止。计时结束后回到绿灯。"]]);
  }
  const doorGame = /(?:\d+|[三四五六七八九十])门问题|蒙提霍尔|蒙特霍尔|Monty Hall/i.test(q) ||
    /(?:\d+|[三四五六七八九十])\s*(?:扇|道)门/.test(q) && /(?:换门|换到|换一扇|改选)/.test(q) && /选|胜率|概率/.test(q);
  if (doorGame) {
    const request=doorInputs(q);
    if (!request) return null;
    const {count,opened,trials}=request,alternatives=count-1-opened;
    const explanation=alternatives===1
      ? "只留下你选的门和另一扇。坚持的胜率是 $1/"+count+"$，换门的胜率是 $"+(count-1)+"/"+count+"$。"
      : "还有 "+alternatives+" 扇未选且未开的门。坚持的胜率是 $1/"+count+"$，随机换门的胜率是 $\\frac{"+(count-1)+"}{"+count+"}\\times\\frac{1}{"+alternatives+"}=\\frac{"+(count-1)+"}{"+(count*alternatives)+"}$。";
    return demo("monty","换门能提高胜率吗",{trials,chosen:-1,seed:randomInt(1,2**30),sampleSeed:randomInt(1,2**30),stage:0,outcome:-1,swapped:0},
      {stayRate:metric("坚持的实测频率","%"),switchRate:metric("换门的实测频率","%"),stayWins:metric("坚持赢局","局"),switchWins:metric("换门赢局","局")},
      "假设奖品等概率在 "+count+" 扇门后，主持人知道奖品位置，每局一定打开 "+opened+" 扇没有车且未被你选中的门。"+explanation,
      [["host","主持人开门之后",alternatives===1?"第一次选错的概率更大。选错时，主持人必须保留藏车的那扇门。选对时，换门才会输。":"第一次选错的概率是 $"+(count-1)+"/"+count+"$。只有先选错，再从剩余 "+alternatives+" 个备选中换到藏车的门，换门才赢。两种策略可能都输。"],
       ["compare","对照重复试验","点击换门或坚持体验一局。改变模拟次数，再按「重新抽样」，检查两种策略的频率是否逐渐接近理论值。"]],{doors:count,opened});
  }
  if (/骰|色子/.test(q)) return diceLesson(q);
  if (/价格上限|最高限价/.test(q) && !/税|补贴|配给|非线性/.test(q)) {
    const numbers = q.replace(/[\s_]/g,"").replaceAll("−","-").match(/Q[sS]=(?:(\d+(?:\.\d+)?)\*?)?P(?=[，,。.;；、]|需求).*?Q[dD]=(\d+(?:\.\d+)?)-(?:(\d+(?:\.\d+)?)\*?)?P(?=[，,。.;；、]|让|$)/);
    const example = !numbers && !/[0-9=方程]|最低限价|供需函数|求|计算|几元|多少元|垄断|价格下限/.test(q.replaceAll("需求","")) && /限价|供需|短缺|均衡|供给|需求|影响/.test(q);
    if (numbers || example) {
      const [,s,a,d]=numbers || [null,2,12,1];
      const [supply,intercept,demand]=[Number(s??1),Number(a),Number(d??1)];
      if ([supply,intercept,demand].some(value=>value<=0||value>10000) || intercept/demand>10000) return null;
      const eq=marketCeiling(0,supply,intercept,demand).equilibrium;
      const specified=q.match(/(?:价格上限|最高限价|最高价|限价)\s*(?:设为|设置为|定为|为|是|等于|[=:：])?\s*(\d+(?:\.\d+)?)/);
      if (numbers && !specified && /\d/.test(q.replace(/[\s_]/g,"").replaceAll("−","-").replace(numbers[0],""))) return null;
      const cap=Number(specified?.[1] ?? Number((.6*eq).toPrecision(5)));
      if (cap>10000) return null;
      const initial=marketCeiling(cap,supply,intercept,demand);
      const f=value=>Number(value.toPrecision(6));
      const binding=cap<eq;
      return demo("ceiling","价格上限与市场短缺",{cap},
        {equilibrium:metric("自由市场均衡价"),price:metric("实际成交价"),supply:metric("供给量"),demand:metric("需求量"),shortage:metric("短缺量")},
        (example?"以一个简化市场为例，供给量为 $2P$，需求量为 $12-P$，其中 $P$ 是价格。限价只有低于均衡价时才会造成短缺。":"按题设供需方程，")+"自由市场的均衡价为 **"+f(eq)+"**。价格上限为 **"+f(cap)+"** 时，需求量为 "+f(initial.demand)+"，供给量为 "+f(initial.supply)+"，短缺量为 **"+f(initial.shortage)+"**。",
        [["given",specified?"先看题设中的限价":"先看低于均衡价的示例",
          "供需相等时，均衡价为 $"+intercept+"/("+supply+"+"+demand+")\\approx "+f(eq)+"$。"+
          (binding?"限价 "+f(cap)+" 低于均衡价，实际成交价受限。图中红线长度对应短缺量 $"+f(initial.demand)+"-"+f(initial.supply)+"="+f(initial.shortage)+"$。":
            "限价 "+f(cap)+" 没有压低实际成交价，供需仍在交点处平衡。此时不应把价格上限直接代入供需方程。")],
         binding?["free","对照高于均衡价的情形","把限价抬到均衡价以上。成交价回到供需交点，继续上调上限也不会引起短缺。"]:
           ["binding","对照低于均衡价的情形","把限价压到均衡价以下。在同一价格读取需求量和供给量，两者的横向间距就是短缺量。"]],
        {supply,intercept,demand});
    }
  }
  const osmosis = osmosisLesson(q);
  if (osmosis) return osmosis;
  if (/供需|供给.*需求|需求.*供给|冰淇淋/.test(q) && /需求|供给|成本/.test(q) && /价格|均衡|销量|供需/.test(q) && !/\d|弹性系数|税率|垄断/.test(q)) {
    if (/(?:供给和需求|供需|需求和供给).{0,5}(?:下降|减少|变少|降低)/.test(q)) {
      return demo("market","供给和需求同时下降",{demand:-3,cost:3},{price:metric("均衡价格"),quantity:metric("均衡数量")},
        "均衡数量下降，价格方向不确定。供给减少会抬高价格，需求减少会压低价格。哪种变化占上风，取决于两条曲线移动的幅度和斜率。",
        [["base","先看原来的交点","让两项变化都归零。绿线是需求，蓝线是供给。"],["both","让两条线同时左移","在这组等斜率示例里，需求下移和供给上移幅度相同，价格就不变。分别改变其中一个量，观察价格往哪边走。"]],{decrease:true});
    }
    if (/下降|减少|降低|增加供给|上调供给/.test(q)) return null;
    const withTemperature=/温度|高温|气温/.test(q);
    const defaults=withTemperature?{temperature:20,cost:0}:{demand:0,cost:0};
    return demo("market","需求和成本一起变化",defaults,{price:metric("均衡价格"),quantity:metric("均衡数量")},
      "需求上升会推高价格和成交量。成本上升使供给减少，推高价格但压低成交量。两种冲击一起出现时，价格会上升，成交量取决于两种变化谁更强。",
      [["base","先确认原来的交点",withTemperature?"这是一组教学参数。气温每升高 1 °C，示例需求曲线竖直上移 0.35 单位。单独升温时，交点向右上移动。":"图里采用等斜率的线性供需示例，读数用于对照。单独增加需求，交点向右上移动。"],
       ["both","分别比较两种冲击","需求和成本同幅变化时，这个示例里数量不变。让一侧变化更大，看看成交量往哪边走。"]]);
  }
  if (/\battention\b|自注意力|注意力(?:机制|头)|头注意力/i.test(q) && !/反向传播|梯度|flashattention|源码|训练|transformer/i.test(q)) {
    if (/点积|根号|缩放/.test(q)) {
      const dimension=Number(q.match(/(?:[dD](?:_?k)?|维度)\s*(?:=|为|是)\s*(\d+)/)?.[1]);
      const score=Number(q.match(/点积\s*(?:=|为|是)?\s*(-?\d+(?:\.\d+)?)/)?.[1]);
      if (!(dimension>=2&&dimension<=8192) || !Number.isFinite(score) || !score || Math.abs(score)>1000)return null;
      const lab=curveLesson({layout:"curve",title:"维度与缩放点积",
        opening:"$"+score+"/\\sqrt{"+dimension+"}\\approx "+Number((score/Math.sqrt(dimension)).toPrecision(6))+"$。若查询和键各分量独立、均值为零、方差为一，点积的方差随维度 $d$ 增长。除以 $\\sqrt d$ 能把方差拉回到一附近，降低 Softmax 过早饱和的风险。",
        x:{label:"键向量维度",min:1,max:dimension*2,initial:dimension,unit:""},y:{label:"缩放后的分数",unit:""},
        parameter:{label:"点积",min:-2*Math.abs(score),max:2*Math.abs(score),initial:score,unit:""},formula:"k/sqrt(x)",
        steps:[{label:"代入题设",text:"这里只考虑一个点积，还不能确定它的注意力权重。",at:dimension},
          {label:"比较不同维度",text:"固定原始点积，维度变大时缩放后的绝对值减小。",at:2*dimension}]});
      if(lab)lab.input.discrete=true;
      return lab;
    }
    // Count only numbers explicitly bound to a head count. Other numeric input
    // (scores, dimensions, temperatures) needs the full planner.
    const counts=[];
    const wordsForCounts="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen".split(" ");
    const counted=q.replace(/\b([a-z]+)(?=[ -](?:attention\s+)?heads?\b)/gi,
      word=>wordsForCounts.includes(word.toLowerCase())?String(wordsForCounts.indexOf(word.toLowerCase())):word);
    const remainder=counted.replace(/(\d+|[零〇一二两三四五六七八九十百]+)\s*(?:(?:个|种)?\s*(?:注意力\s*)?头(?!数)|-?\s*(?:attention\s+)?heads?\b)|(?:头数|(?:num[_ ]?)?heads?)\s*(?:为|是|=|:)\s*(\d+|[零〇一二两三四五六七八九十百]+)/gi,
      (_,before,after)=>{
        const word=before??after;
        counts.push(/^\d+$/.test(word)?Number(word):chineseNumber(word));
        return "#";
      });
    if (/\d|[.第负零至到~+−-]\s*#|[二三四五六七八九十两][到至或和与]|向量为|维度|为什么.*(?:位置|残差)|掩码|编码器|解码器|位置编码|分数(?:为|是|取)|温度(?:为|是|取|设)|矩阵乘法/.test(remainder)) return null;
    if (/(?:几|多少)个?(?:注意力)?头|头数.{0,4}(?:多少|几个)|[单双]头.{0,5}多头|多头.{0,5}[单双]头|[零一二三四五六七八九十两]个?(?:词|向量|分数|节点|维)|\bhow many heads/i.test(remainder)) return null;
    if (/单头/.test(q)) counts.push(1);
    if (/双头/.test(q)) counts.push(2);
    const heads=counts[0]??(/多头|多个头|不同头|multi[- ]?head/i.test(q)?2:1);
    if (!Number.isInteger(heads) || heads<1 || heads>8 || counts.some(n=>n!==heads)) return null;
    const quoted=[...q.matchAll(/[「“"‘]([^」”"’]+)[」”"’]/g)];
    if (quoted.length>1 || quoted[0]?.[1].length>50) return null;
    const sentence=quoted[0]?.[1];
    const cat=sentence ? /^小猫喝水(?:,?因为它渴了[。!]?)?$/.test(sentence) : /小猫喝水/.test(q);
    const words=sentence&&!cat&&[...new Intl.Segmenter("zh",{granularity:"word"}).segment(sentence)]
      .filter(item=>item.isWordLike).map(item=>item.segment);
    if (words && (words.length<2||words.length>12)) return null;
    const tokens = cat?["小猫","喝水","因为","它","渴了"]:words||["学生","读","书"];
    const values = cat?[[1,0],[0,1],[0,0],[.25,0],[0,.7]]:tokens.map((_,index)=>[(index+1)/tokens.length,1-index/tokens.length]);
    const scores = cat?[2.4,.5,0,.3,1.1]:tokens.map((_,index)=>index===0?2:0);
    const defaults={temperature:1,...(heads>1&&{head:0})};
    for (let h=0;h<heads;h++) {
      const peak=h%tokens.length;
      const level=2+Math.floor(h/tokens.length)*.7;
      scores.forEach((score,i)=>{
        const key=(h===0?"score":"head"+(h+1)+"Score")+i;
        defaults[key]=h===0?score:i===peak?Number(level.toFixed(1)):0;
      });
    }
    return demo("attention",heads>1?"多头注意力与词语权重":"词语之间怎样分配注意力",
      defaults,
      {component1:metric("当前头输出 · 第一维"),component2:metric("当前头输出 · 第二维"),total:metric("当前头权重合计","%")},
      (heads>1?"这里演示 **"+heads+" 个注意力头**。每个头独立打分、计算权重。为方便对照，实验共用一组二维值向量和一个温度。真实模型通常为各头分别学习查询、键和值的投影，最后拼接各头输出并做线性投影。\n\n":"")+"查询向量 Q 与各词的键 K 匹配打分，经 Softmax 得到和为 1 的权重，再对值向量 V 加权求和。图中使用教学数据，分数不代表真实模型对这句话的判断。",
      [...(heads>1?[["compare","切换注意力头","上方每组色块按词序显示一个头的权重，颜色越深，权重越大。选一个头，拖动某个词的分数。切换到其他头，它们的分数和输出保持不变。"]]:[]),
       ["temperature","先改变温度","固定匹配分数，把温度从 1 降低。最高分的词会占据更多权重。温度升高时，差距会缩小。"+(heads>1?"温度会同时影响所有头。":"")],
       ["equal","同分时怎样汇总","把所有分数设为相同，权重平均分配，输出正好是各值向量的平均值。这时再改变温度，权重也不会变。"],
       ["focus","一个词得分升高时","提高首词分数，其他词的权重会一起降低，输出向量偏向首词。温度越低，分布通常越集中。实际模型的指代结论还依赖上下文、多头及多层计算。"]],
       {tokens,values,heads,query:cat?"小猫喝水，因为【它】渴了":sentence ? sentence.replace(tokens[0],"【"+tokens[0]+"】") : "【学生】读书"});
  }
  return null;
}
