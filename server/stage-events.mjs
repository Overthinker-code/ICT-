// Search only the actual playback coordinate. Every witness also records the
// other controls so jumping to it later reproduces the same measurement.
import { fail } from "./experiment-rules.mjs";

export const eventsGuide =
  "自由搭建时用 events:[{key:读数名,op:'min'或'max'或'first',target?:数值}] 求极值或首次精确等于目标值。离散档位“至少/至多”分别用op='atLeast'/'atMost'和target，严格大于/小于用'above'/'below'。沿 driver 全区间搜索，其他控件取初值。最多3项。只指定目标，不要估计时刻。";
const fmt = (n) => String(+n.toPrecision(7));
const near = (a, b) => Math.abs(a - b) <= 64 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
const goalTolerance = (ys, target) => {
  const range = Math.max(...ys) - Math.min(...ys);
  return Math.max(32 * Number.EPSILON * Math.abs(target), 1e-12 * range);
};
const issue = (message) => fail("event", message);

// Hitting a value and reaching a bound are different queries. In particular,
// adjacent playback steps can straddle a bound without either being equal.
const inequalities = new Map([
  ["atLeast", "首次不低于"], ["atMost", "首次不高于"],
  ["above", "首次超过"], ["below", "首次低于"],
]);
function satisfies(op, value, target) {
  if (!Number.isFinite(value)) return false;
  if (near(value, target)) return op === "atLeast" || op === "atMost";
  return op === "atLeast" || op === "above" ? value > target : value < target;
}

function requests(input) {
  const rows = input.events;
  if (!Array.isArray(rows) || rows.length > 3) issue("events 最多指定三项测量。");
  return rows.map((row) => {
    const field = input.readings.find((r) => r.key === row?.key);
    if (!field) issue("events.key 只能引用实际读数 " + input.readings.map((r) => r.key).join("、") + "。");
    const { op, target } = row;
    const isBound = inequalities.has(op);
    if ((!isBound && !["min", "max", "first"].includes(op)) ||
        (op === "first" || isBound ? !Number.isFinite(target) : target != null && !Number.isFinite(target)))
      issue("极值只填 min 或 max；首次相等用 first，离散档位上下界用 atLeast、atMost、above 或 below，给出 target。");
    return { field, op, target };
  });
}

// Ternary refinement is only used *inside* a sampled basin. Compare all
// resolved basins and endpoints. A sampled extremum is not a global proof.
function refine(left, right, value, rounds = 58) {
  for (let i = 0; i < rounds; i++) {
    const a = left + (right - left) / 3,
      b = right - (right - left) / 3;
    if (a === left || b === right) break;
    if (value(a) <= value(b)) right = b;
    else left = a;
  }
  return (left + right) / 2;
}

// A remote spike says nothing about the resolution close to a zero. At
// discrete samples and endpoints accept only a match at floating precision.
// Inside a smooth crossing or tangency allow the local error of refinement.
function attained(y, x, target, xs, discrete) {
  const v = y(x);
  if (near(v, target)) return true;
  if (discrete) return false;
  const h = Math.min((xs.at(-1) - xs[0]) * 1e-7, x - xs[0], xs.at(-1) - x);
  if (!(h > 0)) return false;
  const resolution = Math.min(Math.abs(y(x-h) - v), Math.abs(y(x+h) - v));
  return Math.abs(v - target) <= 1e-7 * resolution;
}

function crossing(lo, hi, y, target, hit) {
  const initial = Math.sign(y(lo) - target);
  for (let k = 0; k < 55; k++) {
    const mid = lo + (hi - lo) / 2;
    if (Math.sign(y(mid) - target) === initial) lo = mid;
    else hi = mid;
  }
  return hit(hi) ? hi : hit(lo) ? lo : null;
}

function firstInBasin(lo, hi, y, target, hit) {
  // Both endpoints can lie on the same side of the goal with two roots
  // between them. Minimise the signed residual, then bisect the entry.
  const sign = Math.sign(y(lo) - target);
  if (!sign) return lo;
  const signed = (t) => sign * (y(t) - target);
  const t = refine(lo, hi, signed, 80);
  if (signed(t) <= 0) return crossing(lo, t, y, target, hit);
  return hit(t) ? t : null;
}

