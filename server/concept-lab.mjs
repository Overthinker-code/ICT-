import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash, randomInt } from "node:crypto";
import { z } from "zod";
import katex from "katex";
import { diceSupport, period } from "../labs/models.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";
import { createTurn } from "./model.mjs";

const numeric = "-?[0-9]+(?:\\.[0-9]+)?";
const metric = (label, unit = "") => ({ label, unit });
const demo = (kind, title, defaults, quantities, opening, steps, input = {}) =>
  ({ kind, title, defaults, quantities, opening, steps, input });

export function conceptLab(question) {
  const q = question.normalize("NFKC");
  if (!q || q.length > 450 || /(?:另外再|以及.*?的区别|对比.*?和.*?查找|高考|答案是否|证明题)/.test(q)) return null;
  if (/二分查找|binary search/i.test(q) && !/代码|python|javascript|复杂度证明|比较.*?线性/.test(q)) {
    const raw = q.match(/\[\s*-?\d+(?:\s*[,，]\s*-?\d+)*\s*\]/)?.[0];
    const items = raw ? raw.slice(1,-1).split(/[,，]/).map(Number) : [2,5,8,12,19,27,36,50];
    if ((!raw && q.includes("[")) || items.length > 24 || items.some((value,i)=>Math.abs(value)>10000 || (i>0&&value<items[i-1]))) return null;
    const target = Number(q.match(/(?:寻找|查找|找|目标(?:是|值为|为)?)[ ]*(-?\d+)/)?.[1] ?? items[Math.floor(items.length*.68)]);
    if (!Number.isSafeInteger(target) || Math.abs(target)>10000) return null;
    return demo("binary","二分查找",{target,step:0},{comparisons:metric("已比较"),candidates:metric("候选数")},
      "数组有序，所以与中点比较一次，就能确定哪一侧不可能包含目标。这一步让搜索范围大致减半。",
      [["compare","先和中点比较","按「下一步」。中点比目标小时，连同中点一起排除左侧，大于目标时排除右侧。"],
        ["finish","命中或排除完毕","继续推进。中点等于目标时停止，候选区间为空则查找失败。换一个不在数组里的数比较两种过程。"]],
      {items});
  }
  if (/月[球亮]|moon/i.test(q) && /自转|同一[面张]|公转|背面/.test(q) && !/求轨道|偏心率|摄动|日食|月食/.test(q)) {
    return demo("moon","月球为什么总以同一面朝向地球",{phase:0,spin:1,earthView:0},{},
      "月球在自转。它绕地球走一圈的同时也转了一圈，所以朝向地球的那一面大致保持不变。这是同步自转。",
      [["half","先看不自转","把月球拨到半圈位置。红点在太空中的朝向不变，此刻却到了地球看不见的一侧。"],
       ["sync","再看同步自转","保持半圈位置，切到同步自转。月面也转了半圈，红点重新朝向地球。演示使用圆轨道，时间和尺寸按示意比例。"]]);
  }
  if (/海陆风|海风|陆风/.test(q) && /吹|形成|白天|夜晚|昼夜|晚上|原理/.test(q) && !/台风|季风|数值预报/.test(q)) {
    return demo("breeze","海风与陆风",{hour:14,amplitude:7},
      {land:metric("陆地气温","°C"),sea:metric("海面气温","°C"),difference:metric("陆地减海面","°C")},
      "白天陆地通常比海面升温快，近地面从海向陆吹。夜里陆地降温快，海面相对较暖，近地面风向反过来。",
      [["day","白天：从海向陆","陆地上方暖空气上升，高空补偿气流由陆返海。看剖面下方的箭头，近地面气流吹向陆地。"],
       ["night","夜间：从陆向海","模拟切到凌晨 2 点。海面相对较暖，抬升的一端换到了海侧。气温是理想周期模型的示意值，真实风场还会受背景风影响。"]]);
  }
  if (/拍频|声波.*叠加/.test(q) && !/相位|振幅比|三列|三个频率/.test(q)) {
    const numbers = [...q.matchAll(new RegExp("(" + numeric + ")\\s*(?:Hz|赫兹)","gi"))].map(match=>Number(match[1]));
    if (numbers.length === 1 || numbers.length > 2 || numbers.some(n=>n<1||n>2000||!Number.isInteger(n))) return null;
    const [f1,f2]=numbers.length?numbers:[440,444];
    const difference=Math.abs(f1-f2);
    return demo("beat","两个频率叠加时的拍频",{f1,f2,detail:0},{frequency:metric("每秒起伏","Hz"),interval:metric("两次强音间隔","s")},
      difference ? f1+" Hz 与 "+f2+" Hz 的频差是 "+difference+" Hz，所以响度最强的位置每秒重复 "+difference+" 次。"
        : "两个声音频率相同，叠加后的振幅没有周期性的强弱变化，因此没有拍频。",
      [["envelope","先看包络的起伏","拖动或输入两个频率。一秒视图压缩了快速振动，只保留包络。相邻两个振幅峰的间隔等于频差的倒数。"],
       ["carrier","再看放大的声波","切到 12 毫秒窗口。两列等振幅正弦波有时同向加强，有时反向抵消。橙线是两波直接相加。"]]);
  }
  if (/公交|汽车|车上/.test(q) && /刹车|急停/.test(q) && /前倒|往前|惯性|前倾/.test(q) && !/力矩|重心|安全带|车厢长度|数值/.test(q)) {
    return demo("braking","公交车刹车时的惯性",{time:0,deceleration:4,busView:0},
      {busSpeed:metric("公交车速度","m/s"),offset:metric("人体相对车的位移","m")},
      "刹车让公交车先减速，人的身体还想保持原有速度。相对于车，人就向前移动。实际站立时，双脚随车减速，上半身更容易向前倾。",
      [["brake","地面上看到两种速度","在简化示意里，人体没有受到足以随车一起减速的水平作用。比较车的速度和人体原有的 8 m/s。"],
       ["relative","从车内看相对位移","固定公交车的位置再看。减速度越大，相同时间内身体相对车往前移动得越多。画布用于比较平移，站姿倾倒还受脚底摩擦与转动影响。"]]);
  }
  if (/单摆/.test(q) && /摆长|周期|两.{0,2}摆/.test(q) && !/大角度|重力加速度|阻尼|相撞|非线性/.test(q)) {
    const numbers=[...q.matchAll(new RegExp("(" + numeric + ")\\s*(?:米|m\\b)","gi"))].map(match=>Number(match[1]));
    if (numbers.length===1||numbers.length>2||numbers.some(n=>n<.2||n>4)) return null;
    const [left,right]=numbers.length?numbers:[1,4];
    return demo("pendulum","摆长怎样改变周期",{left,right,time:0},
      {leftPeriod:metric("左摆周期","s"),rightPeriod:metric("右摆周期","s"),ratio:metric("右摆 / 左摆")},
      "在小角度近似下，单摆周期是 $T=2\\pi\\sqrt{L/g}$。摆长从 "+left+" m 变为 "+right+" m，周期变为原来的 "+Number((period(right)/period(left)).toFixed(3))+" 倍。",
      [["compare","从同一角度释放","比较短摆和长摆。两摆从各自最大位移同时释放，计时不必依赖屏幕动画的帧率。"],
       ["after","看完长摆一个周期","跳到右摆做完一轮的时刻，看看左摆走了多少轮。摆长变为四倍时，摆动一次需要两倍时间。"]]);
  }
  if (/三门问题|蒙提霍尔|蒙特霍尔|Monty Hall/i.test(q) && !/主持人.{0,7}(?:随机开|不知道)|不一定开门|不是无条件/.test(q)) {
    const label=q.match(/(\d+|[三四五六七八九十])\s*(?:扇门|道门|门版本)/)?.[1];
    const count=label===undefined?3:/^\d+$/.test(label)?Number(label):"一二三四五六七八九十".indexOf(label)+1;
    if (!Number.isInteger(count)||count<3||count>12) return null;
    return demo("monty","换门能提高胜率吗",{trials:1000,chosen:0,seed:randomInt(1,2**30),sampleSeed:randomInt(1,2**30),stage:0,outcome:-1},
      {stayRate:metric("坚持的实测频率","%"),switchRate:metric("换门的实测频率","%"),stayWins:metric("坚持赢局","局"),switchWins:metric("换门赢局","局")},
      "在标准规则下，主持人知道奖品位置，每局一定打开恰好 " + (count-2) + " 扇没有车且未被你选中的门，只留下你选的门和另一扇。坚持的胜率是 $1/"+count+"$，换门的胜率是 $"+(count-1)+"/"+count+"$。",
      [["host","主持人开门之后","第一次选错的概率更大。选错时，主持人必须保留藏车的那扇门。选对时，换门才会输。"],
       ["compare","对照重复试验","点击换门或坚持体验一局。改变模拟次数，再按「重新抽样」，检查两种策略的频率是否逐渐接近理论值。"]],{doors:count});
  }
  if (/两[枚颗个]骰子|两个骰子/.test(q) && /至少.{0,7}(?:六|6)/.test(q) && /都(?:是|为)?(?:六|6)|两个.{0,5}(?:六|6)/.test(q) && !/不公平|不均匀|有偏|指定/.test(q)) {
    const {good,pairs}=diceSupport(6,6);
    return demo("dice","已知至少一个六",{filtered:0},{eligible:metric("条件内结果"),good:metric("两个六"),chance:metric("条件概率","%")},
      "答案是 $"+good+"/"+pairs.length+"$。已知「至少一个六」把样本空间从 36 对缩到 11 对，其中只有 (6,6) 同时满足两个都是六。",
      [["sample","先看所有点数组合","横纵两维分别对应两颗有区分的公平骰子。每格同样可能。"],
       ["condition","再把条件作为筛选","只保留第六行与第六列，交叉格只算一次。如果题意指定第一颗已经是六，才只剩六种可能。"]],{sides:6,face:6});
  }
  if (/供需|供给.*需求|需求.*供给|冰淇淋/.test(q) && /需求|供给|成本/.test(q) && /价格|均衡|销量|供需/.test(q) && !/\d|弹性系数|税率|垄断/.test(q)) {
    const withTemperature=/温度|高温|气温/.test(q);
    const defaults=withTemperature?{temperature:20,cost:0}:{demand:0,cost:0};
    return demo("market","需求和成本一起变化",defaults,{price:metric("均衡价格"),quantity:metric("均衡数量")},
      "需求上升会推高价格和成交量。成本上升使供给减少，推高价格但压低成交量。两种冲击一起出现时，价格会上升，成交量取决于两种变化谁更强。",
      [["base","先确认原来的交点",withTemperature?"这是一组教学参数。气温每升高 1 °C，示例需求曲线竖直上移 0.35 单位。单独升温时，交点向右上移动。":"图里采用等斜率的线性供需示例，读数用于对照。单独增加需求，交点向右上移动。"],
       ["both","分别比较两种冲击","需求和成本同幅变化时，这个示例里数量不变。让一侧变化更大，看看成交量往哪边走。"]]);
  }
  if (/\b(?:attention|transformer)\b|自注意力|注意力机制/i.test(q) && !/反向传播|梯度|flashattention|源码|训练/.test(q)) {
    const cat=/小猫喝水/.test(q);
    const sentence = cat ? "小猫喝水，因为它渴了" : q.match(/[「“]([^」”]{4,50})[」”]/)?.[1];
    const words=sentence&&[...new Intl.Segmenter("zh",{granularity:"word"}).segment(sentence)]
      .filter(item=>item.isWordLike).map(item=>item.segment);
    if (sentence && (words.length<2||words.length>12)) return null;
    const tokens = cat?["小猫","喝水","因为","它","渴了"]:words||["学生","读","书"];
    const values = cat?[[1,0],[0,1],[0,0],[.25,0],[0,.7]]:tokens.map((_,index)=>[(index+1)/tokens.length,1-index/tokens.length]);
    const scores = cat?[2.4,.5,0,.3,1.1]:tokens.map((_,index)=>index===0?2:0);
    return demo("attention","词语之间怎样分配注意力",
      {temperature:1,...Object.fromEntries(scores.map((score,i)=>["score"+i,score]))},
      {component1:metric("输出向量 · 第一维"),component2:metric("输出向量 · 第二维"),total:metric("权重合计","%")},
      "当前词的查询向量 Q 与各词的键 K 匹配打分，再经 Softmax 变成和为 1 的权重，最后对各词的值向量 V 做加权求和。这里的两维值向量和分数是教学示例。",
      [["equal","同分时怎样汇总","把所有分数设为相同，权重平均分配，输出正好是各值向量的平均值。"],
       ["focus","一个词得分升高时","提高首词分数，其他词的权重会一起降低，输出向量偏向首词。温度越低，分布通常越集中。实际模型的指代结论还依赖上下文、多头及多层计算。"]],
       {tokens,values,query:cat?"小猫喝水，因为【它】渴了":sentence ? sentence+" · 示意查询" : "【学生】读书"});
  }
  return null;
}

