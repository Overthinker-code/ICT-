import { arrange, rect } from "./stage-layout.mjs";

// Snap only the pointer, never the underlying physical law or slider values.
// Exact target coordinates remain reachable by controls and replay.
export function snapFieldProbe(protocol, at, scale) {
  const { source: { sources }, local, axisY } = protocol;
  const targets = [...sources, ...local.map((x) => ({ x, y: axisY }))];
  let near, distance = 10;
  for (const target of targets) {
    const d = Math.hypot(target.x - at.x, target.y - at.y) * scale;
    if (d < distance) { near = target; distance = d; }
  }
  if (near) return { px: near.x, py: near.y };
  const along = (values, v) => {
    let best = v, dist = 6;
    for (const c of values) {
      const delta = Math.abs(c - v) * scale;
      if (delta < dist) { best = c; dist = delta; }
    }
    return best;
  };
  return { px: along(sources.map(s => s.x), at.x), py: along(sources.map(s => s.y), at.y) };
}

const round = (x, digits = 4) => Number(x.toPrecision(digits));
const sub = ["₁", "₂", "₃", "₄", "₅"];
const tau = Math.PI * 2;
const direction = (x, y) => {
  if (!x && !y) return "为零";
  if (!x) return y > 0 ? "向上" : "向下";
  if (!y) return x > 0 ? "向右" : "向左";
  return "指向" + (x > 0 ? "右" : "左") + (y > 0 ? "上方" : "下方");
};
export function fieldStatus(field, { measurements: m, vars: v }) {
  const { sources, kind } = field.source;
  const charges = kind === "charges", name = charges ? "电场" : "磁场";
  if (!m.defined) return sources.some(s => s.x === v.px && s.y === v.py)
    ? "探针与场源重合，理想场模型在此处无定义。移开 P 可恢复读数。"
    : "探针距场源过近，数值超出可读范围。请稍微移开 P。";
  if (!m.strength) return (sources.length === 2 ? "两分场等大反向，" : "各分场相互抵消，") +
    "P 处合" + name + "为零，没有确定方向。";
  if (m.strength < v.total * 1e-9) return "分场接近抵消。合场很小，方向对位置误差敏感。";
  const dir = direction(m.sumX, m.sumY);
  if (sources.length === 1) {
    const [s] = sources;
    if (charges) return (s.q > 0 ? "正电荷的场沿径向向外，" : "负电荷的场沿径向向内，") +
      "P 点电场" + dir + "。拖动 P 比较不同位置。";
    const side = v.py === s.y ? (v.px > s.x ? "右侧" : "左侧") :
      v.px === s.x ? (v.py > s.y ? "上方" : "下方") : "";
    return (s.current > 0 ? "电流出纸面，磁场逆时针环绕。" : "电流入纸面，磁场顺时针环绕。") +
      (side ? "导线" + side + "的磁场" : "P 点磁场垂直于半径，") + dir + "。";
  }
  if (field.axisY === v.py && sources.length === 2) {
    const a = direction(v.vx1, v.vy1), b = direction(v.vx2, v.vy2);
    return (a === b ? "两分场都" + a + "，大小相加。" : "两分场反向，大小相减。") +
      "P 点合" + name + dir + "。拖动 P 或切换位置比较。";
  }
  return "分场的横、纵分量分别求和，P 点合" + name + dir + "。箭长在同一帧按相同比例绘制。";
}

const ink = "#273e4b", gray = "#586f7b", jade = "#05796e", light = "#fbfdfd";
const positive = "#be4556", negative = "#3764ac";
const shift = (p, x, y) => ({ x: p.x + x, y: p.y + y });
const face = ' "Avenir Next","PingFang SC",system-ui,sans-serif';
const font = (size, weight) => weight + " " + size + "px" + face;