function search(xs, measure, { field, op, target }, discrete) {
  const y = (x) => measure(x)[field.key];
  if (inequalities.has(op)) {
    if (!discrete) issue("档位阈值只用于离散参数。连续参数的区间请用 queries；精确相等用 first。");
    const x = xs.find(t => satisfies(op, y(t), target));
    if (x === undefined) issue(field.label + "没有符合 " + op + " " + fmt(target) + field.unit + " 的档位。");
    return x;
  }
  const cost = op === "first" ? (x) => Math.abs(y(x) - target) : op === "min" ? y : (x) => -y(x);
  let best = xs[0],
    basins = 0;
  const eps = op === "first" ? goalTolerance(xs.map(y), target) : 0;
  // Algebraically flat intervals often alternate by one ulp. Counting
  // those ripples as separate wells used up the entire refinement budget.
  // Scale by the neighbouring values, preserving physically small signals.
  const lower = (a, b) => a < b && !near(a, b);
  const hit = (x) => op === "first" && Math.abs(y(x) - target) <= eps && attained(y,x,target,xs,discrete);
  const candidate = (a,b) => op === "first" ? firstInBasin(a,b,y,target,hit) : refine(a,b,cost);
  // At a boundary the closest grid sample can be the endpoint even
  // when the true turning point is just inside the first or last cell.
  if (!discrete && !hit(best) && cost(xs[0]) <= cost(xs[1])) {
    const t = candidate(xs[0], xs[1]);
    if (t !== null && op === "first") return t;
    if (t !== null && cost(t) < cost(best)) best = t;
  }
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i],
      prev = xs[i - 1],
      next = xs[i + 1];
    if (!discrete && i > 0 && op === "first" && Math.sign(y(x) - target) * Math.sign(y(prev) - target) < 0) {
      // Re-evaluate the residual. A step may straddle a threshold without ever attaining it.
      const root = crossing(prev, x, y, target, hit);
      if (root !== null) return root;
    }
    if (hit(x)) {
      if (discrete || !i || y(x) !== target) return x;
      // On a plateau return its leading edge, not the first grid point inside it.
      return firstInBasin(prev, x, y, target, hit) ?? crossing(prev, x, y, target, hit) ?? x;
    }
    if (cost(x) < cost(best)) best = x;
    if (discrete || !i || next === undefined) continue;
    if (
      (lower(cost(x), cost(prev)) && !lower(cost(next), cost(x))) ||
      (!lower(cost(prev), cost(x)) && lower(cost(x), cost(next)))
    ) {
      if (++basins > 16) issue("读数变化过密，请缩短演示区间或拆分阶段。");
      const t = candidate(prev, next);
      if (t !== null && op === "first") return t;
      if (t !== null && cost(t) < cost(best)) best = t;
    }
  }
  if (!discrete && cost(xs.at(-1)) <= cost(xs.at(-2))) {
    const t = candidate(xs.at(-2), xs.at(-1));
    if (t !== null && op === "first") return t;
    if (t !== null && cost(t) < cost(best)) best = t;
  }
  if (op === "first")
    issue(field.label + "在当前区间未定位到 " + fmt(target) + field.unit +
      (discrete ? "。first 要求精确相等，跨过目标时至少/至多用 atLeast/atMost，严格超过/低于用 above/below。" : "，请检查目标、单位或范围。"));
  return best;
}

function axis(c) {
  const n = c.discrete ? Math.round((c.max - c.min) / c.step) : 192;
  if (n > 1024 || n < 1) issue("离散事件搜索需在 1–1024 个步长内。");
  return Array.from({ length: n + 1 }, (_, i) =>
    i === n ? c.max : c.min + i * (c.discrete ? c.step : (c.max - c.min) / n),
  );
}
export function locateEvents(input, model) {
  const goals = requests(input);
  if (!goals.length) return [];
  const { driver: c, defaults } = model,
    xs = axis(c);
  const cache = new Map();
  function measure(x) {
    if (!cache.has(x)) cache.set(x, model.frame({ ...defaults, [c.key]: x }).measurements);
    return cache.get(x);
  }
  return goals.map((goal) => {
    const { field, op, target } = goal;
    const x = search(xs, measure, goal, c.discrete),
      value = measure(x)[field.key];
    // Some clients also give an expected extremum. Treat that as an
    // extra assertion, not as an alternate meaning of min/max.
    if (target != null && (op === "min" || op === "max") &&
        Math.abs(value - target) > goalTolerance(xs.map(t => measure(t)[field.key]), target))
      issue(field.label + " 的实测极值与指定目标不一致。请核对公式或改为首次达到事件。");
    const what = inequalities.has(op) ? inequalities.get(op) + fmt(target) + field.unit :
      op === "first" ? "首次达到" : op === "min" ? "较小值" : "较大值";
    return {
      title: field.label.slice(0, 14) + " · " + what,
      note:
        "其余参数取题设初值。" +
        c.label +
        " ≈ " +
        fmt(x) +
        c.unit +
        "，" +
        field.label +
        " ≈ " +
        fmt(value) +
        field.unit +
        "。",
      set: { ...defaults, [c.key]: x },
      event: { key: field.key, op, ...(target != null && { target }), value },
    };
  });
}

