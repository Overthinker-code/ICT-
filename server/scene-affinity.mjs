import { declaredChain, interceptTriangle } from "./affine-input.mjs";
import { discretePrompt, discreteSchema } from "./discrete-schema.mjs";
// A hint narrows *how to describe the first tool call*. Values, boundaries,
// equations and steps are extracted by the model and checked by the solver.
// Uncertain or competing fits retain the normal menu. A retry always reopens it.
const contracts = [
  [
    "levels",
    /折线|折点|分段直线|空心点|分段线性|piecewise.linear|open (?:circles?|dots?)/i,
    /函数|f\s*\(x\)|方程|实根|水平线|function|horizontal line/i,
    /端点|孤立|实心|空心|几个解|根的个数|实根|交点|解的个数|有.{0,4}解|取值范围|roots?|solutions?|intersect|open (?:circles?|dots?)/i,
  ],
  [
    "projections",
    /方块|正方体|积木|方砖|立方体|cubes?|blocks?/i,
    /正视|主视|正面看|front (?:elevation|view)/i,
    /右视|左视|侧视|从右|侧面看|side (?:elevation|view)/i,
    /堆|高度|数量|几[个块]|最[多少]|搭|图|height|number|stack/i,
  ],
  [
    "intersections",
    /(?:x\s*(?:\^\s*[2²]|²|\*\s*x)|二次函数|抛物线|quadratic)/i,
    /交点|相切|根的个数|实根|有.{0,4}解|无解|根数|重根|几个根|判别式|实数解|intersect|roots?|solutions?|tangent/i,
    /参数|变化|滑|移动|调|变动|图像|交点|临界|二次函数|判别式|parameter|vary|graph|move/i,
  ],
  [
    "field:charges",
    /点电荷|point charges?/i,
    /电场|场强|electric field/i,
    /坐标|数轴|共线|连线|原点|轴上|中点|方向|叠加|axis|direction|midpoint|position/i,
    /\d|[±+-]\s*q/i,
  ],
  [
    "field:wires",
    /直导线|直电流|直通电导线|straight (?:current[- ]carrying )?wire/i,
    /纸面|纸内|纸外|纸里|纸向|垂直屏幕|出纸|入纸|⊙|⊗|\b(?:screen|page)\b/i,
    /磁感应强度|磁场|magnetic field/i,
  ],
  ["discrete:index", /B\s*(?:\+|plus)\s*(?:树|tree)/i, /查找|查询|搜索|检索|路由|路径|search|lookup/i, /\d/],
  [
    "discrete:merge",
    /哈夫曼|赫夫曼|霍夫曼|最优合并|Huffman|optimal merge/i,
    /\d/,
    /权重?|频率|频次|代价|码长|编码|合并|weight|cost|codes?/i,
  ],
  [
    "discrete:portion",
    /占比|比例|百分比|百分数|份额|proportions?|percentages?/i,
    /份数|张数|例数|人数|件数|次数|数量|absolute count/i,
    /\d+\D+\d+\D+\d+\D+\d+/,
  ],
  [
    "discrete:dial",
    /间歇|分度|转盘|圆盘|等分轮|indexing|turntable|rotary|wheel/i,
    /等分|等份|格|齿|divisions?|sectors?/i,
    /每|步|推进|each|every/i,
    /角|方位|位置|圈|position|angle/i,
    /\d/,
  ],
  [
    "trace:paths",
    /网格|点阵|格点|棋盘|方格|格子|grid|lattice/i,
    /右|right/i,
    /下|down/i,
    /路径|走法|路[线径数]|多少条|几条|最短|计数|paths?/i,
    /\d/,
  ],
  [
    "trace:lcs",
    /最长公共子序列|最长共同子序列|\blcs\b|longest common subsequence/i,
    /[a-zA-Z]{2}.*[a-zA-Z]{2}|[“「‘"']|[、,]|\d/,
  ],
  [
    "chain",
    /导轨|滑槽|轨道上|straight guide|slider.*track/i,
    /连杆|刚性杆|双杆|两(?:根|条|段)杆|长度|杆长|臂长|links?|arm/i,
    /铰|关节|两解|装配|轴|支点|铰链|joint|pivot|hinge/i,
    /\d/,
  ],
  [
    "affine",
    /(?:一次函数|直线|线性关系|linear functions?|straight line)/i,
    /象限|斜率|截距|交点|平行|重合|旋转|quadrant|intersect|intercept|slope/i,
    /y\s*=|f\s*\(x\)\s*=|\d/i,
    /调|参数|变化|改变|拖|滑块|移动|从.{1,14}到|范围|vary|adjust|slider|move|parameter/i,
  ],
  [
    "affine",
    /反函数|inverse function/i,
    /[fx]\s*(?:\(x\))?\s*=\s*[+\-]?(?:\d+\.?\d*)?\s*\*?\s*x/i,
    /区间|定义域|domain|[\[［]/i,
  ],
  [
    "affine",
    /需求量?|买方|需求曲线|demand/i,
    /供给|卖方|供给曲线|supply/i,
    /税|移动|增加|变化|平移|拖动|调节|补贴|shift|tax/i,
    /\d.{0,8}[a-zA-Z]|[a-zA-Z].{0,8}\d/,
  ],

  [
    "span",
    /等腰|三角形|支架|两根.{0,6}杆|杆长|[杆棒]长|isosceles|triangle|struts/i,
    /跨距|支点.{0,4}距|底边|间距|两端.{0,5}距|base length|span\b/i,
    /腰长|腰为|等长|杆.{0,6}\d|边长|两边|两腰|支杆|length|sides/i,
    /\d/,
  ],
  [
    "trace:normalize",
    /(?:因果|遮挡|掩码|掩蔽|自回归|causal|mask)/i,
    /(?:位置|权重|得分|分数|行|logit|score)/i,
    /(?:注意力|softmax|attention)/i,
    /\d/,
  ],
  [
    "trace:series",
    /(?:依次|读数|记录|连续|逐[年月日周期]|每[天月年周]|sequence|series)/i,
    /(?:增量|差分|相比|多[少长]|变化量|增长量|相邻|哪.{1,5}最快|difference|increase)/i,
    /\d+(?:\.\d+)?\s*[,，、]\s*[-+]?\d+/,
  ],
  [
    "transmission:belt",
    /带轮|皮带|传动带|pulleys?|belt drive/i,
    /半径|直径|radius|radii|diameter/i,
    /传动|转[过角速动向]|主动|从动|转每分|转\/分|rpm|rotate|drive/i,
    /\d/,
  ],
  ["transmission:screw", /丝[杠杆]|螺杆|螺母|lead screw/i, /螺距|导程|pitch/i, /转|旋|圈|turn/i, /\d/],
  [
    "motion",
    /(?:^|[^a-z])x(?:\s*\(\s*t\s*\))?\s*=\s*[^。;，、\n]+/i,
    /(?:^|[^a-z])y(?:\s*\(\s*t\s*\))?\s*=\s*[^。;，、\n]+/i,
    /(?:运动|轨迹|位移|速度|position|velocity|acceleration|trajectory)/i,
    /t|秒/i,
  ],
  ["linkage", /四(?:连)?杆|曲柄摇杆|four[- ]bar/i, /杆长|长度|机架|连杆|摇杆|曲柄|固定|length|crank/i, /\d/],
  [
    "chain",
    /机械臂|两(?:连|段)杆|二连杆|双杆|逆运动学|two[- ]link/i,
    /坐标|位置|目标|够到|能到|端点|末端|target|reach/i,
    /\d/,
  ],
  [
    "flight",
    /水平(?:射|流|喷|抛)|水平.{0,6}出口|horizontal(?:ly)?/i,
    /水(?:箱|面|位|流)|容器|小孔|光滑.{0,8}轨道|滑道|water|orifice/i,
    /高度|水头|孔|开口|离地|height/i,
  ],
  [
    "balance",
    /容量|上限|注满|装满|灌满|水池|水箱|capacity|tank/i,
    /流入|入水|进水|注入|注水|排水|流出|流走|放水|inflow|outflow|filling|drain/i,
    /每|分钟|小时|秒|速率|\/[hms]|rate|per /i,
    /\d/,
  ],
  ["profile", /凸轮|从动杆|推杆|cam\b/i, /转角|升程|位移|匀速|抬升|angle|lift/i, /\d/],
  [
    "profile",
    /功|位移|work\b/i,
    /力|force|F\s*[=-]/i,
    /均匀|线性|保持|分段|依次|折线|增至|增大到|减小到|linear|piecewise/i,
    /\d/,
  ],
  [
    "profile",
    /速度|velocity|v-t/i,
    /位移|路程|跑了多远|走了多远|displacement/i,
    /分段|加速.{0,20}匀速|折线|piecewise/i,
    /\d/,
  ],
  ["optics", /两.*(?:镜|反射)|双面镜|two.*mirrors/i, /夹角|角度|angle/i, /反射|出射|reflection/i, /\d/],
  [
    "trace:cache",
    /LRU|FIFO|最近最少|先进先出/i,
    /缺页|命中|访问|缓存|淘汰|替换|页框|cache|miss|evict/i,
    /\d/,
  ],
  [
    "trace:scan",
    /池化|卷积核|二维互相关|核矩阵|pooling|kernel|cross.correlation/i,
    /输[入出]|矩阵|行|窗口|步[长幅]|stride|matrix|input/i,
    /\d/,
  ],
  [
    "trace:window",
    /窗口|子串|子数组|window|substring/i,
    /连续|滑|宽度|滑窗|宽为|长度|步长|滑过|slid|consecutive/i,
    /种|不同|去重|最大|最小|求和|均值|平均|总和|distinct|sum|mean|maximum|minimum/i,
    /\d/,
  ],
  [
    "trace:grid",
    /\d\s*行|\d\s*rows?\b/i,
    /\d\s*列|\d\s*columns?\b/i,
    /编号|第.{0,9}号|下标|逐列|逐行|编排|index|numbered/i,
    /\d/,
  ],
  [
    "trace:arrange",
    /交换|入队|出队|入栈|出栈|压栈|弹栈|反转区间|对调|swap|enqueue|dequeue|push|pop\b/i,
    /位置|相邻|顺序|序列|排序|队|栈|数组|order|array|stack|queue/i,
    /\d|[a-z]\s*[,，、]/i,
  ],
  [
    "trace:cycle",
    /信号|循环|轮流|轮转|交替|周期性|cycle|repeat/i,
    /每[一二两三四五六七八九十\d\s]*(?:秒|拍|时|分|天|日|次|格|步|轮)|逐秒|轮换|every (?:step|second|day)|tick/i,
    /→|依次|轮流|顺序|切换|循环|周期性|repeat|cycle/i,
    /\d/,
  ],
];
const stop =
  /别画|(?:不要|不做|不用|不需|无需).{0,5}(?:图|画|交互|演示)|只(?:给|列|输出|要)(?:结论|答案|步骤|表格|公式|代码)|不要(?:画|图|演示|可视化|直接)|不用(?:画|图|动画|实验)|缺什么|缺哪些|给提示|是否(?:充分|足够)|能否确定|请(?:编写|写出)(?:代码|程序)|伪代码|复杂度|text.only|no (?:plot|chart|graph)/i;
const gesture =
  /拖动|拖到|拖一|拖拽|手动|滑块|滑动|拉到|把.{0,15}改[为到成]|换成|调[成到低高]|能调|可调|可交互|交互式|联动|逐(?:个|帧|次|拍|步|秒|格|段)|一步[步一]|点亮|动画|演示|回放|播放|滑给|移动|带着变|切换|[Ss]tep.by.step|animate|interactive|slider|drag/i;
const quantified = /[\d０-９]/;
const structured =
  /长[为是]|高[为是]|底[为边]|坐标|角度|半径|方向|速度|[A-Za-z]\s*=|[\d一二两三四五六七八九十]\s*(?:[°%]|米|秒|分|排|列|行|天|组|个|次|圈|格|厘米|毫米|千克|克|升|牛|焦|帕|元|km|cm|mm|ms|m\b|s\b|g\b|N\b|Hz|kg)|\d\s*[,，、×→]\s*\d/i;
const partialChange =
  /改[为成到]|换[为成]|改一下|重画|调[高低到成]|翻倍|减半|反向|逆序|继续画|再(?:把|加|试)|如果把|其余.{0,5}不[变动]|反过来|叠加|重复上一|保持.{0,16}其[他余]/;
const incompatible = {
  levels: /二次|曲线|圆弧|抛物线|三角函数|倒数|电压|合力|integral|parabola|quadratic/i,
  projections: /(?:左视|(?:允许|可以|可)悬空|空心|打孔|截面|截去|圆柱|棱锥|透视|perspective|overhang)/i,
  intersections:
    /三次|椭圆|双曲线|圆心|抛物运动|运动轨迹|根号|对数|三角函数|导数|定积分|阴影|切线方程|面积|分段|绝对值|反比例|\^[3-9]|[³⁴⁵]|[±√|]|\/\s*x|sin|cos|ln\(|log\(|piecewise|derivative|integral|area/i,
  field:
    /电势|功率|作功|运动轨迹|加速度|电场力|洛伦兹|库仑力|安培力|电磁感应|带电粒子|导体棒|电场做功|有限长|螺线管|随时间|电流变化|交流电|电偶极矩|介质|电荷密度|线圈|potential|acceleration|force|trajectory|time.dependent|\bfinite\b/i,
  "discrete:index":
    /插入|删除|分裂|重平衡|区间查询|范围查询|范围搜索|四阶|四层|insert|delete|range (?:scan|search)/i,
  "discrete:merge": /三叉|多叉|自适应|三元|动态编码|adaptive|ternary/i,
  "discrete:portion": /三组|三批|三个地区|置信|检验|复合增长|标准差|回归|合计|概率|贝叶斯/,
  "discrete:dial": /速度|速比|接触|传动比|凸轮|停歇角|加速|齿轮组|rpm|velocity/i,
  affine:
    /最高限价|价格上限|限价上限|价格下限|最低限价|二次|平方|圆|椭圆|抛物线|反比例|分段|切线|对数|三角函数|指数|二阶|双曲线|\^|²|sin\(|cos\(|1\s*\/\s*x|x\s*\*?\s*x|quadratic/i,
  span: /四杆|四连杆|对角线|动力学|受力|外接圆|内切圆|周长固定|铰链力|滑轮|三棱锥/,
  "trace:paths": /斜走|向上走|对角线|向左走|加权|传送门|骑士|环绕|diagonal|weighted/i,
  "trace:lcs": /连续子串|编辑距离|最长公共子串|三条|三个序列|substring|edit distance/i,
  "trace:series": /概率|百分比|复利|累计求和|加权/,
  transmission: /(?<!不|无|没有|忽略|不发生|不考虑|不允许)打滑|过载|同步齿|张力|卷扬|绳长/,
  motion:
    /碰撞|反弹|(?<!忽略|不计|不考虑|不受|没有|无|忽略空气|不计空气|不考虑空气|不受空气|没有空气|无空气)阻力|分段|变质量|旋转坐标|非惯性|碰到/,
  flight: /水位(?:渐|下|降|变)|斜抛|斜向|变水头|滑动摩擦/,
  balance: /浓度|混合|瞬时流速|水压|压强/,
  profile: /正弦|余弦|非线性|二次函数|反比/,
  optics: /坐标|端点|半透|焦距|凸|凹/,
  "trace:scan": /反转核|翻转(?:权重|卷积核)|有填充|非零填充|填充为\s*[1-9]/,
};
export function sceneAffinity(query, { editing = false, priorQuery = "" } = {}) {
  if (!query || query.length > 2200 || stop.test(query)) return null;
  const q = query
    .replace(/([a-zA-Z)])([²³⁴⁵⁶⁷⁸⁹])/g, "$1^$2")
    .normalize("NFKC")
    .replace(/−/g, "-");
  // A reference such as "把这个点封住" belongs to the selected experiment.
  // Do not treat a new standalone request as a revision merely for sharing a topic.
  const request = declaredChain(query);
  if (request) return { method: "compose_scene", protocol: "affine", kind: "pipeline" };
  const follow =
    priorQuery &&
    /还是|同样|改[为成]|拖|刚才|上面|继续|再把|沿用|依然|不固定|仍|不变/.test(q) &&
    /截距|两轴|两坐标轴|斜率|三角形/.test(q) &&
    !/光线|光路|折射|透镜|反射|物理/.test(q) &&
    interceptTriangle(priorQuery);
  if (interceptTriangle(q) || (follow && !editing))
    return { method: "compose_scene", protocol: "affine", kind: "triangle" };
  if (editing && (partialChange.test(q) || follow || /更新刚才|封住|设为障碍|去掉障碍/.test(q)))
    return { method: "revise_scene" };
  const hits = new Set(
    contracts.flatMap(([method, ...tests]) =>
      tests.every((test) => test.test(q)) &&
      !(incompatible[method] ?? incompatible[method.split(":")[0]])?.test(q)
        ? [method]
        : [],
    ),
  );
  if (hits.size === 1) {
    const [protocol, kind] = hits.values().next().value.split(":");
    return { method: "compose_scene", protocol, ...(kind && { kind }) };
  }
  // For an open request let the planner choose the discipline and tool.
  // Do not force a visual for the mere presence of one number or a unit.
  if (gesture.test(q) && quantified.test(q) && structured.test(q)) return { interactive: true };
  return null;
}
// A transcript may narrow a pure local calculation, never opt in to
// retrieval, external calls, or editing an existing experiment.
export function sheetAffinity(question, source) {
  if (source?.sourceType!=="diagram_transcript" || stop.test(question))return null;
  const plan=sceneAffinity([source.excerpt,...source.observations].join("\n"));
  return ["levels","projections","intersections"].includes(plan?.protocol) ? plan : null;
}
export function stagePrompt(focus) {
  if (!focus?.method) return "";
  if (focus.method === "revise_scene")
    return "这次修改刚才的实验。请沿用 version 和原输入，只发变化项，按用户选中的状态继续。";
  const field = focus.protocol;
  if (focus.kind === "pipeline")
    return "用 compose_scene 的 affine.pipeline 逐层表示题设函数，按从内到外的实际运算次序，同一函数每用一次占一项。只传 title、affine.pipeline，自动求不动点。";
  if (focus.kind === "triangle")
    return "用 compose_scene 的 affine 直线族及 triangle:true。保留原斜率、截距与参数初值。可自由改变的截距未给范围时，演示区间包含零与初值的相反数。";
  if (field === "projections")
    return "用 compose_scene 的 projections，按视线方向列出每一列的最大高度。俯视图只传占位，说明前后排次序。";
  if (field === "levels")
    return "用 compose_scene 的 levels。完整保留折点、空心端点、孤立实心点和横线初值。程序按全部分界区间和分界点分别给出交点数，依此判断根数。";
  if (field === "intersections")
    return "用 compose_scene 的 intersections，保留原方程两边的二次、一次、常数项。只改变原题允许变化的系数，初值与范围覆盖关键位置。";
  if (field === "field")
    return (
      "使用 compose_scene 的 field，kind=" +
      focus.kind +
      "。按题设逐一填入场源坐标与带符号强度，不要用探测点代替场源。长度只用一套单位。没有具体强度时用相对值并注明。"
    );
  if (field === "discrete") return discretePrompt(focus.kind);
  if (field === "chain")
    return "用 compose_scene 的 chain 表示两个转动关节，lengths 按从基点到目标的次序。若目标受直线导轨约束必须给 rail 的两个端点，不可换成二维自由拖动；names 依次是固定点、中间铰点、目标点。";
  if (focus.kind === "paths")
    return "使用 trace 的 paths，shape 是格点的行列数；题中若按方格计数则两维各加一。从左上到右下，不传计数结果。";
  if (focus.kind === "lcs") return "使用 trace 的 lcs，a、b 按题目顺序原样传入，不传递推表或结果。";
  return (
    "本题适合在 compose_scene 中使用 " +
    field +
    (focus.kind ? "，其中 kind 选 " + focus.kind : "") +
    "。将题意转换为原始数据，按输入顺序保留每个条件。不要填入待求的结果。" +
    (field === "affine"
      ? "用同一个线性参数，m 与 b 只填数值或 [常数项,参数系数]。变斜率或截距用 parameter；固定映射用 domain。交点与象限由工具求。供需平移要使用同一组横纵坐标和单位。每单位税或补贴请用 wedge:true 形成价差，补贴用负数。"
      : field === "span"
        ? "只提供两条固定边的实际长度和底边范围。给了观察位置就用 initial 定位。超出可达范围的部分也要保留。"
        : field === "flight"
          ? "源高度 source 是距地水面或释放点的高度。移动出口时只给 source，已有出口高度才给 outlet，省略 sourceRange。sourceRange 仅在用户改变水面或释放高度时使用。"
          : field === "transmission"
            ? "传动比演示未给轴距时省略 distance，由工具标明示意。不可据此计算实际带长。角速度不是角位移，按相同时间的转角比讲解。丝杠没给旋向时只回答距离。"
            : field === "optics"
              ? "只给 angles 比较夹角，按出现次序填写。"
              : field === "motion"
                ? "位置的乘法必须写 *，幂次写 ^。时间窗包含问题中的时刻，times 按题意选取。"
                : field === "trace"
                  ? (focus.kind === "arrange"
                      ? "限定相邻交换的最少次数只传 items 和 target，不推演 operations。其它问题按原题操作次序传 operations。"
                      : "") +
                    "观察位置 at 从 1 开始。用户指定编号、窗口或时刻时让首屏定位到那里。cycle 指定时刻 t 对应 at=t-start+1，不能直接用时刻作位置。"
                  : field === "profile"
                    ? "把每次变化的起点与终点连成完整折线。"
                    : "")
  );
}

// Build a smaller view, never mutate the shared tool or its nested properties.
// Only self-contained protocols may replace the first-pass menu.
export function focusedDefinitions(focus, definitions, functions) {
  if (!focus?.method) return definitions;
  const match = definitions.find((d) => {
    const item = functions.get(d.function.name);
    return item?.server === "visual" && item.name === focus.method;
  });
  if (!match) return definitions;
  if (focus.method === "revise_scene") return [match];
  const { protocol } = focus;
  const schema = match.function.parameters;
  if (!Object.hasOwn(schema?.properties ?? {}, protocol)) return definitions;
  const properties = Object.fromEntries(
    ["title", "unit", protocol].filter((k) => schema.properties[k]).map((k) => [k, schema.properties[k]]),
  );
  if (protocol === "field") {
    const wires = focus.kind === "wires";
    const strength = wires ? "current" : "q";
    properties.field = {
      ...properties.field,
      required: ["kind", "sources"],
      properties: {
        kind: { type: "string", enum: [focus.kind] },
        sources: {
          type: "array",
          minItems: 1,
          maxItems: 5,
          items: {
            type: "object",
            required: ["x", strength],
            properties: { x: { type: "number" }, y: { type: "number" }, [strength]: { type: "number" } },
          },
        },
        probe: { type: "array", minItems: 2, maxItems: 2, items: { type: "number" } },
        ...(wires
          ? { currentUnit: { type: "string", enum: ["I", "A"] } }
          : { chargeUnit: { type: "string", enum: ["q", "C", "mC", "μC", "nC", "pC"] } }),
      },
    };
  }
  if (protocol === "discrete") properties.discrete = discreteSchema(focus.kind);
  if (focus.kind === "pipeline") {
    properties.affine = {
      type: "object",
      required: ["pipeline"],
      properties: {
        pipeline: {
          type: "array",
          minItems: 2,
          maxItems: 6,
          description: "按计算次序，最先作用的写在前面。",
          items: {
            type: "object",
            required: ["name", "m", "b"],
            properties: {
              name: { type: "string" },
              m: { type: "number", description: "斜率" },
              b: { type: "number", description: "截距" },
            },
          },
        },
      },
    };
  }
  if (protocol === "trace" && ["paths", "lcs"].includes(focus.kind)) {
    const paths = focus.kind === "paths";
    properties.trace = {
      type: "object",
      required: paths ? ["kind", "shape"] : ["kind", "a", "b"],
      properties: {
        kind: { type: "string", enum: [focus.kind] },
        ...(paths
          ? {
              shape: { type: "array", items: { type: "integer" }, description: "[行数,列数]，1 至 10" },
              blocked: {
                type: "array",
                items: { type: "array", items: { type: "integer" } },
                description: "封住的格点 [[行,列],…]，从1开始",
              },
            }
          : {
              a: { type: "string", description: "原序列一，1至12个字符" },
              b: { type: "string", description: "原序列二，1至12个字符" },
            }),
      },
    };
  }
  if (protocol === "flight") {
    properties.flight = {
      ...properties.flight,
      required: ["kind", "source"],
      additionalProperties: false,
      properties: {
        kind: { type: "string", enum: ["jet", "slide"] },
        source: { type: "number", description: "固定水面离地高度或固定释放高度 H" },
        outlet: { type: "number", description: "小孔或出口离地高度 h。未指定时省略，工具默认可拖动 h。" },
        compare: { type: "number", description: "原题用于比较的另一出口高度" },
        gravity: { type: "number", description: "题设重力加速度" },
        sourceRange: {
          type: "array",
          items: { type: "number" },
          minItems: 2,
          maxItems: 2,
          description:
            "仅在出口固定、用户明确改变液面或释放高度 H 时给出 H 的范围。移动小孔或恒定水面时禁填。",
        },
      },
    };
  }
  const parameters = { type: "object", required: ["title", protocol], properties };
  return [
    {
      ...match,
      function: {
        ...match.function,
        description: "根据题设搭建可交互场景，输入由求解器独立校验。只传题目中已知的条件。",
        parameters,
      },
    },
  ];
}
