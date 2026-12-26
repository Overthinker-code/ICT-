import { readingText } from "../labs/reading-text.mjs";
// Author rates as changes of regime (step) or instantaneous samples (linear).
// Both are bounded stocks. A ramp must never become a step by omission.
export const balanceGuide =
  "有容量上限的收支只填 title 与 balance:{capacity,initial,label,unit,timeUnit,interpolation,rates:[{at:0,in:流入速率,out:需求速率},…],until?:观察终点}。速率按存量单位/时间单位。连续线性上升或下降必用 interpolation:'linear'，列出所有折点及终点，两路均填该时刻的瞬时值，不要填阶段均值。分段恒定用 'step'，各行从该刻起生效。时间从0开始。自动求净流量过零、满空时刻、溢出与缺量。";
const text = (s, defaultValue) =>
  typeof s === "string" && s.trim() && s.length <= 12 ? s.trim() : defaultValue;
const require = (yes, message) => {
  if (!yes) throw Error(message);
};
const finite = (x, limit = 1e8) => Number.isFinite(x) && x >= 0 && x <= limit;
const quantity = (x) => Number(x.toPrecision(6));

// Scope the cue to the rate, not to a derived level that might itself rise
// linearly under a constant inflow. Never infer missing endpoints from prose.
function asksForRamp(question) {
  const rate = /流量|流速|供给|流入|流出|需求|功率|速率|充电|放电|发电|用电|inflow|outflow|power|rate/i;
  const ramp = /(?:线性|匀速|均匀)(?:地)?(?:增|减|升|降|变|爬|下|上|从)|斜坡|linearly|linear ramp/i;
  return question
    .split(/[。；;，,！？!?\n]/)
    .some((clause) => rate.test(clause) && ramp.test(clause) && !/非线性|non[- ]?linear/i.test(clause));
}

export function normalizeBalance(raw, question = "") {
  require(raw &&
    typeof raw === "object" &&
    Object.keys(raw).every((k) =>
      [
        "unit",
        "timeUnit",
        "rateUnit",
        "label",
        "capacity",
        "initial",
        "rates",
        "until",
        "interpolation",
      ].includes(k),
    ), "balance 只接受初始存量、容量、单位、名称、速率数组、观察终点和 interpolation。");
  const linear = raw.interpolation === "linear";
  require(linear ||
    raw.interpolation === undefined ||
    raw.interpolation === "step", "流量插值 interpolation 只能为 linear 或 step。");
  require(linear ||
    !asksForRamp(
      question,
    ), "题设的速率随时间线性变化，不能用阶梯代替。请用 interpolation:'linear'，在 rates 填起点、全部拐点、终点的瞬时流入和需求。");
  const capacity = raw.capacity,
    initial = raw.initial;
  require(finite(capacity) &&
    capacity > 0 &&
    finite(initial) &&
    initial <= capacity, "容量需为正，初始存量应在 0 与容量之间。");
  require(Array.isArray(raw.rates) &&
    (linear
      ? raw.rates.length >= 2 && raw.rates.length <= 24
      : raw.rates.length >= 1 && raw.rates.length <= 6), linear
    ? "线性流量需填写 2–24 个折点，含起点和终点。"
    : "按时间顺序填写 1–6 段流量。");
  const rates = Array.from(raw.rates, (row, i) => {
    require(row &&
      typeof row === "object" &&
      Object.keys(row).every((k) =>
        ["at", "in", "out"].includes(k),
      ), "每行只填 {at,in,out}。线性变化时用相邻折点表达，在 balance 上设置 interpolation:'linear'。");
    const { at } = row;
    require(finite(at) &&
      (i === 0 ? at === 0 : at > raw.rates[i - 1].at), "第一段从时刻 0 开始，其后时刻严格递增。");
    require(finite(row.in) && finite(row.out), "输入和流出速率请分别填写非负数，包括零值。");
    return { at, in: row.in, out: row.out };
  });
  const schedule = {
    capacity,
    initial,
    rates,
    unit: text(raw.unit, ""),
    timeUnit: text(raw.timeUnit, ""),
    label: text(raw.label, "存量"),
  };
  require((!raw.unit || schedule.unit) &&
    (!raw.timeUnit || schedule.timeUnit) &&
    flowUnits(schedule).length <= 14, "请给出简短的存量与时间单位。");
  if (raw.rateUnit !== undefined)
    require(raw.rateUnit === flowUnits(schedule) ||
      raw.rateUnit === powerUnit(schedule), "请将速率换算成存量单位除以时间单位，检查 rateUnit。");
  if (linear) {
    const until = rates.at(-1).at;
    require(raw.until === undefined ||
      raw.until === until, "线性速率必须提供终点瞬时值，末行 at 须与 until 一致。");
    require(!asksForRamp(question) ||
      rates.some(
        (r) => r.in !== rates[0].in || r.out !== rates[0].out,
      ), "题设的速率随时间变化，请给出所有真实折点及其瞬时值。");
    return { ...schedule, until, interpolation: "linear" };
  }
  const last = rates.at(-1);
  const level = integrate(schedule, last.at).total;
  const net = last.in - last.out;
  const remaining = net > 0 ? (capacity - level) / net : net < 0 ? -level / net : Infinity;
  const end = raw.until ?? last.at + remaining;
  require(finite(end) && end > 0 && end > last.at, "最后一段不会在有限时间触及边界，请给出观察终点 until。");
  return { ...schedule, until: end };
}

