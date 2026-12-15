import { triangleReadings } from "../labs/triangle-pair.mjs";
import { fourierReadings } from "../labs/fourier-square.mjs";

const fmt = (x) => String(+x.toFixed(5));
export function triangleLesson(question) {
  const q = question.replace(/\s/g, "").toLowerCase();
  if (!/三角形/.test(q) || !/面积|底乘高|除以[二2]|拼成平行四边形/.test(q)) return;
  if (
    /截面|切面|截得|切割|方体|棱柱|棱锥|圆柱|圆锥|六边形|空间|立体|三边|三条边|海伦|坐标|相似|正三角形|等边|等腰|周长|求(?:底|高)|求证|斜边|角度|度角|正弦|梯形|阴影|内切|外接|向量|(?<!底)边长|反求|反推|反过来求|求边|求出高|求出底|比较|比例|变化率|最大|最小|分之/.test(
      q,
    )
  )
    return;
  const found = {};
  const rest = q
    .replace(/[1-9]年级/g, "")
    .replace(/(?:除以|÷|\/)2(?!\d)/g, "")
    .replace(
      /(底边?|高)(?:长度|长)?(?:是|为|等于|=|:)?(\d+(?:\.\d+)?)(?:厘米|cm|公分)?/g,
      (_, name, value) => {
        const key = name[0] === "底" ? "triBase" : "triHeight";
        if (key in found) return "0";
        found[key] = Number(value);
        return "";
      },
    );
  if (
    /[\da-z=+%×÷/°]|毫米|分米|米|公分|英寸|平方|[底高](?:长|是|为)?[零一二三四五六七八九十两]|求出|如图|图中/.test(
      rest,
    )
  )
    return;
  if (Object.values(found).some((x) => !Number.isInteger(x * 10))) return;
  if ((found.triBase === undefined) !== (found.triHeight === undefined)) return;
  const defaults = {
    triBase: 8,
    triHeight: 5,
    apexRatio: /钝角/.test(q) ? -25 : /直角/.test(q) ? 0 : 32,
    joining: 100,
    ...found,
  };
  const r = triangleReadings(defaults);
  if (!r) return;
  const { triBase: b, triHeight: h } = defaults;
  return {
    kind: "trianglePair",
    title: "三角形面积为什么要除以 2",
    input: {},
    defaults,
    quantities: {
      area: { label: "一块的面积", unit: "cm²" },
      pairArea: { label: "两块的总面积", unit: "cm²" },
    },
    opening:
      "把两块完全一样的三角形拼起来，得到一个和原三角形同底、同高的平行四边形。这里的底乘高算出来的是**两块的总面积**，只求一块，就要除以 2。",
    steps: [
      [
        "height",
        "先认准底和高",
        (found.triBase ? "按题设" : "举个例子") +
          "，取底 $b=" +
          b +
          "$ 厘米，高 $h=" +
          h +
          "$ 厘米。从绿点向底边所在的直线作垂线，高要沿垂直方向量。",
      ],
      [
        "copy",
        "复制一块，转半圈",
        "橙色这块和绿色这块完全一样，只是转了半圈。拖动「拼合进度」，让两条对应的边贴合，没有重叠，也不留空隙。",
      ],
      [
        "pair",
        "两块平分一个平行四边形",
        "拼好以后，底仍是 " +
          b +
          " 厘米，高仍是 " +
          h +
          " 厘米。两块合起来是 $" +
          b +
          "\\times " +
          h +
          "=" +
          fmt(r.pairArea) +
          "$ 平方厘米，一块就是 $" +
          fmt(r.pairArea) +
          "\\div 2=" +
          fmt(r.area) +
          "$ 平方厘米。",
      ],
      [
        "shear",
        "顶点移到左边，还成立吗",
        "沿水平方向拖动绿点。即使垂足落在底边的延长线上，底和高都没变，拼成的平行四边形面积也没变。所以三角形面积始终是 $S=\\frac{bh}{2}$。",
      ],
    ],
  };
}

