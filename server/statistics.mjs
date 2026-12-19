import { chineseNumber } from "./experiment-input.mjs";
import { statisticsMath, displayNumber, sampleExtent } from "../math-mcp/domains/statistics-core.mjs";

const tools = statisticsMath();
const numeric = String.raw`[-+]?(?:\d+(?:\.\d+)?|\.\d+)`;
const unit =
  "(?:厘米|毫米|千米|千克|公斤|分钟|小时|摄氏度|毫秒|毫克|克|米|秒|元|岁|分(?!钟|别|布|组|析)|°C|cm|mm|kg|km|ms|mg|[gms](?![a-z]))";
const item = numeric + "\\s*" + unit + "?";
const series = new RegExp(item + "(?:\\s*[,、;]\\s*" + item + "){2,}", "gi");
const replaceVerb =
  "(?:改[为成到]|换[为成]|替换[成为]|变[为成]|调(?:整)?[为成到]|拖(?:动)?[至到]|移(?:动)?[至到]|修正为|更正为|→|->)";
const change = new RegExp("(" + item + ")\\s*" + replaceVerb + "\\s*(" + item + ")", "gi");
const integer = "(?:[零〇一二两三四五六七八九十百]+|\\d+)";
const serial =
  "(?:(倒数)?第\\s*(" +
  integer +
  ")\\s*(?:项|号(?:数据|观测值|样本)?|个?(?:数据|样本值?|观测值|数值|数字|点|数)|个)|最后(?:一项|一个(?:数据|样本|观测值|数值|数字|点|数)?))";
const position = new RegExp(serial + "(?:\\s*" + replaceVerb + "\\s*(" + item + "))?", "gi");
const extremeName = "(?:最大值|最高分|最小值|最低分|(?:最大|最小)的?(?:一个)?(?:观测值|样本|数据|数))";
const extremeEdit = new RegExp("(" + extremeName + ")\\s*" + replaceVerb + "\\s*(" + item + ")", "gi");
const unambiguousUnit = new RegExp("^" + unit + "$", "i");
const rank = (text) => (/^\d+$/.test(text) ? +text : chineseNumber(text));
const precise = (v) => tools.valid(v) && Number(v.toFixed(4)) === v;

function describeMedian({ sorted, median }, suffix) {
  const i = sorted.length >> 1;
  return sorted.length % 2
    ? "正中间是第 " + (i + 1) + " 个数，值为 " + displayNumber(median) + suffix
    : "中间两项是 " +
        sorted[i - 1] +
        " 和 " +
        sorted[i] +
        "，取两者的平均值 " +
        displayNumber(median) +
        suffix;
}

function suggestion(values, index, value, base, unit) {
  const old = values[index],
    { lo, hi, step } = sampleExtent([...values, value]);
  const maximum = old === base.maximum && base.minimum !== base.maximum;
  const start = "从第 " + (index + 1) + " 项的原值 " + displayNumber(old) + unit + " 出发，";
  const bound = maximum ? Math.min(hi, 1e6) : Math.max(lo, -1e6);
  const next =
    value !== old ? value : bound !== old ? bound : Number((old + (old >= 1e6 ? -1 : 1) * step).toFixed(4));
  const trial = tools.summarize(values.with(index, next));
  const text = (a, b) => (a === b ? "保持 " + displayNumber(b) + unit : "变为 " + displayNumber(b) + unit);
  return (
    start +
    "把橙点向" +
    (next < old ? "左" : "右") +
    "拖到 " +
    displayNumber(next) +
    unit +
    "。平均数" +
    text(base.mean, trial.mean) +
    "，中位数" +
    text(base.median, trial.median) +
    "。换项时上一项复原。"
  );
}

