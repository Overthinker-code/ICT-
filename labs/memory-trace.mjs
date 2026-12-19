// Finite event timelines. The wire carries only the initial memory and
// operations. Navigation, seek, undo and teaching all read the same frames.
function demand(ok, reason) {
  if (!ok) throw new RangeError(reason);
}
const index = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const fits = (v, lo, hi) => Array.isArray(v) && index(v.length, lo, hi);
const fields = (s, names) => Object.keys(s).every((k) => ["kind", "initial", "events", ...names].includes(k));
const atom = (x) =>
  index(x, -99999, 99999) || (typeof x === "string" && /^[\p{L}\p{N}+\-*/(){}[\]_.]{1,5}$/u.test(x));
const quantity = (label) => ({ label, unit: "" });

function recorder() {
  const frames = [];
  function emit(action, detail, read, extra) {
    const cursor = frames.length;
    demand(cursor < 99, "操作展开后超过了 98 步，请分段呈现。");
    frames.push({ cursor, action, detail, read, ...extra });
  }
  return { frames, emit };
}

// A queue, stack and deque are different policies over the same ring of
// stable slots. A rejected write or read still has a frame; it has no side effect.
function deque(s) {
  const { capacity: n, base = 0, start = base, items = [], reserve = 0 } = s;
  demand(
    fields(s, ["capacity", "base", "start", "items", "reserve", "resume"]) &&
      index(n, 2, 12) &&
      index(base, 0, 1) &&
      index(start, base, n + base - 1) &&
      index(reserve, 0, 1) &&
      fits(items, 0, n - reserve) &&
      items.every(atom),
    "请给实际槽数 capacity 2–12、初始头下标和从头读的内容。预留空槽才传 reserve:1。",
  );
  const { frames, emit } = recorder(),
    slots = Array(n).fill(null);
  const wrap = (i) => (i + n) % n;
  let front = start - base,
    size = items.length;
  items.forEach((v, i) => {
    slots[wrap(front + i)] = v;
  });
  const record = (action, affected = null, rejected = false, value = null) => {
    const tail = wrap(front + size);
    const order = Array.from({ length: size }, (_, i) => slots[wrap(front + i)]);
    const status = size === 0 ? "空" : size === n - reserve ? "满" : "可读写";
    const tag = affected === null ? "" : "，下标 " + (affected + base);
    const detail =
      action +
      tag +
      "。" +
      (order.length ? "从头读 " + order.join(" → ") + "。" : "当前为空。") +
      "头 " +
      (front + base) +
      "，尾 " +
      (tail + base) +
      "，计数 " +
      size +
      "。";
    emit(
      action,
      detail,
      { head: front + base, tail: tail + base, size, free: n - reserve - size },
      {
        slots: slots.slice(),
        front,
        end: tail,
        order,
        status,
        affected,
        rejected,
        value,
        base,
      },
    );
  };
  record("初态");
  for (const e of s.events) {
    demand(
      fits(e, 1, 2) && ["push", "pop", "shift", "unshift"].includes(e[0]),
      "写入队尾/队首用 [push,值] 或 [unshift,值]，取出队首/队尾用 [shift] 或 [pop]。",
    );
    const [op, item] = e,
      write = op === "push" || op === "unshift";
    demand(write ? e.length === 2 && atom(item) : e.length === 1, "写入提供一个简短值，读出不填答案。");
    if (write && size === n - reserve) {
      record("已满，未写入 " + item, null, true);
      continue;
    }
    if (!write && !size) {
      record("已空，不能取出", null, true);
      continue;
    }
    if (op === "unshift") front = wrap(front - 1);
    const at = op === "push" ? wrap(front + size) : op === "pop" ? wrap(front + size - 1) : front;
    const value = write ? item : slots[at];
    slots[at] = write ? item : null;
    if (op === "shift") front = wrap(front + 1);
    size += write ? 1 : -1;
    record(
      { push: "尾部写入", pop: "尾部取出", shift: "头部取出", unshift: "头部写入" }[op] + " " + value,
      at,
      false,
      value,
    );
  }
  return {
    heading: "固定槽位 · 首尾指针",
    frames,
    quantities: {
      head: quantity("头 · 待读"),
      tail: quantity("尾 · 待写"),
      size: quantity("在列数量"),
      free: quantity("剩余容量"),
    },
  };
}