// The signed area on each piece is monotone. Find the first hitting time
// from the positive local area, using the stable form of the quadratic root.
function timeline(schedule, until) {
  const { initial, capacity, rates, interpolation } = schedule;
  const pieces = [],
    events = [];
  let start = initial,
    excess = 0,
    deficit = 0;
  function add(at, end, in0, out0, in1, out1) {
    require(at < end, "净流量换向与相邻折点过近，请调整时间单位。");
    const q0 = in0 - out0,
      q1 = in1 - out1;
    const duration = end - at;
    const amount = (duration * (q0 + q1)) / 2;
    const room = amount > 0 ? capacity - start : start;
    let hit = null;
    if (amount && Math.abs(amount) >= room) {
      if (!room) hit = at;
      else {
        const a = Math.abs(q0),
          b = Math.abs(q1);
        const rate = Math.sqrt(Math.max(0, a * a + (2 * (b - a) * room) / duration));
        hit = Math.abs(amount) === room ? end : Math.min(end, at + (2 * room) / (a + rate));
        events.push({ time: hit, kind: amount > 0 ? "满载" : "放空" });
      }
    }
    pieces.push({ at, end, in0, out0, in1, out1, q0, q1, start, excess, deficit, hit });
    const projected = start + amount;
    excess += Math.max(0, projected - capacity);
    deficit += Math.max(0, -projected);
    start = Math.min(capacity, Math.max(0, projected));
  }

  for (let i = 0; i < rates.length && rates[i].at < until; i++) {
    const a = rates[i],
      next = rates[i + 1];
    const end = Math.min(next?.at ?? until, until);
    if (interpolation !== "linear") {
      add(a.at, end, a.in, a.out, a.in, a.out);
      if (end < until) events.push({ time: end, kind: "切换流量" });
      continue;
    }
    const q0 = a.in - a.out,
      q1 = next.in - next.out;
    if (q0 * q1 < 0) {
      const f = q0 / (q0 - q1);
      const zero = a.at + (end - a.at) * f;
      const value = (1 - f) * a.in + f * next.in;
      add(a.at, zero, a.in, a.out, value, value);
      events.push({ time: zero, kind: "供需平衡" });
      add(zero, end, value, value, next.in, next.out);
    } else add(a.at, end, a.in, a.out, next.in, next.out);
    if (end < until) events.push({ time: end, kind: q1 === 0 ? "供需平衡" : "流量折点" });
  }
  return { pieces, events };
}

// Reference integrator: no compiled spans, saturation roots or derived
// quantities. Work directly in the original rate samples. Opposite signs
// give two triangles which must be applied sequentially, never cancelled.
function integrate(schedule, time) {
  const { initial, capacity, rates } = schedule;
  const linear = schedule.interpolation === "linear";
  require(Number.isFinite(time) &&
    time >= 0 &&
    (!linear || time <= rates.at(-1).at), "观察时刻超出了给定流量的时间范围。");
  let total = initial,
    excess = 0,
    deficit = 0,
    incoming = 0,
    demand = 0;
  let supplied = 0,
    requested = 0;
  function apply(amount) {
    const next = total + amount;
    if (next < 0) deficit -= next;
    else if (next > capacity) excess += next - capacity;
    total = Math.max(0, Math.min(next, capacity));
  }
  for (const [i, row] of rates.entries()) {
    if (time < row.at) break;
    const next = rates[i + 1];
    const dt = Math.min(next?.at ?? time, time) - row.at;
    const f = linear && next ? dt / (next.at - row.at) : 0;
    incoming = f === 1 ? next.in : f ? row.in + f * (next.in - row.in) : row.in;
    demand = f === 1 ? next.out : f ? row.out + f * (next.out - row.out) : row.out;
    supplied += (dt * (row.in + incoming)) / 2;
    requested += (dt * (row.out + demand)) / 2;
    const first = row.in - row.out,
      last = incoming - demand;
    if (first * last < 0) {
      const split = (dt * first) / (first - last);
      apply((first * split) / 2);
      apply((last * (dt - split)) / 2);
    } else apply((dt * (first + last)) / 2);
  }
  return { total, excess, deficit, flow: incoming - demand, incoming, demand, supplied, requested };
}

