import { action, el, text, stroke, pill, svg, ink, sea, light, muted, blue, gold, line } from "./figure.mjs";
import { memoryDetail } from "./memory-trace.mjs";

function ribbon(view, f, values, hot, y) {
  const step = Math.min(116, 630 / values.length);
  values.forEach((v, i) => {
    const x = 350 + (i - (values.length - 1) / 2) * step;
    const active = hot.includes(i);
    text(view, x, y - 17, i + f.base, active ? sea : muted, 15, 580);
    pill(
      view,
      x - step / 2 + 2,
      y,
      step - 4,
      36,
      active ? sea : v === null ? "#f6f8f8" : "#e7f2ee",
      v === null && !active ? line : "none",
      6,
    );
    text(view, x, y + 17, v ?? "·", active ? "white" : ink, 17, 650, "middle", step - 12);
  });
}

function ring(view, f) {
  const n = f.slots.length;
  const X = 167,
    Y = 155,
    r = 104;
  const xy = (i, d) => [X + Math.sin((i * 2 * Math.PI) / n) * d, Y - Math.cos((i * 2 * Math.PI) / n) * d];
  el(view, "circle", {
    cx: X,
    cy: Y,
    r,
    stroke: "#b2d3cb",
    "stroke-width": 2,
    "stroke-dasharray": "4 4",
    fill: "none",
  });
  for (let i = 0; i < n; i++) {
    const [x, y] = xy(i, r),
      [tx, ty] = xy(i, 139);
    const v = f.slots[i],
      hot = i === f.affected,
      w = n > 10 ? 43 : 53;
    pill(
      view,
      x - w / 2,
      y - 20,
      w,
      40,
      hot ? sea : v === null ? "white" : light,
      hot ? "none" : v === null ? line : "#87b6ac",
      10,
    );
    text(view, x, y - 1, v ?? "·", hot ? "white" : ink, 19, 660, "middle", w - 6);
    text(view, tx, ty, i + f.base, hot ? sea : muted, 15, 600);
  }
  const h = f.front === f.end;
  for (const [i, name, color, sign] of [
    [f.front, "头", sea, 1],
    [f.end, "尾", gold, -1],
  ]) {
    const a = i + (h ? sign * 0.036 * n : 0);
    const [tx, ty] = xy(a, 49),
      [x, y] = xy(i, 79);
    const [xx, yy] = xy(a, 60);
    stroke(view, xx, yy, x, y, color, 2.5);
    el(view, "circle", { cx: x, cy: y, r: 2.5, fill: color });
    text(view, tx, ty, name, color, 15, 670);
  }
  text(view, X, Y, f.read.size + " / " + n, ink, 17, 700);
  stroke(view, 344, 22, 344, 288);
  text(view, 378, 40, "从头到尾", ink, 19, 650, "start");
  pill(view, 586, 20, 86, 36, f.rejected ? "#ffefdd" : light);
  text(view, 629, 38, f.status, f.rejected ? gold : sea, 16, 640);
  if (!f.order.length) text(view, 378, 101, "暂时没有元素", muted, 17, 550, "start");
  const c = f.order.length > 10 ? 6 : 5;
  f.order.forEach((v, i) => {
    const w = 288 / c,
      x = 378 + (i % c) * w,
      y = 75 + Math.floor(i / c) * 52;
    pill(view, x, y, w - 6, 42, (i + f.front) % n === f.affected ? sea : "#eaf4f1");
    text(
      view,
      x + (w - 6) / 2,
      y + 21,
      v,
      (i + f.front) % n === f.affected ? "white" : ink,
      18,
      650,
      "middle",
      w - 16,
    );
  });
  const pointer = (x, name, index, tint) => {
    text(view, x, 220, name, tint, 16, 590, "start");
    text(view, x + 112, 220, index + f.base, tint, 23, 680, "end");
  };
  pointer(378, "头 · 待读", f.front, sea);
  pointer(554, "尾 · 待写", f.end, gold);
  stroke(view, 378, 247, 669, 247);
  text(
    view,
    378,
    276,
    f.rejected
      ? f.action
      : f.affected === null
        ? "下标顺时针递增，末格后回到首格"
        : "本次操作的槽位  " + (f.affected + f.base),
    f.rejected ? gold : muted,
    16,
    560,
    "start",
    290,
  );
}