// One active edit is indexed in the original order. A sorted rank is a
// derived display value, never a substitute for the observation's identity.
export function statisticsScene({
  values,
  index = 0,
  value = values?.[index],
  unit = "",
  bins,
  quartiles,
  modified = value !== values?.[index],
  distribution = true,
  scale,
}) {
  if (!Array.isArray(values) || !Array.from(values).every(precise) || !precise(value))
    throw Error("请给出有限的原始样本和调整值，最多四位小数，绝对值不超过 100 万。");
  if (typeof unit !== "string" || (unit && !unambiguousUnit.test(unit)))
    throw Error("请统一各项的计量单位。");
  if (scale !== undefined && !["relative", "count", "density"].includes(scale))
    throw Error("直方图纵轴类型不明确。");
  const groups = bins ?? Math.max(1, Math.ceil(Math.sqrt(values.length)));
  const base = tools.summarize(values, groups, quartiles);
  const { stats: result } = tools.frame(values, index, value, groups, quartiles);
  const formatted = (n) => displayNumber(n) + unit;
  const delta = value - values[index],
    shift = result.mean - base.mean;
  let opening = modified
    ? "把 " +
      formatted(values[index]) +
      " 改为 " +
      formatted(value) +
      " 后，平均数" +
      (shift === 0
        ? "仍为 " + formatted(result.mean)
        : "从 " + formatted(base.mean) + " 变为 " + formatted(result.mean)) +
      "，中位数" +
      (base.median === result.median
        ? "仍为 " + formatted(base.median) + "。"
        : "从 " + formatted(base.median) + " 变为 " + formatted(result.median) + "。")
    : "这 " +
      values.length +
      " 个数的平均数为 " +
      formatted(base.mean) +
      "，中位数为 " +
      formatted(base.median) +
      "。";
  const meanNote = modified
    ? "总和从 " +
      formatted(base.sum) +
      " 变成 " +
      formatted(result.sum) +
      "。样本数没有变，平均数的变化量为 $" +
      displayNumber(delta) +
      "\\div " +
      values.length +
      (Math.abs(+displayNumber(shift) - shift) < 1e-10 ? "=" : "\\approx ") +
      displayNumber(shift) +
      "$" +
      unit +
      "。"
    : "将 " +
      values.length +
      " 个数加起来得到 " +
      formatted(base.sum) +
      "，再除以 " +
      values.length +
      "。拖动样本点，观察平均数怎样跟着它移动。";
  const rule = tools.ruleText(quartiles, values.length);
  const count = result.outlierCount;
  const named =
    count && count <= 6
      ? "，为 " +
        result.outlierIndices
          .map((i) => "第 " + (i + 1) + " 项 " + formatted(i === index ? value : values[i]))
          .join("、")
      : "";
  const range =
    "下、上四分位数分别为 " +
    formatted(result.q1) +
    "、" +
    formatted(result.q3) +
    "，四分位距为 " +
    formatted(result.iqr) +
    "。";
  const boxNote =
    rule +
    "。" +
    range +
    "两侧围栏是 " +
    formatted(result.lowerFence) +
    " 和 " +
    formatted(result.upperFence) +
    "。须端取围栏内最靠外的实测值 " +
    formatted(result.lowerWhisker) +
    " 和 " +
    formatted(result.upperWhisker) +
    "。严格越过围栏的有 " +
    count +
    " 项" +
    named +
    "。";
  if (distribution)
    opening += rule + "。" + range + "按 1.5 倍四分位距判定，异常值有 " + count + " 项" + named + "。";
  const quantities = Object.fromEntries(
    [
      ["mean", "平均数"],
      ["median", "中位数"],
      ["q1", "下四分位 Q1"],
      ["q3", "上四分位 Q3"],
      ["iqr", "四分位距"],
      ["lowerWhisker", "下须"],
      ["upperWhisker", "上须"],
      ["lowerFence", "下围栏"],
      ["upperFence", "上围栏"],
      ["outlierCount", "异常项数"],
    ].map(([key, label]) => [key, { label, unit: key === "outlierCount" ? "项" : unit }]),
  );
  const steps = [
    ["mean", "看每个数对平均数的影响", meanNote],
    [
      "middle",
      "重新排序，观察中间位置",
      "从小到大排列" +
        (modified ? "调整后的" : "原来的") +
        "数据，" +
        describeMedian(result, unit) +
        "。蓝圈标出参与计算的数值。",
    ],
    ...(distribution ? [["box", "区分围栏、须端与异常值", boxNote]] : []),
    ["explore", "拖动指定样本试一试", suggestion(values, index, value, base, unit)],
  ];
  return {
    kind: "statistics",
    title: distribution ? "样本分布与箱线图" : "平均数与中位数",
    opening,
    defaults: { index, value, ...(distribution ? { bins: groups } : {}) },
    input: {
      values: [...values],
      unit,
      modified: !!modified,
      ...(quartiles ? { quartiles } : {}),
      ...(scale ? { scale } : {}),
    },
    quantities,
    steps,
  };
}

