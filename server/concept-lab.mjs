import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash, randomInt } from "node:crypto";
import { z } from "zod";
import katex from "katex";
import { diceSupport, marketCeiling, period } from "../labs/models.mjs";
import { canvasCue } from "../shared/canvas-lesson.mjs";
import { createTurn } from "./model.mjs";

const numeric = "-?[0-9]+(?:\\.[0-9]+)?";
const metric = (label, unit = "") => ({ label, unit });
const demo = (kind, title, defaults, quantities, opening, steps, input = {}) =>
  ({ kind, title, defaults, quantities, opening, steps, input });

function breezeObservations(question) {
  if (!/摄氏|°\s*C|℃|温度曲线|题给温度|给的数据|按我这组数据|不要演示值/i.test(question)) return undefined;
  const labels = /上午|下午|正午|白天|中午|深夜|夜晚|凌晨|夜间|晚上/g;
  const boundaries = [...question.matchAll(labels)];
  const sample = {};
  for (const [i, match] of boundaries.entries()) {
    const phase = /深夜|夜晚|凌晨|夜间|晚上/.test(match[0]) ? "night" : "day";
    const clause = question.slice(match.index + match[0].length, boundaries[i+1]?.index);
    const fields = [...clause.matchAll(/(陆地|海面|海水|海洋)(?:温度|气温)?\s*(?:[：:=为是]\s*)?([+\-−]?\d+(?:\.\d+)?)\s*(?:°\s*C|摄氏度|度\b)/gi)];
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

export function conceptLab(question) {
  const q = question.normalize("NFKC");
  if (!q || q.length > 450 || /(?:另外再|以及.*?的区别|对比.*?和.*?查找|高考|答案是否|证明题)/.test(q)) return null;
  if (/二分查找|binary search/i.test(q) && !/代码|python|javascript|复杂度证明|比较.*?线性/.test(q)) {
    const raw = q.match(/\[\s*-?\d+(?:\s*[,，]\s*-?\d+)*\s*\]/)?.[0];
    const items = raw ? raw.slice(1,-1).split(/[,，]/).map(Number) : [2,5,8,12,19,27,36,50];
    if ((!raw && q.includes("[")) || items.length > 24 || items.some((value,i)=>Math.abs(value)>10000 || (i>0&&value<items[i-1]))) return null;
    const target = Number(q.match(/(?:寻找|查找|找|目标(?:是|值为|为)?)\s*(-?\d+)/)?.[1] ?? items[Math.floor(items.length*.68)]);
    const prediction = /先.{0,3}(?:猜|预测|点|选)|(?:预测|点选).{0,8}中点|每(?:步|轮).{0,10}作答/.test(q);
    if (!Number.isSafeInteger(target) || Math.abs(target)>10000) return null;
    return demo("binary","二分查找",{target,step:0},{comparisons:metric("已比较"),candidates:metric("候选数")},
      "数组有序，所以与中点比较一次，就能确定哪一侧不可能包含目标。这一步让搜索范围大致减半。",
      [["start","先看候选区间",prediction?"从高亮范围中选出你预测的中点，再看这一轮的比较和保留范围。":"当前保留完整数组。按「下一步」做第一次比较。"],
       ["compare","用中点缩小区间","中点比目标小时，连同中点一起排除左侧，大于目标时排除右侧。"],
       ["finish","命中或排除完毕","中点等于目标时停止。候选区间为空则查找失败。更换目标可以验证两种结果。"]],
      {items,prediction});
  }
  if (/月[球亮]|moon/i.test(q) && /自转|同一[面张]|公转|背面/.test(q) && !/求轨道|偏心率|摄动|日食|月食/.test(q)) {
    return demo("moon","月球为什么总以同一面朝向地球",{phase:0,spin:1,earthView:0},{},
      "月球在自转。它绕地球走一圈的同时也转了一圈，所以朝向地球的那一面大致保持不变。这是同步自转。",
      [["half","先看不自转","把月球拨到半圈位置。红点在太空中的朝向不变，此刻却到了地球看不见的一侧。"],
       ["sync","再看同步自转","保持半圈位置，切到同步自转。月面也转了半圈，红点重新朝向地球。演示使用圆轨道，时间和尺寸按示意比例。"]]);
  }
  if (/海陆风|海风|陆风|海岸.{0,30}(?:剖面|气流|海陆温差)/.test(q) &&
      /吹|形成|白天|正午|深夜|夜晚|昼夜|晚上|原理|海岸|温差/.test(q) && !/台风|季风|数值预报/.test(q)) {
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
  const fibonacci = /斐波那契|\b(?:fibonacci|fib)\b/i.test(q);
  if (/递归|调用栈/.test(q) && /栈|可视化|交互|怎么|怎样|运行|调用到返回/.test(q) && fibonacci &&
      !/记忆化|缓存|迭代|递推优化|自定义|定义为|源码|代码|复杂度|矩阵快速幂/.test(q) &&
      !/(?:fibonacci|fib)\s*\(\s*[^\d\s][^)]*\)|(?:fibonacci|fib)\s*\(\s*\d+\s*\)\s*=/i.test(q)) {
    const n = Number(q.match(/(?:fibonacci|fib)\s*\(\s*(\d+)\s*\)|斐波那契.{0,4}[（(]\s*(\d+)\s*[）)]/i)?.slice(1).find(Boolean) ?? 5);
    if (n > 7) return null;
    return demo("recursion","Fibonacci 的递归调用栈",{n,step:0},{},
      "这里用 $F(0)=0$、$F(1)=1$。当 $n\u003e1$ 时，先算 $F(n-1)$，再算 $F(n-2)$，把两个返回值相加。",
      [["start","从这一次调用开始","「下一步」逐条运行。栈中只显示还没有返回的调用。"],
       ["call","看父调用如何等待","先进入左子调用。左边返回后，父调用还要等待右子调用。"],
       ["base","到达递归基线","$F(0)$ 返回 0，$F(1)$ 返回 1。"],
       ["return","找出重复计算","同一个参数可能从不同分支进入多次。继续运行，对照每项的调用次数和最终答案。"]],
      {algorithm:"fibonacci"});
  }
  if (/递归|调用栈/.test(q) && /栈|可视化|交互|怎么|怎样|运行|调用到返回/.test(q) &&
      !fibonacci && !/汉诺塔|快排|二叉树|归并|尾调用|尾递归|互相调用|代码|源码|[a-z]+\(\s*\d+\s*\)\s*=/i.test(q)) {
    if (/[−.-]\d+\s*!/.test(q)) return null;
    const n = Number(q.match(/(\d+)\s*!/)?.[1] ?? q.match(/(?:factorial|fact)\s*\(\s*(\d+)\s*\)/i)?.[1] ?? 3);
    if (n>7) return null;
    return demo("recursion","递归调用栈",{n,step:0},{},
      "用阶乘演示递归。每一次调用都占一个栈帧，直到 0! 返回 1，随后一层层乘上当前的 n 并释放栈帧。",
      [["start","开始调用","设定 n，按「下一步」观察第一次调用入栈。"],
       ["call","入栈：等待下一层","每一帧保留各自的 n。栈顶继续调用，下面的帧等待回传。"],
       ["base","基线：0! = 1","最深一层遇到基线条件，产生首个返回值 1。"],
       ["return","回传与弹栈","把收到的返回值乘上本层的 n，再弹出本层。最后回传到起点。"]]);
  }
  if (/红绿灯|交通信号灯/.test(q) && /循环|切换|状态|暂停|运行|交互/.test(q) &&
      !/\d|行人|车道|路口控制|调度|绿波/.test(q)) {
    return demo("signal","交通信号灯的循环",{time:0},{},
      "这个教学模型按绿灯、黄灯、红灯的顺序循环。可以播放观察，并在任意时刻暂停，或按「下一步」跳到灯色切换的时刻。",
      [["green","绿灯","绿灯亮时通行。计时结束后切到黄灯。"],
       ["amber","黄灯","黄灯提示即将进入禁止通行状态。倒计时结束后切到红灯。"],
       ["red","红灯","红灯亮时停止。计时结束后回到绿灯。"]]);
  }
  const doorGame = /三门问题|蒙提霍尔|蒙特霍尔|Monty Hall/i.test(q) ||
    /(?:\d+|[三四五六七八九十])\s*(?:扇|道)门/.test(q) && /(?:换门|换一扇|改选)/.test(q) && /选|胜率|概率/.test(q);
  if (doorGame && !/主持人.{0,10}(?:随机开|不知道)|不一定开门|不是无条件|可能开出.{0,2}(?:车|奖品)/.test(q)) {
    const label=q.match(/(\d+|[三四五六七八九十])\s*(?:扇门|道门|门版本)/)?.[1];
    const count=label===undefined?3:/^\d+$/.test(label)?Number(label):"一二三四五六七八九十".indexOf(label)+1;
    const trials=Number(q.match(/(\d+)\s*(?:局|次)/)?.[1] ?? 1000);
    if (!Number.isInteger(count)||count<3||count>12||trials<1||trials>10000) return null;
    return demo("monty","换门能提高胜率吗",{trials,chosen:0,seed:randomInt(1,2**30),sampleSeed:randomInt(1,2**30),stage:0,outcome:-1},
      {stayRate:metric("坚持的实测频率","%"),switchRate:metric("换门的实测频率","%"),stayWins:metric("坚持赢局","局"),switchWins:metric("换门赢局","局")},
      "在标准规则下，主持人知道奖品位置，每局一定打开恰好 " + (count-2) + " 扇没有车且未被你选中的门，只留下你选的门和另一扇。坚持的胜率是 $1/"+count+"$，换门的胜率是 $"+(count-1)+"/"+count+"$。",
      [["host","主持人开门之后","第一次选错的概率更大。选错时，主持人必须保留藏车的那扇门。选对时，换门才会输。"],
       ["compare","对照重复试验","点击换门或坚持体验一局。改变模拟次数，再按「重新抽样」，检查两种策略的频率是否逐渐接近理论值。"]],{doors:count});
  }
  if (/两[枚颗个]骰子|两个骰子/.test(q) && /至少.{0,8}(?:六|6)/.test(q) && !/不公平|不均匀|有偏|指定/.test(q)) {
    const both = /都(?:是|为)?(?:六|6)|两个.{0,5}(?:六|6)/.test(q);
    const position = q.match(/第([一二12])[枚颗个]?(?:骰子)?\s*(?:是|为|掷出|得到|出现)?\s*(?:六|6)/)?.[1];
    const event = both ? "both" : /[一1]/.test(position??"") ? "first" : /[二2]/.test(position??"") ? "second" : null;
    if (!event) return null;
    const {good,pairs}=diceSupport(6,6,event);
    const outcome = event==="both"?"两个六":event==="first"?"第一枚为六":"第二枚为六";
    return demo("dice","已知至少一个六",{filtered:0},{eligible:metric("条件内结果"),good:metric(outcome),chance:metric("条件概率","%")},
      "答案是 $"+good+"/"+pairs.length+"$。已知「至少一个六」把样本空间从 36 对缩到 11 对，其中 "+good+" 个结果满足「"+outcome+"」。",
      [["sample","先看所有点数组合","横纵两维分别对应两颗有区分的公平骰子。每格同样可能。"],
       ["condition","再把条件作为筛选","只保留第六行与第六列，交叉格只算一次。深色格对应所求事件。"]],{sides:6,face:6,event});
  }
  if (/价格上限|最高限价/.test(q) && !/税|补贴|配给|非线性/.test(q)) {
    const numbers = q.replace(/[\s_]/g,"").replaceAll("−","-").match(/Q[sS]=(?:(\d+(?:\.\d+)?)\*?)?P(?=[，,。.;；、]|需求).*?Q[dD]=(\d+(?:\.\d+)?)-(?:(\d+(?:\.\d+)?)\*?)?P(?=[，,。.;；、]|让|$)/);
    if (numbers) {
      const [,s,a,d]=numbers;
      const [supply,intercept,demand]=[Number(s??1),Number(a),Number(d??1)];
      if ([supply,intercept,demand].some(value=>value<=0||value>10000) || intercept/demand>10000) return null;
      const eq=marketCeiling(0,supply,intercept,demand).equilibrium;
      const cap=Number(q.match(/(?:价格上限|最高限价|最高价)(?:为|是|等于|[=:：])\s*(\d+(?:\.\d+)?)/)?.[1] ?? Number((.6*eq).toPrecision(5)));
      if (cap>10000) return null;
      const initial=marketCeiling(cap,supply,intercept,demand);
      const f=value=>Number(value.toPrecision(6));
      return demo("ceiling","价格上限怎样造成短缺",{cap},
        {equilibrium:metric("自由市场均衡价"),price:metric("实际成交价"),supply:metric("供给量"),demand:metric("需求量"),shortage:metric("短缺量")},
        "按题设供需方程，自由市场的均衡价为 **"+f(eq)+"**。价格上限为 **"+f(cap)+"** 时，需求量为 "+f(initial.demand)+"，供给量为 "+f(initial.supply)+"，短缺量为 **"+f(initial.shortage)+"**。",
        [["binding","把价格上限压到均衡价以下","移动水平限价线。需求量和供给量在同一价格读取，两者的横向间距就是短缺量。"],
         ["free","把价格上限抬到均衡价以上","成交价回到供需交点。继续上调上限，实际成交价和短缺量都不变。"]],
        {supply,intercept,demand});
    }
  }
  if (/质壁分离/.test(q) && /植物|液泡|细胞壁/.test(q) && /盐水|溶液|渗透|浓度/.test(q) &&
      !/\d|求渗透压|求体积|精确测量|实验方案/.test(q)) {
    return demo("osmosis","植物细胞失水与质壁分离",{concentration:135,progress:0},
      {volume:metric("示意相对液泡体积","%")},
      "植物细胞放在外液浓度较高的溶液里，水经选择透过性膜净流向外液。液泡缩小、原生质体收缩，坚硬的细胞壁轮廓基本不变。图用归一化浓度和示意体积，体积和时间没有实测刻度。",
      [["concentrated","比较细胞壁与收缩的液泡","把浓度调高，观察水朝外移动。留心内膜与细胞壁逐渐分开时的空隙。"],
       ["dilute","把外液调稀","当示例外液浓度低于细胞初始等渗水平，净水流方向反过来。细胞壁限制膨胀幅度。"]]);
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
    const heads = /多头|多个头|不同头|两[个种]?头|multi.head/i.test(q) ? 2 : 1;
    if (heads>1&&/(?:[3-9]|\d{2,}|[三四五六七八九十])\s*个(?:注意力)?头/.test(q)) return null;
    const cat=/小猫喝水/.test(q);
    const sentence = cat ? "小猫喝水，因为它渴了" : q.match(/[「“]([^」”]{4,50})[」”]/)?.[1];
    const words=sentence&&[...new Intl.Segmenter("zh",{granularity:"word"}).segment(sentence)]
      .filter(item=>item.isWordLike).map(item=>item.segment);
    if (sentence && (words.length<2||words.length>12)) return null;
    const tokens = cat?["小猫","喝水","因为","它","渴了"]:words||["学生","读","书"];
    const values = cat?[[1,0],[0,1],[0,0],[.25,0],[0,.7]]:tokens.map((_,index)=>[(index+1)/tokens.length,1-index/tokens.length]);
    const scores = cat?[2.4,.5,0,.3,1.1]:tokens.map((_,index)=>index===0?2:0);
    return demo("attention","词语之间怎样分配注意力",
      {temperature:1,...Object.fromEntries(scores.map((score,i)=>["score"+i,score])),
        ...(heads>1&&{head:0,...Object.fromEntries(scores.map((_,i)=>["head2Score"+i,i===1?2:0]))})},
      {component1:metric("当前头输出 · 第一维"),component2:metric("当前头输出 · 第二维"),total:metric("当前头权重合计","%")},
      (heads>1?"这里有两个独立的教学注意力头，可以分别调分数，查看每个头自己的权重和输出。实际多头注意力再拼接各头输出，并做线性投影。":"")+"当前词的查询向量 Q 与各词的键 K 匹配打分，再经 Softmax 变成和为 1 的权重，最后对各词的值向量 V 做加权求和。这里的两维值向量和分数是教学示例。",
      [["equal","同分时怎样汇总","把所有分数设为相同，权重平均分配，输出正好是各值向量的平均值。"],
       ["focus","一个词得分升高时","提高首词分数，其他词的权重会一起降低，输出向量偏向首词。温度越低，分布通常越集中。实际模型的指代结论还依赖上下文、多头及多层计算。"]],
       {tokens,values,heads,query:cat?"小猫喝水，因为【它】渴了":sentence ? sentence+" · 示意查询" : "【学生】读书"});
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
    +"这些呈现只支持逐项切换阅读。用户需要运行数值模拟、根据输入实时计算、连续播放、先作答后判分，或关键条件不明时，输出 {}。不要承诺额外控件，不要输出代码、HTML 或图片链接。",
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
  const main= ["binary","recursion","signal"].includes(kind) ? "<main data-interactive-timeline>" : "<main>";
  return {
    server:"visual",tool:kind,title,topic:title,defaults,quantities,preferenceKeys:[],
    parameterKeys:Object.keys(defaults),measurementKeys:Object.keys(quantities),summary:lab.opening,
    scene:{type:kind,parameters:defaults,version:createHash("sha256").update(data).digest("hex").slice(0,20)},
    html:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+assets.css+'</style><body>'+main+'</main><script type="application/json" id="lab-data">'+data+'</script><script>'+assets.js+'</script></body></html>',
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
