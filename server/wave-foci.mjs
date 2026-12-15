import { curve, equation, exactPi, expressed, rounded, scalar } from "./sine-lesson.mjs";

// A single determined sine. Keep compound and inverse questions on the general path.
const bare = new RegExp("([+-]?(?:" + scalar + ")?)\\*?sin");
export function singleSine(question) {
  if (
    !/sin/i.test(question) ||
    !/振幅|周期|多高|多久重复|峰谷|值域/.test(question) ||
    /[⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉°]|\d\s+\d/.test(question)
  )
    return null;
  let q = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\\(?:left|right)/g, "")
    .replace(/\\sin/g, "sin")
    .replace(/\\?pi/g, "π")
    .replace(/\\(?:d|t)?frac\{([0-9.π+-]+)\}\{([0-9.]+)\}/g, "$1/$2")
    .replace(/\\(?:cdot|times)|[×·]/g, "*")
    .replace(/\\[()[\]]|\\[,;!]|\$|\s+/g, "")
    .replace(/[−–]/g, "-");
  if (!q.includes("=")) q = q.replace(bare, "y=$1sin");
  const matches = [...q.matchAll(equation)];
  if (matches.length !== 1) return null;
  const rest = q
    .replace(equation, "")
    .replace(/(?:变成?|扩大|缩小|增加|减小)(?:了|为)?[一二两三四五六七八九十\d.]+倍/g, "")
    .replace(
      /最小正周期|正周期|周期|振幅|值域|峰谷|高度|多高|多久|重复|一次|多长|变成|改成|正弦|函数|曲线|图像|图象|图形|图解|图上|标出|画出|绘制|画图|求出|看出|说说|说明|解释|演示|展示|可视化|指出|分别|觉得|认为|为什么|怎么|怎样|如何|多少|一下|是不是|对不对|以及|并且|帮|请|问|我|把|将|给|画|求|看|标|的|为|及|并|和|与|是|它|也|了|对|吗|呢|[,。;:!?、]/g,
      "",
    );
  if (rest) return null;
  const wave = curve(matches[0]);
  if (!wave) return null;
  const { amplitude, omega, phase, offset } = wave;
  const a = Math.abs(amplitude),
    w = Math.abs(omega),
    period = (2 * Math.PI) / w;
  // Center near a trough to show two peaks without putting the probe on an extremum.
  const valley = ((-Math.sign(amplitude) * Math.PI) / 2 - phase) / omega;
  const probe = valley - Math.round(valley / period) * period + 0.09 * period;
  if (Math.abs(probe) > 100 || a < 0.01 || w < 0.05) return null;
  const body = [
    "对 $y=" +
      expressed(wave) +
      "$，**振幅是 $" +
      rounded(a) +
      "$，最小正周期是 $" +
      exactPi(period) +
      "$**。",
    "先看纵向。正弦值从 $-1$ 到 $1$，图中虚线是中线 $y=" +
      rounded(offset) +
      "$。波峰为 $" +
      rounded(offset + a) +
      "$，波谷为 $" +
      rounded(offset - a) +
      "$，振幅是峰谷高度差的一半，即 $|A|=" +
      rounded(a) +
      "$。",
    "再看横向。相邻两个峰之间，括号里的角恰好变化一整圈，故 $|\\omega|T=2\\pi$，$T=2\\pi/|\\omega|=" +
      exactPi(period) +
      "$。与 $y=\\sin x$ 相比，周期变为原来的 $" +
      rounded(1 / w) +
      "$ 倍。相邻一峰一谷的横距只有 $" +
      exactPi(period / 2) +
      "$。",
    "先只调振幅系数 A，观察峰与中线的距离。再保持 A 不变，增大角频率的绝对值，看相邻两峰怎样靠近。",
  ].join("\n\n");
  return {
    args: { type: "sine_wave", parameters: { ...wave, probe }, output: "canvas" },
    body,
    linkedPlot: true,
  };
}

// Resolve an explicit axis direction before assigning x/y. Without it the coordinates are ambiguous.
export function fociQuestion(question) {
  if (!/焦点|焦半径/.test(question) || /\d\s+\d|[⁰¹³⁴⁵⁶⁷⁸⁹₀-₉]/.test(question)) return null;
  let q = question
    .replaceAll("²", "^2")
    .normalize("NFKC")
    .replace(/[−–]/g, "-")
    .replace(/\\left|\\right|\\[()[\]]|\$|\s/g, "")
    .replace(/\\(?:d|t)?frac\{([xy]\^\{?2\}?)\}\{(\d+(?:\.\d+)?)\}/g, "$1/$2")
    .replaceAll("^{2}", "^2");
  const long = q.match(
    /长半轴(沿|在|为)?(水平|横向|竖直|纵向|[xy]轴)(?:方向|上)?(?:长)?(?:为|等于|是|=)?(\d+(?:\.\d+)?)/,
  );
  const short = q.match(/短半轴(?:长)?(?:为|等于|是|=)?(\d+(?:\.\d+)?)/);
  if (long && short && q.includes("椭圆")) {
    const a = Number(long[3]),
      b = Number(short[1]);
    if (!(a > b && b >= 0.1 && a <= 100)) return null;
    const [x, y] = /水平|横向|x轴/.test(long[2]) ? [a, b] : [b, a];
    q = q.replace(long[0], "x^2/" + x * x + "+y^2/" + y * y + "=1").replace(short[0], "");
  }
  if (!/[xy]\^2\/[\d.]+\+[xy]\^2\/[\d.]+=1/.test(q)) return null;
  const proposed = q.match(/焦点(?:坐标)?是\((±?\d+(?:\.\d+)?),(±?\d+(?:\.\d+)?)\)吗/);
  if (proposed)
    q = q.replace(proposed[0], "焦点").replace(/距离(?:加起来|之和|和)是不是\d+(?:\.\d+)?/, "距离和");
  return "椭圆" + q.replace(/并标出|动点|坐标|在哪(?:里)?|在哪儿|是多少|为多少|加起来|如何|分别|哪儿/g, "");
}
