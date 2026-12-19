// Exact arithmetic is local to this builder. Keep the persisted question,
// the accessible readouts and postMessage payloads plain JSON.
function check(test, why) {
  if (!test) throw RangeError(why);
}
const plain = (v, names) =>
  v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every((k) => names.includes(k));
const label = (s, max = 8) =>
  typeof s === "string" &&
  s.trim().length > 0 &&
  Array.from(s).length <= max &&
  !/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/.test(s);
function gcd(a, b) {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a;
}
function rational(n, d = 1n) {
  check(d > 0n, "分母必须大于零。");
  const g = gcd(n, d);
  n /= g;
  d /= g;
  check(d <= 1000000000n && n >= -9007199254740991n && n <= 9007199254740991n, "数值精度超出了量尺范围。");
  return { n, d };
}
function amount(x) {
  const s = String(x).trim();
  check(
    (typeof x === "string" || typeof x === "number") && /^-?\d{1,9}(?:\/\d{1,9}|\.\d{1,8})?$/.test(s),
    "请用整数、小数或 p/q 表示数量。",
  );
  if (s.includes("/")) return rational(...s.split("/").map((v) => BigInt(v)));
  if (s.includes(".")) return rational(BigInt(s.replace(".", "")), 10n ** BigInt(s.split(".")[1].length));
  return rational(BigInt(s));
}
const plus = (a, b) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a, b) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
const times = (a, b) => rational(a.n * b.n, a.d * b.d);
const over = (a, b) => rational(a.n * b.d, a.d * b.n);
const value = (a) => Number(a.n) / Number(a.d);
const word = (a) => String(a.n) + (a.d === 1n ? "" : "/" + a.d);
function decimal(q) {
  const scale = 100000000n;
  const d = (q.n * scale) / q.d;
  return (
    (d / scale).toString() +
    (d % scale
      ? "." +
        String(d % scale)
          .padStart(8, "0")
          .replace(/0+$/, "")
      : "")
  );
}
function marks(last, label) {
  return [...new Set([0, Math.floor(last / 2), last])].map((cursor) => ({
    label: label(cursor),
    set: { cursor },
  }));
}
function deck(max, initial, title, quantities, steps, read, plan, meta) {
  check(Number.isSafeInteger(initial) && initial >= 0 && initial <= max, "请从有效的步骤开始。");
  return plan(
    [{ key: "cursor", label: title, min: 0, max, step: 1, value: initial, unit: "", discrete: true }],
    quantities,
    steps,
    ({ cursor }) => read(cursor),
    meta,
  );
}
function buildParts(s) {
  check(
    plain(s, ["kind", "total", "piece", "weights", "cuts", "unit", "initial"]),
    "分份只需要原有总量与分取规则。",
  );
  check(
    [s.piece, s.weights, s.cuts].filter((v) => v !== undefined).length === 1,
    "等量分段、分次取走、按权重分配只能选一种。",
  );
  check(s.unit === undefined || label(s.unit, 5), "请缩短单位。");
  const zero = rational(0n);
  let total,
    rows = [],
    rest;
  const take = (n, name, rule) => {
    check(n.n > 0n, "各段数量必须大于零。");
    const previous = rest;
    rest = sub(rest, n);
    check(rest.n >= 0n, "分取量超过了当时的剩余量，请核对参照的是原量还是余量。");
    rows.push({ name, n, rule, previous, rest });
  };
  if (s.weights !== undefined) {
    check(
      s.total === undefined &&
        Array.isArray(s.weights) &&
        s.weights.length >= 2 &&
        s.weights.length <= 8 &&
        s.weights.every((x) => plain(x, ["name", "weight"]) && label(x.name)),
      "分配请给出二至八个不重复的名称及正权重，省略总量。",
    );
    check(new Set(s.weights.map((x) => x.name.trim())).size === s.weights.length, "分组名不能重复。");
    const items = s.weights.map((x) => amount(x.weight));
    total = rest = items.reduce(plus, zero);
    for (const [i, item] of items.entries()) take(item, s.weights[i].name.trim(), "按权重");
  } else {
    total = rest = amount(s.total);
    check(total.n > 0n, "总量必须为正。");
    if (s.piece !== undefined) {
      const n = amount(s.piece);
      check(n.n > 0n && sub(total, n).n >= 0n, "每一份需为正且能从整体中分出。");
      const quotient = over(total, n);
      const k = Number(quotient.n / quotient.d);
      check(k <= 48, "最多逐一展示 48 个整份，请另选单位。");
      for (let i = 1; i <= k; i++) take(n, "第 " + i + " 份", "每份 " + word(n));
    } else {
      check(Array.isArray(s.cuts) && s.cuts.length >= 1 && s.cuts.length <= 10, "分取过程需要一至十步。");
      for (const [i, c] of s.cuts.entries()) {
        check(
          plain(c, ["name", "whole", "rest", "amount"]) && (c.name === undefined || label(c.name)),
          "每步给出具体数量、占原量的比例或占余量的比例。",
        );
        const fields = ["whole", "rest", "amount"].filter((k) => c[k] !== undefined);
        check(fields.length === 1, "每步只能选一个分取依据。");
        const k = fields[0],
          ratio = amount(c[k]);
        const n = k === "amount" ? ratio : times(k === "whole" ? total : rest, ratio);
        take(
          n,
          c.name ?? "第 " + (i + 1) + " 次",
          { whole: "原量的 ", rest: "余量的 ", amount: "定量 " }[k] + word(ratio),
        );
      }
    }
  }
  // Express all absolute quantities in a shared fine unit. For a 9/4 m
  // ribbon cut in 3/8 m steps this keeps eighths, not just six equal parts.
  const scale = rows.reduce((d, r) => (d / gcd(d, r.n.d)) * r.n.d, total.d);
  const ticks = Number((total.n * scale) / total.d);
  const final = rows.at(-1).rest;
  const narrow =
    rows.some((r) => value(over(r.n, total)) < 0.002) || (final.n && value(over(final, total)) < 0.002);
  check(!narrow, "部分所占比例小于千分之二，请分层展示。");
  const segments = rows.map(({ n, rest, previous, name, rule }) => ({
    name,
    rule,
    amount: word(n),
    raw: value(n),
    share: word(over(n, total)),
    left: value(over(sub(total, previous), total)),
    right: value(over(sub(total, rest), total)),
    before: word(previous),
    after: word(rest),
    remainingRaw: value(rest),
    usedRaw: value(sub(total, rest)),
    used: word(sub(total, rest)),
    remaining: word(over(rest, total)),
    usedShare: word(over(sub(total, rest), total)),
  }));
  return {
    total: value(total),
    original: word(total),
    ticks: ticks >= 2 && ticks <= 80 ? ticks : 0,
    grid: word(rational(1n, scale)),
    segments,
    unit: s.unit ?? "",
    mix: !!s.weights,
    repeat: s.piece !== undefined,
  };
}

