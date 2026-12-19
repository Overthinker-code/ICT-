import { stepsModel } from "../labs/trace-steps-model.mjs";
import { bagCertificate, borderCertificate } from "./trace-dp-audit.mjs";
import { fail, result } from "./experiment-rules.mjs";

const insist = (ok, text) => {
  if (!ok) fail("step_trace", text);
};
function match(a, b) {
  if (Object.is(a, b) || a === b) return true;
  return (
    a !== null &&
    b !== null &&
    typeof a === "object" &&
    typeof b === "object" &&
    Array.isArray(a) === Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && match(a[k], b[k]))
  );
}
const rules = (kind) =>
  kind === "knapsack" ? ["子集枚举核对最优方案","按可用件数复算每行","正逆序来源与首次分歧"] :
  kind === "border" ? ["内部矩形面积与外圈余数","横竖重叠区域","逐格前缀计数"] :
  kind === "binary"
    ? ["原始有序数组与下标基准", "逐步区间、中点及严格缩小", "线性定位首个满足条件的位置"]
    : ["到达次序及就绪顺序", "独立核对每次分配的完整时间片", "逐段累加等待与周转恒等式"];

// Use a list of eligible indices and an independent linear boundary, not
// another search over a copied pair of endpoints. Closed intervals have a
// different midpoint on even-length subarrays.
function searchCertificate(s) {
  const { items, base, target, op } = s,
    closed = s.interval === "closed", descending = s.order === "desc";
  const ordered = descending ? [...items].reverse() : items;
  insist(ordered.every((x, i) => i === 0 || ordered[i - 1] <= x), "原始顺序须符合指定的查找方向。");
  const all = items.map((_, i) => i + base);
  let pool = all,
    left = base,
    right = base + items.length - (closed ? 1 : 0);
  const satisfies = (x) => op === "equal" ? x === target :
    descending ? (op === "upper" ? x < target : x <= target) :
      (op === "upper" ? x > target : x >= target);
  const linear = items.findIndex(satisfies);
  const boundary = base + (linear < 0 ? items.length : linear);
  const frames = [];
  let found = null;
  while (pool.length) {
    const cursor = frames.length + 1;
    const mid = pool[Math.trunc((pool.length - (closed ? 1 : 0)) / 2)],
      value = items[mid - base];
    // For bound searches use only the independently known linear boundary.
    const move = op !== "equal" ? (mid < boundary ? "lo" : "hi") :
      value === target ? "hit" : (descending ? value > target : value < target) ? "lo" : "hi";
    const read = { lo: left, hi: right, width: pool.length, mid, value, comparisons: cursor, done: 0 };
    const lo = left,
      hi = right;
    if (move !== "hit") {
      const former = pool.length;
      pool = pool.filter((i) => (move === "lo" ? i > mid : i < mid));
      if (move === "lo") left = mid + 1;
      else right = mid - (closed ? 1 : 0);
      insist(
        pool.length < former && pool.length === right - left + (closed ? 1 : 0),
        "每次比较都必须严格缩小区间。",
      );
      if (op !== "equal")
        insist(left <= boundary && right + (closed ? 1 : 0) >= boundary, "更新丢掉了线性扫描得到的边界。");
    }
    frames.push({ cursor, lo, hi, mid, value, move, nextLo: left, nextHi: right, done: false, read });
    if (move === "hit") {
      found = mid;
      break;
    }
  }
  if (op === "equal") insist((found === null) === (linear === -1), "相等查找的结果与原数组不符。");
  else insist(left === boundary, "最终边界须与线性查找一致。");
  const position = op === "equal" ? found : boundary;
  const index = linear < 0 ? null : position;
  const item = index === null ? null : items[index - base];
  const final = {
    position,
    index,
    item,
    equal: item === target,
    lo: left,
    hi: right,
    comparisons: frames.length,
  };
  const read = { lo: left, hi: right, width: pool.length, comparisons: frames.length, done: 1 };
  if (position !== null) read.position = position;
  if (index !== null) read.item = item;
  frames.push({ cursor: frames.length + 1, lo: left, hi: right, done: true, read });
  return { frames, final };
}