const diagramTitle=z.string().trim().min(3).max(40);
const diagramOpening=z.string().trim().min(12).max(320);
const nodeLabel=z.string().trim().min(1).max(20);
const compareCell=z.string().trim().min(4).max(160);
const outline=z.discriminatedUnion("layout",[
  z.strictObject({
    layout:z.enum(["flow","causes"]),title:diagramTitle,opening:diagramOpening,
    steps:z.array(z.strictObject({label:nodeLabel,text:z.string().trim().min(8).max(220)})).min(2).max(5),
  }),
  z.strictObject({
    layout:z.literal("compare"),title:diagramTitle,opening:diagramOpening,
    subjects:z.tuple([nodeLabel,nodeLabel]),
    steps:z.array(z.strictObject({label:nodeLabel,left:compareCell,right:compareCell})).min(2).max(5),
  }),
]);
export function diagramCandidate(q, display) {
  if (q.length>250 || /高考|第.{1,5}题|证明|求解|解方程|定积分|微积分|微分.{0,8}积分|积分.{0,8}微分|导数|立体几何|截面|弹簧|碰撞|斜面|带电粒子|电磁|画函数|坐标|题图|查论文|新闻|今天|最新|代码|程序|翻译|写信|创作|[=＝]|\d{2,}/.test(q))
    return false;
  if (/一句话|简答|只要结论|^(?:你好|谢谢)|(?:的定义|翻译成|什么意思)[？?]?$/.test(q)) return false;
  const requestedDiagram=/(?:流程|因果|关系|概念|对照|比较)图/.test(q);
  const conceptualQuestion=/(?:为[什甚]么|怎样|怎么|如何).{0,22}(?:形成|工作|传递|循环|传播|执行|运行|发生|影响|降落|变色|变红|变黄|积累)|(?:工作|形成|演变|运行)原理|什么是.{1,22}[？?]?$|.{1,24}(?:有何区别|有什么区别|区别在哪|对比一下)(?:[？?，。]|$)|^[^？。]{1,28}为什么会[^？。]{1,14}[？?]$/;
  return display==="canvas" || requestedDiagram || conceptualQuestion.test(q);
}

