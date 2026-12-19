// Model inputs are the original sequence, or the original runnable jobs.
// No boundary, queue, time grid or final result is accepted from the caller.
import { bagTable, borderTable } from "./trace-dp.mjs";
export const isTableStep = kind => kind === "knapsack" || kind === "border";
export const isStepTrace = (kind) => kind === "binary" || kind === "roundrobin" || isTableStep(kind);
const need = (ok, message) => {
  if (!ok) throw new RangeError(message);
};
const ownKeys = (raw, keys) => Object.keys(raw).every((k) => keys.includes(k));
const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 1e12;
export const intervalText = (s, row) => "[" + row.lo + ", " + row.hi + (s.interval === "closed" ? "]" : ")");
export function predicateText(s) {
  if (s.op === "equal") return "等于 " + s.target;
  const desc = s.order === "desc";
  const op = s.op === "lower" ? (desc ? "≤" : "≥") : (desc ? "<" : ">");
  return "首个 " + op + " " + s.target;
}

function binarySource(raw) {
  need(
    ownKeys(raw, ["kind", "items", "target", "targets", "order", "op", "base", "interval", "at"]),
    "二分只需原数组、目标、下标起点、区间约定和比较方式。左右边界、中点和结果由程序逐轮推导。",
  );
  const { targets, target = targets?.[0], order = "asc", op = "lower", base = 0, interval = "halfOpen", at } = raw;
  if (targets !== undefined) need(
    Array.isArray(targets) && targets.length >= 1 && targets.length <= 5 &&
      Array.from(targets).every(finite) && new Set(targets).size === targets.length && targets[0] === target,
    "targets 按题目顺序给出 1 至 5 个不同的数值目标，target 为其中第一项。",
  );
  need(
    Array.isArray(raw.items) &&
      raw.items.length <= 64 &&
      Array.from(raw.items).every(finite) &&
      finite(target),
    "请给出至多 64 个有限数和数值目标，绝对值不超过 10¹²。",
  );
  need(["asc", "desc"].includes(order), "order 应为 asc 或 desc。");
  need(
    raw.items.every((x, i) => !i || (order === "desc" ? x <= raw.items[i - 1] : x >= raw.items[i - 1])),
    "二分须保留有序数组原顺序和下标。递增用 order=asc，递减用 order=desc，允许相邻重复。",
  );
  need([0, 1].includes(base), "下标起点 base 应为 0 或 1。");
  need(
    ["lower", "upper", "equal"].includes(op),
    "op 可选 lower（升序首个 ≥、降序首个 ≤）、upper（升序首个 >、降序首个 <）或 equal（相等即停）。",
  );
  need(["halfOpen", "closed"].includes(interval), "interval 可选 halfOpen（左闭右开）或 closed（闭区间）。");
  return {
    kind: "binary",
    items: [...raw.items],
    target,
    ...(targets?.length > 1 && { targets: [...targets] }),
    ...(order === "desc" && { order }),
    op,
    base,
    interval,
    ...(at !== undefined && { at }),
  };
}

function search(s) {
  const { items, base, op, target } = s,
    closed = Number(s.interval === "closed");
  let lo = base,
    hi = base + items.length - closed,
    hit = null;
  const frames = [];
  while (lo < hi + closed) {
    const mid = Math.floor((lo + hi) / 2),
      value = items[mid - base];
    const equal = value === target,
      before = s.order === "desc" ? value > target : value < target;
    const move = equal && op === "equal" ? "hit" : before || (equal && op === "upper") ? "lo" : "hi";
    const nextLo = move === "lo" ? mid + 1 : lo,
      nextHi = move === "hi" ? mid - closed : hi;
    const cursor = frames.length + 1;
    const read = { lo, hi, width: hi - lo + closed, mid, value, comparisons: cursor, done: 0 };
    frames.push({ cursor, lo, hi, mid, value, move, nextLo, nextHi, done: false, read });
    if (move === "hit") {
      hit = mid;
      break;
    }
    lo = nextLo;
    hi = nextHi;
  }
  // A bound may legally point one past the array. Its position is useful,
  // but there is no array element at that position and no terminal mid.
  const position = op === "equal" ? hit : lo;
  const index = position !== null && position < items.length + base ? position : null;
  const item = index === null ? null : items[index - base];
  const final = { position, index, item, equal: item === target, lo, hi, comparisons: frames.length };
  const read = {
    lo,
    hi,
    width: hi - lo + closed,
    comparisons: frames.length,
    done: 1,
    ...(position !== null && { position }),
    ...(index !== null && { item }),
  };
  frames.push({ cursor: frames.length + 1, lo, hi, done: true, read });
  return { frames, final };
}

