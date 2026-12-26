import { indexView } from "./index-path.mjs";
import { neat } from "./discrete-model.mjs";
import {
  el,
  text,
  stroke,
  pill,
  svg,
  action,
  width,
  ink,
  sea,
  light,
  muted,
  blue,
  gold,
  line,
} from "./figure.mjs";
import { drawSwitches } from "./switch-view.mjs";
import { drawDraws } from "./draws-view.mjs";
import { drawMemory } from "./memory-view.mjs";
import { drawMixture } from "./mixture-view.mjs";
const centered = (k, count) => (width * (k + 0.5)) / count;
function edge(box, x1, y1, x2, y2, on) {
  const m = (y2 + y1) / 2;
  el(box, "path", {
    d: "M" + x1 + " " + y1 + " C " + x1 + " " + m + " " + x2 + " " + m + " " + x2 + " " + y2,
    stroke: on ? sea : line,
    "stroke-width": on ? 3 : 1.6,
    fill: "none",
    "stroke-linecap": "round",
  });
}
function drawPages(host, model, f, set) {
  const box = svg(host, 272, "根、索引和数据页。用叶页上的键发起查询");
  const { right, pages, nodes, separators } = model;
  const leaves = pages.flat(),
    n = leaves.length;
  const pageWidth = Math.min(100, width / n - 13);
  const keyColor = (on) => (on ? "#fff" : ink);
  const inner = nodes.map((node, i) => {
    const start = pages.slice(0, i).flat().length;
    const x = centered(start + (pages[i].length - 1) / 2, n);
    return { node, x, start };
  });
  inner.forEach(({ x, start }, i) => {
    edge(box, 350, 45, x, 103, f.branch === i);
    pages[i].forEach((_, j) => edge(box, x, 139, centered(start + j, n), 202, f.position === start + j));
  });
  function separator(x, y, keys, slot, on, w) {
    const g = el(box, "g");
    pill(g, x - w / 2, y - 18, w, 36, on ? sea : "#f1f6f4", on ? sea : line);
    const inset = 16;
    const gap = (w - inset * 2) / keys.length;
    keys.forEach((key, k) =>
      text(g, x - w / 2 + inset + gap * (k + 0.5), y, neat(key), keyColor(on), 16, 640, "middle", gap - 5),
    );
    for (let j = 0; j <= keys.length; j++)
      el(g, "circle", {
        cx: x - w / 2 + inset + gap * j,
        cy: y,
        r: slot === j ? 4 : 2.3,
        fill: on ? (slot === j ? "#ffd490" : "#91c4ba") : "#a6bdbc",
      });
  }
  separator(350, 27, separators, f.branch, true, 164);
  text(box, 11, 28, "查找  " + neat(f.query), sea, 20, 640, "start", 169);
  text(box, 689, 28, right ? "相等时向右" : "相等时向左", muted, 14, 520, "end");
  inner.forEach(({ x, node }, i) =>
    separator(
      x,
      121,
      node,
      f.branch === i ? f.inner : -1,
      f.branch === i,
      Math.min(154, (width / n) * 2 - 16),
    ),
  );
  leaves.forEach((keys, i) => {
    const x = centered(i, n),
      on = f.position === i;
    if (i) {
      const tail = centered(i - 1, n) + pageWidth / 2,
        end = x - pageWidth / 2 - 2;
      stroke(box, tail, 222, end, 222, "#89aca5");
      el(box, "path", {
        d: "M" + (end - 4) + " 218 l5 4 -5 4",
        fill: "none",
        stroke: "#89aca5",
        "stroke-width": 1.6,
      });
    }
    const g = el(box, "g");
    pill(g, x - pageWidth / 2, 202, pageWidth, 40, on ? light : "white", on ? sea : line);
    const w = pageWidth / keys.length;
    keys.forEach((key, j) => {
      const left = x - pageWidth / 2 + j * w,
        hit = key === f.query;
      const slot = el(g, "g");
      pill(slot, left + 2, 204, w - 4, 36, hit ? sea : "transparent");
      if (j) stroke(g, left, 212, left, 232, line);
      text(slot, left + w / 2, 222, neat(key), hit ? "white" : ink, 15, 640, "middle", w - 6);
      action(slot, key, set, "查找 " + key);
    });
    text(
      g,
      x,
      257,
      on ? (f.found ? "命中" : "无此键") : "页 " + (i + 1),
      on ? (f.found ? sea : gold) : muted,
      14,
      on ? 660 : 450,
    );
  });
}
function drawMerge(host, model, f, set) {
  const positions = [],
    list = model.codes;
  const maxDepth = Math.max(...list.map((n) => n.depth)),
    dy = Math.min(66, 280 / maxDepth);
  const h = Math.max(245, dy * maxDepth + 92);
  const box = svg(host, h, "二叉合并树。点击内部节点定位到该次合并");
  const n = list.length,
    w = Math.min(92, width / n - 7);
  // Draw the current forest only. Unmerged trees have the same baseline
  // at their roots; no leaf is parked at a future, unexplained depth.
  const forest = model.nodes.filter((node) => f.forest.includes(node.id));
  const height = (node) => (node.children ? 1 + Math.max(...node.children.map(height)) : 0);
  const used = Math.max(...forest.map(height));
  const top = 26 + Math.max(0, (h - 92 - used * dy) / 2);
  const pos = (node, depth) => {
    let x;
    const y = top + dy * depth;
    if (node.children) {
      const [a, b] = node.children.map((child) => pos(child, depth + 1));
      x = (a.x + b.x) / 2;
    } else
      x = centered(
        list.findIndex((n) => n.name === node.label),
        n,
      );
    const point = { x, y };
    positions[node.id] = point;
    return point;
  };
  forest.forEach((node) => pos(node, 0));
  if (f.pending.length) {
    const [a, b] = f.pending.map((i) => positions[i]);
    const y = Math.max(12, top - 48),
      x = (a.x + b.x) / 2;
    if (top > 60) {
      const draft = el(box, "g");
      for (const point of [a, b])
        stroke(draft, x, y, point.x, point.y - 15, "#cca075", 1.8).setAttribute("stroke-dasharray", "4 5");
      pill(draft, x - 18, y - 14, 36, 28, "#fff8ef", "#d49852", 10);
      text(draft, x, y, "+", gold, 18, 610);
      action(draft, f.cursor + 1, set, "合并选中的两个权重");
    }
    if (!used) {
      text(box, width / 2, h - 46, "由小到大选择两项", muted, 14, 450);
      text(
        box,
        width / 2,
        h - 19,
        f.forest.map((i) => neat(model.nodes[i].w)).join("   ≤   "),
        gold,
        16,
        600,
        "middle",
        650,
      );
    }
  }
  const built = model.nodes.slice(0, n + f.cursor);
  for (const node of built)
    if (node.children) {
      const a = positions[node.id];
      node.children.forEach((child, i) => {
        const b = positions[child.id];
        stroke(box, a.x, a.y, b.x, b.y, f.forest.includes(node.id) ? sea : "#94bcb4", 2.1);
        if (dy >= 48) {
          const mx = (a.x + b.x) / 2,
            my = (a.y + b.y) / 2;
          el(box, "circle", { cx: mx, cy: my, r: 10, fill: "#fbfdfc" });
          text(box, mx, my, i, muted, 13);
        }
      });
    }
  for (const n0 of built) {
    const { x, y } = positions[n0.id];
    const island = el(box, "g");
    const next = f.pending.includes(n0.id),
      parent = n0.children != null,
      born = f.cursor > 0 && n0.id === built.length - 1;
    const length = parent ? Math.min(w, Math.max(38, neat(n0.w).length * 10 + 16)) : w;
    pill(
      island,
      x - length / 2,
      y - 14,
      length,
      28,
      next ? "#ffefd9" : born ? sea : parent ? light : "#fff",
      next ? "#d49852" : born ? sea : line,
      10,
    );
    text(island, x, y, neat(n0.w), next ? gold : born ? "white" : ink, 16, 660, "middle", length - 6);
    if (parent) action(island, n0.id - n + 1, set, "查看合并 " + (n0.id - n + 1));
    else {
      const row = list.find((item) => item.name === n0.label);
      text(island, x, y + 28, row.name, next ? gold : muted, 14, 540, "middle", w - 1);
      if (!f.pending.length) text(island, x, y + 48, row.code, sea, 14, 670, "middle", w - 1);
    }
  }
}
function drawPortion(host, model, f, set) {
  const box = svg(host, 259, "相同单位下的数量和比例。可在第二组的条带上选择数量");
  const counts = [model.groups[0].count, f.count],
    limit = Math.max(...model.groups.map((g) => g.total));
  const x = 140,
    w = 430;
  function row(top, name, fraction) {
    const cap = fraction ? "100%" : String(limit) + " " + model.unit;
    text(box, 10, top, name, ink, 17, 650, "start");
    text(box, x, top, "0", muted, 13);
    text(box, x + w, top, cap, muted, 13);
    stroke(box, x + 13, top, x + w - 43, top);
    model.groups.forEach((g, i) => {
      const count = counts[i],
        scale = fraction ? g.total : limit;
      const y = top + i * 38 + 36;
      text(box, 10, y, g.label, muted, 15, 540, "start", 118);
      const band = el(box, "g");
      pill(band, x, y - 11, w, 22, "#e5eeeb", "none", 4);
      const ratio = count / scale;
      if (ratio > 0)
        pill(band, x, y - 11, w * ratio, 22, i ? sea : blue, "none", Math.min((w * ratio) / 2, 4));
      text(
        box,
        685,
        y,
        fraction ? neat(ratio * 100) + "%" : count + " / " + g.total,
        i ? sea : blue,
        17,
        640,
        "end",
        102,
      );
      if (i) {
        band.classList.add("ds-hit");
        band.addEventListener("click", (e) => {
          const m = box.getScreenCTM();
          if (!m) return;
          const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
          set(Math.round(((local.x - x) * scale) / w));
        });
      }
    });
  }
  row(19, "符合数量", false);
  row(153, "组内占比", true);
  stroke(box, 10, 122, 688, 122);
}
function drawDial(host, model, f, set) {
  const { divisions: n, advance, start, angle } = model;
  const box = svg(host, 278, "指针记录整步完成后的方向。点击亮起的刻度切换步数");
  const tau = 2 * Math.PI;
  const xy = (n0, r) => [158 + r * Math.sin((n0 * tau) / n), 139 - r * Math.cos((n0 * tau) / n)];
  const ring = (r, fill, stroke) => el(box, "circle", { cx: 158, cy: 139, r, fill, stroke });
  ring(109, "#f4f9f7", line);
  ring(79, "#fff", "#e4edeb");
  const frames = new Map();
  for (let i = 0; i <= Math.min(model.period - 1, model.controls[0].max); i++)
    frames.set(model.frame({ cursor: i }).read.position, i);
  for (let i = 0; i < n; i++) {
    const on = f.read.position === i,
      reachable = frames.has(i),
      mark = on || n <= 20 || i % Math.ceil(n / 12) === 0;
    const g = el(box, "g");
    const [mx, my] = xy(i, 124);
    stroke(
      g,
      ...xy(i, mark ? 89 : 96),
      ...xy(i, 106),
      on ? sea : reachable ? "#76a59b" : "#c6d7d3",
      on ? 5 : 2,
    );
    if (
      mark &&
      (on || n < 28 || Math.min(Math.abs(f.read.position - i), n - Math.abs(f.read.position - i)) >= 2)
    )
      text(g, mx, my, i, on ? sea : muted, on ? 17 : 14, on ? 700 : 490);
    if (reachable) {
      const [x, y] = xy(i, 106);
      el(g, "circle", { cx: x, cy: y, r: Math.min(15, 315 / n), fill: "transparent" });
      action(g, frames.get(i), set, "第一次到达刻度 " + i + "，第 " + frames.get(i) + " 步");
    }
  }
  const [x0, y0] = xy(start, 90);
  stroke(box, 158, 139, x0, y0, gold, 2).setAttribute("stroke-dasharray", "3 6");
  const [x1, y1] = xy(f.read.position, 88);
  if (f.read.phase > 0) {
    const [sx, sy] = xy(start, 65),
      [ex, ey] = xy(f.read.position, 65);
    el(box, "path", {
      d:
        "M158 139L" + sx + " " + sy + " A65 65 0 " + Number(f.read.phase > 180) + " 1 " + ex + " " + ey + "Z",
      fill: "#d0eee6",
      opacity: ".94",
    });
  }
  stroke(box, 158, 139, x1, y1, sea, 4);
  el(box, "circle", { cx: x1, cy: y1, r: 6, fill: sea });
  ring(8, sea, "white");
  text(box, 338, 40, "每" + model.unit + "的角位移", muted, 14, 500, "start", 310);
  text(box, 338, 77, neat(advance) + " × (360° / " + n + ")", ink, 24, 590, "start", 320);
  stroke(box, 338, 111, 678, 111);
  text(box, 338, 142, "累计转角", muted, 14, 500, "start");
  text(box, 338, 179, neat(f.read.total) + "°", sea, 33, 650, "start", 315);
  const full = Math.floor(f.shift / n);
  text(box, 338, 231, neat(full) + " × 360° + " + neat(f.read.phase) + "°", ink, 19, 550, "start", 330);
}
export const views = {
  mixture: drawMixture,
  deque: drawMemory,
  forest: drawMemory,
  heap: drawMemory,
  switches: drawSwitches,
  draws: drawDraws,
  parts: drawParts,
  marks: drawMarks,
  index: indexView(drawPages),
  merge: drawMerge,
  portion: drawPortion,
  dial: drawDial,
};

