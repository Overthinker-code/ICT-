import { decimalDifference, gapThreshold, trendNumber, trendThreshold } from "./stage-trends-model.mjs";

export const trendColors = ["#097b72", "#385db3", "#b23c64", "#ab6110", "#7842a8", "#47718d"];
const ink = "#173c46",
  sub = "#506b73",
  grid = "#dce7e9",
  paper = "#fbfdfd",
  amber = "#985013",
  gapColor = "#705091";
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const font = (size, weight = 550) =>
  weight + " " + size + 'px "Avenir Next","PingFang SC",system-ui,sans-serif';
const short = (v) => String(Number(v.toPrecision(7)));
const exact = (v) => (String(v).length <= 11 ? String(v) : "≈" + short(v));

function pen(ctx) {
  const width = (s, size = 12, weight = 550) => {
    ctx.font = font(size, weight);
    return ctx.measureText(s).width;
  };
  function text(s, x, y, color, size = 12, weight = 550, align = "center") {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(s, x, y);
  }
  function line(x, y, u, v, color, weight = 1, dash = []) {
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function tag(s, x, y, fg, bg, size = 12) {
    const w = width(s, size, 650) + 16;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 11, w, 22, 6);
    ctx.fill();
    text(s, x, y, fg, size, 650);
  }
  function marker(x, y, i, r, fill, stroke, lw) {
    ctx.beginPath();
    if (i === 1 || i === 4) {
      const d = r * 1.13;
      ctx.moveTo(x, y - d);
      ctx.lineTo(x + d, y);
      ctx.lineTo(x, y + d);
      ctx.lineTo(x - d, y);
      ctx.closePath();
    } else if (i === 2 || i === 5) {
      ctx.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.32);
    } else ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }
  return { width, text, line, tag, marker };
}

// Keep ticks well conditioned even for readings concentrated near a
// large offset. All marks use the same translated decimal coordinates.
function translate(values) {
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const base = hi !== lo && Math.abs(lo) / (hi - lo) > 1e5 ? lo : 0;
  const map = base ? (v) => decimalDifference(v, base) : (v) => v;
  return { base, map };
}
function vertical(rows, level, count) {
  const data = rows.flat(),
    low = Math.min(...data),
    high = Math.max(...data);
  const extent = high - low || Math.abs(low) * 0.2 || 1;
  const edge = level == null ? 0 : level > high + extent ? 1 : level < low - extent ? -1 : 0;
  const all = level != null && !edge ? [...data, level] : data;
  const { base, map } = translate(all),
    values = all.map(map);
  let min = Math.min(...values),
    max = Math.max(...values);
  if (min === max) {
    const radius = Math.abs(min) * 0.1 || 1;
    min -= radius;
    max += radius;
  }
  const rough = (max - min) / count,
    unit = 10 ** Math.floor(Math.log10(rough));
  const step = unit * [1, 2, 2.5, 5, 10].find((q) => unit * q >= rough);
  const start = Math.floor(min / step + 1e-10),
    end = Math.ceil(max / step - 1e-10);
  const ticks = Array.from({ length: end - start + 1 }, (_, i) =>
    Number(((start + i) * step).toPrecision(12)),
  );
  const from = Math.min(min, ticks[0]),
    span = Math.max(max, ticks.at(-1)) - from;
  return {
    base,
    edge,
    ticks,
    level: level == null ? null : map(level),
    map,
    ratio: (v) => (v - from) / span,
  };
}

function timeScale(x) {
  const { base, map } = translate(x),
    times = x.map(map);
  return { base, times };
}
export function trendData(p) {
  const { source: s, x } = p;
  const rows = s.series.map((row) => row.values);
  const extra = gapThreshold(s)
    ? x.map(
        (_, i) =>
          trendThreshold(
            s,
            rows.map((r) => r[i]),
          ).value,
      )
    : null;
  const step = Math.min(...x.slice(1).map((v, i) => v - x[i])) / (x.at(-1) - x[0]);
  return { ...timeScale(x), rows, extra, step };
}

