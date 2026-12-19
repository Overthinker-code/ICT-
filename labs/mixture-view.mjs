import { el, text, stroke, pill, svg, action, ink, sea, muted, blue, gold, line } from "./figure.mjs";
import { mixtureNumber as fmt } from "./mixture-model.mjs";

const pct = n => fmt(n) + "%";
const shade = p => "rgb(" + [212 - 1.67 * p, 239 - .88 * p, 235 - .89 * p].map(Math.round).join(",") + ")";
const phase = i => i ? "第 " + i + " 次" : "初始";

// The liquid has a single uniform shade. Its height shows total quantity.
// A separate horizontal scale encodes fractions, so a band is never read
// as an unmixed layer at the bottom of a vessel.
function vessel(box, m, f, small) {
  const width = small ? 94 : 137, x = small ? 15 : 35, h = small ? 101 : 121;
  const cx = x + width / 2, y = 28, base = y + h;
  const p = f.read.percent, level = h * (f.read.volume / m.maxVolume);
  const tank = el(box, "g", { "data-vessel": "mixed", "aria-label": "混匀液量 " + fmt(f.read.volume) + m.unit });
  text(tank, cx, 8, (m.mass ? "质量" : "") + (m.capacity ? "上限 " : "量程 ") + fmt(m.maxVolume) + " " + m.unit,
    muted, small ? 11.5 : 13, 500, "middle", width + 20);
  const inner = "M" + x + " " + y + " v" + (h - 10) + " q0 10 10 10 h" + (width - 20) +
    " q10 0 10 -10 V" + y;
  const clip = el(el(tank, "defs"), "clipPath", { id: "liquid-vessel" });
  el(clip, "path", { d: inner + " Z" });
  const liquid = el(tank, "g", { "clip-path": "url(#liquid-vessel)" });
  pill(liquid, x, y, width, h, "#fff", "none", 0);
  const fluid = pill(liquid, x, base - level, width, level, shade(p), "none", 0);
  fluid.dataset.fill = "liquid";
  stroke(liquid, x, base - level, x + width, base - level, sea, 2);
  for (let i = 1; i < 10; i++) {
    const pos = base - (i * h) / 10;
    stroke(liquid, x + 1, pos, x + (i === 5 ? 14 : 7), pos, "#68908d", 1.2);
  }
  el(tank, "path", { d: inner, fill: "none", stroke: "#557b7e", "stroke-width": 2.2 });
  if (m.mass) {
    stroke(tank, x, y, x + width, y, "#557b7e", 2.2);
    stroke(tank, x + 5, base + 3, x + width - 5, base + 3, "#557b7e", 2);
  } else {
    stroke(tank, x - 5, y, x + 5, y, "#557b7e", 2.2);
    stroke(tank, x + width - 5, y, x + width + 5, y, "#557b7e", 2.2);
  }
  pill(tank, x + 10, y + h * .23, width - 20, h * .55, "#ffffffd9", "none", 7);
  const top = text(tank, cx, y + h * .42, pct(p), ink, small ? 19 : 25, 680, "middle", width - 27);
  top.dataset.percent = "current";
  text(tank, cx, y + h * .66, m.basis, ink, small ? 11 : 13, 510);
  text(tank, cx, base + 17, "共 " + fmt(f.read.volume) + " " + m.unit, ink, small ? 13 : 16, 600, "middle", width + 20);
}

function ledger(box, m, f, small, w) {
  const x = small ? 130 : 223, end = w - 8, width = end - x, font = small ? 13 : 16;
  const q = n => fmt(n) + " " + m.unit, r = f.read;
  const operation = (y, label, result, color, mark) => {
    const gap = mark ? 21 : 0;
    if (mark) {
      el(box, "circle", { cx: x + 7, cy: y, r: 7.5, fill: mark === "−" ? "#ffebdc" : "#dceaf8" });
      text(box, x + 7, y, mark, color, 13, 680);
    }
    text(box, x + gap, y, label, color, font, 510, "start", width * .70 - gap);
    text(box, end, y, result, color, font, 620, "end", width * .29);
  };
  text(box, x, 11, f.cursor ? "本次溶质变化" : "混合前的溶质", ink, font + 1, 650, "start");
  text(box, end, 11, m.mass ? "按质量计" : "体积可加", muted, font - 1, 500, "end", width / 2);
  stroke(box, x, 28, end, 28);
  const lineY = small ? 29 : 34;
  if (f.cursor) {
    const e = f.event;
    operation(48, "原液 " + q(f.before.volume) + " × " + pct(f.before.percent), q(f.before.solute), muted);
    operation(48 + lineY, e.out ? "取 " + q(e.out) + " × " + pct(f.before.percent) : "未取出", q(r.removed), gold, "−");
    operation(48 + 2 * lineY, e.add ? "加 " + q(e.add) + " × " + pct(e.incoming) : "未补入", q(r.added), blue, "+");
  } else {
    operation(48, "初始液量", q(r.volume), muted);
    operation(48 + lineY, "初始" + m.basis, pct(r.percent), muted);
    operation(48 + 2 * lineY, q(r.volume) + " × " + pct(r.percent), q(r.solute), sea);
  }
  const barY = 48 + 2 * lineY + 16;
  pill(box, x - 4, barY, width + 10, 32, "#e0f2eb", "none", 7);
  text(box, x + 5, barY + 16, "浓度", sea, font, 650, "start");
  text(box, end - 4, barY + 16, q(r.solute) + " ÷ " + q(r.volume) + " = " + pct(r.percent),
    sea, font + 1, 630, "end", width - 50);
}