export function statisticsLesson(query) {
  let q = query.normalize("NFKC").replaceAll("−", "-");
  if (
    q.length > 4600 ||
    !/均值|平均数|平均值|中位数|箱[线形型须]|四分位|异常值|离群|直方图|观测值|上下须|围栏|IQR/i.test(q)
  )
    return null;
  const distribution = /箱[线形型须]|四分位|异常值|离群|直方图|上下须|围栏|IQR/i.test(q);
  if (
    /加权|几何平均|调和平均|移动平均|平均速|方差|标准差|极差|众数|偏度|峰度|(?<!四)分位数|正态|概率|置信|缺失|抽样分布|回归|散点/.test(
      q,
    ) ||
    /代码|编程|证明|推导|翻译|仅用文字|不要(?:画|图)|不想看图|只要答案|多组|新增|再加|加入|去掉|删除|剔除|移除|漏记|未知|求原|反推|分别替换|都改|全部改|翻倍|百分|[%‰]|[a-zA-Z]\s*=/.test(
      q,
    )
  )
    return null;
  const scale = /频数直方图|纵轴.{0,3}频数/.test(q)
    ? "count"
    : /频率分布直方图|频率密度|频率\s*\/\s*组距/.test(q)
      ? "density"
      : undefined;
  q = q
    .replace(/频率\s*\/\s*组距/g, "频率密度")
    .replace(/(?<![\d.])1\.5\s*(?:倍|[×*])\s*(?:IQR|四分位距)/gi, "标准围栏")
    .replace(/(?<![\da-z])Q[123](?![\da-z])/gi, "四分位")
    .replace(/\[([+\-\d.\s]+)\]/g, (all, s) => "[" + s.trim().split(/\s+/).join(",") + "]");
  if (/\//.test(q)) return null;
  const requested = [
    ...q.matchAll(
      new RegExp(
        "(?:分(?:成|为)?|设置为?)\\s*(" +
          integer +
          ")\\s*组(?!数据|样本)|(?:组数|分组数)\\s*(?:为|是|取|:|=)?\\s*(" +
          integer +
          ")\\s*组?",
        "gi",
      ),
    ),
  ];
  if (requested.length > 1) return null;
  const bins = requested.length ? rank(requested[0][1] ?? requested[0][2]) : undefined;
  if (requested.length) q = q.replace(requested[0][0], "");
  if (/两组/.test(q)) return null;
  const quartiles = /线性插值/.test(q)
    ? "linear"
    : /(?<!不)(?:包含?|包括|计入|保留)(?:中间项|中位数|正中间)/.test(q)
      ? "includeMedian"
      : undefined;
  const lower = /最小|最低/.test(q),
    upper = /最大|最高/.test(q);
  const extreme = [...q.matchAll(extremeEdit)],
    positions = [...q.matchAll(position)],
    changes = [...q.matchAll(change)];
  if (extreme.length + positions.length + changes.length > 1) return null;
  if (positions.length && /排序|排好|从小到大|从大到小|按大小/.test(q)) return null;
  if (
    extreme.length &&
    (/同时|并列|所有|各自/.test(q) || (q.match(new RegExp(extremeName, "g")) ?? []).length !== 1)
  )
    return null;
  const mention = positions[0] ?? extreme[0] ?? changes[0];
  const target = positions[0]?.[3] ?? extreme[0]?.[2] ?? changes[0]?.[2];
  if (mention) q = q.replace(mention[0], "#");
  const lists = [...q.matchAll(series)];
  // With fewer than three observations require explicit list brackets, so
  // an unrelated pair of quantities never becomes an inferred sample.
  if (!lists.length) {
    const small = new RegExp("\\[\\s*(" + item + "(?:\\s*[,、;]\\s*" + item + ")?)\\s*\\]", "gi");
    for (const [all] of q.matchAll(small)) {
      const sequence = all.slice(1, -1);
      lists.push({ 0: sequence, index: q.indexOf(all) + 1 });
    }
  }
  if (lists.length !== 1) return null;
  const [list] = lists;
  const fields = list[0].split(/[,、;]/);
  if (fields.length > 256 || fields.some((v) => /^[+-]?0\d/.test(v.trim()))) return null;
  let rest = q.slice(0, list.index) + "#" + q.slice(list.index + list[0].length);
  // Sample size is metadata only if it agrees with the actual series.
  rest = rest.replace(
    /(\d+)\s*(?:个(?:人|学生|同学|样本值?|观测值|数值|数据|数字|数)|名(?:学生|同学)|次(?:测验|考试|测量)|位(?:同学|学生)|人)(?=[^#\d]*#)/g,
    (all, count) => (+count === fields.length ? "" : all),
  );
  if (
    /[\d=<>]|改成|改为|变为|变成|替换|调整为|换成|更正|修正|增加|减少|加上|减去|都[加减乘除]/.test(rest) ||
    /[a-zA-Z°]\s*#|#\s*[a-zA-Z°]|[a-zA-Z?？一二三四五六七八九十零]\s*[,、;]\s*#|#\s*[,、;]\s*[a-zA-Z?？一二三四五六七八九十零]/.test(
      rest,
    )
  )
    return null;
  if (changes.length && /所有|每个|每一个|[二两三四五六七八九十]个\s*#/.test(rest)) return null;
  const values = fields.map((v) => parseFloat(v));
  const tokens = fields.concat(changes[0]?.[1] ?? [], target ?? []);
  if (tokens.some((v) => Math.abs(parseFloat(v)) > 1e6 || /\.\d{5}/.test(v))) return null;
  const units = new Set(tokens.map((v) => v.replace(new RegExp(numeric), "").trim()).filter(Boolean));
  if (units.size > 1) return null;
  const suffix = [...units][0] ?? (/成绩|分数|得分|最高分|最低分/.test(query) ? "分" : "");
  let index;
  if (positions.length) {
    const [, fromEnd, numeral] = positions[0];
    const k = numeral ? rank(numeral) : 1;
    if (!Number.isInteger(k) || k < 1 || k > values.length) return null;
    index = fromEnd || !numeral ? values.length - k : k - 1;
  } else if (changes.length) {
    index = values.indexOf(parseFloat(changes[0][1]));
    if (index < 0) return null;
    const named = q.slice(0, q.indexOf("#")).match(new RegExp("(" + extremeName + ")\\s*(?:从|由)?\\s*$"));
    if (named && values[index] !== (/大|高/.test(named[1]) ? Math.max : Math.min)(...values)) return null;
  } else if (extreme.length || upper || lower) {
    const maximum = extreme.length ? /大|高/.test(extreme[0][1]) : upper;
    const value = (maximum ? Math.max : Math.min)(...values);
    if (extreme.length && values.filter((n) => n === value).length > 1 && !/一个(?:最|最高|最低)/.test(query))
      return null;
    index = values.indexOf(value);
  } else {
    const result = tools.summarize(values);
    index = (distribution ? result.outlierIndices[0] : undefined) ?? result.order[0];
  }
  try {
    return statisticsScene({
      values,
      index,
      value: target ? parseFloat(target) : values[index],
      unit: suffix,
      modified: !!target,
      bins,
      quartiles,
      distribution: distribution || bins !== undefined,
      scale,
    });
  } catch {
    return null;
  }
}