// Magnify a contiguous stretch around the chosen observation without
// substituting equal spacing. Keep the original vertical scale and only
// grow the interval while neighbours remain independently selectable.
export function trendWindow(x, cursor, width) {
  let lo = cursor - 1,
    hi = lo,
    gap = Infinity;
  const limit = clamp((width - 100) / 18, 4, 24);
  while (lo > 0 || hi < x.length - 1) {
    const left = lo > 0 ? x[lo] - x[lo - 1] : Infinity;
    const right = hi < x.length - 1 ? x[hi + 1] - x[hi] : Infinity;
    const first = left === right ? cursor - 1 - lo < hi - cursor + 1 : left < right;
    const fits = (d) => Number.isFinite(d) && x[hi] - x[lo] + d <= limit * Math.min(gap, d);
    if (!fits(left) && !fits(right)) break;
    if (fits(left) && (first || !fits(right))) {
      lo--;
      gap = Math.min(gap, left);
    } else {
      hi++;
      gap = Math.min(gap, right);
    }
  }
  return { lo, hi, width };
}

export function nearestTrend(xs, px) {
  let l = 0,
    r = xs.length - 1;
  while (l < r) {
    const mid = (l + r) >> 1;
    if (px > (xs[mid] + xs[mid + 1]) / 2) l = mid + 1;
    else r = mid;
  }
  return l + 1;
}