// One global cursor keeps recorded states/cues compatible with the original
// replay protocol. Each target starts a fresh search at the full interval.
function searches(source) {
  if (!source.targets) return search(source);
  const { targets, at, ...shared } = source;
  const frames = [], queries = [];
  const runs = targets.map((target, i) => {
    const s = { ...shared, target }, start = frames.length + 1;
    const result = search(s);
    queries.push({ target, ...result.final });
    for (const step of result.frames) frames.push({
      ...step, cursor: frames.length + 1, query: i + 1, step: step.cursor,
      read: { ...step.read, target, query: i + 1 },
    });
    return { source: s, start, total: result.frames.length, final: result.final };
  });
  return { frames, runs, final: { queries, comparisons: frames.length - queries.length } };
}

const scale = 1000;
const ticks = (x) => Math.round(x * scale);
const asTime = (x) => (x == null ? null : x / scale);
const validTime = (x) => Number.isFinite(x) && x >= 0 && x <= 1e6 && asTime(ticks(x)) === x;

// In this single-core, non-blocking model every gap after arrival and
// before the next dispatch is ready time. Frames start at 1 before slice 0.
export function readyIntervals(slices, row, through = Infinity) {
  const spans = [];
  let since = row.arrival;
  for (const [i, slice] of slices.entries()) {
    if (since >= through) break;
    if (slice.job !== row.name) continue;
    const until = Math.min(through, slice.start);
    if (until > since)
      spans.push({
        from: since, to: until,
        duration: asTime(ticks(until) - ticks(since)),
        dispatch: slice.start <= through ? i + 1 : null,
      });
    since = slice.end;
  }
  return spans;
}

function schedulerSource(raw) {
  need(
    ownKeys(raw, ["kind", "jobs", "quantum", "unit", "at"]),
    "轮转只需按顺序给原始任务、时间片和单位，不能预填时间线或等待时间。",
  );
  const { jobs, quantum, unit = "", at } = raw;
  need(
    Array.isArray(jobs) && jobs.length > 0 && jobs.length <= 10,
    "请按同刻入队的先后顺序给 1 至 10 个任务。",
  );
  need(validTime(quantum) && quantum > 0, "时间片必须为正数，不超过 100 万，最多三位小数。");
  need(typeof unit === "string" && /^[\p{L}μµ]{0,12}$/u.test(unit), "请将各项时间换算到同一单位。");
  const labels = new Set();
  const normalized = Array.from(jobs, (row) => {
    need(
      Array.isArray(row) && (row.length === 2 || row.length === 3),
      "每个任务应为 [名称,运行时长,到达时刻]，到达时刻省略时为 0。",
    );
    const [label, burst, arrival = 0] = row,
      name = String(label).trim();
    need(
      (typeof label === "string" || Number.isSafeInteger(label)) &&
        /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,11}$/u.test(name) &&
        !labels.has(name),
      "每个任务需要一个不同的短名称。",
    );
    labels.add(name);
    need(
      validTime(burst) && burst > 0 && validTime(arrival),
      name + " 的运行时长应为正数，到达时刻非负，均不超过 100 万且最多三位小数。",
    );
    return [name, burst, arrival];
  });
  need(
    normalized.reduce((n, [, burst]) => n + Math.ceil(ticks(burst) / ticks(quantum)), 0) <= 128,
    "完整演示最多支持 128 个运行片段，请减少任务或明确要观察的规模。",
  );
  return { kind: "roundrobin", jobs: normalized, quantum, unit, ...(at !== undefined && { at }) };
}

