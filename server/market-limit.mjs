import { marketCeiling } from "../labs/models.mjs";
import { namedLines } from "./linear-input.mjs";

const limitNames = /最高限价|价格上限|限价上限|最高价|限价/;
const priceMove =
  /(?:价格上限|最高限价|限价上限|最高价|限价)\s*(?:(?:从|由|设为|设置为|定为|为|是|等于|[=:：])\s*)?(\d+(?:\.\d+)?)\s*(?:元|块)?(?:\s*(?:改|调|降|升|提高|降低|变|上调|下调|调整|增)?(?:成|为|至|到|→|->)\s*(\d+(?:\.\d+)?)\s*(?:元|块)?)?/;
const display = (x) => Number(x.toPrecision(6));

function parse(query) {
  if (
    !limitNames.test(query) ||
    /税|补贴|配给|非线性|最低限价|价格下限|垄断|分段|弹性|福利|补偿|损失|剩余|拍卖|定量|[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(
      query,
    )
  )
    return null;
  const q = query.normalize("NFKC").replaceAll("−", "-");
  const parsed = namedLines(q, /(?<![a-zA-Z])Q\s*_?\s*([ds])\s*=/gi, "P");
  if (!parsed) return null;
  const { lines, rest } = parsed;
  const given = rest.match(priceMove);
  if (
    /[\d=]/.test(rest.replace(priceMove, "")) ||
    (!given && /设为|定为|改为|下调|上调|降至|升至/.test(rest))
  )
    return null;
  if (!lines.size) {
    return !given &&
      !/[方]程|供需函数|求解|计算|几元|多少元/.test(q) &&
      /限价|供需|短缺|均衡|供给|需求|影响/.test(q)
      ? { supply: 2, offset: 0, intercept: 12, demand: 1, example: true }
      : null;
  }
  if (lines.size !== 2 || !lines.has("s") || !lines.has("d")) return null;
  const { m: supply, b: offset } = lines.get("s");
  const { m: slope, b: intercept } = lines.get("d"),
    demand = -slope;
  const cap = given ? Number(given[1]) : undefined,
    next = given?.[2] ? Number(given[2]) : undefined;
  if (
    ![supply, demand, intercept].every((v) => v > 0 && v <= 1e4) ||
    Math.abs(offset) > 1e4 ||
    offset >= intercept ||
    intercept / demand > 1e4 ||
    supply * intercept + offset * demand <= 0 ||
    cap > 1e4 ||
    next > 1e4
  )
    return null;
  return { supply, offset, intercept, demand, cap, next };
}

export function ceilingLesson(q) {
  const setup = parse(q);
  if (!setup) return null;
  const { supply, offset, intercept, demand, next, example } = setup;
  const input = {
    supply,
    intercept,
    demand,
    ...(offset ? { offset } : {}),
    ...(next != null ? { next } : {}),
  };
  const priceLimit = (c) => marketCeiling(c, supply, intercept, demand, offset);
  const eq = priceLimit(0).equilibrium;
  const cap = setup.cap ?? Number((0.6 * eq).toPrecision(5));
  const describe = (c) => {
    const r = priceLimit(c);
    return (
      "价格上限为 **" +
      display(c) +
      "** 时，" +
      (r.supply > 0 ? "成交价为 " + display(r.price) : "按上限报价也没有供给，无法形成成交价") +
      "，需求量为 " +
      display(r.demand) +
      "，供给量为 " +
      display(r.supply) +
      "，实际成交量为 **" +
      display(Math.min(r.demand, r.supply)) +
      "**，短缺量为 **" +
      display(r.shortage) +
      "**。"
    );
  };
  const binding = cap < eq;
  const steps = [
    [
      "given",
      setup.cap != null ? "题设中的限价" : "先看一个有效限价",
      "令供给量等于需求量，得到均衡价 $P^*=(" +
        intercept +
        "-(" +
        offset +
        "))/(" +
        supply +
        "+" +
        demand +
        ")\\approx " +
        display(eq) +
        "$。" +
        (binding
          ? priceLimit(cap).supply > 0
            ? "最高限价低于均衡价，允许的最高价格就是成交价，供给量限制了实际销量。"
            : "在这一上限下，卖方没有供给。读图时看限价线与需求线的交点，所有需求都未能成交。"
          : "最高限价并不强制商家按上限卖。只要上限高于或等于均衡价，实际成交价就留在供需交点。"),
    ],
  ];
  if (next != null)
    steps.push([
      "changed",
      "把限价移到 " + display(next),
      describe(next) + (next >= eq ? "成交价回到供需交点。" : "两条竖向投影之间的水平距离就是买不到的数量。"),
    ]);
  if (next == null || next < eq === binding) {
    steps.push(
      binding
        ? ["free", "对照高于均衡价的情形", "把限价抬到均衡价以上，再上调时成交价不再变化。"]
        : ["binding", "对照低于均衡价的情形", "压低限价，在同一实际价格下读取供需差额。"],
    );
  }
  const quantity = (label) => ({ label, unit: "" });
  const setupSentence = example ? "以 $Q_s=2P$、$Q_d=12-P$ 为例。" : "按题设的供需关系，";
  return {
    kind: "ceiling",
    title: "价格上限下的成交量与供需缺口",
    input,
    defaults: { cap },
    steps,
    quantities: {
      equilibrium: quantity("自由市场均衡价"),
      price: quantity("供需读数对应价格"),
      supply: quantity("供给量"),
      demand: quantity("需求量"),
      shortage: quantity("短缺量"),
    },
    opening:
      setupSentence +
      "自由市场的均衡价为 **" +
      display(eq) +
      "**。" +
      describe(cap) +
      (next != null ? describe(next) : ""),
  };
}
