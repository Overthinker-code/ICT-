import { same, fail } from "./experiment-rules.mjs";
const expect = (pass, why) => {
  if (!pass) fail("state", why);
};
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function auditQueue(s, f, m) {
  // Reference is a plain logical queue. Count removals and writes rather
  // than mutating physical slots as the drawing does.
  const { capacity, items = [], base = 0, start = base, reserve = 0 } = s;
  const q = items.slice(),
    limit = capacity - reserve;
  let head = start - base,
    rejected = false;
  for (const [op, value] of s.events.slice(0, f.cursor)) {
    rejected = ["shift", "pop"].includes(op) ? q.length === 0 : q.length === limit;
    if (rejected) continue;
    if (op === "push") q.push(value);
    if (op === "pop") q.pop();
    if (op === "shift") {
      q.shift();
      head++;
    }
    if (op === "unshift") {
      q.unshift(value);
      head--;
    }
  }
  head = ((head % capacity) + capacity) % capacity;
  same("读指针", m.head, head + base);
  same("写指针", m.tail, ((head + q.length) % capacity) + base);
  same("当前数量", m.size, q.length);
  same("可写数量", m.free, limit - q.length);
  const physical = f.slots.slice(head).concat(f.slots.slice(0, head));
  expect(
    equal(q, f.order) &&
      equal(physical, q.concat(Array(capacity - q.length).fill(null))) &&
      !!f.rejected === rejected,
    "固定槽位还原出的队列或边界操作有误。",
  );
}
function auditForest(s, f, m) {
  // Track explicit member sets. Node labels can be 0-based or 1-based.
  const { base = 1, count, rule = "size", tie = "smaller", compress = false } = s;
  const direct = Array.from({ length: count }, (_, i) => i + base);
  const sets = new Map(direct.map((i) => [i, new Set([i])])),
    heights = new Map(direct.map((i) => [i, 0]));
  let last = direct.slice();
  for (const [op, x, y] of s.events.slice(0, f.cursor)) {
    last = direct.slice();
    const root = (x) => Array.from(sets).find(([, members]) => members.has(x))[0];
    const a = root(x),
      b = op === "union" ? root(y) : a;
    function link(i, r) {
      while (i !== r) {
        const next = direct[i - base];
        direct[i - base] = r;
        i = next;
      }
    }
    if (op === "compress") link(x, a);
    if (op !== "union") continue;
    if (compress) {
      link(x, a);
      link(y, b);
    }
    if (a === b) continue;
    const prefer = { first: a, second: b, larger: Math.max(a, b), smaller: Math.min(a, b) };
    const weights =
      rule === "size"
        ? new Map([
            [a, sets.get(a).size],
            [b, sets.get(b).size],
          ])
        : heights;
    const parent =
      prefer[rule] ??
      (weights.get(a) === weights.get(b) ? prefer[tie] : weights.get(a) > weights.get(b) ? a : b);
    const child = parent === a ? b : a;
    if (rule === "rank" && heights.get(a) === heights.get(b)) heights.set(parent, heights.get(parent) + 1);
    for (const id of sets.get(child)) sets.get(parent).add(id);
    sets.delete(child);
    direct[child - base] = parent;
  }
  expect(equal(direct, f.direct), "父指针数组与逐次连接、路径改写不一致。");
  let depth = 0;
  for (const [r, items] of sets)
    for (const x of items) {
      let i = x,
        level = 0;
      while (i !== r && level < count) {
        i = direct[i - base];
        level++;
      }
      expect(i === r, "路径没有到达所在集合的根。");
      depth = Math.max(depth, level);
    }
  same("集合数量", m.groups, sets.size);
  same("路径深度", m.height, depth);
  same("改写数量", m.changed, last.filter((v, i) => v !== direct[i]).length);
}

function auditHeap(s, f, m, frames) {
  const sign = s.order === "max" ? -1 : 1;
  const sorted = (a) => a.slice().sort((a, b) => sign * (a - b));
  const pool = sorted(s.items);
  for (const [op, x] of s.events.slice(0, f.event)) {
    if (op === "insert") {
      pool.push(x);
      pool.sort((a, b) => sign * (a - b));
    } else pool.shift();
  }
  expect(equal(sorted(f.items), pool), "弹出的根或剩余元素与有序多重集不符。");
  same("节点数", m.size, pool.length);
  let count = 0, added = 0;
  for (let i = 1; i <= f.cursor; i++) {
    const a = frames[i - 1],
      b = frames[i];
    if (a.event !== b.event || equal(a.items, b.items)) continue;
    const delta = a.items.flatMap((v, j) => (v === b.items[j] ? [] : [j]));
    const [p, c] = delta;
    expect(
      delta.length === 2 &&
        p * 2 + 1 <= c &&
        c <= p * 2 + 2 &&
        a.items[p] === b.items[c] &&
        a.items[c] === b.items[p],
      "交换节点不相邻。",
    );
    count++;
    if (b.event > s.resume) added++;
  }
  same("交换数", m.swaps, count);
  if (s.resume !== undefined && f.event >= s.resume &&
      (f.event > s.resume || frames[f.cursor + 1]?.event > s.resume))
    same("本次追加交换数", m.addedSwaps, added);
  else expect(!Object.hasOwn(m, "addedSwaps"), "本轮追加开始前不能给出新增交换读数。");
  const valid = f.items.every((x, i, a) => a.slice(i * 2 + 1, i * 2 + 3).every((v) => sign * (v - x) >= 0));
  if (!frames[f.cursor + 1] || frames[f.cursor + 1].event > f.event) expect(valid, "操作结束时未满足堆序。");
  same("节点优先顺序", m.valid, Number(valid));
}

export function auditMemory(s, { cursor }, m, model) {
  const frame = model.frames[cursor];
  if (s.kind === "deque") auditQueue(s, frame, m);
  else if (s.kind === "forest") auditForest(s, frame, m);
  else auditHeap(s, frame, m, model.frames);
}