function schedule(s) {
  const q = ticks(s.quantum);
  const jobs = s.jobs.map(([name, b, a], i) => ({
    name,
    i,
    arrival: ticks(a),
    burst: ticks(b),
    remaining: ticks(b),
    first: null,
    finish: null,
  }));
  const pending = [...jobs].sort((a, b) => a.arrival - b.arrival || a.i - b.i);
  const queue = [],
    slices = [],
    frames = [];
  let time = 0,
    busy = 0;
  function admit() {
    const arrived = [];
    while (pending.length && pending[0].arrival <= time) {
      const job = pending.shift();
      queue.push(job);
      arrived.push(job.name);
    }
    return arrived;
  }
  function record(slice) {
    const rows = jobs.map(({ name, first, finish, arrival, burst, remaining }) => {
      const executed = burst - remaining;
      const wait = time < arrival ? null : (finish ?? time) - arrival - executed;
      return {
        name,
        arrival: asTime(arrival),
        burst: asTime(burst),
        remaining: asTime(remaining),
        executed: asTime(executed),
        wait: asTime(wait),
        first: asTime(first),
        finish: asTime(finish),
        turnaround: finish === null ? null : asTime(finish - arrival),
        response: first === null ? null : asTime(first - arrival),
      };
    });
    const read = {
      time: asTime(time),
      busy: asTime(busy),
      idle: asTime(time - busy),
      ready: queue.length,
      completed: rows.filter((r) => r.finish !== null).length,
    };
    rows.forEach(({ wait, finish }, i) => {
      if (wait !== null) read["wait" + (i + 1)] = wait;
      if (finish !== null) read["finish" + (i + 1)] = finish;
    });
    frames.push({
      cursor: frames.length + 1,
      rows,
      slice,
      queue: queue.map((j) => j.name),
      time: read.time,
      read,
    });
  }
  admit();
  record(null);
  while (pending.length || queue.length) {
    const before = queue.map((j) => j.name),
      start = time,
      job = queue.shift();
    if (job) {
      job.first ??= time;
      const duration = Math.min(q, job.remaining);
      job.remaining -= duration;
      time += duration;
      busy += duration;
      if (!job.remaining) job.finish = time;
    } else time = pending[0].arrival;
    // An early completion releases the processor immediately. At a slice
    // boundary new arrivals enter before the old running job is requeued.
    const arrivals = admit();
    if (job?.remaining) queue.push(job);
    const slice = {
      job: job?.name ?? null,
      start: asTime(start),
      end: asTime(time),
      duration: asTime(time - start),
      before,
      arrivals,
      after: queue.map((j) => j.name),
      finished: job?.finish != null,
    };
    slices.push(slice);
    record(slice);
  }
  const { rows, read } = frames.at(-1);
  const average = (key) => rows.reduce((sum, row) => sum + ticks(row[key]), 0) / (scale * rows.length);
  const final = {
    rows,
    time: read.time,
    busy: read.busy,
    idle: read.idle,
    meanWait: average("wait"),
    meanResponse: average("response"),
    meanTurnaround: average("turnaround"),
  };
  return { frames, final, slices };
}
function fields(s) {
  const quantities = {};
  function add(key, label, unit = "") {
    quantities[key] = { label, unit };
  }
  if (s.kind === "binary") {
    if (s.targets) {
      add("query", "当前查询");
      add("target", "目标值");
    }
    for (const [key, label] of Object.entries({
      lo: "左边界",
      hi: "右边界",
      width: "区间内个数",
      mid: "中点下标",
      value: "中点值",
      comparisons: "比较次数",
      done: "已结束",
      position: "返回位置",
      item: "返回位置的值",
    }))
      add(key, label);
  } else {
    add("time", "当前时刻", s.unit);
    add("ready", "就绪任务");
    add("completed", "已完成");
    add("busy", "运行时间", s.unit);
    add("idle", "空闲时间", s.unit);
    s.jobs.forEach(([name], i) => {
      add("wait" + (i + 1), name + " 已等待", s.unit);
      add("finish" + (i + 1), name + " 完成时刻", s.unit);
    });
  }
  return quantities;
}