function axis(ctx, pen, scale, frame) {
  const { left, right, top, bottom } = frame;
  const y = (v) => bottom - (bottom - top) * scale.ratio(v);
  const level = scale.level == null || scale.edge ? null : y(scale.level);
  for (const tick of scale.ticks) {
    const pos = y(tick);
    pen.line(left, pos, right, pos, tick === 0 ? "#bdd0d4" : grid);
    if (level == null || Math.abs(pos - level) > 15)
      pen.text(short(tick), left - 9, pos, sub, 11.5, 540, "right");
  }
  if (level != null) {
    pen.line(left, level, right, level, "#ae6328", 1.4, [4, 4]);
    const label = exact(scale.level);
    pen.text(label, left - 9, level, amber, 11.5, 700, "right");
  }
  return (v) => y(scale.map(v));
}
function chartSeries(ctx, pen, xs, rows, at, y, p, focus, offset, secondary = false) {
  const active = at.cursor - 1 - offset,
    until = p.stop ? clamp(p.stop - 1 - offset, -1, xs.length - 1) : xs.length - 1;
  const order = rows.map((_, i) => i);
  if (focus >= 0 && !secondary) order.push(...order.splice(focus, 1));
  const marks = [];
  for (const i of order) {
    const row = rows[i],
      color = secondary ? gapColor : trendColors[i];
    const fade = !secondary && focus >= 0 && i !== focus;
    const ys = row.map(y);
    const path = (start, end, hypothetical) => {
      if (end <= start) return;
      ctx.globalAlpha = (fade ? 0.2 : 1) * (hypothetical ? 0.72 : 1);
      ctx.setLineDash(hypothetical ? [6, 5] : []);
      ctx.beginPath();
      ctx.moveTo(xs[start], ys[start]);
      for (let j = start + 1; j <= end; j++) ctx.lineTo(xs[j], ys[j]);
      ctx.strokeStyle = color;
      ctx.lineWidth = secondary ? 1.8 : fade ? 1.4 : rows.length < 4 || focus === i ? 2.5 : 2;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    path(0, until, false);
    path(Math.max(0, until), xs.length - 1, true);
    for (let j = 0; j < xs.length; j++) {
      if (j === active) continue;
      const space = Math.min(xs[j] - (xs[j - 1] ?? -Infinity), (xs[j + 1] ?? Infinity) - xs[j]);
      if (space < 12 && j !== 0 && j !== xs.length - 1) continue;
      ctx.globalAlpha = (fade ? 0.2 : 1) * (j > until ? 0.72 : 1);
      pen.marker(xs[j], ys[j], i, secondary ? 2.3 : 3.2, paper, color, 1.5);
    }
    ctx.globalAlpha = 1;
    marks.push({ index: i, y: ys[active], color, fade });
  }
  // Coincident observations share their true centre. Nest the symbols
  // instead of jittering the readings or hiding one beneath another.
  for (const [i, m] of marks.entries()) {
    const equal = marks.slice(i + 1).filter((other) => Math.abs(other.y - m.y) < 1).length;
    const r = (secondary ? 4 : 5.8) + equal * 2.2;
    ctx.globalAlpha = m.fade ? 0.42 : 1;
    pen.marker(xs[active], m.y, equal ? 0 : m.index, r, m.color, "#fff", equal ? 1 : 2);
  }
  ctx.globalAlpha = 1;
}

function events(ctx, pen, p, xs, y, frame, offset) {
  const { left, right, top } = frame,
    s = p.source;
  const row = s.series[(s.monitor ?? 2) - 1].values;
  const labels = [];
  const add = (i, title, color, bg) => {
    if (i == null || i <= offset || i > offset + xs.length) return;
    const x = xs[i - 1 - offset],
      value = y(row[i - 1]);
    const full = title + " " + trendNumber(p.x[i - 1]);
    const text = pen.width(full, 11.5, 650) < Math.min((right - left) * 0.37, 100) ? full : title;
    labels.push({ i, x, value, text, color, bg, r: pen.width(text, 11.5, 650) / 2 + 8 });
  };
  add(p.best, p.stop ? "恢复" : s.direction === "max" ? "最高" : "最低", "#126758", "#e0f1ec");
  add(p.stop, "停止", "#914500", "#fbead7");
  const center = top - 23;
  for (const [i, m] of labels.entries()) {
    const reserved = i === 0 && labels[1] ? 2 * labels[1].r + 7 : 0;
    const lower = i === 0 ? left : labels[0].at + labels[0].r + 7;
    m.at = clamp(m.x, lower + m.r, right - m.r - reserved);
    pen.line(m.at, center + 9, m.x, top - 6, m.color, 1.1);
    pen.line(m.x, top - 6, m.x, m.value - 8, m.color, 1.15, [3, 4]);
    pen.tag(m.text, m.at, center, m.color, m.bg, 11.5);
    ctx.beginPath();
    ctx.arc(m.x, m.value, 8, 0, Math.PI * 2);
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  return labels.map((m) => ({ index: m.i, x: m.at, y: center, r: m.r }));
}
function horizontal(ctx, pen, xs, labels, at, y, right, w, offset) {
  const i = at.cursor - 1 - offset;
  let key = trendNumber(labels[i]);
  if (pen.width(key, 12, 650) > w * 0.37) key = exact(labels[i]);
  const radius = pen.width(key, 12, 650) / 2 + 8;
  const center = clamp(xs[i], radius + 6, w - radius - 6);
  const used = [[center - radius - 6, center + radius + 6]];
  pen.line(xs[0], y, right, y, "#afc5ca");
  for (let j = 0; j < xs.length; j++) {
    if (xs[j] - (xs[j - 1] ?? -Infinity) >= 5) pen.line(xs[j], y, xs[j], y + 4, "#afc5ca");
  }
  for (const j of new Set([0, xs.length - 1, ...labels.keys()])) {
    if (j === i) continue;
    const s = short(labels[j]),
      x = xs[j],
      r = pen.width(s, 11.5) / 2 + 3;
    if (x - r < 3 || x + r > w - 3 || used.some(([a, b]) => x + r >= a && x - r <= b)) continue;
    pen.text(s, x, y + 17, sub, 11.5);
    used.push([x - r - 5, x + r + 5]);
  }
  pen.line(xs[i], y - 2, center, y + 8, ink, 1.5);
  pen.tag(key, center, y + 17, "#fff", ink);
}

export function paintTrends(ctx, w, h, p, at, data, focus = -1, window = null) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const { source: s, x, stop } = p,
    penTool = pen(ctx);
  const lo = window?.lo ?? 0,
    hi = window?.hi ?? x.length - 1;
  const slice = (row) => (window ? row.slice(lo, hi + 1) : row);
  const { times, base } = window ? timeScale(slice(x)) : data;
  const rows = data.rows.map(slice),
    extra = data.extra ? slice(data.extra) : null;
  const top = p.best ? 69 : 43,
    bottom = h - 42;
  const split = extra ? Math.min(102, Math.max(80, (bottom - top) * 0.33)) : 0;
  const mainBottom = bottom - split;
  const main = vertical(
    data.rows,
    extra ? null : s.threshold,
    clamp(Math.floor((mainBottom - top) / 42), 3, 7),
  );
  const diff = extra ? vertical([data.extra], s.threshold, 2) : null;
  const labels = [main, diff]
    .filter(Boolean)
    .flatMap((ax) => [...ax.ticks.map(short), ...(ax.level == null || ax.edge ? [] : [exact(ax.level)])]);
  const left = Math.max(40, ...labels.map((v) => penTool.width(v, 11.5, 700) + 23)),
    right = w - 22;
  const xs = times.map((t) => left + ((t - times[0]) / (times.at(-1) - times[0])) * (right - left));
  const xNow = xs[at.cursor - 1 - lo];
  const frame = { left, right, top, bottom: mainBottom };
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  const tail = stop && stop < hi + 1;
  if (tail) {
    const edge = xs[Math.max(0, stop - 1 - lo)];
    ctx.fillStyle = "#f5efe6";
    ctx.fillRect(edge, top - 6, right - edge + 8, bottom - top + 12);
  }
  ctx.fillStyle = "#1d6b8020";
  ctx.fillRect(xNow - 4, top - 4, 8, bottom - top + 8);
  const map = axis(ctx, penTool, main, frame);
  penTool.line(xNow, top - 4, xNow, bottom + 1, ink, 1.35);
  if (diff) {
    const dframe = { left, right, top: mainBottom + 35, bottom };
    const y = axis(ctx, penTool, diff, dframe);
    const caption = (diff.base ? "Δ " : "") + (s.thresholdOn === "gap" ? "第2组−第1组" : "第1、2组绝对差");
    ctx.fillStyle = paper;
    ctx.fillRect(left - 3, mainBottom + 9, penTool.width(caption, 11.5, 650) + 6, 16);
    penTool.text(caption, left, mainBottom + 17, gapColor, 11.5, 650, "left");
    chartSeries(ctx, penTool, xs, [extra], at, y, p, focus, lo, true);
  }
  chartSeries(ctx, penTool, xs, rows, at, map, p, focus, lo);
  const hits = events(ctx, penTool, p, xs, map, frame, lo);
  horizontal(ctx, penTool, xs, times, at, bottom + 5, right, w, lo);
  const yTitle = (main.base ? "Δ " : "") + (s.yLabel ?? "观测值") + (s.unit ? " (" + s.unit + ")" : "");
  const xTitle = (base ? "Δ " : "") + (s.xLabel ?? (s.x ? "时刻" : "观测编号"));
  let end = w - 13;
  const header = (label, color, dashed) => {
    const width = penTool.width(label, 11.5) + (dashed ? 24 : 0);
    if (width > end - 100) return;
    penTool.text(label, end, 17, color, 11.5, 550, "right");
    end -= width;
    if (dashed) penTool.line(end, 17, end + 16, 17, color, 1.5, [4, 4]);
    end -= 14;
  };
  if (tail) header("假想后续", sub, true);
  const edge = diff?.edge ?? main.edge;
  if (s.threshold != null)
    header(
      (extra ? "差值阈值 " : "阈值 ") + exact(s.threshold) + (edge > 0 ? " ↑" : edge < 0 ? " ↓" : ""),
      amber,
      !edge,
    );
  const caption = "↑ " + yTitle + "    → " + xTitle;
  const title = penTool.width(caption, 12.5, 650) < end - 13 ? caption : yTitle;
  penTool.text(penTool.width(title, 12.5, 650) < end - 13 ? title : "观测值", 13, 17, ink, 12.5, 650, "left");
  ctx.restore();
  return { xs, hits, top, bottom, edge, offsets: [base, main.base, diff?.base ?? 0], lo, hi };
}