export function balanceAt(schedule, time) {
  const { total, excess, deficit, flow } = integrate(schedule, time);
  return { total, excess, deficit, flow };
}

// flow remains the requested net rate for saved experiments. At an empty
// reservoir new inflow can still pass straight through, but no more than that.
// A full reservoir may discharge normally while the surplus spills separately.
function instantaneous(schedule, time) {
  if (schedule.interpolation === "linear") {
    const { incoming, demand, flow, total } = integrate(schedule, time);
    const eps = 128 * Number.EPSILON * schedule.capacity;
    const discharge = total <= eps ? Math.min(demand, incoming) : demand;
    const spill = total >= schedule.capacity - eps ? Math.max(0, flow) : 0;
    return { incoming, demand, discharge, spill };
  }
  const { rates } = schedule;
  const i = rates.findLastIndex((r) => r.at <= time);
  const { in: incoming, out: demand, at } = rates[i];
  const start = balanceAt(schedule, at).total;
  const net = incoming - demand;
  const dry = net < 0 && time >= at + start / -net;
  const full = net > 0 && time >= at + (schedule.capacity - start) / net;
  const discharge = dry ? incoming : demand;
  return { incoming, demand, discharge, spill: full ? net : 0 };
}

function flowCaption(name, amount, unit) {
  const label = name + " " + quantity(amount);
  return label.length + unit.length <= 22 ? label + unit : label;
}

function flowUnits({ unit, timeUnit }) {
  return unit && timeUnit ? unit + "/" + timeUnit : "";
}

function powerUnit(schedule) {
  const { unit, timeUnit } = schedule;
  if (/^(?:h|小时)$/.test(timeUnit) && /^(?:[mkMG]?Wh|[千兆]?瓦时)$/.test(unit)) return unit.slice(0, -1);
  if (/^(?:s|秒)$/.test(timeUnit) && /^[mkMG]?J$/.test(unit)) return unit.slice(0, -1) + "W";
  return flowUnits(schedule);
}

function boundaryNote(schedule, time) {
  const { demand, discharge, spill } = instantaneous(schedule, time);
  const units = schedule.interpolation === "linear" ? powerUnit(schedule) : flowUnits(schedule);
  if (demand > discharge)
    return (
      "已放空，流出需求 " +
      quantity(demand) +
      units +
      "，实际流出 " +
      quantity(discharge) +
      units +
      "，缺口 " +
      quantity(demand - discharge) +
      units +
      "。"
    );
  if (spill)
    return "已满，实际流出 " + quantity(discharge) + units + "，另有 " + quantity(spill) + units + " 溢出。";
  return "";
}

export function verifyBalance(info, frame) {
  if (!info) return;
  const check = (actual, want, label) => {
    require(Number.isFinite(actual) && Math.abs(actual - want) < 1e-7 * Math.max(1, Math.abs(want)), label +
      " 与累计收支不相符。");
  };
  const { current, previous } = info;
  const dynamic = current.interpolation === "linear";
  const v = integrate(current, frame.vars.elapsed);
  for (const k of ["total", "flow", "excess", "deficit"]) check(frame.vars[k], v[k], k);
  check(
    frame.vars.total + frame.vars.excess - frame.vars.deficit,
    current.initial + v.supplied - v.requested,
    "初始存量、累计流入、流出、溢出及缺量",
  );
  const tank = frame.objects.find((o) => o.type === "tank");
  check(tank.fill * current.capacity, v.total, current.label);
  // Older saved scenes have no separate demand channel.
  if (frame.points.Demand) {
    const { incoming, demand, discharge, spill } = instantaneous(current, frame.vars.elapsed);
    const units = dynamic ? powerUnit(current) : flowUnits(current);
    for (const [from, to, label, value, key] of [
      ["I", "T", "流入", incoming, "incoming"],
      ["O", "E", "实际流出", discharge, "discharge"],
      ["Demand", "Requested", "流出需求", demand, "demand"],
      ["Rim", "Overflow", "溢出", spill, "spill"],
    ]) {
      if (info.curves) check(frame.vars[key], value, label);
      const shown = frame.objects.filter((o) => o.refs[0] === from && o.refs[1] === to);
      const displayed = dynamic ? frame.vars[key] : value;
      const visible = from !== "Rim" || displayed > 0;
      const type = displayed > 0 && from !== "Demand" ? "arrow" : "guide";
      const caption = dynamic
        ? label + " = " + readingText(displayed) + (units ? " " + units : "")
        : flowCaption(label, value, units);
      require(shown.length === Number(visible) &&
        (!visible || (shown[0].type === type && shown[0].label === caption)), label +
        " 的图示与当前存量和收支不符。");
    }
  }
  if (previous) check(frame.vars.prior, balanceAt(previous, frame.vars.elapsed).total, "原条件");
}