export function partsPlan(s, plan) {
  const a = buildParts(s),
    max = a.segments.length;
  const unit = a.unit,
    label = a.mix ? "已查看" : "已分出";
  const steps = marks(max, (k) =>
    k === 0 ? "原量" : k === max ? (a.mix ? "看全部" : "分到最后") : "第 " + k + " 步",
  );
  const quantities = {
    portion: { label: a.mix ? "选中数量" : "本次分出", unit },
    percent: { label: "本次占原量", unit: "%" },
    taken: { label: label + "合计", unit },
    left: { label: a.mix ? "其余合计" : "剩余", unit },
  };
  function read(cursor) {
    const selected = a.segments[cursor - 1];
    const used = selected?.usedRaw ?? 0;
    const size = selected?.raw ?? 0;
    const remaining = selected?.remainingRaw ?? a.total;
    const detail = cursor
      ? a.mix
        ? selected.name +
          "占总量的 " +
          selected.share +
          "，约为 " +
          String(Number(((100 * size) / a.total).toFixed(3))) +
          "%。"
        : selected.rule +
          "，本次分出 " +
          selected.amount +
          unit +
          "。还剩 " +
          selected.after +
          unit +
          "，占原量的 " +
          selected.remaining +
          "。"
      : "整条代表 " +
        a.original +
        unit +
        "。" +
        (a.ticks ? "每一小格是 " + a.grid + unit + "，共 " + a.ticks + " 格。" : "") +
        "选中一段，比较它与整体。";
    return {
      cursor,
      detail,
      read: { portion: size, percent: (100 * size) / a.total, taken: used, left: remaining },
    };
  }
  return deck(
    max,
    s.initial ?? (a.mix ? max : 1),
    a.mix ? "查看到第几组" : "分取次数",
    quantities,
    steps,
    read,
    plan,
    a,
  );
}

export function marksPlan(s, plan) {
  check(
    plain(s, ["kind", "values", "unit", "initial"]) &&
      Array.isArray(s.values) &&
      s.values.length >= 2 &&
      s.values.length <= 8 &&
      (s.unit === undefined || label(s.unit, 5)),
    "请给出二至八个比较对象的数值和可选单位。",
  );
  const values = s.values
    .map((v, i) => ({ target: amount(v), input: String(v).trim(), index: i }))
    .sort((a, b) => value(sub(a.target, b.target)));
  const lo = values[0].target,
    span = sub(values.at(-1).target, lo);
  check(span.n > 0n, "所有数相同，数轴上会完全重合。");
  const asDecimal = values.every((v) => !v.input.includes("/"));
  const groups = [];
  for (const v of values) {
    const prev = groups.at(-1);
    if (prev && !sub(v.target, prev.target).n) {
      prev.labels.push(v.input);
      check(prev.labels.join(" = ").length <= 27, "相同值表示过长。");
    } else {
      const gap = prev ? sub(v.target, prev.target) : rational(0n);
      groups.push({
        labels: [v.input],
        target: v.target,
        u: value(over(sub(v.target, lo), span)),
        exact: word(v.target),
        numeric: value(v.target),
        gap: asDecimal ? decimal(gap) : word(gap),
        distance: value(gap),
      });
    }
  }
  check(
    groups.every((g, i) => !i || g.u - groups[i - 1].u >= 0.0005),
    "当前比例下相邻点无法分辨，请先比较其中一段。",
  );
  const ordered = groups.map(({ target, ...g }) => g);
  const max = ordered.length - 1,
    unit = s.unit ?? "";
  const quantities = {
    value: { label: "当前值", unit },
    fromMin: { label: "距最小值", unit },
    gap: { label: "距前一点", unit },
  };
  const steps = marks(max, (k) => (k === 0 ? "最小值" : k === max ? "最大值" : "看中间"));
  return deck(
    max,
    s.initial ?? 1,
    "依次数点",
    quantities,
    steps,
    (cursor) => {
      const g = ordered[cursor],
        prev = ordered[cursor - 1];
      const detail = prev
        ? g.labels.join(" = ") + " 比 " + prev.labels.join(" = ") + " 大 " + g.gap + unit + "。"
        : "最左边是 " + g.labels.join(" = ") + "，向右数值增大。";
      return {
        cursor,
        detail,
        read: { value: g.numeric, fromMin: value(sub(groups[cursor].target, lo)), gap: g.distance },
      };
    },
    plan,
    { ordered, unit },
  );
}
