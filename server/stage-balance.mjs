// A bounded stock with piecewise-constant input and output rates. Compile
// to the shared scene language once. The verifier below integrates independently.
const text = (s, defaultValue) =>
  typeof s === "string" && s.trim() && s.length <= 12 ? s.trim() : defaultValue;
const require = (yes, message) => {
  if (!yes) throw Error(message);
};
const finite = (x, limit = 1e8) => Number.isFinite(x) && x >= 0 && x <= limit;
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
      events.push({ time: boundary, kind: net > 0 ? "满载" : "放空" });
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
  const end = raw.until ?? last.boundary;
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
    total = Math.min(schedule.capacity, Math.max(q, 0));
    excess += spill;
    deficit += lack;
  }
  return { total, excess, deficit, flow };
}

// flow remains the requested net rate for saved experiments. At an empty
// reservoir new inflow can still pass straight through, but no more than that.
// A full reservoir may discharge normally while the surplus spills separately.
function instantaneous(schedule, time) {
  const { rates } = schedule;
  const i = rates.findLastIndex(r => r.at <= time);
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

function boundaryNote(schedule, time) {
  const { demand, discharge, spill } = instantaneous(schedule, time);
  const units = flowUnits(schedule);
  if (demand > discharge)
    return "已放空，流出需求 " + quantity(demand) + units + "，实际流出 " + quantity(discharge) + units +
      "，缺口 " + quantity(demand-discharge) + units + "。";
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
  const v = balanceAt(current, frame.vars.elapsed);
  for (const k of Object.keys(v)) check(frame.vars[k], v[k], k);
  const tank = frame.objects.find((o) => o.type === "tank");
  check(tank.fill * current.capacity, v.total, current.label);
  // Older saved scenes have no separate demand channel.
  if (frame.points.Demand) {
    const { incoming, demand, discharge, spill } = instantaneous(current, frame.vars.elapsed);
    const units = flowUnits(current);
    for (const [from, to, label, value] of [
      ["I", "T", "流入", incoming], ["O", "E", "实际流出", discharge],
      ["Demand", "Requested", "流出需求", demand], ["Rim", "Overflow", "溢出", spill],
    ]) {
      const shown = frame.objects.filter(o => o.refs[0] === from && o.refs[1] === to);
      const visible = from !== "Rim" || spill > 0;
      const type = value > 0 && from !== "Demand" ? "arrow" : "guide";
      require(shown.length === Number(visible) && (!visible ||
        (shown[0].type === type && shown[0].label === flowCaption(label, value, units))),
        label + " 的图示与当前存量和收支不符。");
    }
  }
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
        lost += "+max(" + full + "-stockLimit,0)";
        lack += "+max(-" + full + ",0)";
        // Factor each switch separately. Six decimal switch times and
        // rates can exceed the scalar expression budget if nested.
        const currentRate = "netAt" + i;
        values.push({key: currentRate, expr: i ? "select(elapsed-" + at + "," + net + "," + flow + ")" : net});
        flow = currentRate;
      }
      stock = key + i;
    }
    values.push({ key, expr: stock });
    if (collect)
      values.push({ key: "flow", expr: flow }, { key: "excess", expr: lost }, { key: "deficit", expr: lack });
  }
  values.push({key:"stockLimit",expr:capacity});
  curve(current, "total", true);
  if (previous) curve(previous, "prior", false);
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
      label: flowCaption((label + "上限 " + quantity(capacity)).length <= 22 ? label + "上限" : "上限", capacity, unit),
    },
    { type: "point", at: "F", tone: "blue" },
  );
  point("Demand", 1.8, 1.25);
  point("Requested", 3.3, 1.25);
  point("Rim", 1.6, 4);
  point("Overflow", 3.3, 4);
  const units = flowUnits(current);
  function channel(from, to, name, amount, tone, show) {
    const active = amount > 0 && from !== "Demand";
    objects.push({
      type:active ? "arrow" : "guide", from, to,
      label:flowCaption(name, amount, units), tone:active ? tone : "mist", show,
    });
  }
  for (const [i, period] of rates.entries()) {
    const { at, stop, net, boundary } = pieces[i];
    const show = "step(elapsed-" + at + ")" + (stop != null ? "*(1-step(elapsed-" + stop + "))" : "");
    if (period.in > 0) objects.push({ type:"arrow", from:"T", to:"D", tone:"jade", show });
    channel("I", "T", "流入", period.in, "jade", show);
    channel("Demand", "Requested", "流出需求", period.out, "mist", show);
    // At the switch itself only the new interval is active. Keep exact
    // event times here and in the keyframes, rounding just the visible text.
    const reachesLimit = boundary <= until && (stop == null || boundary < stop);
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
    if (kind === "切换流量" && ["满载", "放空"].includes(ticks.get(time))) continue;
    ticks.set(time, kind);
  }
  const ordered = [...ticks].sort(([a], [b]) => a - b);
  // Fit the five-stop player without dropping an entire kind of boundary.
  const selected = new Set([0, until]);
  for (const kind of ["满载", "放空", "原方案终点", "切换流量"]) {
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
        "。" + boundaryNote(current, t),
    }));
  // The point on the liquid level drives the clock only if the level
  // actually varies. A closed or already full container is not draggable.
  if (pieces.some((p) => (p.net > 0 && p.start < capacity) || (p.net < 0 && p.start > 0)))
    points.find((p) => p.id === "F").drag = "elapsed";
  else {
    // A level stuck at a boundary is not an invertible time handle. Let
    // users scrub elapsed time directly as cumulative losses grow.
    point("Start", -1.6, -.65);
    point("End", 1.6, -.65);
    points.push({id:"Cursor", x:"-1.6+3.2*elapsed/" + until, y:-.65, drag:"elapsed"});
    objects.push(
      {type:"line", from:"Start", to:"End", tone:"mist"},
      {type:"point", at:"Cursor", tone:"blue", label:"时间", readout:"elapsed"},
    );
  }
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