function compare(box, m, f, small, w, y) {
  // The opening frame offers a labelled end-of-run comparison. From
  // the first operation onward the bars refer to the selected prefix.
  const row = f.cursor ? f : m.frames.at(-1), r = row.read;
  const head = row.cursor === 1 ? "初始与首次" :
    (row === f ? "截至本次" : "最终对照") + (row.single ? " · 分次与一次" : " · 与初始比较");
  const s = row.single, first = m.frames[0].read;
  const basic = !s;
  const delta = basic ? r.percent - first.percent : s.points;
  const note = row.cursor > 1 && !s ? "累计取量超出初始量，不能一次取完" :
    Math.abs(delta) < 1e-10 ? "两者在显示精度内相同" :
    (basic ? "首次" : "分次") + (delta > 0 ? "高 " : "低 ") + fmt(Math.abs(delta)) + " 个百分点";
  const group = el(box, "g", { "data-comparison": row.cursor });
  const left = 8, right = w - 8, font = small ? 12 : 14;
  text(group, left, y, head, muted, font, 550, "start", w * .39);
  text(group, right, y, note, ink, font, 550, "end", w * .55);
  const band = (cy, caption, n, color) => {
    const begin = small ? 77 : 110, len = right - begin - (small ? 80 : 105);
    text(group, left, cy, caption, color, font, 570, "start", begin - left - 4);
    pill(group, begin, cy - 5, len, 10, "#e2ecea", "none", 3);
    const part = pill(group, begin, cy - 5, len * n / 100, 10, color, "none", 0);
    part.dataset.bar = n;
    text(group, right, cy, pct(n), color, font + 1, 645, "end", right - begin - len - 5);
  };
  band(y + 23, row.cursor === 1 ? "首次" : "分 " + row.cursor + " 次", r.percent, sea);
  band(y + 44, basic ? "初始" : "一次抽补", basic ? first.percent : s.percent, blue);
}

function timeline(box, m, f, small, w, y, go) {
  const last = m.count, at = f.cursor, left = 8, span = w - 16;
  if (last <= (small ? 4 : 7)) {
    const step = span / (last + 1);
    for (const frame of m.frames) {
      const n = frame.cursor, selected = n === at, x = left + n * step + 2;
      const g = el(box, "g", { "aria-pressed": String(selected) });
      action(g, n, go, "查看" + phase(n) + "的" + m.basis + " " + pct(frame.read.percent));
      pill(g, x, y, step - 4, 50, selected ? "#d9f0e9" : "white", selected ? sea : line, 7);
      text(g, x + step / 2 - 2, y + 13, phase(n), selected ? sea : muted, small ? 11 : 13, 530, "middle", step - 14);
      text(g, x + step / 2 - 2, y + 34, pct(frame.read.percent), selected ? sea : ink,
        small ? 14 : 16, 630, "middle", step - 14);
    }
    return;
  }
  const x = i => left + (span * i) / last;
  const plot = el(box, "g", { tabindex: "0", role: "slider", "data-target": "history", "aria-label": "混匀轮次",
    "aria-valuemin": 0, "aria-valuemax": last, "aria-valuenow": at, "aria-valuetext": phase(at) + " " + pct(f.read.percent) });
  const backdrop = pill(plot, left, y, span, 36, "#e9f2f0", "none", 4);
  backdrop.dataset.track = "cursor";
  plot.style.cursor = "ew-resize";
  plot.addEventListener("focus", () => backdrop.setAttribute("stroke", sea));
  plot.addEventListener("blur", () => backdrop.setAttribute("stroke", "none"));
  const pts = m.frames.map((row, i) => x(i) + "," + (y + 34 - row.read.percent * .32)).join(" ");
  el(plot, "polyline", { points: pts, fill: "none", stroke: sea, "stroke-width": 2, "stroke-linejoin": "round" });
  stroke(plot, x(at), y, x(at), y + 36, ink, 1.4);
  el(plot, "circle", { cx: x(at), cy: y + 34 - f.read.percent * .32, r: 4.6, fill: sea, stroke: "white", "stroke-width": 1.5 });
  text(plot, left, y + 49, "初始", muted, 12, 500, "start");
  text(plot, w / 2, y + 49, "拖动查看各次浓度 · 0–100%", muted, 12, 500);
  text(plot, w - 8, y + 49, phase(last), muted, 12, 500, "end");
  plot.addEventListener("keydown", e => {
    const jump = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last };
    if (!Object.hasOwn(jump, e.key)) return;
    e.preventDefault();
    go(jump[e.key]);
  });
}

export function drawMixture(host, m, f, go) {
  const small = host.clientWidth < 540, w = small ? 380 : 700, h = small ? 302 : 323;
  const box = svg(host, h, "均匀抽补 · " + phase(f.cursor) + " · " + f.detail);
  box.setAttribute("viewBox", "0 0 " + w + " " + h);
  vessel(box, m, f, small);
  ledger(box, m, f, small, w);
  compare(box, m, f, small, w, small ? 178 : 198);
  timeline(box, m, f, small, w, small ? 242 : 262, go);
}