// A common baseline stays fixed. Only the highlighted interval and its
// magnified subdivision change; neither area nor piece length is padded.
function drawParts(host, m, f, go) {
  const { cursor } = f,
    selected = m.segments[cursor - 1],
    unit = m.unit;
  const x = (u) => 44 + 612 * u;
  const colors = ["#2e7684", "#bd6732", "#327655", "#6a6895", "#a04964", "#1e776b", "#977134", "#525c91"];
  const view = svg(host, 322, "占原量的比例和本次分取的范围，可沿长条拖动");
  const hue = (i) => (m.mix ? colors[i] : i + 1 === cursor ? "#bd6732" : i % 2 ? "#82bdb2" : "#519991");
  const cut = selected?.right ?? 0;
  text(view, 44, 24, "整条  " + m.original + " " + unit, ink, 17, 650, "start", 290);
  text(
    view,
    656,
    24,
    m.ticks ? m.ticks + " 小格  ×  " + m.grid + " " + unit : "按实际比例",
    muted,
    15,
    520,
    "end",
    290,
  );
  pill(view, 44, 70, 612, 52, "#e4eeeb", "none", 4);
  for (const [i, r] of m.segments.entries()) {
    const x0 = x(r.left),
      w = (r.right - r.left) * 612;
    const band = el(view, "g");
    if (i < cursor || m.mix) {
      const bar = pill(band, x0, 70, w, 52, hue(i), "none", 0);
      if (m.mix && cursor !== i + 1 && cursor) bar.setAttribute("opacity", 0.67);
    } else {
      pill(band, x0, 70, w, 52, "transparent", "none", 0);
    }
    if (i > 0) stroke(band, x0, 70, x0, 122, "#fff", 1.6);
    if (w > 42)
      text(
        band,
        x0 + w / 2,
        96,
        m.mix ? r.name : String(i + 1),
        i < cursor || m.mix ? "#fff" : muted,
        16,
        650,
        "middle",
        w - 12,
      );
    action(band, i + 1, go, "选择" + r.name + "，" + r.amount + unit);
  }
  for (let j = 0; j <= m.ticks && m.ticks; j++) {
    const pos = x(j / m.ticks);
    const end = j === 0 || j === m.ticks;
    stroke(view, pos, 67, pos, end ? 48 : 57, muted, end ? 1.7 : 1);
  }
  const cx = x(cut);
  stroke(view, cx, 60, cx, 133, ink, 2);
  el(view, "path", { d: "M" + (cx - 7) + " 49 h14 l-7 11Z", fill: ink });
  if (m.mix) {
    const col = Math.ceil(m.segments.length / 2);
    m.segments.forEach((r, i) => {
      const left = i < col ? 40 : 365,
        top = 144 + 40 * (i % col);
      const row = el(view, "g");
      pill(row, left, top, 298, 36, i + 1 === cursor ? "#e6f1ee" : "transparent", "none", 6);
      pill(row, left + 10, top + 12, 12, 12, hue(i), "none", 3);
      text(row, left + 30, top + 18, r.name, ink, 16, 630, "start", 105);
      text(row, left + 194, top + 18, r.amount, muted, 15, 550, "end", 55);
      text(row, left + 286, top + 18, neat((100 * r.raw) / m.total) + "%", ink, 16, 650, "end", 86);
      action(row, i + 1, go, "查看" + r.name + "的占比");
    });
    return;
  }
  const prev = selected?.left ?? 0;
  const a = x(prev),
    b = x(cut);
  text(view, 44, 149, "已分 " + (selected?.used ?? 0) + unit, sea, 16, 620, "start", 275);
  text(view, 656, 149, "剩余 " + (selected?.after ?? m.original) + unit, ink, 16, 620, "end", 275);
  stroke(view, 44, 179, 656, 179, line, 1);
  text(
    view,
    44,
    207,
    selected ? selected.name + " · " + selected.rule : "从原量开始",
    ink,
    17,
    670,
    "start",
    294,
  );
  text(
    view,
    656,
    207,
    selected ? "本次占原量 " + selected.share : "原量 " + m.original + unit,
    gold,
    16,
    630,
    "end",
    285,
  );
  // The second strip isolates just the material available before this cut.
  const width = (612 * (cut - prev)) / (1 - prev);
  const share = selected?.rule.startsWith("余量") ? selected.rule.slice(4) : null;
  const denom = share && Number(share.split("/")[1]);
  pill(view, 44, 230, 612, 32, "#d7eae5", "none", 2);
  if (width > 0) pill(view, 44, 230, width, 32, "#bd6732", "none", 2);
  if (denom > 1 && denom <= 48)
    for (let i = 1; i < denom; i++) {
      const gx = x(i / denom);
      stroke(view, gx, 230, gx, 262, "#fff", 1.5);
    }
  stroke(view, 44, 274, 656, 274, line, 1.5);
  for (const edge of [44, 656]) stroke(view, edge, 269, edge, 278, line);
  text(
    view,
    350,
    296,
    "分取前 " +
      (selected?.before ?? m.original) +
      unit +
      (selected ? "   −   本次 " + selected.amount + unit + "   =   余下 " + selected.after + unit : ""),
    muted,
    16,
    580,
    "middle",
    594,
  );
}
function drawMarks(host, m, f, go) {
  const view = svg(host, 316, "同一数轴上的数，点击标签或沿轴拖动查看相邻差");
  const points = m.ordered,
    selected = points[f.cursor],
    before = points[f.cursor - 1];
  const x = (u) => 44 + 612 * u;
  const w = 612 / points.length;
  const places = points.map((p, i) => ({ x: x(p.u), label: 44 + w * (i + 0.5), text: p.labels.join(" = ") }));
  // Fixed label lanes with monotone leaders. A second scale is explicitly
  // marked as a zoom, never substituting a schematic for true distance.
  stroke(view, 25, 116, 677, 116, ink, 1.7);
  el(view, "path", { d: "M667 110l12 6 -12 6Z", fill: ink });
  if (before) stroke(view, x(before.u), 116, x(selected.u), 116, gold, 4);
  for (const [i, p] of places.entries()) {
    const on = i === f.cursor,
      c = on ? sea : muted;
    const g = el(view, "g");
    el(g, "path", {
      d: "M" + p.label + " 58 L" + p.x + " 109",
      stroke: on ? sea : "#a5c2bc",
      "stroke-width": on ? 1.7 : 1.1,
      fill: "none",
    });
    pill(g, p.label - w / 2 + 3, 16, w - 6, 40, on ? sea : "transparent", on ? "none" : "#dce8e4", 8);
    text(g, p.label, 36, p.text, on ? "#fff" : ink, 18, 640, "middle", w - 17);
    stroke(g, p.x, 110, p.x, 123, c, 1.5);
    el(g, "circle", { cx: p.x, cy: 116, r: on ? 5 : 2.4, fill: c });
    action(g, i, go, "定位 " + p.text);
  }
  const lo = before || selected,
    hi = before ? selected : points[1];
  const d = hi.u - lo.u;
  el(view, "path", {
    d: "M" + x(lo.u) + " 128 L" + x(hi.u) + " 128 L620 218 L80 218Z",
    fill: "#137463",
    opacity: 0.075,
  });
  for (const [u, x1] of [
    [lo.u, 80],
    [hi.u, 620],
  ])
    el(view, "line", { x1, y1: 218, x2: x(u), y2: 128, stroke: "#92b2ad", "stroke-dasharray": "4 5" });
  text(view, 350, 170, "相邻区间 · 单独展开", muted, 15, 600);
  stroke(view, 80, 221, 620, 221, sea, 2);
  for (let i = 0; i <= 10; i++) stroke(view, 80 + 54 * i, 221, 80 + 54 * i, i % 5 ? 228 : 236, sea);
  for (const [v, X] of [
    [lo, 80],
    [hi, 620],
  ]) {
    el(view, "circle", { cx: X, cy: 221, r: 5, fill: sea });
    text(view, X, 258, v.labels[0], ink, 16, 640, "middle", 140);
  }
  text(view, 350, 259, "相差 " + hi.gap + m.unit, gold, 18, 690, "middle", 335);
  text(view, 350, 295, "在上轴占全长 " + neat(100 * d) + "%", muted, 15, 540);
}
