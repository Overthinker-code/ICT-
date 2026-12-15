import { routeReading } from "../labs/route-motion.mjs";

const fmt = (x) => String(+x.toFixed(5));
function readMotion(q) {
  if (
    /东北|东南|西北|西南|转弯|[千公毫厘]米|公里|往返\d|速率求|平均|速度大小|加速度大小|相遇|追上|圆周|往返几|多次|每次/.test(
      q,
    )
  )
    return;
  const segments = [
    ...q.matchAll(/([东西南北])(?:走|行进|行驶|行|跑|移动|骑行)?(?:了)?(\d+(?:\.\d+)?)(?:米|m)(?!每|\/)/g),
  ];
  if (segments.length >= 2 && segments.length <= 6) {
    const axis = /[东西]/.test(segments[0][1]) ? "东西" : "北南";
    if (segments.some(([, dir, n]) => !axis.includes(dir) || +n <= 0 || +n > 1e5)) return;
    const rest = segments.reduce((q, m) => q.replace(m[0], ""), q);
    if (
      /[东西南北]|速度|时间|秒|循环|重复|再走|返回|回到|回原|折回|[+-]\d/.test(rest) ||
      (/\d/.test(rest) && !/[对吗是否]/.test(rest))
    )
      return;
    return {
      legs: segments.map(([, d, n]) => (axis[0] === d ? +n : -n)),
      positive: axis[0],
      negative: axis[1],
    };
  }
  if (/向左|向西|向北|向南|向右|正方向|斜坡|斜面|竖直|重力|加速度为|碰撞|反弹|先后|再以/.test(q)) return;
  const s = q
    .replace(/每秒(\d+(?:\.\d+)?)米刹车/g, "$1m/s刹车")
    .replace(/m\/s\^?2|米每二次方秒|米每秒平方/g, "加速度单位")
    .replaceAll("米每秒", "m/s")
    .replaceAll("米和秒", "m,s")
    .replaceAll("每秒慢", "减速度")
    .replaceAll("每秒", "")
    .replaceAll("秒", "s")
    .replaceAll("米", "m")
    .replaceAll("负", "-")
    .replace(/正(?=\d)/g, "");
  const nums = s
    .replace(/(?:位移|路程)也?为?0(?:说明|吗)/g, "")
    .match(/-?\d+(?:\.\d+)?/g)
    ?.map(Number);
  if (!nums || nums.length !== 3 || !nums.every((v) => Math.abs(v) <= 1e4)) return;
  if (
    /刹停|刹车|停下/.test(q) &&
    /匀减速|减速度|每秒慢/.test(q) &&
    /静止|不倒车|刹停/.test(q) &&
    /位移|走了|路程|代入/.test(q)
  ) {
    const [speed, a, duration] = nums;
    if (
      !/^\D*[\d.]+[^0-9]+[\d.]+[^0-9]+[\d.]+s/.test(s) ||
      !/(?:初速|车速|速度为|每秒\d|\dm\/s).*?(?:每秒慢|匀减速|加速度单位|减速度)/.test(s) ||
      !/(?:m\/s|m,s|初速)/.test(s) ||
      speed <= 0 ||
      a <= 0 ||
      duration <= 0 ||
      /千|km|分钟/.test(q)
    )
      return;
    return { speed, acceleration: -a, duration, positive: "初速方向", negative: "反向", stop: true };
  }
  if (!/速度从|速度\d|从[-+]?\d/.test(s) || !/匀加速|均匀变/.test(s) || !/路程|位移/.test(s)) return;
  const t = s.match(/(\d+(?:\.\d+)?)s/);
  const v = s
    .replace(/(?:位移|路程)也?为?0(?:说明|吗)/g, "")
    .replace(t?.[0] ?? "", "")
    .match(/-?\d+(?:\.\d+)?/g)
    ?.map(Number);
  if (!t || +t[1] <= 0 || v?.length !== 2 || v[0] === v[1] || !s.includes("m/s")) return;
  return {
    speed: v[0],
    acceleration: (v[1] - v[0]) / +t[1],
    duration: +t[1],
    positive: "向右",
    negative: "向左",
  };
}

export function routeLesson(question) {
  const q = question.normalize("NFKC").replace(/\s/g, "").replaceAll("−", "-");
  if (
    !/路程|位移|离起点|走了多远|走了几米|刹停后静止.{0,8}代入/.test(q) ||
    /求证|英文|翻译|编程|如图|图中|图像|[北南东西].*加速度|分钟|小时|km|千米|m[iI]n|反弹|第几|落地/.test(q)
  )
    return;
  const input = readMotion(q);
  if (!input || (!input.legs && !Number.isFinite(input.acceleration))) return;
  const defaults = { travelPercent: 100 };
  const { distance, displacement } = routeReading(defaults, input);
  const direction =
    Math.abs(displacement) < 1e-9
      ? "回到起点"
      : (displacement > 0 ? input.positive : input.negative) + " " + fmt(Math.abs(displacement)) + " m";
  const { speed, acceleration, duration, stop, legs } = input;
  const t0 = -speed / acceleration;
  const method = legs
    ? "向" +
      input.positive +
      "为正方向。各段有符号位移依次为 " +
      legs.join("、") +
      " m。上方的小圆点表示当前位置，每行箭头表示一段路。进度条按段播放，不代表匀速。"
    : "取初速度 " +
      fmt(speed) +
      " m/s，加速度 " +
      fmt(acceleration) +
      " m/s²，总时长 " +
      duration +
      " s。速度随时间线性变化的阶段，用平均速度乘以时长可求出这段的位移。";
  let split = "各段带符号相加得到位移，先取绝对值再相加得到路程。";
  if (!legs)
    split =
      t0 > 0 && t0 < duration
        ? "在 " +
          fmt(t0) +
          " s 时速度变为零。此时位置为 " +
          fmt((speed * t0) / 2) +
          " m。" +
          (stop
            ? "刹停后保持静止，余下时间内位移为零。"
            : "随后运动反向，把速度图中横轴两侧的三角形面积取绝对值后相加才是路程。")
        : "在题给时间内没有改变速度方向，路程就等于位移的绝对值。";
  return {
    kind: "routeMotion",
    title: "路程与位移 · 走过的路和最终位置",
    input,
    defaults,
    quantities: {
      distance: { label: "路程", unit: "m" },
      displacement: { label: "位移", unit: "m" },
      ...(!legs && { time: { label: "时间", unit: "s" }, velocity: { label: "速度", unit: "m/s" } }),
    },
    opening:
      "路程是 **" + fmt(distance) + " m**，位移是 **" + fmt(displacement) + " m**（" + direction + "）。",
    steps: [
      ["start", "选定起点和正方向", method],
      ["leg", "看运动方向有没有改变", split],
      [
        "finish",
        "对照两条长度",
        "只看起点和终点得到位移。把经过的每一段都计入得到路程，折返时两者的大小便会不同。",
      ],
    ],
  };
}
