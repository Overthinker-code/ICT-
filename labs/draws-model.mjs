// A two-draw probability tree. The selected event is a subset of its four
// leaves. Compute priors, conditional paths and posterior mass separately.
const groups = [
  ["AA", [0]],
  ["AB", [1]],
  ["BA", [2]],
  ["BB", [3]],
  ["mixed", [1, 2]],
  ["same", [0, 3]],
  ["someA", [0, 1, 2]],
  ["someB", [1, 2, 3]],
];
const requireValue = (v, m) => {
  if (!v) throw RangeError(m);
};
const short = (s) =>
  typeof s === "string" &&
  s.trim() === s &&
  s.length >= 1 &&
  s.length <= 5 &&
  !/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/.test(s);
const fields = (o, keys) =>
  o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
const percent = (n) => Number((100 * n).toPrecision(5)) + "%";
function fraction(n, d) {
  if (!d) return "—";
  let a = n,
    b = d;
  while (b) [a, b] = [b, a % b];
  return n === 0 ? "0" : n === d ? "1" : n / a + "/" + d / a;
}
function tree(bin, replace, selected) {
  const {
      counts: [x, y],
      prior,
    } = bin,
    counts = [x, y],
    n = x + y;
  const paths = Array.from({ length: 4 }, (_, i) => {
    const first = i >> 1,
      second = i % 2;
    const a = counts[first],
      b = a ? counts[second] - Number(!replace && first === second) : 0;
    const denominator = n - Number(!replace);
    const units = a * b;
    return {
      first,
      second,
      firstRate: fraction(a, n),
      nextRate: a ? fraction(b, denominator) : "—",
      units,
      mass: units / (n * denominator),
      rate: fraction(units, n * denominator),
      on: selected.includes(i),
    };
  });
  const good = selected.reduce((sum, i) => sum + paths[i].units, 0);
  const ways = n * (n - Number(!replace));
  return { paths, conditional: good / ways, rate: fraction(good, ways), joint: (prior * good) / ways };
}
export function drawsPlan(source, plan) {
  const { names, bins, replace = false, target = "mixed" } = source;
  requireValue(
    fields(source, ["kind", "names", "bins", "target", "replace", "initial"]) &&
      typeof replace === "boolean" &&
      Array.isArray(names) &&
      names.length === 2 &&
      names.every(short) &&
      names[0] !== names[1],
    "二次抽取请给两种不同的短名称，replace 用 true 或 false。",
  );
  requireValue(
    Array.isArray(bins) &&
      bins.length >= 1 &&
      bins.length <= 4 &&
      bins.every(
        (b) =>
          fields(b, ["label", "counts", "weight"]) &&
          short(b.label) &&
          Array.isArray(b.counts) &&
          b.counts.length === 2 &&
          b.counts.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 500) &&
          b.counts[0] + b.counts[1] >= 2 &&
          Number.isFinite(b.weight ?? 1) &&
          (b.weight ?? 1) > 0 &&
          (b.weight ?? 1) <= 1e6,
      ) &&
      (bins.every((b) => b.weight === undefined) || bins.every((b) => b.weight !== undefined)) &&
      new Set(bins.map((b) => b.label)).size === bins.length,
    "需要一到四个不同来源，每组按相同顺序填写两类数量，合计至少两个。先验权重请同时给出或全部省略。",
  );
  const sum = bins.reduce((v, b) => v + (b.weight ?? 1), 0);
  const packets = bins.map((b) => ({ ...b, prior: (b.weight ?? 1) / sum }));
  requireValue(
    packets.every((b) => b.prior > 1e-8),
    "组间权重比例过大。",
  );
  const [a, b] = names;
  const labels = [
    a + "→" + a,
    a + "→" + b,
    b + "→" + a,
    b + "→" + b,
    "各一",
    "同类",
    "至少一" + a,
    "至少一" + b,
  ];
  const focus = groups.findIndex(([code]) => code === target);
  requireValue(focus >= 0, "事件请用 AA、AB、BA、BB、mixed、same、someA 或 someB。");
  const select = (index, put, goal) => (index * groups.length + goal) * 2 + Number(put);
  const max = select(packets.length - 1, true, groups.length - 1);
  const start = source.initial ?? select(0, replace, focus);
  requireValue(Number.isInteger(start) && start >= 0 && start <= max, "初始选择不可用。");
  function frame({ choice }) {
    const index = Math.floor(choice / (groups.length * 2)),
      put = !!(choice % 2),
      goal = Math.floor(choice / 2) % groups.length;
    const [code, selected] = groups[goal],
      label = labels[goal];
    const active = packets[index];
    const parts = packets.map((bin) => tree(bin, put, selected));
    const total = parts.reduce((v, t) => v + t.joint, 0);
    const { conditional, joint, rate, paths } = parts[index];
    const other = tree(active, !put, selected);
    const posterior = total ? joint / total : null;
    const compare =
      other.conditional > conditional
        ? "概率变大"
        : other.conditional < conditional
          ? "概率变小"
          : "概率不变";
    const base =
      active.label + "，" + (put ? "放回" : "不放回") + "时「" + label + "」的概率为 " + rate + "。";
    const detail =
      base +
      (packets.length === 1
        ? "改成" + (put ? "不放回" : "放回") + "为 " + other.rate + "，" + compare + "。"
        : total
          ? "已知事件发生，来自" +
            active.label +
            "的概率是 " +
            percent(joint) +
            " ÷ " +
            percent(total) +
            " ≈ " +
            percent(posterior) +
            "。"
          : "这个事件不可能发生，不能据此推断来源。");
    const read =
      packets.length === 1
        ? {
            conditional: 100 * conditional,
            alternative: 100 * other.conditional,
            difference: 100 * (conditional - other.conditional),
          }
        : {
            prior: 100 * active.prior,
            conditional: 100 * conditional,
            joint: 100 * joint,
            total: 100 * total,
          };
    return {
      choice,
      index,
      goal,
      put,
      code,
      active,
      label,
      paths,
      total,
      joint,
      posterior,
      rate,
      detail,
      read,
    };
  }
  const metric = (label, unit = "%") => ({ label, unit });
  const quantities =
    bins.length === 1
      ? {
          conditional: metric("当前规则"),
          alternative: metric("另一规则"),
          difference: metric("当前减对照", "个百分点"),
        }
      : {
          prior: metric("选中该组"),
          conditional: metric("该组内事件"),
          joint: metric("该组且事件发生"),
          total: metric("事件总概率"),
        };
  const steps = [
    { label: "不放回", set: { choice: select(0, false, focus) } },
    { label: "每次放回", set: { choice: select(0, true, focus) } },
  ];
  if (bins.length > 1)
    steps.push({ label: bins[1].label + " · 同一事件", set: { choice: select(1, replace, focus) } });
  else
    steps.push({
      label: focus === 4 ? "对照同类" : "对照各一",
      set: { choice: select(0, replace, focus === 4 ? 5 : 4) },
    });
  return plan(
    [{ key: "choice", label: "事件与规则", min: 0, max, step: 1, value: start, discrete: true, unit: "" }],
    quantities,
    steps,
    frame,
    { packets, names, labels, select, focus },
  );
}