export function compileBalance(raw, prior, question = "") {
  const current = normalizeBalance(raw, question);
  const { capacity, unit, timeUnit, rates, label } = current;
  const previous =
    prior &&
    prior.unit === unit &&
    prior.timeUnit === timeUnit &&
    prior.capacity === capacity &&
    (prior.interpolation !== "linear" || current.until <= prior.until)
      ? prior
      : null;
  // A finite ramp has no defined continuation past the last sample.
  const dynamic = current.interpolation === "linear";
  const finiteRamp = dynamic || previous?.interpolation === "linear";
  const until = finiteRamp ? current.until : Math.max(current.until, previous?.until ?? 0);
  const points = [],
    objects = [],
    readings = [];
  const { pieces, events } = timeline(current, until);
  const curves = {
    current: pieces,
    previous: previous
      ? timeline(previous, previous.interpolation === "linear" ? previous.until : until).pieces
      : null,
  };
  const point = (id, x, y) => points.push({ id, x, y });
  point("S", 0, 2);
  point("F", -1.55, "4*total/" + capacity);
  point("I", -3.3, 5.2);
  point("T", -1, 5.2);
  point("D", -1, "4*total/" + capacity);
  point("O", 1.6, 0);
  point("E", 3.3, 0);
  objects.push(
    {
      type: "tank",
      at: "S",
      w: 3.2,
      h: 4,
      fill: "total/" + capacity,
      tone: "blue",
      label: flowCaption(
        (label + "上限 " + quantity(capacity)).length <= 22 ? label + "上限" : "上限",
        capacity,
        unit,
      ),
    },
    { type: "point", at: "F", tone: "blue" },
  );
  point("Demand", 1.8, 1.25);
  point("Requested", 3.3, 1.25);
  point("Rim", 1.6, 4);
  point("Overflow", 3.3, 4);
  if (dynamic) {
    const rateUnit = powerUnit(current);
    readings.push(
      { key: "total", expr: "total", label, unit },
      { key: "deficit", expr: "deficit", label: "累计未满足需求", unit },
      { key: "excess", expr: "excess", label: "累计溢出", unit },
      { key: "flow", expr: "flow", label: "流入 − 流出需求", unit: rateUnit },
    );
    // A zero flow has a guide instead of an active arrow. Captions resolve
    // from this frame's measured rates, never from a hard-coded checkpoint.
    objects.push({ type: "arrow", from: "T", to: "D", tone: "jade", show: "incoming" });
    for (const [from, to, name, key, tone] of [
      ["I", "T", "流入", "incoming", "jade"],
      ["Demand", "Requested", "流出需求", "demand", "mist"],
      ["O", "E", "实际流出", "discharge", "amber"],
      ["Rim", "Overflow", "溢出", "spill", "rose"],
    ]) {
      readings.push({ key, expr: key, label: name, unit: rateUnit });
      const channel = { from, to, label: name, readout: key };
      if (key !== "demand") objects.push({ ...channel, type: "arrow", tone, show: key });
      if (key !== "spill")
        objects.push({
          ...channel,
          type: "guide",
          tone: "mist",
          show: key === "demand" ? 1 : "step(-" + key + ")",
        });
    }
    if (!previous) readings.push({ key: "room", expr: capacity + "-total", label: "剩余容量", unit });
  } else {
    const units = flowUnits(current);
    function channel(from, to, name, amount, tone, show) {
      const active = amount > 0 && from !== "Demand";
      objects.push({
        type: active ? "arrow" : "guide",
        from,
        to,
        label: flowCaption(name, amount, units),
        tone: active ? tone : "mist",
        show,
      });
    }
    for (const [i, period] of rates.entries()) {
      const { at, q0: net, hit: boundary } = pieces[i];
      const stop = rates[i + 1]?.at;
      const show = "step(elapsed-" + at + ")" + (stop != null ? "*(1-step(elapsed-" + stop + "))" : "");
      if (period.in > 0) objects.push({ type: "arrow", from: "T", to: "D", tone: "jade", show });
      channel("I", "T", "流入", period.in, "jade", show);
      channel("Demand", "Requested", "流出需求", period.out, "mist", show);
      // At the switch itself only the new interval is active. Keep exact
      // event times here and in the keyframes, rounding just the visible text.
      const reachesLimit = boundary != null && boundary <= until && (stop == null || boundary < stop);
      const after = reachesLimit ? "step(elapsed-" + boundary + ")" : null;
      if (net < 0 && after) {
        channel("O", "E", "实际流出", period.out, "amber", show + "*(1-" + after + ")");
        channel("O", "E", "实际流出", period.in, "amber", show + "*" + after);
      } else {
        channel("O", "E", "实际流出", period.out, "amber", show);
        if (net > 0 && after) channel("Rim", "Overflow", "溢出", net, "rose", show + "*" + after);
      }
    }
    readings.push(
      { key: "total", expr: "total", label, unit },
      { key: "flow", expr: "flow", label: "流入 − 流出需求", unit: units },
      { key: "room", expr: capacity + "-total", label: "剩余容量", unit },
    );
    const knots = [until, ...events.map((s) => s.time).filter((t) => t <= until)];
    if (knots.some((t) => balanceAt(current, t).excess > 1e-8))
      readings.push({ key: "excess", expr: "excess", label: "累计溢出", unit });
    if (knots.some((t) => balanceAt(current, t).deficit > 1e-8))
      readings.push({ key: "deficit", expr: "deficit", label: "未满足流出量", unit });
  }
  if (previous) {
    point("L", -1.7, "4*prior/" + capacity);
    point("R", 1.7, "4*prior/" + capacity);
    objects.push({ type: "guide", from: "L", to: "R", tone: "rose", label: "原条件" });
    readings.push({ key: "prior", expr: "prior", label: "原条件下的" + label, unit });
  }
  const ticks = new Map([
    [0, "初始"],
    [until, "结束"],
  ]);
  if (previous && previous.until <= until) ticks.set(previous.until, "原方案终点");
  for (const { time, kind } of events) {
    if (time <= 0 || time > until) continue;
    // A rate change exactly when the tank reaches a limit should not
    // erase the only cue for the empty or full state.
    if (["满载", "放空"].includes(ticks.get(time))) continue;
    ticks.set(time, kind);
  }
  const ordered = [...ticks].sort(([a], [b]) => a - b);
  // Fit the five-stop player without dropping an entire kind of boundary.
  const selected = new Set([0, until]);
  for (const kind of ["满载", "放空", "原方案终点", "供需平衡", "流量折点", "切换流量"]) {
    const cue = ordered.find(([, label]) => label === kind);
    if (cue && selected.size < 5) selected.add(cue[0]);
  }
  for (const [time] of ordered) if (selected.size < 5) selected.add(time);
  const stops = ordered
    .filter(([time]) => selected.has(time))
    .map(([t, kind]) => ({
      title: kind + " · " + quantity(t) + timeUnit,
      set: { elapsed: t },
      note:
        label +
        "为 " +
        quantity(balanceAt(current, t).total) +
        unit +
        (previous ? "，原条件下为 " + quantity(balanceAt(previous, t).total) + unit : "") +
        "。" +
        boundaryNote(current, t),
    }));
  // The point on the liquid level drives the clock only if the level
  // actually varies. A closed or already full container is not draggable.
  if (!dynamic && pieces.some((p) => (p.q0 > 0 && p.start < capacity) || (p.q0 < 0 && p.start > 0)))
    points.find((p) => p.id === "F").drag = "elapsed";
  else {
    // A level stuck at a boundary is not an invertible time handle. Let
    // users scrub elapsed time directly as cumulative losses grow.
    point("Start", -1.6, -0.65);
    point("End", 1.6, -0.65);
    points.push({ id: "Cursor", x: "-1.6+3.2*elapsed/" + until, y: -0.65, drag: "elapsed" });
    objects.push(
      { type: "line", from: "Start", to: "End", tone: "mist" },
      { type: "point", at: "Cursor", tone: "blue", label: "时间", readout: "elapsed" },
    );
  }
  return {
    driver: "elapsed",
    controls: [{ key: "elapsed", min: 0, max: until, value: 0, label: "时间", unit: timeUnit }],
    points,
    objects,
    values: [],
    stops,
    readings,
    balance: { current, previous, curves, events },
  };
}
