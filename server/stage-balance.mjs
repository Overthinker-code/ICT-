// A bounded stock with piecewise-constant input and output rates. Compile
// to the shared scene language once. The verifier below integrates independently.
const round = (x) => Number(x.toPrecision(12));
const text = (s, defaultValue) =>
  typeof s === "string" && s.trim() && s.length <= 12 ? s.trim() : defaultValue;
const require = (yes, message) => {
  if (!yes) throw Error(message);
};
const finite = (x, limit = 1e8) => Number.isFinite(x) && x >= 0 && x <= limit;
const rateName = (key) => (key === "in" ? "流入" : "流出");
const quantity = (x) => Number(x.toPrecision(6));

function spans(schedule) {
  let level = schedule.initial;
  const events = [];
  const pieces = schedule.rates.map(({ at, in: incoming, out }, i) => {
    const net = incoming - out,
      start = level;
    const stop = schedule.rates[i + 1]?.at;
    const hit = net > 0 ? (schedule.capacity - level) / net : net < 0 ? -level / net : Infinity;
    const boundary = at + hit;
    if (hit > 0 && boundary <= (stop ?? Infinity) && Number.isFinite(boundary))
      events.push({ time: round(boundary), kind: net > 0 ? "满载" : "放空" });
    if (stop !== undefined) {
      level = Math.max(0, Math.min(schedule.capacity, start + (stop - at) * net));
      events.push({ time: stop, kind: "切换流量" });
    }
    return { at, stop, start, net, boundary };
  });
  return { pieces, events };
}

