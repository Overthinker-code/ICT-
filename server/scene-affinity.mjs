import { unsupportedBeam } from "./stage-imaging.mjs";
import { unsupportedSchedule } from "./schedule-source.mjs";
import { orderedCoordinates } from "./stage-origin.mjs";
import { declaredChain, interceptTriangle } from "./affine-input.mjs";
import { discretePrompt, discreteSchema } from "./discrete-schema.mjs";
// A hint narrows *how to describe the first tool call*. Values, boundaries,
// equations and steps are extracted by the model and checked by the solver.
// Uncertain or competing fits retain the normal menu. A retry always reopens it.
const contracts = [
  ["hoist",/定滑轮|阿特伍德|atwood/i,/(?:kg|千克|公斤)/i,/左|right/i,/右|left/i,/(\b[gG]|重力加速度)\s*(?:[取为是=]|约)*\s*\d/,/\d\s*(?:秒|s\b)/],
  ["springBed",/弹簧|压簧/,/压板|平板|板.{0,6}(?:竖直|下移)/,/弹力|支持力|反力|受力/,/间隙|隔|低|空隙|接触|压缩|受压/,/\d\s*(?:N|牛)/i],
  ["layers",
   /透明度|半透明|alpha|opacity/i,
   /底色|黑底|白底|背景|覆盖|叠加|图层|layer|composit/i,
   /RGB|颜色通道|通道值|重叠|source.over|混色/i],
  ["trace:topo",
   /先修|依赖图|依赖关系|前置任务|拓扑(?:排?序|排列)|有向无环图|\bdag\b|topological|prerequisite/i,
   /学期|几轮|几天|分层|顺序|拓扑|排程|先后|并行|有环|成环|order|layers?|semesters?/i,
   /先修|依赖|前置|节点|顶点|有向边|(?:[→←]|->)|depends|prerequisite|edges?/i],
  ["trace:sparse",
   /稀疏|有序下标|非零项|sparse|nonzero|非零元素/i,
   /点积|内积|交集|dot product|inner product|intersection/i,
   /下标|向量|索引|坐标|双指针|vector|tuple|indice/i],
  [
    "quotient",
    /(?:x\s*(?:\^\s*[2²]|²|\*\s*x)|[（(].*x.*[)）]|\\frac[^{}]*\{[^}]*x)/i,
    /(?:\/|÷|\\frac|分母|分式)/i,
    /约分|约去|约掉|消去|空心|缺口|间断|渐近|擦掉|零点|截距|定义域|去心|缺失|removable|asymptote|cancel|hole/i
  ],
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
  [
    "discrete:switches", /继电器|开关|保持|迟滞|滞回|回差|点亮|亮灭|熄灭|就亮|启停|报警|接通|hysteresis|relay|switch/i,
    /采样|传感器|阈值|依次|顺序|序列|读数|温度|测到|依序|samples?|sequence|readings?/i,
    /\d[\d.]*[,、，\s]+[-−]?\d/i,
  ],
  [
    "trends", /训练.{0,38}验证|验证.{0,38}训练|两(?:条|组|列|套).{0,6}(?:曲线|折线|序列|读数|走势)|多(?:条|组).{0,5}(?:折线|序列|曲线)|时序对照|train(?:ing)?[\s\S]{0,90}validation/i,
    /曲线|折线|趋势|对照|早停|恢复|最佳|阈值|变化|第.{0,3}轮|patience|epoch/i,
    /\d\s*[,，、\s]\s*[-+]?\d/
  ],
  [
    "slider", /杆|棒|梯子|直尺|梯长|剪叉|scissor|ladder|rod/i,
    /墙|剪叉|正交|垂直.{0,8}导轨|wall|scissor/i,
    /竖直|端点|两端|贴地|墙脚|滑动|下滑|底端|矩形|滑块|轨迹|slide|floor|width/i,/\d/
  ],
  [
    "discrete:draws",/抽|摸|取|draw|sample/i,/两[颗个次只枚张球件]|二[颗个次只枚张球件]|2\s*[颗个次只枚张球件]|twice|two draws/i,
    /放回|返回袋|再放进|放回去|replacement/i,/球|棋子|珠子?|硬币|卡片|小棒|纸条|瓶盖|签|筹码|marbles?|balls?|counters?/i,
    /概率|可能|容易|分支|机率|随机|probability|chance/i
  ],
  [
    "discrete:deque",/循环队列|环形队列|环形缓冲|双端队列|循环缓冲|环形数组|ring buffer|circular queue|\bdeque\b/i,
    /容量|下标|读|取|写|入队|出队|位置|空|满|push|pop|enqueue|dequeue/i,/\d/
  ],
  [
    "discrete:forest",/并查集|不相交集|union[- ]find|disjoint sets?/i,/合并|压缩|父指针|union|compress/i,/\d/
  ],
  [
    "discrete:heap",/小根堆|最小堆|小顶堆|大根堆|最大堆|大顶堆|(?:min|max)\s*heap|(?:min|max)-heap/i,
    /删除|删掉|取出|移除|插入|出堆|入堆|弹出|extract|pop|insert/i,/\d/
  ],
  [
    "discrete:mixture",
    /调匀|浓度|溶液|溶质|盐水|糖水|糖浆|混合液|果汁|牛奶|纯度|solution|mixture/i,
    /倒[出掉去]|抽[出去取]|取出|加入|换出|舀[出走去]|稀释|补水|补液|补回|pour|remove|replace|dilut/i,
    /\d/,
  ],
  [
    "discrete:parts",
    /分数|分走|取走|用掉|分掉|吃掉|剩下|还剩|再取|每.{0,7}一[段份]|等长|按.{0,8}(?:重量|质量|权重|比例)|fraction|of the rest/i,
    /分之|一半|\/\d|%|百分|质量|比重|\d+\.\d+|fraction/i,
    /带|长条|等分|分段|分给|分一分|画|图解|演示|可视|分成|strip|tape|diagram/i,
  ],
  [
    "discrete:marks",
    /数轴|一条线|一条直线|同一条[^。！？，,；;\n]{0,6}轴|number line/i,
    /(?:[-+]?\d+(?:[./]\d+)?)[、，,\s和与至]{1,4}[-+]?\d/,
    /小数|分数|排|大小|比|标出|标到|放在|指出|谁大|谁小|compare|order|mark/i,
  ],
  ["discrete:index", /B\s*(?:\+|plus)\s*(?:树|tree)/i, /查找|查询|搜索|检索|路由|路径|扫描|链扫|点查|between|range|search|lookup|scan/i, /\d/],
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
    "accumulation",
    /折线|分段线性|分段一次|分段直线|帐篷|三角波|绝对值函数|\|[^|\n]*[xtu][^|\n]*\||piecewise.linear|polyline/i,
    /移动|平移|窗|矩形|时间框|条带|竖条|区间|覆盖|拖动|滑动|moving|sliding/i,
    /面积|累计|积分|积累|位移|路程|integral|area|distance|displacement/i,/\d/,
  ],
  ["helix",/磁场|磁感应强度|magnetic field/i,
    /螺旋|螺距|平行.{0,38}垂直|垂直.{0,38}平行|helical|helix/i,
    /带电|电[荷量]|粒子|质子|电子|charged|particle/i,/\d/],
  ["helix",/螺旋线|空间螺线|helix/i,/螺距|pitch/i,/半径|radius/i,/周期|period/i,/\d/],
  ["imaging:parallel",
    /凸透镜|会聚透镜|正透镜|converging lens|convex lens/i,
    /平行光|平行(?:于)?(?:主光轴|光轴|主轴)|准直(?:光|束)|collimated (?:beam|light)|parallel (?:beam|light|rays)/i,
    /屏|墙|幕布|screen|wall/i, /焦距|焦点|聚焦|会聚|光斑|focal|focus|spot/i, /\d/],
  [
    "imaging",
    /凸透镜|会聚透镜|正透镜|converging lens|convex lens/i,
    /屏|屏幕|承接|screen/i,
    /焦距|物距|物屏|成像|清晰|看清|对焦|焦点|共轭|focus|image|focal/i,
    /\d/,
  ],
  ["trace:knapsack",
    /背包|knapsack/i, /0\s*[/\-]\s*1|每(?:件|种|项|个).{0,8}(?:一次|一件|至多|一个)|零一/i,
    /重量|质量|价值|weight|value/i, /容量|最多装|承重|正序|逆序|dp|capacity/i, /\d/],
  ["trace:border",
    /外圈|最外|外侧|外层|边框|周围一圈|边缘/i,
    /方格|格子|格|像素|棋盘/i, /涂|着色|留白|几格|多少格|圈|染色/i, /\d/],
  [
    "trace:binary",
    /二分(?:查找|搜索)?|lower[_ ]bound|upper[_ ]bound|binary search/i,
    /数组|下标|索引|左闭|右开|边界|第一个(?:不小于|不大于|大于|小于|严格低于)|首个|sorted|index|array/i,
    /\d/,
  ],
  [
    "trace:roundrobin",
    /时间片|round.?robin|轮转调度|\bRR\b/i,
    /进程|任务|调度|轮流|就绪|单核|CPU|process|jobs?/i,
    /\d/,
  ],
  [
    "trace:dijkstra",
    /dijkstra|迪杰斯特拉|迪克斯特拉|戴克斯特拉|最短(?:路径|路)|shortest path/i,
    /(?:有向|无向|权重|带权|边权|→|->|weighted|edges?\b)/i,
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
    /流入|入水|进水|注入|注水|排水|流出|流走|放水|流量|流速|入库|出库|充电|放电|存入|排出|补给|inflow|outflow|filling|drain|discharge/i,
    /每|分钟|小时|秒|速率|功率|流量|\/[hms]|rate|per /i,
    /\d/,
  ],
  ["profile", /凸轮|从动杆|推杆|cam\b/i, /转角|升程|位移|匀速|抬升|angle|lift/i, /\d/],
  [
    "profile",
    /功|位移|work\b/i,
    /施力|外力|推力|阻力|拉力|合力|力随|力与|力.{0,3}位移|force|F\s*[=-]/i,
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
  /别画|不画图|不出图|只(?:用|要|需)?(?:纯)?文字|(?:不要|不做|不用|不需|无需).{0,5}(?:图|画|交互|演示)|只(?:给|列|输出|要)(?:结论|答案|步骤|表格|公式|代码)|不要(?:画|图|演示|可视化|直接)|不用(?:画|图|动画|实验)|缺什么|缺哪些|给提示|是否(?:充分|足够)|能否确定|请(?:编写|写出)(?:代码|程序)|伪代码|复杂度|text.only|no (?:plot|chart|graph)/i;
// A local omission ("skip drawing the auxiliary lines") does not
// cancel a separate positive manipulation request. Keep the original
// request intact for generation, including the excluded element.
function declinesScene(query) {
  // A conditional UI notification is part of the experiment, unlike
  // asking the tutor for a hint. Preserve any separate opt-out clause.
  query = query.replace(/(?:时|之后|以后|一旦|若|当|则|就)(?:请|自动|在图上|在图中|及时|立即|要|就|能|再){0,3}给提示/g, "显示提醒");
  if (!stop.test(query)) return false;
  const parts = query.split(/[，,。；;！!？?\n]/u).map(s=>s.trim());
  const local = /^(?:但|但是|只是|另外|也)?(?:不要|不用|无需|不必|别)(?:再)?(?:画出?|绘制|显示|标出)(?!任何|所有|全部|图形?$|东西|画布|交互|动画|实验|演示|可视化|了|啦|吧|啊)[^，。；！？]{2,24}$/;
  const rest=parts.filter(s=>!local.test(s));
  if (rest.length===parts.length || rest.some(s=>stop.test(s))) return true;
  return !rest.some(s=>/拖动|滑块|联动|调到|可交互|切换/.test(s)) ||
    !rest.some(s=>/绘制|演示|画出|画一|画布|展示|作图|动画/.test(s));
}

const gesture =
  /拖动|拖到|拖一|拖拽|手动|滑块|滑动|拉到|把.{0,15}改[为到成]|换成|调[成到低高]|能调|可调|可交互|交互式|联动|逐(?:个|帧|次|拍|步|秒|格|段)|一步[步一]|点亮|动画|演示|回放|播放|滑给|移动|带着变|切换|[Ss]tep.by.step|animate|interactive|slider|drag/i;
// Explicit user gestures (e.g. "a button to reverse the order") are a
// stronger signal than whether the request contains a named physical unit.
const directControl = /(?:要|给|加|放|设|留|操作|做|用|可|能|想|让我|允许|试|演示|显示).{0,19}(?:滑块|按钮|开关|调节|拖动|单步|切一下|切换|回放|下一步|逐[个帧步]|一步一步|步进|动画)|(?:画出|圈出|标出|画清|画一下|画一画|画到|叠在).{0,26}(?:曲线|图像|结构|位置|节点|交点|方块|过程|轨迹|变化|路径|形状|箭头|向量|树|平面|连线|漏|图上)|(?:两条曲线|坐标轴|路径|交点|两种情况|过程|位置|变化).{0,16}(?:画清|画出|标出|显示|演示|画一下|标到|标出来)|(?:调整|调节|调到|推到|收至|拉至|收到|移动|减至).{0,15}(?:厘米|米|秒|cm|mm|[°%]).{0,32}(?:输入|试输|再试|拖|调|观察|看看)|(?:switch|step through|adjust|drag|scrub|slider)\b/i;
const quantified = /[\d０-９]/;
const structured =
  /长[为是]|高[为是]|底[为边]|坐标|角度|半径|方向|速度|[A-Za-z]\s*=|[\d一二两三四五六七八九十]\s*(?:[°%]|米|秒|分|排|列|行|天|组|个|次|圈|格|厘米|毫米|千克|克|升|牛|焦|帕|元|km|cm|mm|ms|m\b|s\b|g\b|N\b|Hz|kg)|\d\s*[,，、×→]\s*\d/i;
const partialChange =
  /改[为成到]|换[为成]|改一下|重画|调[高低到成]|翻倍|减半|反向|逆序|继续画|再(?:把|加|试)|如果把|其余.{0,5}不[变动]|反过来|叠加|重复上一|保持.{0,16}其[他余]/;
const incompatible = {
  hoist:/动滑轮|滑轮组|转动惯量为|斜面|碰撞|有质量的滑轮|克服摩擦|摩擦系数|等质量|质量相同|质量相等|滑轮质量(?:为|是|\d)|弹簧|绳长(?:为|是|约|\d)/,
  springBed:/串联|振动|悬挂|受拉|原长|自然长度|弹簧秤|动能|势能|斜面|转动|任意倾斜/,
  quotient:/根号|√|对数|sin|cos|ln\s*\(|x\s*\^\s*[3-9]|x³|分段函数|参数.*取值范围|阶导|积分|行列式/i,
  levels: /二次|曲线|圆弧|抛物线|三角函数|倒数|电压|合力|integral|parabola|quadratic/i,
  projections: /(?:左视|(?:允许|可以|可)悬空|空心|打孔|截面|截去|圆柱|棱锥|透视|perspective|overhang)/i,
  intersections:
    /约掉|约分|分母|分式|有理函数|缺口|间断|空心|去心|除去|不可取|\/\s*\([^)]*x|\\(?:d|t)?frac\{.*\}\{[^}]*x|三次|椭圆|双曲线|圆心|抛物运动|运动轨迹|根号|对数|三角函数|导数|定积分|阴影|切线方程|面积|分段|绝对值|反比例|\^[3-9]|[³⁴⁵]|[±√|]|\/\s*x|sin|cos|ln\(|log\(|piecewise|derivative|integral|area/i,
  field:
    /电势|功率|作功|运动轨迹|加速度|电场力|洛伦兹|库仑力|安培力|电磁感应|带电粒子|导体棒|电场做功|有限长|螺线管|随时间|电流变化|交流电|电偶极矩|介质|电荷密度|线圈|potential|acceleration|force|trajectory|time.dependent|\bfinite\b/i,
  "trace:arrange":/循环队列|环形队列|环形缓冲|双端队列|循环缓冲|环形数组|优先队列|ring buffer|circular queue|\bdeque\b/i,
  "discrete:switches":/延时|计时器|防抖|连续.{0,5}次|连续.{0,5}秒|冷却时间|脉宽|采样周期内|三态|随机|三档|debounce|delay|consecutive/i,
  "discrete:draws":/第三次|取三|抽三|三种颜色|三色|有偏|三类|多次抽|至少抽|每次加|两次都抽取两|三颗不同|每次取两|每次取2|conditional replacement/i,
  "discrete:deque":/强制覆盖|覆盖最早|覆盖最旧|淘汰最早|覆盖队头|无锁|多线程|原子操作|覆盖式|overwrite|atomic/i,
  "discrete:heap":/二项堆|斐波那契|可并堆|合并堆|左偏|底向上|建堆|堆排序|binomial|fibonacci|heapify|heap sort/i,
  "discrete:forest":/路径减半|路径分裂|带权|可撤销|回滚|持久化|删除|rollback|weighted/i,
  "discrete:marks": /函数|解集|不等|实根|坐标系|直线方程|场强|电荷|运动|轨迹|斜率|区间端点|绝对值|幂|对数|温度变化/,
  "discrete:parts": /纵轴|纵坐标|截断|柱[形状]图|条形图|饼图|均匀混合|抽出|补水|换水|倒掉|合做|工程队|补充|又加|增加|翻倍|概率|随机|利率|浓度|水箱|等比数列|切成.{0,9}(?:三角形|圆形|方形)|轨迹|分段函数|细胞|血|遗传/,
  "discrete:index":
    /插入|删除|分裂|重平衡|反向|倒序|降序|重复键|非唯一|[一二四五六七八九十0-24-9]\s*(?:阶|层)|insert|delete|duplicate|reverse|descending|split/i,
  "discrete:merge": /三叉|多叉|自适应|三元|动态编码|adaptive|ternary/i,
  "discrete:portion": /三组|三批|三个地区|置信|检验|复合增长|标准差|回归|合计|概率|贝叶斯/,
  "discrete:dial": /速度|速比|接触|传动比|凸轮|停歇角|加速|齿轮组|rpm|velocity/i,
  affine:
    /最高限价|价格上限|限价上限|价格下限|最低限价|二次|平方|圆|椭圆|抛物线|反比例|分段|切线|对数|三角函数|指数|二阶|双曲线|\^|²|sin\(|cos\(|1\s*\/\s*x|x\s*\*?\s*x|quadratic/i,
  trends:/预测未来|多项式拟合|非线性回归|残差图|置信区间|最小二乘|方差分析|插值多项式/,
  slider:/摩擦|动力学|受力|弹力|碰撞|角速度|加速度|速度|质量|斜墙|斜地|多级|双层|多层|转动惯量|转矩|滑轮|伸缩|套筒|friction|speed|acceleration/i,
  span: /四杆|四连杆|对角线|动力学|受力|外接圆|内切圆|周长固定|铰链力|滑轮|三棱锥/,
  "discrete:mixture": /反应|蒸发|扩散|摩尔|密度|饱和|沉淀|收缩|速率|连续流|每(?:秒|分钟|小时)|流量|diffus|reaction|evaporat|mol\b/i,
  accumulation:/二次|三次|抛物|正弦|平方|根号|椭圆|跳跃|断点|不连续|空心|(?:x|t)\s*\^|sin|cos|exp\s*\(|discontinuous/i,
  helix:/非匀强|非均匀|变化磁场|交变磁场|(?<!无|忽略)电场|电磁感应|相对论|重力场|non.uniform|electric field|relativistic/i,
  "imaging:parallel":unsupportedBeam,
  imaging:/^(?![\s\S]*(?:物距|物屏|蜡烛))[\s\S]*(?:平行光|平行(?:于)?(?:主光轴|光轴|主轴)|准直(?:光|束)|collimated (?:beam|light)|parallel (?:beam|light|rays))|凹透镜|厚透镜|组合透镜|两个?透镜|透镜组|色散|像差|非近轴|凹面镜|移动(?:物体|光屏)|concave|thick lens|two lenses/i,
  layers:/伽马校正|光谱|滤光片|正片叠底|滤色模式|非线性空间|sRGB.{0,6}(直接|编码)|multiply mode|screen mode/i,
  "trace:topo": /加权|带权|最短路|路径数|路径条数|工期分别|学分上限|(?:每学期|每轮|每天|同时)(?:最多|至多|只能|限|不超过)(?:选修|修|选|学|做|完成|执行|开)?\s*(?:[2-9]\d*|1\d+|[两二三四五六七八九十])|weighted|different durations|capacity limit/i,
  "trace:sparse":/逆序|降序|无序|重复下标|复向量|complex vector|descending|unsorted/i,
  "trace:binary": /旋转数组|无序|浮点二分|二分图|rotated|unsorted/i,
  "trace:knapsack": /分数背包|必须装满|恰好装满|可分割|多维背包|写.{0,3}(?:代码|程序)|fractional/i,
  "trace:border": /格点|顶点|交点|周长|行走|最短路|路径|障碍|对角线|填充核|卷积|坐标轴/i,
  "trace:roundrobin": {test:unsupportedSchedule},
  "trace:dijkstra":/负权边|负环|有负边|含负权|bellman|floyd|negative edge|negative cycle|有向无环图计数/i,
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
// An explicit request to depict the interaction of several quantities can
// stand alone without a recognised subject, special unit or known exercise.
export function quantitativeView(q) {
  if(declinesScene(q) || q.length>2200 || (q.match(/\d+(?:\.\d+)?/g)??[]).length<2)return false;
  // Accept an input range or a direct manipulation coupled with a requested
  // observation. Neither the discipline nor the name of the quantity matters.
  const operation = /(?:拖|调|拨|滑|拉|平移|挪动|改变|移动|拖拽)\s*(?:[A-Za-zα-ω]|.{1,10}(?:到|从|变|大小|位置|高度|角度))|(?:从|在|让|把).{0,32}\d.{0,8}(?:到|至|~|～|—).{0,15}(?:拖|调|变|滑|移|选)/i;
  const feedback = /实时|联动|观察|看[到看出]|想看|测量|显示|读[取出数]|图上|一起变|同步/;
  if (operation.test(q) && feedback.test(q)) return true;
  // Step-through timelines are direct manipulation, too. Require an
  // explicit visual medium so “逐步推导” stays a prose request.
  if (/(?:图|画布|动画|视图|演示)/u.test(q) &&
      /(?:可[以否]?|能|让.{0,3}|支持|请)?(?:逐.|单步|一步步|一.{1,3}一.{1,3})(?:操作|操控|调节|播放|回放|切换|推进|演示|查看)/u.test(q)) return true;
  // Spoken imperatives often put a long list of objects between the drawing
  // request and the gesture. Match the two intents across clauses, without
  // naming a subject or treating an isolated motion verb as a UI request.
  const depiction = /(?:^|[，。！？；\n,;!?]|请|想|帮我|给我|需要|能否|能不能)\s*(?:画(?!家|质|面|布|展|廊)|绘制|标出|做张图|展示|可视化)/u;
  const manipulate = /(?:让[我人]|想|能|可[以否]?|用鼠标|用手|试着|希望|手动)\s*(?:直接|自由|自己|亲手|来|再)?(?:拖|拨|调[节整]|滑[动到]|移动|改变|旋转)/;
  if (depiction.test(q) && manipulate.test(q)) return true;
  return /(?:做|给|画|制作|生成).{0,30}(?:可调|调节|可以调|能调|交互|动态).{0,18}(?:图|演示|实验)|(?:请|想|帮|能|要|给|用|并|把).{0,14}(?:画|标出|做.{0,32}图|涂出|图上|演示|动起来|拖动|播放|可视化)|(?:图|线|标记|位置|边界|轨迹).{0,16}(?:显示|标出|联动)|(?:转动|改变|调节|调整|移动).{0,36}(?:看|比较|演示)|(?:draw|plot|animate|visuali[sz]e)\b/i.test(q);
}
export function spatialIntent(q) {
  const data=q.match(/\d+(?:\.\d+)?/g);
  if(!data || !structured.test(q))return false;
  const motion=/沿|方向|位置|距离|移动|滑动|行驶|行进|旋转|转动|速[率度]|每秒|[米秒度]|[cmk]?m\b|\bs\b|投影|轨道|运动|相[切交]|垂直|动态|轨迹|覆盖|\bmotion\b/i;
  const observe=/观察|展示|看看|演示|动画|怎么动|怎么变|动起来|模拟|能拖|可拖|调.{0,12}(?:角|速|方向|距离)|随.{1,10}变|画出|比较|变化|滑动|拖动|联动|animate|demonstrate|visuali[sz]e/i;
  return motion.test(q) && observe.test(q);
}

const traceRepresentations = new Set(["trace:arrange", "trace:series", "trace:cycle", "trace:grid"]);

export function sceneAffinity(query, { editing = false, priorQuery = "" } = {}) {
  if (!query || query.length > 2200 || declinesScene(query)) return null;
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
  if (editing && (partialChange.test(q) || follow || /更新刚才|封住|设为障碍|去掉障碍|沿用.{0,10}(?:状态|步骤|刚才|原来|队列|数组|上次|实验|堆)|接着.{0,5}(?:上步|上次|上一|刚才)|保留.{0,8}按钮|追加操作/.test(q)))
    return { method: "revise_scene" };
  // Axis-aligned boxes and an explicit Cartesian plane have a native
  // subject solver. Prefer it to freehand spatial construction, but do not
  // infer a coordinate system from a diagram or a general solid.
  if (/长方体|正方体|立方体|cuboid|\bcube\b/i.test(q) &&
      /截面|截平面|平面.*截|section|slice/i.test(q) &&
      /[xyz]\s*(?:[+-]\s*(?:\d+(?:\.\d+)?\s*\*?\s*)?[xyz]\s*){1,2}=/.test(q) &&
      !/投影面积|斜棱柱|旋转后|坐标变换|中点|二面角|球体|椭球|[xyz]\s*\^/.test(q))
    return { method:"math_build",protocol:"solid_section" };
  const hits = new Set(
    contracts.flatMap(([method, ...tests]) =>
      tests.every((test) => test.test(q)) &&
      !(incompatible[method] ?? incompatible[method.split(":")[0]])?.test(q)
        ? [method]
        : [],
    ),
  );
  // A fixed-endpoint bench has one degree of freedom: lens position.
  // Only reserve this solver on positive evidence for that experiment.
  // A screen mentioned as the unknown output does not fix its location.
  if (hits.has("imaging") && !hits.has("imaging:parallel")) {
    const bench = /(?:物(?:体|屏)?|蜡烛|光源|屏)[^，。！？；,.!?;]{0,13}(?:屏|物体|蜡烛|光源)[^，。！？；,.!?;]{0,8}(?:相距|间距|距离|固定|不动|相隔|保持|长|坐标)|物屏距离|(?:固定|不动)[^，。！？；,.!?;]{0,14}(?:屏|幕)|(?:屏|幕)[^，。！？；,.!?;]{0,8}(?:固定|不动|坐标)|fixed[^，。！？；,.!?;]{0,12}screen/i;
    const lensMotion = /(?:平移|移动|调节|挪|滑动|拖动|改变|调|移|把)[^，。！？；,.!?;]{0,6}透镜|透镜[^，。！？；,.!?;]{0,8}(?:平移|移动|在[^，。！？；,.!?;]{0,6}处|位置|挪|滑动|拖动|两处)|(?:move|slide)[^，。！？；,.!?;]{0,8}lens/i;
    if (!bench.test(q) && !lensMotion.test(q)) {
      hits.delete("imaging");
      if(!hits.size)return {interactive:true};
    }
  }
  // A generic series or tape is a possible rendering, not the law.
  // Prefer the measured x-interval or the conserved mass when both fit.
  // A pair inside parentheses belongs to a coordinate or interval. It
  // cannot on its own establish the existence of a sequence of readings.
  // A one-dimensional representation needs evidence of an actual data
  // series or number-line task. Coordinate tuples and part attributes
  // are not such evidence, regardless of the subject being taught.
  if (hits.has("discrete:marks") && (spatialIntent(q) || quantitativeView(q)) &&
      !/数轴|number line|从小到大|从大到小|按大小|标出各数|排列大小/i.test(q)) hits.delete("discrete:marks");
  if (hits.has("trace:series") && (spatialIntent(q) || quantitativeView(q)) &&
      !/\d\s*[,，、]\s*[-+]?\d/.test(q.replace(/[（(][^()（）]*[）)]/g, ""))) hits.delete("trace:series");
  if (hits.has("accumulation") && !/面积|积分|累计|积累|integral|area/i.test(q)
      && !/宽|窗|时间框|持续|任意.{0,5}秒|连续.{0,5}秒|区间|window|interval/i.test(q))
    hits.delete("accumulation");
  if (hits.has("accumulation") && orderedCoordinates(q)) {
    hits.delete("profile");
    hits.delete("trace:series");
  }
  if (hits.has("discrete:mixture") && /搅匀|混匀|调匀|浓度|溶液|混合液|solution/i.test(q))
    hits.delete("discrete:parts");
  // A queue, a list of samples or a repeating sequence can all be the
  // representation of a more specific process. If exactly one trace solver
  // supplies the transitions, keep that solver rather than discarding every
  // candidate and rebuilding its data as Cartesian geometry.
  if (hits.size > 1 && [...hits].every((candidate) => candidate.startsWith("trace:"))) {
    const algorithms = [...hits].filter((candidate) => !traceRepresentations.has(candidate));
    if (algorithms.length === 1) for (const name of traceRepresentations) hits.delete(name);
  }
  if (hits.size === 1) {
    const [protocol, kind] = hits.values().next().value.split(":");
    return { method: "compose_scene", protocol, ...(kind && { kind }) };
  }
  // For an open request let the planner choose the discipline and tool.
  // Do not force a visual for the mere presence of one number or a unit.
  // A changing quantity plus a second condition can imply an experiment
  // without a command like “draw”. This decides the medium, never the model.
  // NFKC expands several unit symbols (℃ → °C). Retain the literal request
  // for intent recognition so that a normalisation cannot erase a gesture.
  if (spatialIntent(q) || quantitativeView(q) || (q !== query && quantitativeView(query)))
    return {interactive:true};
  if (quantified.test(q) && (gesture.test(q) && structured.test(q) || directControl.test(q)))
    return { interactive: true };
  return null;
}
// A transcript may narrow a pure local calculation, never opt in to
// retrieval, external calls, or editing an existing experiment.
export function sheetAffinity(question, source) {
  if (source?.sourceType!=="diagram_transcript" || declinesScene(question))return null;
  const plan=sceneAffinity([source.excerpt,...source.observations].join("\n"));
  return ["levels","projections","intersections","quotient","imaging"].includes(plan?.protocol) || plan?.protocol==="discrete"&&plan.kind==="draws" ? plan : null;
}
export function stagePrompt(focus) {
  if (!focus?.method) return "";
  if (focus.protocol === "solid_section")
    return "仅调用 math_build 的 solid_section，按 x、y、z 方向传尺寸和截平面方程的系数。offset 取题目要求观察的初值。截面的边、形状和面积由求解器给出。";
  if (focus.method === "revise_scene")
    return "这次修改刚才的实验。请沿用 version 和原输入，只发变化项，按用户选中的状态继续。若沿用离散过程追加操作，discrete.append 只含新增的操作数组，禁止截断原操作。";
  const field = focus.protocol;
  if (focus.kind === "pipeline")
    return "用 compose_scene 的 affine.pipeline 逐层表示题设函数，按从内到外的实际运算次序，同一函数每用一次占一项。只传 title、affine.pipeline，自动求不动点。";
  if (focus.kind === "triangle")
    return "用 compose_scene 的 affine 直线族及 triangle:true。保留原斜率、截距与参数初值。可自由改变的截距未给范围时，演示区间包含零与初值的相反数。";
  if (field === "accumulation")
    return "用 compose_scene 的 accumulation。将给出的函数化成点列，列出所有折点及定义域端点。mode=absolute 求几何面积或路程，signed 为带符号的积分或净位移。同时询问两者时以所求极值为主，系统会联算两种。width 是窗口宽度，range 是允许的左边界区间。";
  if(field==="hoist")return "用 compose_scene 的 hoist。只抄录两侧总质量、g、到哪个时刻和右侧初速度。向下为正，左侧向下初速需变号。不要先解题。";
  if(field==="springBed")return "用 compose_scene 的 springBed。按同一长度单位传最大下压量 stroke、每支弹簧的初始间隙 gaps 与每单位压缩量对应的弹力增量 rates。两个数组严格从左至右排列，初始刚好接触时填 0。";
  if (field === "helix")
    return "用 compose_scene 的 helix 传题面原始数据。磁场题只给 mass、charge、field、parallel、perpendicular，留原单位或换 SI 数值，保留电荷与轴向符号。仅纯几何题给 radius、pitch、period、hand。";
  if (field === "imaging" && focus.kind === "parallel")
    return "用 compose_scene 的 imaging:{parallel:true,focal:正焦距,screen:透镜到屏或墙的距离}，外层 unit 为统一长度单位。明确固定镜屏距离或只许调亮度时加 fixedScreen:true。只在明确给出入射束径时加 diameter。不要虚构物距或光束直径。";
  if (field === "imaging")
    return "用 compose_scene 的 imaging 录入物与屏的固定坐标，长度单位给外层 unit。给的是清晰位置就传 positions 数组，由它们反求焦距。不要把尝试位置当作清晰位置。";
  if (field === "projections")
    return "用 compose_scene 的 projections，按视线方向列出每一列的最大高度。俯视图只传占位。俯视图行顺序 rowOrder 与侧视高度顺序 rightOrder 分开判断；按从前到后逐排给高度时 rightOrder=frontFirst。";
  if (field === "layers")
    return "用 compose_scene 的 layers。在不透明底色上按从下到上排列色层，名称短，alpha是不透明度，0全透、1不透。输入线性 RGB 原数值，不预乘。";
  if(focus.kind==="topo")return "用 compose_scene 的 trace，kind=topo。nodes 列出所有节点含孤立项，edges 每条一律按 [先修项,后续项] 输入，例如 Y 依赖 X 则给 [X,Y]。每项等时长，unit 填 学期、轮 或 天。题中有待核验的顺序才传 candidate 数组。不要自行计算顺序、计数或层数。";
  if(focus.kind==="sparse")return "用 compose_scene 的 trace，kind=sparse。每个向量只录入给出的非零项 [下标,值]，保留单位下标、顺序及正负号。点积 op=dot，公共下标 op=intersection，没给维度就省略 size。";
  if (field === "quotient")
    return "用 compose_scene 的 quotient，分子依次为二次项、一次项和常数项，分母依次为一次项、常数项。务必填写约分前的原式，不得将已约去的点补回。";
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
  if(field==="trends")return "用 compose_scene 的 trends，仅填原始观测序列与说明。要复盘早停，指定 direction、monitor(从1开始) 和 patience，保留全部实测输入，严禁先减掉后续数据。";
  if(field==="slider")return "仅给 title、unit 和 slider。length 是每根杆长，剪叉给 crossed:true，有记号时按题设的量距起点填写 from 与 distance，切勿对调。两端的距离不同时不是圆。widths 列全部已知水平宽度和试探值。";
  if (field === "chain")
    return "用 compose_scene 的 chain 表示两个转动关节，lengths 按从基点到目标的次序。若目标受直线导轨约束必须给 rail 的两个端点，不可换成二维自由拖动；names 依次是固定点、中间铰点、目标点。";
  if (focus.kind === "paths")
    return "使用 trace 的 paths，shape 是格点的行列数；题中若按方格计数则两维各加一。从左上到右下，不传计数结果。";
  if(focus.kind==="binary")return "用 compose_scene 的 trace，kind=binary。items 保持原顺序和重复值，order 为升序 asc 或降序 desc。target 是第一个目标，多个目标时 targets 按原顺序给全部目标（含第一个）。op=lower 是升序首个 ≥ 或降序首个 ≤，upper 是升序首个 > 或降序首个 <，equal 是相等即停。interval=halfOpen 为左闭右开，closed 为闭区间。base 是下标起点。";
  if(focus.kind==="knapsack")return "用 compose_scene 的 trace，kind=knapsack。capacity 为整数容量，unit 是重量单位，items 按原顺序传 [名称,重量,价值] 三元组。只传原始物品，不给结果或表格。程序对照一维正序和逆序，独立检查首次分歧。";
  if(focus.kind==="border")return "用 compose_scene 的 trace，kind=border。shape 是 [小方格行数,小方格列数]，横向是列数，竖向是行数。thickness 为从外往内着色的圈数，默认 1，不填已算出的格数。";
  if(focus.kind==="roundrobin")return "只交 title 与 trace，kind=roundrobin。trace.jobs 每项按原顺序写 {name:名称,duration:所需总运行时长,arrival:到达时刻}。未指定到达时刻可省 arrival。quantum 是初始时间片长度，unit 给出时间单位。由调度器逐步出队。";
  if(focus.kind==="dijkstra")return "用 compose_scene 的 trace，kind=dijkstra。把原图所有边按原顺序录成三元组 [起点,终点,数值权重]，指定起点 source、终点 target 和有向与否。不要编写最短路或距离序列。";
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
    return item?.server === (focus.method==="math_build"?"math":"visual") && item.name === focus.method;
  });
  if (!match) return definitions;
  if (focus.method === "revise_scene") return [match];
  if (focus.method==="math_build" && focus.protocol==="solid_section") {
    const fields=["width","depth","height","nx","ny","nz","offset"];
    const shape={type:"object",required:fields,additionalProperties:false,
      properties:Object.fromEntries(fields.map(key=>[key,{type:"number"}]))};
    return [{...match,function:{...match.function,
      description:"从原点出发的长方体，尺寸按 x、y、z 轴给出。截平面 nx*x+ny*y+nz*z=offset。初值采用题目指定的位置。",
      parameters:{type:"object",additionalProperties:false,required:["type","parameters","output"],
        properties:{type:{type:"string",enum:["solid_section"]},parameters:shape,output:{type:"string",enum:["canvas"]}}}
    }}];
  }
  const { protocol } = focus;
  const schema = match.function.parameters;
  if (!Object.hasOwn(schema?.properties ?? {}, protocol)) return definitions;
  const properties = Object.fromEntries(
    ["title", "unit", protocol].filter((k) => schema.properties[k]).map((k) => [k, schema.properties[k]]),
  );
  if(protocol==="layers"){
    const unit={type:"number",minimum:0,maximum:1},rgb={type:"array",items:unit,minItems:3,maxItems:3};
    properties.layers={...properties.layers,required:["background","layers"],additionalProperties:false,
      properties:{background:rgb,layers:{type:"array",minItems:2,maxItems:4,items:{type:"object",
        required:["label","rgb","alpha"],additionalProperties:false,properties:{label:{type:"string"},rgb,alpha:unit}}}}};
  }
  if(protocol==="trace"&&focus.kind==="topo"){
    const node={type:"string",minLength:1,maxLength:16};
    properties.trace={type:"object",required:["kind","nodes","edges"],additionalProperties:false,properties:{
      kind:{type:"string",enum:["topo"]},nodes:{type:"array",items:node,minItems:1,maxItems:18},
      edges:{type:"array",items:{type:"array",items:node,minItems:2,maxItems:2},maxItems:324},
      unit:{type:"string",enum:["学期","轮","天"]},candidate:{type:"array",items:node,maxItems:36}}};
  }
  if(protocol==="trace"&&focus.kind==="sparse"){
    const vector={type:"array",maxItems:32,items:{type:"array",minItems:2,maxItems:2,items:{type:"number"}}};
    properties.trace={type:"object",required:["kind","u","v"],additionalProperties:false,properties:{
      kind:{type:"string",enum:["sparse"]},u:vector,v:vector,op:{type:"string",enum:["dot","intersection"]},
      base:{type:"integer",enum:[0,1]},size:{type:"integer"},labels:{type:"array",items:{type:"string"}}}};
  }
  if(protocol==="accumulation"){
    const num={type:"number"},pair={type:"array",items:num,minItems:2,maxItems:2};
    properties.accumulation={...properties.accumulation,required:["vertices","width","mode"],additionalProperties:false,
      properties:{vertices:{type:"array",items:pair,minItems:2,maxItems:24},width:num,mode:{type:"string",enum:["signed","absolute"]},range:pair,start:num}};
  }
  if(protocol==="helix"){
    const quantity={anyOf:[{type:"number"},{type:"string"}]},size={type:"number"};
    properties.helix={...properties.helix,additionalProperties:false,properties:{
      mass:quantity,charge:quantity,field:quantity,parallel:quantity,perpendicular:quantity,
      radius:size,pitch:size,period:size,hand:{type:"string",enum:["cw","ccw"]}}};
  }
  if(protocol==="imaging"){
    const length={type:"number"};
    properties.imaging=focus.kind==="parallel" ? {
      type:"object",required:["parallel","focal","screen"],additionalProperties:false,
      properties:{parallel:{type:"boolean",enum:[true]},focal:length,screen:{...length,description:"透镜到屏的轴向距离"},
        diameter:{...length,description:"仅限题设给出的入射束径"},fixedScreen:{type:"boolean"},
        brightness:{type:"number",minimum:0.1,maximum:3}},
    } : {...properties.imaging,required:["object","screen"],additionalProperties:false,
      properties:{object:length,screen:length,lens:length,focal:length,positions:{type:"array",items:length,minItems:1,maxItems:2}}};
  }
  if(protocol==="trace" && ["knapsack","border"].includes(focus.kind)){
    const bag=focus.kind==="knapsack";
    properties.trace={type:"object",required:bag?["kind","items","capacity"]:["kind","shape"],
      additionalProperties:false,properties:{kind:{type:"string",enum:[focus.kind]},
        ...(bag?{items:{type:"array",minItems:1,maxItems:10,items:{type:"array",minItems:3,maxItems:3,items:{}}},
          capacity:{type:"integer",minimum:1,maximum:32},unit:{type:"string"}}:
          {shape:{type:"array",items:{type:"integer",minimum:1,maximum:20},minItems:2,maxItems:2},thickness:{type:"integer",minimum:1}})}};
  }
  if(protocol==="trace" && ["binary","roundrobin"].includes(focus.kind)){
    const binary=focus.kind==="binary",num={type:"number"};
    properties.trace={type:"object",required:binary?["kind","items","target"]:["kind","jobs","quantum"],additionalProperties:false,properties:{
      kind:{type:"string",enum:[focus.kind]},
      ...(binary?{items:{type:"array",items:num,maxItems:64},target:num,targets:{type:"array",items:num,minItems:1,maxItems:5},
        order:{type:"string",enum:["asc","desc"]},op:{type:"string",enum:["lower","upper","equal"]},base:{type:"integer",enum:[0,1]},interval:{type:"string",enum:["halfOpen","closed"]}}:
        {jobs:{type:"array",minItems:1,maxItems:10,items:{type:"object",required:["name","duration"],
          additionalProperties:false,properties:{name:{type:"string"},duration:{type:"number",description:"运行总时长，正数"},
            arrival:{type:"number",minimum:0,description:"到达时刻，可为 0"}}}},
          quantum:num,unit:{type:"string"}})
    }};
  }
  if(protocol==="slider")properties.slider={...properties.slider,required:["length"],properties:{
    length:{type:"number"},crossed:{type:"boolean"},from:{type:"string",enum:["floor","wall"],description:"测距起点。floor 为触地点，wall 为靠墙端。"},
    distance:{type:"number"},widths:{type:"array",items:{type:"number"},maxItems:6},initial:{type:"number"}
  }};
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
  if(protocol==="trace" && focus.kind==="dijkstra") {
    const name={type:"string"};
    properties.trace={type:"object",required:["kind","source","target","edges"],additionalProperties:false,
      properties:{kind:{type:"string",enum:["dijkstra"]},source:name,target:name,directed:{type:"boolean"},
        nodes:{type:"array",items:name},edges:{type:"array",items:{type:"array",items:{},minItems:3,maxItems:3},
          description:"每项 [起点,终点,非负权重]，保留原始节点名称与全部边"}}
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
