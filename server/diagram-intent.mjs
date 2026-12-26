import {
  quantitativeInteraction,
  independentExplanation,
  presentationIntent,
  shortAnswerRequested,
} from "./subject-tools.mjs";
import { visualGoal } from "./architecture.mjs";
import { instrumentIntent } from "./instrument-lesson.mjs";
import { wantsJourney } from "./journey.mjs";
import { workshopIntent } from "./workshop.mjs";

// Both callers already ask independentExplanation to resolve translation intent.
// A second match on an example can wrongly suppress an architecture lesson.
export const unrelatedTask =
  /写(?:[一两\d]|篇|个|出|作)|文案|续写|错别字|校对题(?:名|目)|只答(?:有|无|是|否)|诗歌|编程|写代码|给.{0,3}句答案|(?:用|只需|就用|只要)[一二两三四五六七八九\d]+句|不想(?:看|做|要)(?:图|画布|可视化)|\b(?:write a|no diagrams?|without a graph|text only)\b/i;

export const explicitTable =
  /(?:对照|对比|比较)(?:一览)?表|(?:列|用|做|整理成)(?:一张|个)?表(?:格)?(?:来)?(?:对照|对比|区分|比较)/;
export const comparisonRequest = (q) =>
  explicitTable.test(q) ||
  /对照图|比较图|对比|比较一下|有什么区别|有何区别|区别在哪|区别是什么|有何异同|有啥区别/.test(q) ||
  (/(?:怎么|如何|怎样|帮我|教我)区分/.test(q) && /与|和|、|及|[两三四]者|[」”’][「“‘]|\bvs\b/i.test(q));