export function includeEvents(stops, events, model) {
  const { driver, defaults } = model;
  if (!events.length) return stops;
  // A guessed milestone can conflict with a measured one. Keep its
  // position for comparison, but never preserve an unverified claim.
  const results = [...events];
  for (const original of [
    ...stops.map((s) => s.set),
    { [driver.key]: driver.min },
    { [driver.key]: driver.max },
  ]) {
    const set = { ...defaults, ...original };
    if (results.length === 5 || results.some((e) => Object.keys(set).every((k) => near(e.set[k], set[k]))))
      continue;
    const x = set[driver.key],
      values = model.frame(set).measurements;
    const field = model.readings.find((r) => r.key === events[0].event.key);
    const title = driver.label + " " + fmt(x) + driver.unit;
    results.push({
      set,
      title,
      note: title + "，" + field.label + " ≈ " + fmt(values[field.key]) + field.unit + "。",
    });
  }
  return results.sort((a, b) => a.set[driver.key] - b.set[driver.key]);
}

// Run against the independent audit compiler, including on persisted scene replay.
// A second, staggered grid catches missed peaks and earlier crossings on a different mesh.
export function checkEvents(input, model) {
  if (input.events == null) return [];
  const goals = requests(input),
    { driver: c, defaults } = model;
  const stops = (input.stops ?? []).filter((s) => s.event);
  if (stops.length !== goals.length) issue("关键帧和测量任务数不一致。");
  if (!goals.length) return [];
  const probe = (x) => model.frame({ ...defaults, [c.key]: x }).measurements;
  const trials = c.discrete
    ? axis(c)
    : Array.from({ length: 258 }, (_, i) => (i === 257 ? c.max : c.min + ((c.max - c.min) * i) / 257));
  const frames = trials.map(probe);
  for (const {
    field: { key, label },
    op,
    target,
  } of goals) {
    const i = stops.findIndex((s) => s.event.key === key && s.event.op === op && s.event.target === target);
    if (i < 0) issue("缺少读数 " + label + " 的定位结果。");
    const [stop] = stops.splice(i, 1);
    const x = stop.set[c.key];
    if (
      !Number.isFinite(x) ||
      model.controls.some((k) => k.key !== c.key && stop.set[k.key] !== defaults[k.key])
    )
      issue("关键帧不能改动其他实验条件。");
    if (x < c.min || x > c.max || (c.discrete && !trials.some(t => near(x,t))))
      issue("关键帧不在可操作区间或离散档位上。");
    const v = probe(x)[key];
    if (inequalities.has(op)) {
      if (!c.discrete || !near(v, stop.event.value) || !satisfies(op, v, target))
        issue(label + " 关键帧未达到档位条件。");
      for (let j = 0; j < trials.length && trials[j] < x && !near(trials[j], x); j++) {
        if (satisfies(op, frames[j][key], target))
          issue(label + " 在 " + fmt(trials[j]) + " 已满足条件，请核对首次档位。");
      }
      continue;
    }
    const eps = goalTolerance(
      frames.map((f) => f[key]),
      op === "first" ? target : v,
    );
    const read = (t) => probe(t)[key];
    const hit = (t) => Math.abs(read(t)-target) <= eps && attained(read,t,target,trials,c.discrete);
    if (!near(v, stop.event.value) || (op === "first" && !hit(x)))
      issue(label + " 关键帧读数无法复现。");
    if (op === "first" && !c.discrete && x > c.min) {
      // A second nearby root can fit between consecutive replay samples.
      const prev = trials.findLast(t=>t<x);
      const earlier = firstInBasin(prev, x, read, target, hit);
      if (earlier !== null && x - earlier > 1e-10 * (c.max-c.min))
        issue(label + " 在 " + fmt(earlier) + " 已达到目标，请核对首次时刻。");
    }
    const sign = op === "min" ? 1 : -1;
    for (let j = 0; j < trials.length; j++) {
      const y = frames[j][key];
      const earlier = trials[j] < x && !near(trials[j], x);
      const contradict =
        op === "first"
          ? earlier &&
            ((Math.abs(y - target) <= eps && hit(trials[j])) ||
              (!c.discrete &&
                j > 0 &&
                (y - target) * (frames[j - 1][key] - target) < 0 &&
                crossing(trials[j - 1], trials[j], read, target, hit) !== null))
          : sign * (y - v) < -eps;
      if (contradict)
        issue(label + "在 " + c.key + "=" + fmt(trials[j]) + " 读到 " + fmt(y) + "，与所选关键帧不符。");
    }
  }
  return ["关键帧回放与" + trials.length + "点对照采样"];
}
