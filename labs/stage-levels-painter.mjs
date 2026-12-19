import { sliceGraph, graphPosition, levelText } from "./stage-levels.mjs";

const ink = "#12443f",
  teal = "#08776d",
  blue = "#2a63b0",
  amber = "#ae520e";
const font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));

function tickValues(min, max, span, gap) {
  const rough = ((max - min) * gap) / Math.max(1, span);
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = unit * [1, 2, 2.5, 5, 10].find((n) => n * unit >= rough);
  const ticks = [];
  const start = Math.ceil(min / step);
  for (let i = 0; i <= 40 && (start + i) * step <= max; i++) ticks.push((start + i) * step);
  return ticks;
}

export function paintLevels(ctx, view, shot, { input, dragging }) {
  const p = input.levels,
    { x0, x1, y0, y1 } = p;
  const { width: w, height: h, screen } = view;
  const { height: k, abscissa: x } = shot.vars;
  const s = sliceGraph(p, k, x);
  const pos = (x, y) => screen(graphPosition(p, x, y));
  const { x: l, y: t } = pos(x0, y1),
    { x: r, y: b } = pos(x1, y0);
  const { x: probe, y: cut } = pos(x, k);
  const line = (a, b, c, d, color, size, dash = []) => {
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const dot = (x, y, r, fill, stroke, size = 1.75) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = size;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  };
  const label = (value, x, y, align = "center") => {
    ctx.textAlign = align;
    ctx.fillStyle = "#526e6d";
    ctx.fillText(levelText(value), x, y);
  };
  ctx.save();
  ctx.fillStyle = "#fcfefd";
  ctx.fillRect(0, 0, w, h);
  ctx.font = font;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.textBaseline = "middle";
  const gridX = tickValues(x0, x1, r - l, 40),
    gridY = tickValues(y0, y1, b - t, 26);
  const activeX = clamp(probe, 38, w - 38),
    activeY = clamp(cut, 26, h - 26);
  const base = clamp(b, 12, h - 43);
  const left = clamp(l, 50, w - 44),
    right = clamp(r, 50, w - 53);
  const tag = (x, y, str, color) => {
    const bw = ctx.measureText(str).width + 14;
    x = clamp(x, bw / 2 + 4, w - bw / 2 - 4);
    y = clamp(y, 14, h - 14);
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - 11, bw, 22, 6);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.fillText(str, x, y + 0.6);
  };
  const grid = (a, v, i, c, d) => line(a, v, i, c, d === 0 ? "#9cb5b4" : "#e1ece9", d === 0 ? 1.3 : 1);
  for (const val of gridX) {
    const here = pos(val, y0).x;
    if (here < left - 4 || here > right + 4) continue;
    grid(here, t, here, b, val);
    if (Math.abs(here - activeX) > 25) label(val, here, base + 15);
  }
  for (const val of gridY) {
    const here = pos(x0, val).y;
    if (here < 11 || here > base) continue;
    grid(l, here, r, here, val);
    label(val, left - 10, here, "right");
  }
  line(l, t, l, b, "#b8cfca", 1);
  line(l, b, r, b, "#b8cfca", 1);
  line(probe, t, probe, b, blue, dragging === "ReadX" ? 2.5 : 1.5, [3, 4]);
  line(l, cut, r, cut, amber, dragging === "Slice" ? 2.8 : 1.8);
  for (const [a, v, c, d] of p.edges) {
    const u = pos(a, v),
      z = pos(c, d);
    line(u.x, u.y, z.x, z.y, teal, 3.2);
  }
  for (const [a, c] of s.intervals) {
    line(pos(a, k).x, cut, pos(c, k).x, cut, "#f3a82f", 4.5);
  }
  for (const { x, y, closed } of p.nodes) {
    const v = pos(x, y);
    dot(v.x, v.y, closed ? 4.55 : 5, closed ? ink : "#fff", closed ? "#fff" : teal, closed ? 1.5 : 2.35);
  }
  if (s.probe !== null) {
    const y = pos(x, s.probe).y;
    dot(probe, y, 10, blue + "20", blue, 1.7);
  }
  for (const a of s.hits) {
    const u = pos(a, k).x;
    dot(u, cut, 10, amber + "21");
    dot(u, cut, 5.5, "#e08020", "#fff", 1.8);
  }
  // Place both value tags outside the data region. At a corner, the
  // handles remain individually reachable via the corresponding line.
  if (cut > 0 && cut < h) {
    if (r + 44 <= w) line(r, cut, r + 10, cut, amber, 1.6);
    tag(right + 34, activeY, "k " + levelText(k), amber);
  }
  if (probe > 0 && probe < w) {
    line(probe, b, probe, b + 8, blue, 1.6);
    tag(activeX, base + 22, "x " + levelText(x), blue);
  }
  ctx.restore();
  return [];
}