// Union, find and point compression operate on parent pointers. Observe
// merging and path shortening separately, including the nodes left untouched.
function forest(s) {
  const { count: n, base = 1, rule = "size", tie = "smaller", compress = false } = s;
  demand(
    fields(s, ["count", "base", "rule", "tie", "compress"]) &&
      index(n, 2, 12) &&
      index(base, 0, 1) &&
      ["size", "rank", "first", "second"].includes(rule) &&
      ["smaller", "larger", "first", "second"].includes(tie) &&
      typeof compress === "boolean",
    "并查集需 2–12 个连续编号，给出合并规则、平局规则和合并时是否压缩路径。",
  );
  const { frames, emit } = recorder(),
    parent = Array.from({ length: n }, (_, i) => i),
    rank = Array(n).fill(0);
  const path = (x) => {
    const a = [x];
    while (parent[x] !== x) {
      x = parent[x];
      a.push(x);
      demand(a.length <= n, "父指针形成了环。");
    }
    return a;
  };
  const members = (r) => parent.filter((_, i) => path(i).at(-1) === r).length;
  const find = (x, rewrite) => {
    const seen = path(x),
      root = seen.at(-1);
    if (rewrite) for (const i of seen) parent[i] = root;
    return seen;
  };
  function record(action, note, before, paths = [], focus = null) {
    const changed = parent.flatMap((x, i) => (x === before[i] ? [] : [i]));
    const direct = parent.map((x) => x + base);
    const count = parent.filter((v, i) => i === v).length;
    const height = Math.max(...parent.map((_, i) => path(i).length - 1));
    const detail =
      note +
      "。" +
      (changed.length
        ? "父指针改变的节点为 " + changed.map((i) => i + base).join("、") + "。"
        : frames.length
          ? "父指针未变。"
          : "");
    emit(
      action,
      detail,
      { groups: count, height, changed: changed.length },
      { parent: parent.slice(), direct, changed, paths, focus, base },
    );
  }
  record("初态", "每个节点指向自身", parent);
  for (const e of s.events) {
    const join = e?.[0] === "union";
    demand(
      fits(e, join ? 3 : 2, join ? 3 : 2) &&
        ["union", "find", "compress"].includes(e[0]) &&
        e.slice(1).every((i) => index(i, base, base + n - 1)),
      "操作用 [union,编号,编号]、[find,编号] 或 [compress,编号]，编号在题设范围内。",
    );
    const before = parent.slice(),
      p = find(e[1] - base, join ? compress : e[0] === "compress"),
      a = p.at(-1);
    if (!join) {
      record(
        (e[0] === "compress" ? "压缩 " : "查找 ") + e[1],
        "原路径 " + p.map((i) => i + base).join(" → ") + "，根为 " + (a + base),
        before,
        [p],
        a,
      );
      continue;
    }
    const q = find(e[2] - base, compress),
      b = q.at(-1);
    const action = "合并 " + e[1] + " 与 " + e[2];
    if (a === b) {
      record(action, "两者本来就属于根 " + (a + base), before, [p, q], a);
      continue;
    }
    const d =
      rule === "size"
        ? members(a) - members(b)
        : rule === "rank"
          ? rank[a] - rank[b]
          : rule === "first"
            ? 1
            : -1;
    const keep = d ? d > 0 : tie === "first" || (tie === "smaller" && a < b) || (tie === "larger" && a > b);
    const [root, sub] = keep ? [a, b] : [b, a];
    const reason =
      rule === "size"
        ? "规模 " + members(a) + " 与 " + members(b) + "，"
        : rule === "rank"
          ? "秩 " + rank[a] + " 与 " + rank[b] + "，"
          : "";
    parent[sub] = root;
    if (rule === "rank" && !d) rank[root]++;
    record(action, reason + "把根 " + (sub + base) + " 接到 " + (root + base), before, [p, q], root);
  }
  return {
    heading: "父指针 · 集合森林",
    frames,
    quantities: { groups: quantity("集合数"), height: quantity("最大深度"), changed: quantity("改写指针数") },
  };
}