function searchCertificates(model) {
  const { source, runs } = model;
  if (!source.targets) return searchCertificate(source);
  insist(runs?.length === source.targets.length, "目标数量与查找轮次不符。");
  const frames = [], queries = [];
  let comparisons = 0;
  for (const [i, target] of source.targets.entries()) {
    const ref = searchCertificate({ ...source, target });
    const run = runs[i];
    insist(run.start === frames.length + 1 && run.total === ref.frames.length &&
      run.source.target === target && match(run.final, ref.final), "每次切换必须按指定目标从完整区间重新查找。");
    queries.push({ target, ...ref.final });
    comparisons += ref.final.comparisons;
    for (const f of ref.frames) {
      const step = f.cursor;
      frames.push({ ...f, step, cursor: frames.length + 1, query: i + 1, read: { ...f.read, query: i + 1, target } });
    }
  }
  return { frames, final: { queries, comparisons } };
}

// This reference never enqueues or dequeues. For each dispatch choose the
// task with the oldest ready timestamp. A first arrival beats reentry at the
// same timestamp. Waiting is accumulated at service starts, then compared
// with completion minus arrival minus CPU work.
function scheduleCertificate(s) {
  const integer = (x) => Math.round(x * 1000),
    value = (x) => (x === null ? null : x / 1000);
  const jobs = s.jobs.map(([name, d, a], i) => ({
    name,
    i,
    arrival: integer(a),
    burst: integer(d),
    since: integer(a),
    served: 0,
    first: null,
    end: null,
    wait: 0,
  }));
  const frames = [],
    slices = [];
  let time = 0,
    idle = 0;
  const ready = () =>
    jobs
      .filter((j) => j.since <= time && j.end === null)
      .sort((a, b) => a.since - b.since || Number(a.served > 0) - Number(b.served > 0) || a.i - b.i);
  const names = (a) => a.map((j) => j.name);
  function capture(slice) {
    const read = {
      time: value(time),
      busy: value(time - idle),
      idle: value(idle),
      ready: ready().length,
      completed: 0,
    };
    const rows = jobs.map(({ name, i, burst, arrival, served, wait, since, end, first }) => {
      const accrued = arrival > time ? null : wait + (end === null ? time - since : 0);
      if (accrued !== null) {
        insist(accrued >= 0 && accrued + served === (end ?? time) - arrival, "等待累积与任务周转时间矛盾。");
        read["wait" + (i + 1)] = value(accrued);
      }
      if (end !== null) {
        read.completed++;
        read["finish" + (i + 1)] = value(end);
      }
      return {
        name,
        arrival: value(arrival),
        burst: value(burst),
        executed: value(served),
        remaining: value(burst - served),
        wait: value(accrued),
        first: value(first),
        finish: value(end),
        turnaround: value(end === null ? null : end - arrival),
        response: value(first === null ? null : first - arrival),
      };
    });
    insist(jobs.reduce((n, j) => n + j.served, 0) + idle === time, "单核运行时间与空闲时间之和不符。");
    frames.push({ cursor: frames.length + 1, rows, slice, queue: names(ready()), time: value(time), read });
  }
  capture(null);
  while (jobs.some((j) => j.end === null)) {
    insist(slices.length <= 128 + jobs.length, "轮转步数超出上限。");
    const before = ready(),
      job = before[0],
      start = time;
    if (!job) {
      time = Math.min(...jobs.filter((j) => j.end === null).map((j) => j.arrival));
      idle += time - start;
    } else {
      if (!job.served) job.first = time;
      job.wait += time - job.since;
      const finish = time + job.burst - job.served;
      time = Math.min(finish, time + integer(s.quantum));
      job.served += time - start;
      if (time === finish) job.end = time;
      else job.since = time;
    }
    const arrivals = names(
      jobs
        .filter((j) => j.arrival > start && j.arrival <= time)
        .sort((a, b) => a.arrival - b.arrival || a.i - b.i),
    );
    const slice = {
      job: job?.name ?? null,
      start: value(start),
      end: value(time),
      duration: value(time - start),
      before: names(before),
      arrivals,
      after: names(ready()),
      finished: !!job && job.end !== null,
    };
    slices.push(slice);
    capture(slice);
  }
  const avg = (fn) => jobs.reduce((n, j) => n + fn(j), 0) / (1000 * jobs.length);
  return {
    frames,
    slices,
    final: {
      rows: frames.at(-1).rows,
      time: value(time),
      busy: value(time - idle),
      idle: value(idle),
      meanWait: avg((j) => j.wait),
      meanTurnaround: avg((j) => j.end - j.arrival),
      meanResponse: avg((j) => j.first - j.arrival),
    },
  };
}