function drawing(ctx) {
  function line(a, b, color, width = 1, dash) {
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
  function circle(a, r, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.arc(a.x, a.y, r, 0, tau);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function arrow(a, b, color, width = 2, tip = 8) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1.5) return;
    const u = (b.x - a.x) / d, v = (b.y - a.y) / d, t = Math.min(tip, d * .6);
    const base = shift(b, -u * t, -v * t);
    line(a, shift(base, u * t * .25, v * t * .25), color, Math.min(d / 5, width));
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(base.x + v * t * .45, base.y - u * t * .45);
    ctx.lineTo(base.x - v * t * .45, base.y + u * t * .45);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function text(p, s, color, size = 12, weight = 550, align = "center") {
    ctx.font = font(size, weight);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineWidth = 4;
    ctx.strokeStyle = light;
    ctx.strokeText(s, p.x, p.y);
    ctx.fillStyle = color;
    ctx.fillText(s, p.x, p.y);
  }
  return { line, circle, arrow, text };
}

// Faint arrows are unit vectors of the *resultant*, not a flux-density
// diagram. Compute in world coordinates, then invert only the screen y axis.
function backdrop(pen, view, field) {
  const { source: { kind, sources }, guard } = field;
  const { width, height, screen, world } = view;
  const charges = kind === "charges", step = width < 460 ? 36 : 42;
  const first = screen(sources[0]);
  for (let y = (first.y % step + step) % step; y < height - 32; y += step) {
    if (y < 44) continue;
    for (let x = (first.x % step + step) % step; x < width - 9; x += step) {
      if (x < 9) continue;
      const p = world({ x, y });
      let h = 0, v = 0, total = 0;
      for (const s of sources) {
        const u = p.x - s.x, w = p.y - s.y, r = Math.hypot(u, w);
        if (r < guard || r * view.scale < 25) { total = Infinity; break; }
        const a = charges ? s.q / r ** 3 : s.current / r ** 2;
        h += a * (charges ? u : -w);
        v += a * (charges ? w : u);
        total += Math.abs(a * r);
      }
      const d = Math.hypot(h, v);
      if (!(d > 1e-9 * total)) continue;
      const u = 8 * h / d, w = -8 * v / d;
      pen.arrow({ x: x - u, y: y - w }, { x: x + u, y: y + w }, "#c9dbdf", 1.15, 4.5);
    }
  }
}

function rings(pen, view, shot, source) {
  const c = view.screen(source), p = view.screen(shot.points.P);
  const r = Math.hypot(p.x - c.x, p.y - c.y);
  const out = source.current > 0 ? 1 : -1;
  const gap = Math.min(view.width, view.height) / 9;
  for (const radius of new Set([gap, gap * 2, gap * 3, gap * 4, r])) {
    if (radius < 24 || (radius !== r && Math.abs(radius - r) < gap * .45)) continue;
    const active = radius === r;
    const color = active ? "#89b8b4" : "#c8d9df";
    pen.circle(c, radius, null, color, active ? 1.7 : 1.2);
    for (let a = Math.PI / 4; a < tau; a += Math.PI / 2) {
      const mid = shift(c, radius * Math.cos(a), radius * Math.sin(a));
      if (Math.hypot(mid.x - p.x, mid.y - p.y) < 21) continue;
      // For a current pointing out of the page the screen tangent at the
      // rightmost point is (0,-1), i.e. upward in the world frame.
      const dx = out * Math.sin(a), dy = -out * Math.cos(a);
      pen.arrow(shift(mid, -7 * dx, -7 * dy), shift(mid, 5 * dx, 5 * dy),
        active ? jade : "#7e9ea8", active ? 1.9 : 1.25, 7);
    }
  }
  if (r > 34) {
    pen.line(c, p, "#6d8694", 1.3, [4, 4]);
    if (r > 66) pen.text(shift(c, (p.x - c.x) / 2, (p.y - c.y) / 2), "r", gray, 13);
  }
}

function axis(pen, view, field, p, obstacles) {
  const { width, height, scale, screen } = view;
  const y = field.axisY ?? 0;
  const start = screen({ x: 0, y });
  if (start.y < 43 || start.y > height - 38) return;
  const half = width < 520 ? 20 : 32;
  const right = width - half;
  const unit = "x / " + (field.unit || "ℓ");
  pen.arrow({ x: half, y: start.y }, { x: right, y: start.y }, "#8ca3ac", 1.3, 8);
  pen.text({ x: right - 2, y: start.y - 16 }, unit, gray, 12, 600, "right");
  const block = (a, w) => obstacles.push({ ...rect(a, w, 15), weight: 3 });
  block({ x: right - 15, y: start.y - 16 }, 44);
  const reserved = [];
  function tick(x, highlight) {
    const a = screen({ x, y }), t = shift(a, 0, 27);
    if (x < field.bounds.x0 || x > field.bounds.x1 || a.x < half || a.x > right - 12 ||
      reserved.some(c => Math.abs(c - a.x) < 34)) return;
    if (!highlight && Math.abs(p.x - a.x) < 23 && Math.abs(p.y - a.y) < 56) return;
    reserved.push(a.x);
    if (!highlight) pen.line(a, shift(a, 0, 5), "#95a7b1", 1.1);
    pen.text(t, round(x, 5), highlight ? ink : gray, 11.5, highlight ? 600 : 500);
    block(t, 27);
  }
  for (const s of field.source.sources) if (s.y === y) tick(s.x, true);
  for (const x of field.local) tick(x, true);
  const ideal = 47 / scale, base = 10 ** Math.floor(Math.log10(ideal));
  const step = [1, 2, 5, 10].map(n => n * base).find(k => k >= ideal);
  const first = Math.ceil((half - start.x) / scale / step);
  for (let j = 0; j * step * scale < width; j++) tick((first + j) * step, false);
  if (Math.abs(p.y - start.y) > 22) {
    const foot = { x: p.x, y: start.y };
    pen.line(foot, p, "#98b5b5", 1.1, [4, 4]);
    pen.circle(foot, 2.5, jade);
  }
}

function glyph(ctx, pen, center, sign, charges, color, size) {
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.scale(size, size);
  const p = { x: 0, y: 0 };
  pen.circle(p, 20, light);
  pen.circle(p, 17, color + "16", color + "33");
  pen.circle(p, 12.5, charges ? color : "#fff", color, 2.2);
  if (charges) {
    pen.line(shift(p, -6, 0), shift(p, 6, 0), "#fff", 2.4);
    if (sign > 0) pen.line(shift(p, 0, -6), shift(p, 0, 6), "#fff", 2.4);
  } else if (sign > 0) pen.circle(p, 4.8, color);
  else for (const n of [-1, 1]) pen.line(shift(p, -6, 6 * n), shift(p, 6, -6 * n), color, 2.2);
  ctx.restore();
}

function sourceLabel(field, i) {
  const { kind, sources, chargeUnit, currentUnit } = field.source;
  const charges = kind === "charges", s = sources[i], n = charges ? s.q : s.current;
  const relative = chargeUnit === "q" || currentUnit === "I";
  const val = Math.abs(n) === 1 && relative ? "" : round(Math.abs(n), 5);
  return (charges ? (n > 0 ? "+" : "−") : "") + val + (charges ? chargeUnit : currentUnit) +
    (charges ? "" : n > 0 ? " 出纸" : " 入纸");
}

export function paintField(ctx, view, shot, { input, measure = [], cache = new Map(), dragging }) {
  const field = input.field;
  const { source: { sources, kind }, unit, axisY, local } = field;
  const { width: w, height: h, screen } = view;
  const { points, vars, measurements: m, objects } = shot;
  const P = points.P, p = screen(P), onAxis = P.y === axisY;
  const charges = kind === "charges", symbol = charges ? "E" : "B";
  const wire = !charges && sources.length === 1;
  const pen = drawing(ctx), narrow = w < 490;
  const colors = sources.map(s => (charges ? s.q : s.current) > 0 ? positive : negative);
  const captions = [], obstacles = [
    { x: 0, y: 0, w, h: 42, weight: 90 },
    { x: 0, y: h - 32, w, h: 32, weight: 90 },
  ];
  function caption(id, anchor, value, color, radius, priority, size = 13) {
    ctx.font = font(size, 630);
    captions.push({ id, anchor, value, color, radius, priority, size, h: 21,
      w: Math.ceil(ctx.measureText(value).width) + 10 });
  }
  function block(a, d, weight = 8) { obstacles.push({ ...rect(a, d, d), weight }); }
  function blockArrow(a, b, thickness) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 14);
    for (let k = 1; k <= n; k++) block(shift(a, (b.x - a.x) * k / n, (b.y - a.y) * k / n), thickness, 2.5);
  }
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (wire) rings(pen, view, shot, sources[0]);
  else {
    backdrop(pen, view, field);
    axis(pen, view, field, p, obstacles);
  }

  for (const [i, x] of local.entries()) {
    let mark = screen({ x, y: axisY });
    if (Math.hypot(mark.x - p.x, mark.y - p.y) < 16) continue;
    if (sources.some(s => Math.abs(s.x - x) * view.scale < 21)) {
      pen.line(mark, shift(mark, 0, -28), "#73b9ab", 1, [3, 2]);
      mark = shift(mark, 0, -28);
    }
    pen.circle(mark, 7, "#e1f3ef", "#73b9ab", 1.3);
    pen.circle(mark, 2.5, jade);
    block(mark, 16);
    caption("root" + i, mark, local.length > 2 ? "x≈" + round(x) : "零点", jade, 8, 1, 12);
  }
  const pointsById = new Map(objects.filter(o => o.type === "point").map(o => [o.refs[0], o.index]));
  const probeId = pointsById.get("P");
  const arrows = objects.filter(o => o.type === "arrow");
  const component = arrows.filter(o => o.refs[1] !== "Net");
  const aligned = onAxis && component.length > 1;
  const strip = aligned && charges && component.length > 2;
  const positions = sources.map(screen);
  const sizes = positions.map((a, i) => {
    const others = positions.filter((_, j) => j !== i);
    if (m.defined) others.push(p);
    const gap = Math.min(...others.map(b => Math.hypot(b.x - a.x, b.y - a.y)));
    return Math.max(.42, Math.min(w < 580 ? .81 : 1, gap / 42));
  });
  const spacing = charges ? (narrow ? 47 : 53) : 27;
  // A translated component retains the projection of its true endpoints.
  // The dashed baseline separates collinear arrows instead of hiding one
  // behind another when two contributions point the same way.
  if (strip) {
    const bar = { x: 12, y: h - 93, w: w - 24, h: 59, weight: 50 };
    obstacles.push(bar);
    ctx.fillStyle = "#f1f7f8";
    ctx.beginPath();
    ctx.roundRect(bar.x, bar.y, bar.w, bar.h, 10);
    ctx.fill();
  } else if (aligned) {
    const gap = spacing;
    const offset = n => charges ? shift(p, 0, n) : shift(p, n, 0);
    pen.line(offset(-gap * Math.ceil(component.length / 2)),
      offset(gap * Math.floor(component.length / 2)), "#829ba5", 1, [2, 3]);
  }
  for (const [i, object] of component.entries()) {
    const gap = spacing * (i % 2 ? 1 : -1) * (1 + Math.floor(i / 2));
    if (strip) {
      const cell = (w - 24) / component.length;
      const x = 12 + cell * (i + .5);
      const dx = (object.nodes[1].x - object.nodes[0].x) * view.scale;
      const a = { x: x - dx / 2, y: h - 51 };
      if (i) pen.line({ x: x - cell / 2, y: h - 83 }, { x: x - cell / 2, y: h - 44 }, "#d1e1e5");
      const sx = round(sources[i].x, 4);
      const name = symbol + sub[i] + (cell > 92 ? " · x=" + sx : "");
      pen.text({ x, y: h - 74 }, name, colors[i], 12, 600);
      if (Math.abs(dx) < 9 || Math.abs(dx) > cell - 12) {
        // An arrow shorter than its head looks like zero. Give its signed
        // direction in words without exaggerating its length.
        pen.text({ x, y: h - 52 }, vars["vx" + (i + 1)] > 0 ? "向右" : "向左", colors[i], 11.5);
      } else {
        pen.circle(a, 2.2, colors[i]);
        pen.arrow(a, shift(a, dx, 0), colors[i], 2.6, 8);
      }
      continue;
    }
    const [a, b] = object.nodes.map(point => {
      const t = screen(point);
      return !aligned ? t : charges ? shift(t, 0, gap) : shift(t, gap, 0);
    });
    pen.arrow(a, b, light, 5, 10);
    pen.arrow(a, b, colors[i], 2.4, 8);
    blockArrow(a, b, 10);
    if (aligned) {
      pen.circle(a, 2.4, colors[i]);
      const l = charges ? shift(a, Math.sign(a.x - b.x) * 15, 0) : shift(a, 0, Math.sign(a.y - b.y) * 14);
      pen.text(l, symbol + sub[i], colors[i], 12.5, 650);
      block(l, 19);
    } else if (Math.hypot(a.x - b.x, a.y - b.y) > 8) {
      caption("vector" + i, b, symbol + sub[i], colors[i], 0, 2, 12);
    }
  }
  const net = arrows.find(o => o.refs[1] === "Net");
  if (net) {
    let start = p, end = screen(net.nodes[1]);
    if (aligned && charges && positions.some((a, i) =>
      Math.hypot(a.x - end.x, a.y - end.y) < 20 * sizes[i] + 2)) {
      start = shift(start, 0, -26);
      end = shift(end, 0, -26);
      pen.line(start, p, "#829ba5", 1, [2, 3]);
      pen.circle(start, 2.5, jade);
    }
    pen.arrow(start, end, light, 7, 14);
    pen.arrow(start, end, jade, 3.7, 12);
    blockArrow(start, end, 13);
    if (Math.hypot(start.x - end.x, start.y - end.y) > 15)
      caption("total", end, symbol, jade, 0, 3, 15);
  }

  for (const [i, s] of sources.entries()) {
    const a = screen(s), id = pointsById.get("A" + (i + 1));
    glyph(ctx, pen, a, charges ? s.q : s.current, charges, colors[i], sizes[i]);
    block(a, 35 * sizes[i]);
    caption(id, a, sourceLabel(field, i), colors[i], 16 * sizes[i], 5);
  }
  const conflict = positions.some((a, i) => Math.hypot(a.x - p.x, a.y - p.y) < 18 * sizes[i]);
  const tone = m.defined ? jade : "#aa531c";
  pen.circle(p, dragging ? 19 : 15, tone + "22", tone + "73", dragging ? 1.6 : 1);
  if (!conflict) {
    pen.circle(p, 8.4, "#fff", tone, 2.5);
    pen.circle(p, 3.1, tone);
  } else pen.circle(p, 20.5, null, tone, 2);
  block(p, 32);
  const tiny = m.defined && m.strength > 0 && m.strength / vars.total * field.length * view.scale < 14;
  const label = !m.defined ? "P · 暂停读数" : !m.strength ? "P · " + symbol + " = 0" :
    tiny ? "P · " + symbol + " " + direction(m.sumX, m.sumY) : "P";
  caption(probeId, p, label, tone, conflict ? 22 : 11, 6, 14);

  const placed = arrange(captions.sort((a, b) => b.priority - a.priority), obstacles, view, cache);
  for (const item of placed) {
    const { anchor: a, box: b, color, value, lead, radius, size, len } = item;
    if (len > radius + 15)
      pen.line(shift(a, (lead.x - a.x) * radius / len, (lead.y - a.y) * radius / len), lead, color + "66", 1.1);
    pen.text({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, value, color, size, 630);
  }

  const title = wire ? "右手定则" : charges ? "电场叠加" : "磁场叠加";
  const coord = "P (" + round(P.x, 5) + ", " + round(P.y, 5) + ") " + (unit || "ℓ");
  pen.text({ x: 17, y: 23 }, title, ink, 14, 650, "left");
  if (!narrow) {
    pen.line({ x: 86, y: 16 }, { x: 86, y: 30 }, "#c6d4d8");
    pen.text({ x: 100, y: 23 }, coord, gray, 12.5, 550, "left");
  }
  let note = !m.defined ? "场源处或过近，暂停读数" : !m.strength ? "合场为零" :
    symbol + " " + direction(m.sumX, m.sumY);
  if (m.defined && wire) note += "   ·   " + (sources[0].current > 0 ? "逆时针" : "顺时针");
  else if (m.defined && aligned && sources.length === 2 && !narrow) {
    const a = charges ? vars.vx1 : vars.vy1, b = charges ? vars.vx2 : vars.vy2;
    note += "   ·   " + (a * b > 0 ? "分场同向" : "分场反向");
  }
  pen.text({ x: 17, y: h - 18 }, note, tone, 12.5, 600, "left");
  const hint = narrow ? coord : wire ? "磁场沿圆周切线方向" : "浅色箭头只示方向";
  ctx.font = font(11.5, 500);
  if (ctx.measureText(hint + note).width < w - 60)
    pen.text({ x: w - 16, y: h - 18 }, hint, gray, 11.5, 500, "right");
  const selected = measure.map(screen);
  if (selected.length === 2) {
    pen.line(...selected, light, 4.2);
    pen.line(...selected, "#a65416", 1.9, [5, 3]);
  }
  for (const point of selected) pen.circle(point, 4.8, "#fff", "#a65416", 2.4);
  ctx.restore();
  return placed;
}
