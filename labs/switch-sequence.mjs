// Sampled binary controllers. The input does not specify a waveform between
// samples. A dead band preserves the previous state, including at the first read.
const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 1e6;
const hasOnly = (o, keys) =>
  o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
const requireInput = (ok, reason) => {
  if (!ok) throw RangeError(reason);
};
const tests = {
  gt: (x, k) => x > k,
  ge: (x, k) => x >= k,
  lt: (x, k) => x < k,
  le: (x, k) => x <= k,
};
const signs = { gt: ">", ge: "≥", lt: "<", le: "≤" };
const opposite = { gt: "le", ge: "lt", lt: "ge", le: "gt" };
const symbol = (cond) => signs[cond.op] + " " + cond.at;
function guard(raw) {
  requireInput(
    hasOnly(raw, ["op", "at"]) &&
      typeof raw.op === "string" &&
      Object.hasOwn(tests, raw.op) &&
      finite(raw.at),
    "请填写阈值和严格或含等号的比较方向。",
  );
  return raw;
}
function channel(rule) {
  requireInput(
    hasOnly(rule, ["label", "start", "on", "off"]) &&
      typeof rule.label === "string" &&
      rule.label.trim() &&
      rule.label.length <= 8 &&
      !/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/.test(rule.label) &&
      (rule.start === 0 || rule.start === 1),
    "请为每路控制提供名称和初态 0 或 1。",
  );
  const on = guard(rule.on),
    off = guard(rule.off === undefined ? { op: opposite[on.op], at: on.at } : rule.off);
  const high = on.op[0] === "g" ? on : off,
    low = on.op[0] === "l" ? on : off;
  requireInput(
    high.op[0] === "g" &&
      low.op[0] === "l" &&
      (high.at > low.at || (high.at === low.at && !(high.op === "ge" && low.op === "le"))),
    "接通和断开的条件不能重叠。",
  );
  return { ...rule, on, off, enter: symbol(on), leave: symbol(off) };
}
function replay(channel, samples) {
  const { on, off, start } = channel;
  let value = start,
    rise = 0,
    fall = 0;
  const first = { value, rise, fall, reason: "初始" };
  return [
    first,
    ...samples.map((x) => {
      const before = value;
      const activate = tests[on.op](x, on.at),
        release = tests[off.op](x, off.at);
      if (activate) value = 1;
      if (release) value = 0;
      if (value > before) rise++;
      if (value < before) fall++;
      const reason =
        value > before
          ? "接通"
          : value < before
            ? "断开"
            : !activate && !release
              ? "保持前态"
              : value
                ? "仍然接通"
                : "仍然断开";
      return { value, rise, fall, reason };
    }),
  ];
}
export function switchPlan(source, plan) {
  const { samples, rules, unit = "", initial = 0 } = source;
  requireInput(
    hasOnly(source, ["kind", "samples", "rules", "unit", "initial"]) &&
      Array.isArray(samples) &&
      samples.length >= 2 &&
      samples.length <= 48 &&
      Array.from(samples).every(finite),
    "请按实际顺序输入 2 到 48 个有限读数。",
  );
  requireInput(typeof unit === "string" && unit.length <= 7 && !/[\x00-\x1f<>]/.test(unit), "请缩短单位。");
  requireInput(
    Array.isArray(rules) && rules.length >= 1 && rules.length <= 3,
    "一次可对照一至三路二态控制。",
  );
  const channels = Array.from(rules, channel).map((c) => ({ ...c, rows: replay(c, samples) }));
  requireInput(
    new Set(channels.map((c) => c.label.trim())).size === rules.length,
    "请为各路使用不同的名称。",
  );
  const quantities = {};
  for (const [i, c] of channels.entries()) {
    quantities["state" + i] = { label: c.label + " · 状态", unit: "" };
    quantities["rise" + i] = { label: c.label + " · 接通", unit: "次" };
    quantities["fall" + i] = { label: c.label + " · 断开", unit: "次" };
  }
  function frame({ cursor }) {
    const read = {};
    const notes = channels.map(({ label, rows }, i) => {
      const { value, rise, fall, reason } = rows[cursor];
      read["state" + i] = value;
      read["rise" + i] = rise;
      read["fall" + i] = fall;
      return label + (cursor ? reason : value ? "已接通" : "已断开") + "，累计接通 " + rise + " 次";
    });
    const detail =
      (cursor ? "第 " + cursor + " 次采样为 " + samples[cursor - 1] + unit + "。" : "采样前，") +
      notes.join("；") +
      "。";
    return { cursor, read, detail };
  }
  const different = samples.findIndex((_, i) =>
    channels.some((c) => c.rows[i + 1].value !== channels[0].rows[i + 1].value),
  );
  const hold = samples.findIndex((_, i) => channels.some((c) => c.rows[i + 1].reason === "保持前态"));
  const transition = samples.findIndex((_, i) =>
    channels.some((c) => c.rows[i].value !== c.rows[i + 1].value),
  );
  const points = [{ label: "初态", set: { cursor: 0 } }];
  for (const [i, label] of [
    [different, "首次分歧"],
    [hold, "保持前态"],
    [transition, "首次切换"],
  ]) {
    if (i >= 0 && i < samples.length - 1) {
      points.push({ label, set: { cursor: i + 1 } });
      break;
    }
  }
  points.push({ label: "累计次数", set: { cursor: samples.length } });
  return plan(
    [
      {
        key: "cursor",
        min: 0,
        max: samples.length,
        step: 1,
        discrete: true,
        value: initial,
        label: "采样位置",
        unit: "",
      },
    ],
    quantities,
    points,
    frame,
    { channels, samples, unit },
  );
}
