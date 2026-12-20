import { eveningDesign, solarRoofModel, solarLimits } from "../labs/solar-roof.mjs";
import {
  independentExplanation,
  presentationMode,
  shortAnswerRequested,
} from "./subject-tools.mjs";
const fmt = (v) => v.toFixed(1);
export function solarRoofLesson(question, previous) {
  if (
    typeof question !== "string" ||
    !independentExplanation(question) ||
    shortAnswerRequested(question) ||
    presentationMode(question) === "text"
  )
    return null;
  const q = question.normalize("NFKC").replace(/\s/g, "");
  if (/\d\.\d|[一二两三四五六七八九十百半](?:米|度|千瓦时)|屋顶面积|西南|东南|北侧遮挡|北楼比南楼高/.test(q)) return null;
  const follow =
    previous?.kind === "solarRoof" && /换成|改成|改为|调到|如果|改到/.test(q);
  if (
    !follow &&
    (!/光伏|太阳能板/.test(q) || !/阴影|影子|遮挡|楼间距|楼高差/.test(q))
  )
    return null;
  if (
    /电价|效率|逆变|寿命|倾斜|斜屋|西侧|东侧|南纬|实际天气|阴天|并网收益|年发电|负载曲线|[-−]\d/.test(
      q,
    )
  )
    return null;
  const defaults = follow
    ? { ...previous.defaults }
    : {
        latitude: 30,
        height: 14,
        gap: 17,
        capacity: 30,
        hour: 10.5,
        season: 0,
      };
  let rest = q;
  const seasons = [/冬至/, /春分|秋分/, /夏至/].map((re) => re.test(q));
  if (seasons.filter(Boolean).length > 1) return null;
  if (seasons.includes(true)) defaults.season = seasons.indexOf(true);
  for (const [k, re] of [
    ["latitude", /北纬(\d+)[度°]/],
    [
      "height",
      /(?:楼高差|高出|高|高度差)(?:为|改为|改成|调到|=)?(\d+)(?:米|m)(?!m)/i,
    ],
    ["gap", /(?:间距|相距|楼距|距离)(?:为|改为|改成|调到|=)?(\d+)(?:米|m)(?!m)/i],
    ["capacity", /(\d+)(?:千瓦时|kwh)/i],
  ]) {
    const m = rest.match(re);
    if (!m) continue;
    const [a, b] = solarLimits[k];
    if (+m[1] < a || +m[1] > b) return null;
    defaults[k] = +m[1];
    rest = rest.replace(m[0], "");
  }
  if (/\d/.test(rest) || (follow && rest === q && !seasons.includes(true)))
    return null;
  const { readings: r } = solarRoofModel(defaults);
  const base = solarRoofModel({ ...defaults, capacity: 0 }).readings;
  const { latitude, height, gap, capacity, season } = defaults;
  const design = r.evening>1e-8 ? eveningDesign(defaults) : null;
  const comparison = !design ? "" : design.gap>gap
    ? "保持楼间距，即使配满 100 kWh 也无法覆盖晚自习。"+(design.capacity>capacity?"点「只增容」换成 "+design.capacity+" kWh，仍缺 "+fmt(design.only)+" kWh。":"")+"点「调整选址」，把间距改为 "+design.gap+" m，配 "+design.capacity+" kWh 即可覆盖晚自习。这是按整米、整千瓦时先找最小增距，再找最小增容的结果。"
    : "保持楼间距，按整千瓦时试算，容量至少需 "+design.capacity+" kWh 才能覆盖晚自习。";
  const quantity = (label, unit = "kWh") => ({ label, unit });
  return {
    kind: "solarRoof",
    title: "校园光伏 · 日照遮挡与储能调度",
    input: {},
    defaults,
    quantities: {
      production: quantity("全天发电"),
      purchased: quantity("电网购电"),
      evening: quantity("晚自习购电"),
      spill: quantity("剩余未用"),
      loss: quantity("遮挡损失"),
      power: quantity("实时发电", "kW"),
      saved: quantity("当前电量"),
    },
    opening:
      "按晴天直射光模型，未给定的条件采用示例值。北纬 " +
      latitude +
      "° 的" +
      ["冬至", "春秋分", "夏至"][season] +
      "，南楼比光伏屋顶高 " +
      height +
      " m，楼间距 " +
      gap +
      " m。按下方示例负荷，全天可发电 " +
      fmt(r.production) +
      " kWh，购电 " +
      fmt(r.purchased) +
      " kWh，剩余未利用 " +
      fmt(r.spill) +
      " kWh。" +
      (r.evening > 1e-8
        ? "晚自习仍需从电网购入 " +
          (r.evening < 0.05 ? "不足 0.05" : fmt(r.evening)) +
          " kWh。"
        : "晚自习期间可由光伏和储能供电。"),
    steps: [
      [
        "shade",
        "阴影覆盖了多大面积",
        "假设南楼沿东西方向无限延伸，屋顶水平铺板，南北长 10 m、东西宽 20 m。将太阳方向投影到南北剖面，楼高差乘以太阳方向的向南分量与向上分量之比，得到北向影长。太阳在北侧时南楼不挡光。影长超过楼间距的部分才落到板上。",
      ],
      [
        "energy",
        "从一束光算到全天电量",
        "取晴天法向直射辐照度 800 W/m²，光电效率 20%，忽略散射、温升和串联失配。直射辐照度乘太阳高度角正弦、受光面积和效率，得到当前功率。每 5 分钟取中点积分，遮挡使全天少发 " +
          fmt(r.loss) +
          " kWh。",
      ],
      [
        "night",
        "白天的余电能撑到放学吗",
        "按真太阳时，8 至 18 时负荷 6 kW，18 至 22 时晚自习 4 kW，其余 1 kW。电池零点为空，理想无损，不限充放电功率。光伏优先供负荷，余电充满后弃用，缺口先放电再购电。容量从 0 增至 " +
          capacity +
          " kWh，全天购电从 " +
          fmt(base.purchased) +
          " 变为 " +
          fmt(r.purchased) +
          " kWh，晚自习购电从 " +
          fmt(base.evening) +
          " 变为 " +
          fmt(r.evening) +
          " kWh。" + comparison,
      ],
    ],
  };
}