export function stepsModel(raw) {
  need(isStepTrace(raw?.kind), "需要二分查找或时间片轮转的原始数据。");
  const binary = raw.kind === "binary";
  const table = raw.kind === "knapsack" ? bagTable(raw) : raw.kind === "border" ? borderTable(raw) : null;
  const source = table?.source ?? (binary ? binarySource(raw) : schedulerSource(raw));
  const { frames, final, slices, runs } = table ?? (binary ? searches(source) : schedule(source));
  const total = frames.length,
    value = source.at ?? table?.initial ?? (binary ? 1 : total);
  need(Number.isInteger(value) && value >= 1 && value <= total, "观察步 at 应在 1 至 " + total + " 之间。");
  const controls = [{ key: "cursor", label: "观察位置", min: 1, max: total, step: 1, value }];
  return {
    source,
    total,
    controls,
    quantities: table?.quantities ?? fields(source),
    final,
    slices,
    ...(runs && { runs }),
    frame(state) {
      const cursor = state?.cursor;
      need(
        Number.isInteger(cursor) && cursor >= 1 && cursor <= total && Object.keys(state).length === 1,
        "只能沿已重算的离散步骤回放。",
      );
      return frames[cursor - 1];
    },
  };
}

export function binaryDetail(s, f, final) {
  const span = intervalText(s, f);
  if (f.done) {
    if (s.op === "equal")
      return final.index === null
        ? "搜索区间已空，数组中没有 " + s.target + "。"
        : "在下标 " + final.index + " 命中 " + s.target + "，按相等即停规则结束。";
    const stop = span + " 已空，返回左边界 " + final.position + "。";
    return (
      stop +
      (final.index === null ? "它指向末尾之后，没有满足条件的元素。" : "该位置的值为 " + final.item + "。")
    );
  }
  const sign = f.value < s.target ? " < " : f.value > s.target ? " > " : " = ";
  const text = "a[" + f.mid + "]" + sign + "目标 " + s.target + "。";
  if (f.move === "hit") return text + "按相等即停规则，已找到一次匹配。";
  const equality = f.value === s.target;
  if (f.move === "lo")
    return (
      text +
      (equality ? "要严格" + (s.order === "desc" ? "小于" : "大于") + "目标，排除中点及其左侧。" : "排除中点及其左侧。") +
      "令 lo = mid + 1 = " +
      f.nextLo +
      "。"
    );
  const note =
    s.op === "equal"
      ? "排除中点及其右侧。"
      : equality
        ? "已满足条件，仍要查更靠左的位置。"
        : "中点满足条件，继续向左找边界。";
  return text + note + "令 hi = " + (s.interval === "closed" ? "mid − 1" : "mid") + " = " + f.nextHi + "。";
}
export const sliceText = (slice) => (slice.job ?? "空闲") + " " + slice.start + "–" + slice.end;
export function scheduleDetail(s, f) {
  if (!f.slice)
    return f.queue.length
      ? "初始就绪队列为 " + f.queue.join(" → ") + "。"
      : "尚无任务到达，处理器等待首次到达。";
  const e = f.slice;
  if (e.job === null)
    return e.start + "–" + e.end + " " + s.unit + " 处理器空闲，" + e.arrivals.join("、") + " 到达后可运行。";
  const label = sliceText(e) + s.unit + "，实际运行 " + e.duration + s.unit + "。";
  const note = e.finished
    ? e.duration < s.quantum
      ? e.job + " 提前完成，立即交还 CPU。"
      : e.job + " 完成。"
    : e.job + " 未完成，回到队尾。";
  const next = f.queue[0];
  return (
    label +
    note +
    (next
      ? "接着由 " + next + " 获得完整的 " + s.quantum + s.unit + " 时间片。"
      : f.read.completed === s.jobs.length
        ? "全部任务完成。"
        : "等待下一次到达。")
  );
}