export function stepsLandmarks(model) {
  const { total, source, slices } = model;
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const marks = new Set([1, total]);
  const add = (i) => {
    if (i >= 1 && i <= total && marks.size < 5) marks.add(i);
  };
  add(source.at);
  if (source.kind === "knapsack") {
    add(model.final.first?.cursor);
    add(source.capacity+1);
    add(Math.max(1,total-source.capacity-1));
  } else if (source.kind === "border") {
    add(source.shape[1]);
    add(Math.floor(total/2)+1);
    add(total-source.shape[1]);
  } else if (source.kind === "binary") {
    if (model.runs) {
      for (const run of model.runs) {
        add(run.start);
        add(run.start + run.total - 1);
      }
    }
    const first = Array.from({ length: total - 1 }, (_, i) => i + 1).find(
      cursor => {
        const f = model.frame({ cursor });
        return f.value === (f.read.target ?? source.target);
      },
    );
    add(first);
    add(total - 1);
  } else {
    const early = slices.findIndex((e) => e.finished && e.duration < source.quantum);
    if (early >= 0) {
      add(early + 2);
      add(early + 3);
    }
    add(2);
  }
  for (const fraction of [0.5, 0.25, 0.75]) add(Math.round(total * fraction));
  return [...marks].sort((a, b) => a - b);
}
function independently(input, model) {
  insist(
    match(input.controls, model.controls) && match(input.landmarks, stepsLandmarks(model)),
    "回放控件及关键帧必须与原始数据相符。",
  );
  const reference =
    model.source.kind === "knapsack" ? bagCertificate(model.source) :
    model.source.kind === "border" ? borderCertificate(model.source) :
    model.source.kind === "binary" ? searchCertificates(model) : scheduleCertificate(model.source);
  insist(
    reference.frames.length === model.total &&
      match(reference.final, model.final) &&
      match(reference.slices, model.slices),
    "最终结果、总步数或时间线与独立复算不符。",
  );
  return reference;
}
function compare(expected, shot, m) {
  insist(match(expected, shot), "区间、比较、队列或任务状态与本步独立复算不符。");
  insist(match(expected.read, m), "本步读数不符，不能给出不存在的中点、完成时刻或等待时间。");
}
export function verifyStepsFrame(input, state, frame, measurements = frame?.read) {
  const model = stepsModel(input.source);
  const ref = independently(input, model);
  model.frame(state);
  compare(ref.frames[state.cursor - 1], frame, measurements);
}
export function checkStepsFrame(input, state, measurements) {
  const model = stepsModel(input.source);
  const ref = independently(input, model);
  const shot = model.frame(state);
  compare(ref.frames[state.cursor - 1], shot, measurements);
  return result("离散步骤 · 当前回放", ...rules(model.source.kind));
}
export function auditSteps(input, defaults) {
  const report = {
    version: "steps-1",
    scope: "离散步骤回放",
    ok: false,
    checked: false,
    issues: [],
    rules: [],
  };
  try {
    const model = stepsModel(input.source);
    const ref = independently(input, model);
    insist(match(defaults, { cursor: model.controls[0].value }), "初始观察位置与原始数据不符。");
    for (const expected of ref.frames) {
      const shot = model.frame({ cursor: expected.cursor });
      compare(expected, shot, shot.read);
    }
    return { ...report, ok: true, checked: true, samples: model.total, rules: rules(model.source.kind) };
  } catch (error) {
    return { ...report, issues: [{ code: error.rule ?? "step_trace", message: error.message }] };
  }
}