export function seriesLesson(question) {
  const q = question.replace(/\s/g, "").toLowerCase();
  if (!/(方波|squarewave)/.test(q) || !/(傅里叶|傅立叶|fourier|谐波|吉布斯|gibbs)/.test(q)) return;
  if (
    /矩形脉冲|脉冲串|三角波|锯齿|方波分解成|卷积|变换|fft|采样|偶函数|余弦|相位|平移|直流|偏置|占空比|非对称|非标准|单极|反向|翻转|调制|矩形波|滤波|求导|积分值|频谱|功率|均方|误差界|程序|代码|编程|周期为|振幅为[一二三四五]|[一二三四五六七八九十两]项/.test(
      q,
    )
  )
    return;
  const defaults = { termCount: 7, squareAmplitude: 1, phasePi: 0.25 };
  let seen = false,
    amplitude = false;
  const rest = q
    .replace(/[1-9]年级/g, "")
    .replace(/(?:前|取|用|共|叠加)?(\d+)项(?:奇次谐波)?|n=(\d+)/g, (_, n, m) => {
      if (seen) return "0";
      seen = true;
      defaults.termCount = Number(n || m);
      return "";
    })
    .replace(/(?:振幅|幅值|a)(?:是|为|=|:)?(\d+(?:\.\d+)?)/g, (_, value) => {
      if (amplitude) return "0";
      amplitude = true;
      defaults.squareAmplitude = Number(value);
      return "";
    });
  if (
    !Number.isInteger(defaults.squareAmplitude * 10) ||
    /[\dπ%+=\-/]|赫兹|幅度为|频率为|方波与|方波和|比较|求解/.test(rest)
  )
    return;
  const r = fourierReadings(defaults);
  if (!r) return;
  const { termCount: n, squareAmplitude: A } = defaults;
  return {
    kind: "fourierSquare",
    title: "奇次谐波如何合成方波",
    input: {},
    defaults,
    quantities: {
      harmonic: { label: "最高谐波次数" },
      partial: { label: "观察点合成值" },
      overshoot: { label: "首峰超出量 / 跳幅", unit: "%" },
    },
    opening:
      "从一条正弦波开始，再依次加入 3、5、7 倍频等奇次谐波，振幅按次数的倒数缩小。各项在同一位置的高度相加，合成波就越来越接近橙色虚线。",
    steps: [
      [
        "base",
        "为什么只取奇次项",
        "以周期 $2\\pi$、振幅 $A=" +
          A +
          "$ 的对称方波为例，正半周期取 $A$，负半周期取 $-A$。奇对称使常数项和余弦项为零。正弦系数 $b_k=\\frac{2A}{\\pi}\\int_0^\\pi\\sin(kx)\\,dx=\\frac{2A}{k\\pi}(1-(-1)^k)$，偶数项恰好抵消。",
      ],
      [
        "stack",
        "从基波逐项叠加",
        "取前 $N=" +
          n +
          "$ 个非零项，最高到第 " +
          r.harmonic +
          " 次谐波。绿色曲线为 $$S_N(x)=\\frac{4A}{\\pi}\\sum_{j=1}^N\\frac{\\sin((2j-1)x)}{2j-1}.$$ 下方蓝线是最后加入的一项。拖动竖线，在同一位置比较不同项数的合成值。",
      ],
      [
        "jump",
        "跳变点为什么总在中线",
        "点「跳变点」。在 $x=0$ 和所有 $\\pi$ 的整数倍处，每一项都为零，因此级数取左右极限的平均值，不能把竖直跳变连成一个连续斜坡。",
      ],
      [
        "peak",
        "放大项数，观察吉布斯现象",
        "观察 51 项的首峰，再减少项数并点「定位首峰」。求导可得 $S_N'(x)=\\frac{2A}{\\pi}\\frac{\\sin(2Nx)}{\\sin x}$（$\\sin x\\ne 0$）。从零向右，导数首次由正变负，首峰位于 $x=\\pi/(2N)$，随项数增加向跳变点靠近。峰值超过上平台的部分趋近跳幅 $2A$ 的约 8.95%，尖峰越来越窄，却不会消失。",
      ],
    ],
  };
}