export function normalizeBalance(raw) {
  const capacity = raw.capacity,
    initial = raw.initial;
  require(finite(capacity) &&
    capacity > 0 &&
    finite(initial) &&
    initial <= capacity, "容量需为正，初始存量应在 0 与容量之间。");
  require(Array.isArray(raw.rates) &&
    raw.rates.length >= 1 &&
    raw.rates.length <= 6, "按时间顺序填写 1–6 段流量。");
  const rates = raw.rates.map((row, i) => {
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
  const { pieces } = spans(schedule);
  const last = pieces.at(-1);
  const end = raw.until ?? round(last.boundary);
  require(finite(end) && end > 0 && end > last.at, "最后一段不会在有限时间触及边界，请给出观察终点 until。");
  return { ...schedule, until: end };
}

export function balanceAt(schedule, time) {
  let total = schedule.initial,
    excess = 0,
    deficit = 0,
    flow = 0;
  for (const [i, segment] of schedule.rates.entries()) {
    if (time < segment.at) break;
    flow = segment.in - segment.out;
    const duration = Math.min(schedule.rates[i + 1]?.at ?? time, time) - segment.at;
    const q = total + duration * flow;
    const spill = Math.max(q - schedule.capacity, 0),
      lack = Math.max(-q, 0);
    total = q - spill + lack;
    excess += spill;
    deficit += lack;
  }
  return { total, excess, deficit, flow };
}

export function verifyBalance(info, frame) {
  if (!info) return;
  const check = (actual, want, label) => {
    require(Number.isFinite(actual) && Math.abs(actual - want) < 1e-7 * Math.max(1, Math.abs(want)), label +
      " 与累计收支不相符。");
  };
  const { current, previous } = info;
  const v = balanceAt(current, frame.vars.elapsed);
  for (const k of Object.keys(v)) check(frame.vars[k], v[k], k);
  const tank = frame.objects.find((o) => o.type === "tank");
  check(tank.fill * current.capacity, v.total, current.label);
  if (previous) check(frame.vars.prior, balanceAt(previous, frame.vars.elapsed).total, "原条件");
}

export function compileBalance(raw, prior) {
  const current = normalizeBalance(raw);
  const { capacity, initial, unit, timeUnit, rates, label } = current;
  const previous =
    prior && prior.unit === unit && prior.timeUnit === timeUnit && prior.capacity === capacity ? prior : null;
  const until = Math.max(current.until, previous?.until ?? 0);
  const values = [],
    points = [],
    objects = [],
    readings = [];
  const { pieces, events } = spans(current);
  function curve(as, key, collect) {
    const { pieces } = spans(as);
    let stock = String(as.initial),
      lost = "0",
      lack = "0",
      flow = "0";
    for (const [i, { at, stop, net }] of pieces.entries()) {
      const duration = "max(0," + (stop ? "min(elapsed," + stop + ")" : "elapsed") + "-" + at + ")";
      const full = key + "U" + i;
      values.push(
        { key: full, expr: stock + "+(" + net + ")*" + duration },
        { key: key + i, expr: "clamp(" + full + ",0," + as.capacity + ")" },
      );
      if (collect) {
        lost += "+max(" + full + "-" + as.capacity + ",0)";
        lack += "+max(-" + full + ",0)";
        flow = "select(elapsed-" + at + "," + net + "," + flow + ")";
      }
      stock = key + i;
    }
    values.push({ key, expr: stock });
    if (collect)
      values.push({ key: "flow", expr: flow }, { key: "excess", expr: lost }, { key: "deficit", expr: lack });
  }
  curve(current, "total", true);
  if (previous) curve(previous, "prior", false);
  const point = (id, x, y) => points.push({ id, x, y });
  point("S", 0, 2);
  point("F", 1.55, "4*total/" + capacity);
  point("I", -3.3, 5.2);
  point("T", -1, 5.2);
  point("D", -1, "4*total/" + capacity);
  point("O", 1.6, 0.25);
  point("E", 3.3, 0.25);
  objects.push(
    {
      type: "tank",
      at: "S",
      w: 3.2,
      h: 4,
      fill: "total/" + capacity,
      tone: "blue",
      label: label + "上限 " + capacity + unit,
    },
    { type: "point", at: "F", tone: "blue" },
  );
  const units = unit && timeUnit ? unit + "/" + timeUnit : "";
  for (const [i, period] of rates.entries()) {
    const show =
      "step(elapsed-" + period.at + ")" + (rates[i + 1] ? "*(1-step(elapsed-" + rates[i + 1].at + "))" : "");
    if (period.in > 0) objects.push({ type: "arrow", from: "T", to: "D", tone: "jade", show });
    for (const key of ["in", "out"]) {
      const inlet = key === "in";
      objects.push({
        type: period[key] > 0 ? "arrow" : "guide",
        from: inlet ? "I" : "O",
        to: inlet ? "T" : "E",
        label: rateName(key) + " " + quantity(period[key]) + units,
        tone: period[key] > 0 ? (inlet ? "jade" : "amber") : "mist",
        show,
      });
    }
  }
  readings.push(
    { key: "total", expr: "total", label, unit },
    { key: "flow", expr: "flow", label: "进出速率差", unit: units },
    { key: "room", expr: capacity + "-total", label: "剩余容量", unit },
  );
  const knots = [until, ...events.map((s) => s.time).filter((t) => t <= until)];
  if (knots.some((t) => balanceAt(current, t).excess > 1e-8))
    readings.push({ key: "excess", expr: "excess", label: "累计溢出", unit });
  if (knots.some((t) => balanceAt(current, t).deficit > 1e-8))
    readings.push({ key: "deficit", expr: "deficit", label: "未满足流出量", unit });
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
  for (const { time, kind } of events) if (time > 0 && time <= until) ticks.set(time, kind);
  const stops = [...ticks]
    .sort(([a], [b]) => a - b)
    .map(([t, kind]) => ({
      title: kind + " · " + quantity(t) + timeUnit,
      set: { elapsed: t },
      note:
        label +
        "为 " +
        quantity(balanceAt(current, t).total) +
        unit +
        (previous ? "，原条件下为 " + quantity(balanceAt(previous, t).total) + unit : "") +
        "。",
    }));
  if (stops.length > 5) stops.splice(3, stops.length - 5);
  // The point on the liquid level drives the clock only if the level
  // actually varies. A closed or already full container is not draggable.
  if (pieces.some((p) => (p.net > 0 && p.start < capacity) || (p.net < 0 && p.start > 0)))
    points.find((p) => p.id === "F").drag = "elapsed";
  return {
    driver: "elapsed",
    controls: [{ key: "elapsed", min: 0, max: until, value: 0, label: "时间", unit: timeUnit }],
    points,
    objects,
    values,
    stops,
    readings,
    balance: { current, previous },
  };
}