function tree(view, f, m) {
  const forest = !!f.parent;
  const values = forest ? f.direct : f.items;
  const n = values.length;
  if (!n) {
    text(view, 350, 148, "当前没有节点", muted, 18, 600);
    return;
  }
  const hot = forest ? f.changed : f.active;
  const parents = forest ? f.parent : values.map((_, i) => Math.max(0, Math.floor((i - 1) / 2)));
  const roots = [],
    children = values.map(() => []);
  parents.forEach((p, i) => {
    if (p === i) roots.push(i);
    else children[p].push(i);
  });
  const points = [],
    slots = [];
  let depth = 0;
  function place(i, k) {
    depth = Math.max(k, depth);
    const a = children[i].map((j) => place(j, k + 1));
    const x = a.length ? (a[0] + a.at(-1)) / 2 : slots.push(i) - 1;
    points[i] = { x, k };
    return x;
  }
  roots.forEach((i) => place(i, 0));
  const rh = Math.max(1, depth);
  const spacing = Math.min(88, 190 / rh);
  // A nearly linear forest is wider than it is deep on a desktop. Rotate
  // the hierarchy, not the labels, so even the longest legal chain is legible.
  const horizontal = forest && depth >= 4;
  const radius = horizontal ? Math.min(20, (0.41 * 239) / slots.length) : 20;
  // Keep a heap in fixed complete-tree slots even when a leaf disappears.
  const levels = forest
    ? 0
    : Math.floor(Math.log2(Math.max(...m.frames.map((frame) => frame.items.length), 1)));
  points.forEach((p, i) => {
    if (horizontal) {
      p.y = 9 + ((p.x + 0.5) * 239) / slots.length;
      p.x = 350 + (p.k - depth / 2) * Math.min(118, 610 / rh);
      return;
    }
    const count = 2 ** p.k;
    p.x = forest ? 32 + ((p.x + 0.5) * 636) / slots.length : 22 + (656 * (i - count + 1 + 0.5)) / count;
    p.y = forest ? 130 + (p.k - depth / 2) * spacing : 36 + (p.k * 194) / Math.max(1, levels);
  });
  parents.forEach((p, i) => {
    if (p === i) return;
    const a = points[i],
      b = points[p];
    const len = Math.hypot(a.x - b.x, a.y - b.y),
      vx = (b.x - a.x) / len,
      vy = (b.y - a.y) / len;
    const x = b.x - vx * (radius + 4),
      y = b.y - vy * (radius + 4);
    const color = hot.includes(i) ? gold : forest ? "#84ada5" : "#9cb9c3";
    stroke(view, a.x, a.y, x, y, color, hot.includes(i) ? 2.6 : 1.9);
    if (forest)
      el(view, "path", {
        d:
          "M" +
          x +
          " " +
          y +
          "l" +
          (-vx * 10 - vy * 4) +
          " " +
          (-vy * 10 + vx * 4) +
          "l" +
          vy * 8 +
          " " +
          -vx * 8 +
          "Z",
        fill: color,
      });
  });
  points.forEach(({ x, y }, i) => {
    const on = hot.includes(i);
    const active = forest && (i === f.focus || f.paths.some((a) => a.includes(i)));
    const fill = on ? "#b26026" : active ? sea : parents[i] === i ? light : "white";
    el(view, "circle", {
      cx: x,
      cy: y,
      r: radius,
      fill,
      stroke: on || active ? "none" : "#8fb6b0",
      "stroke-width": 1.5,
    });
    text(
      view,
      x,
      y,
      forest ? i + f.base : values[i],
      on || active ? "white" : ink,
      17,
      660,
      "middle",
      2 * radius - 5,
    );
  });
  text(view, 35, 270, forest ? "父指针数组" : "层序数组", ink, 15, 620, "start");
  text(
    view,
    666,
    270,
    forest
      ? "箭头指向父节点 · 根指向自身"
      : f.removed !== null
        ? "已取出 " + f.removed
        : "下标从 " + f.base + " 开始",
    muted,
    15,
    550,
    "end",
  );
  ribbon(view, f, values, hot, 318);
}
export function drawMemory(host, m, f, go) {
  const y = f.slots ? 333 : 395;
  const view = svg(host, y + 45, "第 " + f.cursor + " 步，" + memoryDetail(m, f));
  if (f.slots) ring(view, m.resumeAt === f.cursor ? { ...f, affected: null, rejected: false } : f);
  else tree(view, f, m);
  const n = m.frames.length,
    first = Math.max(0, Math.min(f.cursor - 6, n - 13)),
    count = Math.min(n, 13);
  const w = Math.min(58, 640 / count);
  stroke(view, 27, y - 15, 673, y - 15);
  for (let i = first; i < first + count; i++) {
    const x = 350 + (i - first - (count - 1) / 2) * w,
      g = el(view, "g");
    const on = i === f.cursor,
      before = i < m.resumeAt,
      bad = m.frames[i].rejected && i !== m.resumeAt;
    if (i === m.resumeAt && i > first) stroke(view, x - w / 2, y, x - w / 2, y + 35, sea, 1.5);
    pill(
      g,
      x - w / 2 + 3,
      y,
      w - 6,
      35,
      on ? (bad ? gold : sea) : before ? "#edf0f2" : bad ? "#fceddc" : i < f.cursor ? light : "#f2f6f5",
      "none",
      8,
    );
    text(g, x, y + 17, i, on ? "#fff" : before ? muted : bad ? gold : i < f.cursor ? ink : muted, 16, 630);
    action(g, i, go, "第 " + i + " 步，" + (i === m.resumeAt ? "上轮末态" : m.frames[i].action));
    g.setAttribute("aria-pressed", String(on));
  }
}