export function diagramCandidate(q, display) {
  if (!independentExplanation(q) || shortAnswerRequested(q)) return false;
  if (instrumentIntent(q) || quantitativeInteraction(q)) return false;
  q = presentationIntent(q);
  if (
    display === "text" ||
    q.length > 250 ||
    /(?:不要|不用|不需要|别|无需)(?:给我|画|做|列|用|生成|任何)*(?:图|表|对照表|对比表|可视化)|只(?:用|要|讲)(?:纯)?文字/.test(
      q,
    )
  )
    return false;
  // A literary genre named in a list is a subject, not an instruction to write a poem.
  const intent = explicitTable.test(q) ? q.replace(/([、和与])诗歌(?=[、和与，,。的])/g, "$1文体") : q;
  if (unrelatedTask.test(intent)) return false;
  // Numeric constraints and a requested change of pose call for a solver,
  // even when the learner also asks for a comparison.
  if (!explicitTable.test(q) && /\d/.test(q) &&
    /(?:长度|臂长|转角|杆长|杆|转动|旋转|连杆|机械臂|齿轮|反射|转速|半径|轨迹|装配|平移|交点|平面镜|斜率|水位|流量|容量|落点)/.test(q) &&
    /[°×=＝]|\d\s*(?:毫米|厘米|升|米|度|千克|秒|mm|cm|m\b|kg|N\b|L\b)|\d.{0,5}[,，:：].{0,5}\d/u.test(q)) return false;
  const goal = visualGoal(q);
  if (goal === "network" || goal === "compare") return true;
  if (
    /弹簧/.test(q) &&
    /夹头|笔芯|锁舌|按钮|门闩|卡扣|回位机构/.test(q) &&
    !/劲度|压缩量|弹性势能|求解|碰撞/.test(q) &&
    workshopIntent(q)
  )
    return true;
  if (/刹车/.test(q) && /踏板|夹住|制动片|刹车片|液压/.test(q) && workshopIntent(q)) return true;
  if (
    /随机换|扇门|蒙提霍尔|骰子|单摆|拍频|二分查找|调用栈|刹车|求.{0,8}(?:概率|长度|距离|面积)|(?:均值|中位数).{0,8}变/.test(
      q,
    )
  )
    return false;
  // A set of text cards cannot replace geometry, rays or a moving physical system.
  if (
    /投影到|抛物线|反比例|二次函数|三角函数|正弦|余弦|切线|渐近线|正切|棱锥|圆锥|圆柱|截球|样本空间|三角形|四边形|圆周运动|几何图|双曲线|椭圆|受力图|受力分析|光路|反射角|折射|全反射|凸透镜|平面镜|斜抛|平抛|竖直上抛|自由落体|电路|电阻|安培力|洛伦兹力|磁场|电场|干涉条纹|偏振|气缸/.test(
      q,
    )
  )
    return false;
  // Reserve coordinate constructions for the geometry solver even if each number is a single digit.
  if (
    /垂足|垂距|棱柱|棱锥|棱台|二面角|球面|正方体|平行六面体|三维画布|单位圆|[A-Z]\d?\s*[(（]\s*[-−+]?\d+\s*[,，]/.test(
      q,
    )
  )
    return false;
  if (
    /撞向|撞上|相撞|正碰|弹性碰|完全非弹性|高考|第.{1,5}题|证明|求解|解方程|定积分|微积分|微分.{0,8}积分|积分.{0,8}微分|导数|立体几何|截面|弹簧|碰撞|斜面|带电粒子|电磁|画函数|坐标|题图|查论文|新闻|今天|最新|代码|程序|写信|创作|[=＝]/.test(
      q,
    )
  )
    return false;
  if (/简答|只要结论|^(?:你好|谢谢)|(?:的定义|翻译成|什么意思)[？?]?$/.test(q)) return false;
  const requestedDiagram = /(?:步骤|过程|流程|因果|关系|概念|对照|比较|路径|示意|时序|原理|结构)图/.test(q);
  const conceptualQuestion =
    /(?:为[什甚]么|怎样|怎么|如何).{0,22}(?:形成|工作|传递|循环|传播|执行|运行|发生|影响|降落|变色|变红|变黄|积累)|(?:工作|形成|演变|运行)原理|什么是.{1,22}[？?]?$|.{1,24}(?:有何区别|有什么区别|区别在哪|对比一下)(?:[？?，。]|$)|^[^？。]{1,28}为什么会[^？。]{1,14}[？?]$/;
  if (wantsCurve(q) || wantsJourney(q) || workshopIntent(q)) return true;
  if (
    q.replace(/[\s\p{P}]/gu, "").length >= 7 &&
    /(?:图解|可视化|想看|演示|直观|动画|图示|给我看|画个图|画出来|怎么回事|为什么|如何|怎么)/.test(q) &&
    !/\d|求[值证]|列[五六七八九十]者|压缩|打气筒|热力学|编程|写一|光路|实验数据|几何|角度|力矩|引力|波动|波长|驻波|速度|振动|导体|电势|电流|器件|弹跳|方向|天体|原子|出题/.test(
      q,
    )
  )
    return true;
  if (/\d{2,}/.test(q)) return false;
  if (comparisonRequest(q))
    return !/(?:[五六七八九十5-9]者|求值|请计算(?!机)|解题|画曲线|求导|解不等式)/.test(q);
  const explanation =
    /^(?:能不能|能否|能|可以|请|麻烦|帮我|能帮我|给我|你|再)*(?:讲讲|解释|讲解|图解|介绍|带我理解|带我看懂|我想了解|我想弄懂|我没弄懂|我想搞懂).{2,48}/.test(
      q,
    );
  return (
    display === "canvas" ||
    requestedDiagram ||
    conceptualQuestion.test(q) ||
    explanation ||
    /对比一下|比较一下|怎么变|如何变|有啥区别|有何异同|区别是什么|如何运作|如何实现|发生了什么|什么关系/.test(
      q,
    )
  );
}

export function wantsCurve(q) {
  if (/用曲线|曲线图|曲线.{0,10}(?:变化|增长)|函数关系/.test(q)) return true;
  if (/曲线.{0,15}(?:增长|下降|变化|趋势|调节)|(?:每月|每年|逐年).{0,10}(?:增长|减少|衰减)/.test(q))
    return true;
  return /随.{0,10}(?:变化|增大|减少|增长|升高|增加|变化曲线)|变化曲线|调节.{0,9}(?:变化|曲线|关系|观察)|改变.{1,9}(?:看看|观察|变化)|拖动.{0,6}(?:时间|滑块|距离|温度|压强|参数)|半衰期|指数增长|指数衰减|复利|冷却定律|反比关系|增长曲线|正比例/.test(
    q,
  );
}
