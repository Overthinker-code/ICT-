import { neat } from "./discrete-model.mjs";
const width = 700;
const ink = "#123b43",
  sea = "#00786d",
  light = "#def3ea",
  muted = "#536e73",
  blue = "#386b9a",
  gold = "#9a5015",
  line = "#c7d9d7";
function el(parent, name, attrs = {}, content) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, String(v));
  if (content != null) item.textContent = content;
  parent.append(item);
  return item;
}
function text(parent, x, y, value, fill = ink, size = 16, weight = 550, anchor = "middle", len = Infinity) {
  const props = {
    x,
    y,
    fill,
    "font-size": size,
    "font-weight": weight,
    "text-anchor": anchor,
    "dominant-baseline": "central",
  };
  const units = Array.from(String(value)).reduce(
    (n, c) => n + (c.codePointAt(0) < 128 || c === "−" ? 0.61 : 1),
    0,
  );
  if (units * size > len) {
    props.textLength = len;
    props.lengthAdjust = "spacingAndGlyphs";
  }
  return el(parent, "text", props, value);
}
function stroke(parent, x1, y1, x2, y2, color = line, w = 1.5) {
  return el(parent, "line", { x1, y1, x2, y2, stroke: color, "stroke-linecap": "round", "stroke-width": w });
}
function pill(parent, x, y, w, h, fill, stroke = "none", rx = 7) {
  return el(parent, "rect", { x, y, width: w, height: h, rx, fill, stroke });
}
function svg(host, height, label) {
  const box = el(host, "svg", {
    viewBox: "0 0 " + width + " " + height,
    "aria-label": label,
    role: "group",
    class: "ds-figure",
  });
  el(box, "title", {}, label);
  return box;
}
function action(g, value, fn, label) {
  g.setAttribute("aria-label", label);
  g.setAttribute("tabindex", 0);
  g.setAttribute("role", "button");
  g.dataset.target = value;
  g.addEventListener("click", () => fn(value));
  g.addEventListener("keydown", (ev) => {
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      fn(value);
    }
  });
}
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
export const views = { index: drawPages, merge: drawMerge, portion: drawPortion, dial: drawDial };
