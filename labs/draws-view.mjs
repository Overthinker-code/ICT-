import { action, el, text, pill, stroke, svg, ink, sea, light, muted, blue, line } from "./figure.mjs";
const pigments = {
  红: "#bb4c45",
  蓝: "#2969a4",
  绿: "#158066",
  黄: "#d99726",
  黑: "#2c3e48",
  白: "#fff",
  黄球: "#d99726",
  red: "#bb4c45",
  blue: "#2969a4",
  black: "#2c3e48",
  white: "#fff",
};
function fleck(v, x, y, names, i, r = 8, selected = false) {
  const s = names[i].toLowerCase();
  const tone = Object.hasOwn(pigments, s) ? pigments[s] : (pigments[s.slice(0, 1)] ?? [sea, blue][i]);
  el(v, "circle", {
    cx: x,
    cy: y,
    r,
    fill: tone,
    stroke: selected ? "#eaf9f4" : tone === "#fff" ? "#50626c" : tone,
    "stroke-width": 1.6,
  });
}
function select(box, x, y, w, caption, choice, active, go, group) {
  const g = el(box, "g");
  pill(g, x, y, w, 37, active ? sea : "white", active ? sea : line, 9);
  text(g, x + w / 2, y + 18, caption, active ? "white" : ink, 15.5, active ? 680 : 570, "middle", w - 10);
  action(g, choice, go, group + " · " + caption);
  // Multiple paths can select the same event. The focus key is distinct.
  g.dataset.target = group + ":" + caption;
  g.setAttribute("aria-pressed", String(active));
}
function branch(box, x0, y0, x, y, on, rate) {
  const u = (x + x0) / 2;
  const color = on ? sea : "#91aba8";
  el(box, "path", {
    d: "M" + x0 + "," + y0 + "C" + u + "," + y0 + " " + u + "," + y + " " + x + "," + y,
    fill: "none",
    stroke: color,
    "stroke-width": on ? 2.6 : 1.4,
    ...(rate === "0" || rate === "—" ? { "stroke-dasharray": "3 4" } : {}),
  });
  const cy = y0 + (y - y0) * 0.69;
  pill(box, u - 27, cy - 12, 54, 24, "#f7fbfa", "none", 3);
  text(box, u, cy, rate, on ? sea : muted, 15.5, 650, "middle", 53);
}
export function drawDraws(host, m, f, go) {
  const box = svg(host, 393, "两次抽取的条件概率与四条路径。" + f.detail);
  const { active, paths, index, put, goal } = f;
  const { names, packets, labels } = m;
  const w = 406 / packets.length;
  packets.forEach((p, i) => {
    const prior = Number((p.prior * 100).toPrecision(4));
    const name =
      packets.length > 1
        ? p.label + " " + prior + "%"
        : p.label + " · " + names[0] + " " + p.counts[0] + "，" + names[1] + " " + p.counts[1];
    select(box, 12 + w * i, 6, w - 6, name, m.select(i, put, goal), i === index, go, "选择来源");
  });
  for (let i = 0; i < 2; i++)
    select(
      box,
      465 + 116 * i,
      6,
      107,
      i ? "放回" : "不放回",
      m.select(index, !!i, goal),
      put === !!i,
      go,
      "切换抽法",
    );
  for (const [label, x] of [
    ["取前", 76],
    ["第一次", 263],
    ["第二次", 458],
    ["路径概率", 614],
  ])
    text(box, x, 80, label, muted, 15, 590);
  const centers = [150, 248];
  for (let i = 0; i < 2; i++) {
    branch(
      box,
      137,
      199,
      217,
      centers[i],
      paths.slice(i * 2, i * 2 + 2).some((p) => p.on),
      paths[i * 2].firstRate,
    );
    pill(box, 217, centers[i] - 20, 92, 40, "white", line, 9);
    fleck(box, 236, centers[i], names, i);
    text(box, 270, centers[i], names[i], ink, 16, 640, "middle", 49);
  }
  for (let i = 0; i < 4; i++) {
    const p = paths[i],
      y = 126 + 48 * i;
    branch(box, 309, centers[p.first], 412, y, p.on, p.nextRate);
    const g = el(box, "g");
    pill(g, 412, y - 19, 92, 38, p.on ? light : "white", p.on ? "#8abeb1" : line, 9);
    fleck(g, 431, y, names, p.second);
    text(g, 465, y, names[p.second], ink, 16, 620, "middle", 50);
    stroke(g, 510, y, 537, y, p.on ? sea : line, p.on ? 2 : 1);
    pill(g, 544, y - 20, 140, 40, p.on ? sea : "#edf2f1", "none", 8);
    fleck(g, 561, y, names, p.first, 5.5, p.on);
    fleck(g, 578, y, names, p.second, 5.5, p.on);
    text(g, 635, y, p.rate, p.on ? "white" : ink, 16, 670, "middle", 79);
    action(g, m.select(index, put, i), go, "只看 " + labels[i]);
    g.dataset.target = "path:" + i;
    g.setAttribute("aria-pressed", String(goal === i));
  }
  const n = active.counts[0] + active.counts[1];
  pill(box, 14, 147, 123, 104, "white", line, 12);
  if (n <= 15) {
    const cols = Math.min(n, 5);
    for (let j = 0; j < n; j++) {
      const row = Math.floor(j / cols),
        t = Math.min(cols, n - row * cols);
      fleck(
        box,
        75 + ((j % cols) - (t - 1) / 2) * 21,
        199 + (row - (Math.ceil(n / cols) - 1) / 2) * 24,
        names,
        Number(j >= active.counts[0]),
      );
    }
  } else
    for (let k = 0; k < 2; k++) {
      fleck(box, 40, 178 + k * 40, names, k);
      text(box, 87, 178 + k * 40, "× " + active.counts[k], ink, 16, 620);
    }
  text(box, 75, 275, "共 " + n + " 个", muted, 15, 550);
  stroke(box, 16, 310, 684, 310);
  labels
    .slice(4)
    .forEach((label, i) =>
      select(box, 14 + i * 96, 336, 90, label, m.select(index, put, i + 4), i + 4 === goal, go, "选择事件"),
    );
  text(box, 432, 343, f.label + " · 本组", muted, 15, 580, "start", 135);
  text(
    box,
    422,
    372,
    f.paths
      .filter((p) => p.on)
      .map((p) => p.rate)
      .join(" + "),
    ink,
    15,
    560,
    "start",
    139,
  );
  text(box, 682, 368, "= " + f.rate, sea, 19, 680, "end", 102);
}