function heap(s) {
  const { order = "min", items, tie = "left", base = 0 } = s;
  demand(
    fields(s, ["items", "order", "tie", "base", "resume"]) &&
      fits(items, 0, 15) &&
      items.every((x) => index(x, -999, 999)) &&
      ["min", "max"].includes(order) &&
      ["left", "right"].includes(tie) &&
      index(base, 0, 1),
    "堆按层序给出 items，最多 15 个三位以内的整数，指定 min 或 max。",
  );
  const { frames, emit } = recorder(),
    a = items.slice();
  const parent = (i) => Math.floor((i - 1) / 2);
  const better = (i, j) => (order === "min" ? a[i] < a[j] : a[i] > a[j]);
  const valid = () => a.every((_, i) => !i || !better(i, parent(i)));
  demand(valid(), "原数组不是指定类型的堆。请先确认建堆条件。");
  let swaps = 0,
    removed = null,
    next = 0;
  function record(action, detail, active = [], rejected = false) {
    emit(
      action,
      detail,
      { size: a.length, swaps, valid: Number(valid()) },
      { items: a.slice(), active, rejected, removed, base, event: next },
    );
  }
  function swap(i, j) {
    [a[i], a[j]] = [a[j], a[i]];
    swaps++;
    record(
      "交换 " + a[j] + " 与 " + a[i],
      "下标 " + (i + base) + " 与 " + (j + base) + " 的节点对调，继续比较。",
      [i, j],
    );
  }
  record("初态", "每个父节点" + (order === "min" ? "不大于" : "不小于") + "它的孩子。");
  for (const e of s.events) {
    next++;
    removed = null;
    demand(fits(e, 1, 2), "堆操作需要 [remove] 或 [insert,值]。");
    if (e[0] === "insert") {
      demand(e.length === 2 && index(e[1], -999, 999) && a.length < 15, "插入值或堆大小越界。");
      let i = a.push(e[1]) - 1;
      record("插入 " + e[1], "新元素先占据层序数组末位，再沿父链检查。", [i]);
      while (i && better(i, parent(i))) {
        swap(i, parent(i));
        i = parent(i);
      }
    } else {
      demand(e[0] === "remove" && e.length === 1, "删除根时不传结果。");
      if (!a.length) {
        record("空堆", "没有可取出的根，数组保持不变。", [], true);
        continue;
      }
      removed = a[0];
      const last = a.pop();
      if (a.length) a[0] = last;
      record(
        "取出 " + removed,
        a.length ? "末尾的 " + last + " 补到根，从根开始比较。" : "最后一个节点已取出。",
        a.length ? [0] : [],
      );
      let i = 0;
      while (2 * i + 1 < a.length) {
        const l = 2 * i + 1,
          r = l + 1;
        const child = r < a.length && (better(r, l) || (a[r] === a[l] && tie === "right")) ? r : l;
        if (!better(child, i)) break;
        swap(i, child);
        i = child;
      }
    }
    demand(valid(), "调整后的二叉堆有序性检查失败。");
    record("调整完成", a.length ? "堆序成立。按层读为 " + a.join("、") + "。" : "堆已清空。");
  }
  return {
    heading: (order === "min" ? "最小堆" : "最大堆") + " · 树与层序数组",
    frames,
    quantities: { size: quantity("节点数"), swaps: quantity("累计交换"), valid: quantity("满足堆序 1/0") },
  };
}

export const memoryTypes = ["deque", "forest", "heap"];
export function memoryDetail(model, frame) {
  const at = model.resumeAt;
  if (at === undefined || frame.cursor < at) return frame.detail;
  const lead = frame.cursor === at ? "承接上轮末态。" : "";
  if (lead && frame.slots) {
    const { head, tail, size } = frame.read;
    const order = frame.order.length ? "从头读 " + frame.order.join(" → ") + "。" : "当前为空。";
    return lead + order + "头 " + head + "，尾 " + tail + "，计数 " + size + "。";
  }
  if (!frame.items) return lead + frame.detail;
  return lead + frame.detail + "本次追加交换 " + frame.read.addedSwaps +
    " 次，全程累计 " + frame.read.swaps + " 次。";
}

export function memoryPlan(source, plan) {
  demand(fits(source.events, 1, 24), "请给 1–24 个原始操作，保留未成功的操作。");
  const { heading, frames, quantities } = { deque, forest, heap }[source.kind](source);
  const max = frames.length - 1;
  // An operation is not necessarily a single frame. In particular, heap
  // replacement, each swap and its completion are separate frames.
  let resumeAt;
  if (Object.hasOwn(source, "resume")) {
    demand(index(source.resume, 1, source.events.length - 1), "承接位置必须是追加前已经完成的操作数。");
    resumeAt = source.kind === "heap"
      ? frames.findIndex((f) => f.event > source.resume) - 1
      : source.resume;
    demand(index(resumeAt, 1, max - 1), "找不到追加操作之前的末态。");
    if (source.kind === "heap") {
      const previous = frames[resumeAt].read.swaps;
      quantities.swaps = quantity("全程累计交换");
      quantities.addedSwaps = quantity("本次追加交换");
      for (const f of frames.slice(resumeAt)) f.read.addedSwaps = f.read.swaps - previous;
    }
  }
  const initial = source.initial ?? resumeAt ?? 0;
  demand(index(initial, 0, max), "起始操作越界。");
  const start = resumeAt ?? 0;
  const highlight = frames.findIndex((f) => f.cursor > start && f.rejected);
  const choices = resumeAt !== undefined && max - start <= 4
    ? Array.from({ length: max - start + 1 }, (_, i) => i + start)
    : [start, highlight > start && highlight < max ? highlight : Math.ceil((start + max) / 2), max];
  const steps = Array.from(new Set(choices), (cursor) => ({
    label:
      cursor === resumeAt
        ? "上轮末态"
        : cursor === 0
        ? "初态"
        : cursor === max
          ? "末态"
          : frames[cursor].rejected
            ? "被拒绝的操作"
            : "第 " + cursor + " 步",
    set: { cursor },
  }));
  return plan(
    [{ key: "cursor", label: "操作位置", min: 0, max, value: initial, step: 1, unit: "", discrete: true }],
    quantities,
    steps,
    ({ cursor }) => frames[cursor],
    { heading, frames, ...(resumeAt !== undefined && { resumeAt }) },
  );
}
