import { sequenceReading } from "../labs/progression.mjs";
const fmt = (v) => String(+v.toPrecision(7));
function number(x) {
  if (!x) return NaN;
  if (Number.isFinite(+x)) return +x;
  if (!/^[一二两三四五六七八九]?十[一二三四五六七八九]?$|^[一二两三四五六七八九]$/.test(x)) return NaN;
  const digit = (c) => "零一二三四五六七八九".indexOf(c.replace("两", "二"));
  if (!x.includes("十")) return digit(x);
  const [a, b] = x.split("十");
  return (a ? digit(a) : 1) * 10 + (b ? digit(b) : 0);
}
function arithmetic(q) {
  if (
    /等比|递推|已知和|交错|偶数项|奇数项|平方|求公差|求首项|第几|至少|最多|证明|反求|求出项数|乘以|百分|取值/.test(
      q,
    )
  )
    return;
  const a = q.match(/(?:首项|第一个数|第一项|从)(?:是|为|=)?(-?\d+(?:\.\d+)?)(?:开始)?/);
  const d = q.match(/(公差|每[次项](?:增加|多|少|减少|加|减))(?:是|为|=)?(-?\d+(?:\.\d+)?)/);
  if (!a || !d) return;
  let rest = q.replace(a[0], "").replace(d[0], "");
  const indices = [...rest.matchAll(/(?:第|前)(\d+|[一二三四五六七八九十两]+)(?:项|个)/g)];
  if (!indices.length) return;
  const n = number(indices[0][1]);
  if (!(Number.isInteger(n) && n >= 1 && n <= 32) || indices.some((m) => number(m[1]) !== n)) return;
  for (const m of indices) rest = rest.replace(m[0], "");
  if (/[\d=<>*/%]|分之|倍|年|米|元|天|小时/.test(rest.replace(/是不是-?\d+(?:\.\d+)?(?=[?,。])/, ""))) return;
  const start = +a[1],
    delta = +d[2] * (/少|减/.test(d[1]) ? -1 : 1);
  if (![start, delta].every((x) => Math.abs(x) <= 1e5)) return;
  return [{ mode: "arithmetic", start, delta }, n];
}

function interest(q) {
  if (
    !/复利/.test(q) ||
    !/单利/.test(q) ||
    /每月|按月|季度|半年|存入|取出|追加|贷款|税|每年存|通胀|不同利率|改变利率|折现/.test(q)
  )
    return;
  const a = q.match(/(?:本金|存款)(?:为|是)?(\d+(?:\.\d+)?)元/);
  const r = q.match(/年利率(?:为|是)?(\d+(?:\.\d+)?)[%]/);
  if (!a || !r) return;
  const years = [...q.matchAll(/(\d+|[一二三四五六七八九十两]+)年/g)];
  if (!years.length) return;
  const n = number(years[0][1]);
  if (!Number.isInteger(n) || n < 1 || n > 30 || years.some((m) => number(m[1]) !== n)) return;
  let rest = q.replace(a[0], "").replace(r[0], "");
  for (const m of years) rest = rest.replace(m[0], "");
  if (/\d|%/.test(rest.replace(/都是\d+(?:\.\d+)?元?吗/, ""))) return;
  if (!(+a[1] > 0 && +a[1] <= 1e7 && +r[1] > 0 && +r[1] <= 30)) return;
  return [{ mode: "interest", start: +a[1], rate: +r[1] / 100 }, n];
}
export function progressionLesson(question) {
  const q = question.normalize("NFKC").replace(/\s/g, "").replaceAll("−", "-");
  if (/计算机|回报|利率变|月利率|每期|按日|贴现|手续费|利率调整|负利率|单利率|定投|月复利/.test(q)) return;
  if (q.length > 135 || /图中|如图|写代码|编程|算法|建议|推荐|理财|产品|买哪/.test(q)) return;
  const spec = interest(q) ?? arithmetic(q);
  if (!spec) return;
  const [base, n] = spec;
  const input = { ...base, limit: Math.max(n, Math.min(12, n + 4)) };
  const defaults = { periodIndex: n },
    m = sequenceReading(defaults, input);
  const shared = { kind: "progression", input, defaults };
  if (input.mode === "interest")
    return {
      ...shared,
      title: "单利与复利 · 利息的计算基数",
      quantities: {
        accrued: { label: "复利本息", unit: "元" },
        simple: { label: "单利本息", unit: "元" },
        extra: { label: "两者差额", unit: "元" },
      },
      opening:
        "按年结息，本金 " +
        input.start +
        " 元，年利率 " +
        fmt(input.rate * 100) +
        "%。" +
        n +
        " 年后的单利本息约为 **" +
        fmt(m.simple) +
        " 元**，复利本息约为 **" +
        fmt(m.accrued) +
        " 元**。",
      steps: [
        [
          "one",
          "第一年从相同的本金出发",
          "第一年的利息都是本金乘年利率，即 " + fmt(input.start * input.rate) + " 元。",
        ],
        [
          "two",
          "第二年起计息基数不同",
          "蓝柱每年增加相同的金额。绿柱把上一年的利息也计入下一年的本金，所以每年都乘 " +
            fmt(1 + input.rate) +
            "。",
        ],
        [
          "goal",
          "代入年数核对",
          "单利本息为 $P(1+nr)$，复利本息为 $P(1+r)^n$。拖动年份，比较柱顶的差距。这里只计算固定年利率、不追加本金的数学模型。",
        ],
      ],
    };
  return {
    ...shared,
    title: "等差数列 · 第几项与前几项的和",
    quantities: { term: { label: "当前项" }, sum: { label: "前 n 项和" } },
    opening: "第 " + n + " 项为 **" + fmt(m.term) + "**，前 " + n + " 项的和为 **" + fmt(m.sum) + "**。",
    steps: [
      ["one", "先找到起点", "第一项为 " + input.start + "。这时还没有加过公差。"],
      [
        "two",
        "每走一步加一次公差",
        "相邻两项相差 " + input.delta + "。从第一根柱子到第 n 根柱子只走了 n−1 步，因此 $a_n=a_1+(n-1)d$。",
      ],
      [
        "goal",
        "首尾配对求和",
        "把同一列数倒过来排在下方，上下两项相加都等于首项加末项。两排合起来有 " +
          n +
          " 对，所以 $S_n=n(a_1+a_n)/2$。拖动选择项数，对照单项和总和。",
      ],
    ],
  };
}
