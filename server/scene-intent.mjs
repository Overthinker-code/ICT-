import { cartIntent } from "./cart-pendulum.mjs";

// Only guide an open-ended construction when a deterministic plan did not fit.
export function modelVisualBrief(query) {
  if (
    !/画出|画图|画.{1,12}位置|绘制|可视化|拖动|图解|图示|演示|模拟|作图|动图|交互/.test(query) ||
    /不要画|不用画|无须画|不需要画|别画|只要文字|不用图|不要图|不画图/.test(query) ||
    !/\d|面积|坐标|函数|向量|角度|速度|加速|轨迹|斜率|运动|路径|距离|能量|几何|体积|位移|电流|受力/.test(
      query,
    )
  )
    return "";
  return "先确定题目要观察的对象、约束与变化量，优先用匹配的专用工具。涉及容器、围栏、光路或机构时，主图必须摆出实体轮廓、边界、连接点或光路，展示运动过程，不能只画参数函数。若求运动轨迹，曲线用“点名+轨迹”命名，并按同一个点的坐标式作图。对配比或条件概率，优先用同一基数展示各组成部分，给分母、各分量及所求量的读数。滑块范围应能到达题目所求状态。若仅需表达平面构造或定量关系，可调用 math_build 的 constructed_plot。用 points、segments 或参数曲线呈现对象与路径，用 controls 改变一个独立条件，readings 从同一组参数推导。核对原题初值、单位及边界情形，标清示意与实测的区别。不能表达的部分说明限制，不要用无关图表代替。";
}

// Reject a known contradiction, not an unfamiliar subject. Comparisons can
// legitimately use more than one canvas, so don't enforce a single topic there.
const conflicts = [
  [
    /摆绳|摆锤|单摆|吊球|悬点|绳长|细线|摆球/,
    /轮缘|车轮|轮子|旋轮线|圆盘|滚动/,
    ["referenceFrames"],
    "悬挂物与轮缘轨迹是两种运动。",
  ],
  [
    /分子|理想气体|热力学|摄氏|沸点/,
    /注意力|softmax|模型采样/i,
    ["attention", "transformer"],
    "此处的温度指热学量。",
  ],
  [
    /变压器|绕组|原线圈|匝数/,
    /注意力|神经网络|大模型|编码器/,
    ["attention", "transformer"],
    "这里讨论的是电磁感应。",
  ],
  [/减数分裂|有丝分裂/, /比较|区别|不同|对照|细胞结构/, ["cellMap"], "需要呈现分裂阶段与计数。"],
  [/价格上限|最高限价/, /比较|税率|补贴/, ["market", "pricing"], "必须展示限价是否生效。"],
  [
    /曲线|函数|抛物线/,
    /定积分|积分限|黎曼|旋转体/,
    ["slice", "solid_section"],
    "平面曲线的面积不能用立体截面替代。",
  ],
];

export function sceneConflict(query, kind) {
  const q = query.normalize("NFKC");
  if (/对比|类比|分别画|各画|联系与区别/.test(q)) return;
  if (cartIntent(q) && ["pendulum", "referenceFrames", "braking"].includes(kind))
    return "请用车厢参考系分析悬挂物相对加速度的偏转。";
  for (const [topic, exception, blocked, reason] of conflicts)
    if (blocked.includes(kind) && topic.test(q) && !exception.test(q)) return reason;
}

export function offlineDefinition(q) {
  const s = q.normalize("NFKC").replace(/\s/g, "").replaceAll("−", "-");
  if (/英文|翻译|代码|编程|作诗|作文|出题|教案|选择题|如图|图中|例题|变式|再求/.test(s)) return;
  if (/常函数|常数|f\(x\)=/.test(s) && /差商|求导|导数/.test(s)) {
    const c = s.match(/(?:常数|f\(x\)=)(-?\d+(?:\.\d+)?)(?![.\da-zA-Z+*/^(-])/);
    if (
      c &&
      !/二阶|偏导|分段|复合|乘积|积分|极值/.test(s) &&
      !/\d/.test(s.replace(c[0], "").replace(/-?\d+(?:\.\d+)?\/h/, ""))
    ) {
      const v = "(" + c[1] + ")";
      return (
        "常函数在两点的函数值相同。对任意 $h\\ne0$，差商 $\\frac{f(x+h)-f(x)}{h}=\\frac{" +
        v +
        "-" +
        v +
        "}{h}=0$，所以取 $h\\to0$ 的极限后导数仍为零。"
      );
    }
  }
  if (
    /(?<![\d.\-])1\/x(?![\d^a-zA-Z+\-])/.test(s) &&
    /广义积分|积分|抵消|积到/.test(s) &&
    !/绝对值|偏移|平移|换元|原函数|多重|[+*^]|求证/.test(s)
  ) {
    const m =
      s.match(/(?:\[|从|在)(?:负|-)(\d+(?:\.\d+)?)(?:到|积到|,)(\d+(?:\.\d+)?)/) ??
      q.match(/∫₋([₁₂₃₄₅₆₇₈₉])([¹²³⁴⁵⁶⁷⁸⁹])/);
    if (m && +m[1].normalize("NFKC") > 0 && +m[1].normalize("NFKC") === +m[2].normalize("NFKC"))
      return "这个广义积分发散。零点两侧必须分别取极限。由原函数 $\\ln |x|$ 可知，左侧趋于 $-\\infty$，右侧趋于 $+\\infty$。对称截去零点附近的小区间再取极限得到的 0 是柯西主值，不能作为广义积分的值。";
  }
  if (/求|算|证明|画出|举例|[0-9=]|为什么|推导|图中|翻译/.test(q)) return;
  if (/导数/.test(q) && /切线/.test(q) && /斜率/.test(q) && /关系|联系|一样|等于|是什么/.test(q))
    return "函数在某一点可导时，该点的导数就等于曲线在这一点的切线斜率。";
}