function diagramFragments(text) {
  const parts = text.split(/(\$[^\n$]+\$)/g);
  return parts.filter(Boolean).map(part => {
    if (part.startsWith("$") && part.endsWith("$")) {
      try {
        return { math: katex.renderToString(part.slice(1,-1),{output:"mathml",trust:false,maxExpand:64,maxSize:16}) };
      } catch {
        return { text: part.slice(1,-1) };
      }
    }
    return { text: part.replace(/\*\*([^*]+)\*\*|`([^`]+)`/g,"$1$2") };
  });
}

export async function planDiagram(q, context, signal) {
  // OpenMAIC's interactive outline chooses a widget and reveals the initial
  // node. The app's other renderers handle quantitative and spatial scenes.
  const comparison = /并排|对照图|比较图|对比图|有什么区别|有何区别|区别在哪/.test(q);
  const flow = /流程图|按顺序|调用到返回/.test(q);
  const flowSchema = '流程或因果用 {layout:"flow" 或 "causes",title,opening,steps:[{label,text}]}。flow 按发生或依赖排顺序，causes 并列共同因素，title 写结果。';
  const comparisonSchema = '对照用 {layout:"compare",title,opening,subjects:["左边对象名","右边对象名"],steps:[{label,left,right}]}。每条 step 对照同一个维度，left 和 right 各解释一边。';
  const schema = comparison ? comparisonSchema : flow ? flowSchema : flowSchema+comparisonSchema;
  const next=createTurn({
    sessionId:context.id+"-diagram",query:q,history:[],memory:[],project:null,tools:[],
    signal,lesson:true,lessonGuide:"你为学习者设计互动教学图。严格只返回符合结构的 JSON 对象，直接以 layout 等字段开头，不加 reply、topic 或外层包装。"+schema
    +(flow?"本题有先后顺序，layout 写 flow。":"")
    +"opening 直接回答。每张图选 3–4 个节点或对照维度，label 2–20 字，解释写自然短句。确需数学公式时，写在一对美元符号内。"
    +"纯文字更合适、必须运行数值模拟或关键条件不明时，输出 {}。不要输出代码、HTML 或图片链接。",
    instructions:context.user.instructions?"写作风格偏好："+context.user.instructions:"",
  });
  const result=await next([], { final:true, note:"只返回短图和讲解的 JSON。" });
  let parsed;
  const json=result.text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]??result.text;
  try {
    const value=JSON.parse(json);
    parsed=outline.safeParse(value?.diagram??value?.figure??value);
  } catch {}
  if(!parsed?.success || new Set(parsed.data.steps.map(step=>step.label)).size!==parsed.data.steps.length)
    return { usage:result.usage };
  const {title,opening,layout,steps}=parsed.data;
  const subjects=layout==="compare"?parsed.data.subjects:undefined;
  const narration=steps.map((step,index)=>[
    "s"+index,step.label,
    subjects?subjects[0]+"："+step.left+"　"+subjects[1]+"："+step.right:step.text,
  ]);
  const cards=steps.map(step=>subjects
    ? {...step,left:diagramFragments(step.left),right:diagramFragments(step.right)}
    : {...step,text:diagramFragments(step.text)});
  return { usage:result.usage, lab:demo("sequence",title,{step:0},{},opening,narration,{layout,steps:cards,subjects}) };
}

let assets;
export function buildConceptArtifact(lab) {
  assets??={
    css:readFileSync(new URL("../labs/canvas.css",import.meta.url),"utf8"),
    js:buildSync({entryPoints:[fileURLToPath(new URL("../labs/browser.mjs",import.meta.url))],
      format:"iife",bundle:true,write:false,target:"es2022",minify:true}).outputFiles[0].text,
  };
  const {kind,title,defaults,quantities,input}=lab;
  const data=JSON.stringify({kind,title,defaults,quantities,input}).replaceAll("<","\\u003c");
  return {
    server:"visual",tool:kind,title,topic:title,defaults,quantities,preferenceKeys:[],
    parameterKeys:Object.keys(defaults),measurementKeys:Object.keys(quantities),summary:lab.opening,
    scene:{type:kind,parameters:defaults,version:createHash("sha256").update(data).digest("hex").slice(0,20)},
    html:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+assets.css+'</style><body><main></main><script type="application/json" id="lab-data">'+data+'</script><script>'+assets.js+'</script></body></html>',
  };
}

export function conceptLesson(lab, id) {
  const steps=lab.steps.map(([key,title,text],index)=>({
    title,text,bindings:[id+"-v"+(index+1)],actions:[{kind:"plot",key}],labels:[title],
    checkpoint:index===0 && lab.kind!=="sequence",
  }));
  const answer=[lab.opening,...steps.map(({title,text,bindings})=>canvasCue(bindings[0])+"**"+title+"**\n"+text)].join("\n\n");
  return {steps,answer};
}
