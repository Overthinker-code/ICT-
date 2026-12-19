import { compact, formula, intersectionSolver, isRounded, kindTitle, probeValues, polynomialValue, relation, vertexX } from "./stage-intersections-solver.mjs";

const ink = "#233d48", slate = "#536e79", paper = "#fbfdfd";
const teal = "#08796c", blue = "#4a5eaf", amber = "#ae5917";
const hues = { linear: blue, tangent: amber, two: teal, none: slate, parallel: slate, identical: "#805999" };
const face = ' "Avenir Next","PingFang SC",system-ui,sans-serif';
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const point = (x, y) => ({ x, y });
const offset = (a, x, y) => point(a.x + x, a.y + y);
const font = (size, weight) => weight + " " + size + "px" + face;

function tools(ctx) {
  function segment(a, b, color, width = 1, dash) {
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
  function dot(a, r, fill, stroke, width = 1.6) {
    ctx.beginPath();
    ctx.arc(a.x, a.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  function width(text, size = 12, weight = 550) {
    ctx.font = font(size, weight);
    return ctx.measureText(text).width;
  }
  function label(a, text, color, size = 12, weight = 550, align = "center", max = 1200, halo = paper) {
    ctx.font = font(size, weight);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (halo) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = halo;
      ctx.strokeText(text, a.x, a.y, max);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, a.x, a.y, max);
  }
  function box(x, y, w, h, radius, fill, edge) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  return { segment, dot, label, width, box };
}

function axes(pen, view, clip, avoid, result) {
  const { scale, world, screen } = view;
  const { l, r, t, b } = clip;
  const origin = screen(point(0, 0));
  const x = clamp(origin.x, l + 16, r - 15), y = clamp(origin.y, t + 14, b - 15);
  const target = (view.width < 560 ? 39 : 48) / scale;
  const base = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map(m => base * m).find(n => n >= target);
  function ticks(low, high, fn) {
    const first = Math.ceil(low / step), last = Math.floor(high / step);
    for (let j = first; j <= last && j - first < 96; j++) fn(j * step);
  }
  const lt = world(point(l, t)), rb = world(point(r, b));
  const labels = [];
  ticks(lt.x, rb.x, n => {
    const s = screen(point(n, 0)).x;
    pen.segment(point(s, t), point(s, b), "#e5edef");
    if (n && s < r - 18 && s > l + 6 && Math.abs(x - s) > 12)
      labels.push([point(s, y + 13), compact(n, 5)]);
  });
  ticks(rb.y, lt.y, n => {
    const s = screen(point(0, n)).y;
    pen.segment(point(l, s), point(r, s), "#e5edef");
    if (n && s < b - 5 && s > t + 15 && Math.abs(y - s) > 9)
      labels.push([point(x - 8, s), compact(n, 5), "right"]);
  });
  if (origin.y >= t && origin.y <= b) {
    pen.segment(point(l, origin.y), point(r, origin.y), "#879fa7", 1.3);
    for (const s of [-1, 1]) pen.segment(point(r - 7, origin.y + 3 * s), point(r, origin.y), slate, 1.3);
    pen.label(point(r - 8, origin.y - 12), "x", ink, 12, 630);
  }
  if (origin.x >= l && origin.x <= r) {
    pen.segment(point(origin.x, b), point(origin.x, t), "#879fa7", 1.3);
    for (const s of [-1, 1]) pen.segment(point(origin.x + 3 * s, t + 7), point(origin.x, t), slate, 1.3);
    pen.label(point(origin.x + 12, t + 4), "y", ink, 12, 630);
  }
  if (origin.x === x && origin.y === y) labels.push([offset(origin, -10, 13), "0"]);
  for (const [a, text, align] of labels) {
    const width = pen.width(text, 10.5, 500);
    const cx = align === "right" ? a.x - width / 2 : a.x;
    if (avoid.some(q => Math.hypot(cx - q.x, a.y - q.y) < 17)) continue;
    const crossed = [result.left, result.right].some(c => [-.5, 0, .5].some(t => {
      const x = world(point(cx + t * width, a.y)).x;
      return Math.abs(screen(point(x, polynomialValue(c, x))).y - a.y) < 8;
    }));
    if (!crossed) pen.label(a, text, slate, 10.5, 500, align);
  }
}

// Split at viewport crossings before drawing exact quadratic Bézier arcs.
// This avoids passing enormous offscreen coordinates to a browser canvas.
function crossings([a, b, c], y) {
  if (!a) return b ? [(y - c) / b] : [];
  const d = b * b - 4 * a * (c - y);
  if (d < 0) return [];
  if (!d) return [-b / (2 * a)];
  const q = -.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(d));
  return [q / a, (c - y) / q];
}

function curve(ctx, view, clip, coef, color, dashed) {
  const { l, r, t, b } = clip;
  const { world, screen } = view;
  const min = world(point(l, b)), max = world(point(r, t));
  const breaks = [min.x, max.x, vertexX(coef), ...crossings(coef, min.y), ...crossings(coef, max.y)]
    .filter(x => x != null && x >= min.x && x <= max.x).sort((a, b) => a - b);
  const value = x => polynomialValue(coef, x);
  const at = x => screen(point(x, clamp(value(x), min.y, max.y)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(l, t - 1, r - l, b - t + 2);
  ctx.clip();
  ctx.beginPath();
  for (let i = 1; i < breaks.length; i++) {
    const a = breaks[i - 1], z = breaks[i], m = (a + z) / 2;
    if (a === z || value(m) < min.y || value(m) > max.y) continue;
    const A = at(a), B = at(z), M = at(m);
    ctx.moveTo(A.x, A.y);
    if (coef[0]) ctx.quadraticCurveTo(M.x, 2 * M.y - (A.y + B.y) / 2, B.x, B.y);
    else ctx.lineTo(B.x, B.y);
  }
  if (dashed) ctx.setLineDash([9, 5]);
  ctx.lineWidth = dashed ? 2.6 : 2.9;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

function legend(pen, w, result, source) {
  const styles = [[teal, result.left, "f"], [blue, result.right, "g"]];
  const available = w - 172;
  const entries = styles.map(([color, coefficients, name]) => {
    const line = source[name === "f" ? "left" : "right"];
    const p = source.parameter;
    const variable = p && line.some(Array.isArray);
    const depends = variable ? "(x, " + p.name + ")" : "(x)";
    const direct = variable && !line[0] && !line[1] && line[2][0] === 0 && line[2][1] === 1;
    const sign = coefficients.some(n => isRounded(n)) ? " ≈ " : " = ";
    const s = name + (direct ? "(x) = " + p.name : depends) + sign + formula(coefficients);
    return { color, s, size: pen.width(s, 13, 620) };
  });
  const stack = entries.reduce((n, e) => n + e.size + 54, 0) > available;
  let x = 16;
  for (const [i, { color, s, size }] of entries.entries()) {
    const y = stack ? 15 + i * 20 : 23;
    const stroke = stack ? 17 : 23;
    pen.segment(point(x, y), point(x + stroke, y), color, 2.8, i ? [6, 4] : null);
    pen.label(point(x + stroke + 7, y), s, color, stack ? 12 : 13, 620, "left", Math.max(45, available - x));
    if (!stack) x += 54 + size;
  }
  return stack ? 54 : 46;
}

function footer(pen, view, result, high) {
  const { width: w, height: h } = view;
  const { kind, delta, equation } = result;
  const y = high ? high - 20 : h - 18, color = hues[kind];
  const reduced = formula(equation) + " = 0";
  const condition = delta == null ? equation[1] ? "一次方程" : equation[2] ? "非零常数" : "恒等式" :
    (w >= 630 ? "Δ = B² − 4AC " : "Δ ") + (isRounded(delta, 5) ? "≈ " : "= ") + compact(delta, 5) + (delta ? delta > 0 ? " > 0" : " < 0" : "");
  const outcome = kindTitle[kind];
  const badge = pen.width(outcome, 12, 620) + 20;
  pen.segment(point(14, y - 18), point(w - 14, y - 18), "#dce7e9");
  pen.box(w - badge - 12, y - 12, badge, 24, 7, color + "12");
  pen.label(point(w - badge / 2 - 12, y), outcome, color, 12, 620, "center", badge, null);
  const free = w - badge - 45, split = free * (w >= 630 ? .43 : .53);
  pen.label(point(15, y), w > 650 ? "相减得   " + reduced : reduced, ink, w < 460 ? 11.5 : 13, 600, "left", split - 10);
  pen.label(point(15 + split, y), condition, color, w < 460 ? 11.5 : 13, 620, "left", free - split);
}

function parameterRail(pen, view, protocol, shot, dragging) {
  const { plot, source: { parameter: p }, events, regions } = protocol;
  const { screen } = view;
  const K = screen(shot.points.K);
  const start = screen(point(plot.x0, plot.railY)), end = screen(point(plot.x1, plot.railY));
  const at = v => point(start.x + (v - p.min) / (p.max - p.min) * (end.x - start.x), K.y);
  const current = shot.vars.k;
  pen.segment(start, end, "#e5ecf0", 8);
  for (const r of regions) pen.segment(at(r.from), at(r.to), hues[r.kind] + "aa", 4.4);
  const labels = [];
  for (const e of events) {
    const a = at(e.k);
    pen.dot(a, 4.8, "#fff", amber, 2);
    labels.push({ a, text: compact(e.k, 4), color: amber });
  }
  labels.push({ a: start, text: compact(p.min, 4), color: slate }, { a: end, text: compact(p.max, 4), color: slate });
  const occupied = [];
  for (const { a, text, color } of labels) {
    const pad = pen.width(text, 11, 580) / 2 + 4;
    if (occupied.some(([lo, hi]) => lo < a.x + pad && hi > a.x - pad)) continue;
    pen.label(offset(a, 0, -17), text, color, 11, 580);
    occupied.push([a.x - pad, a.x + pad]);
  }
  for (const r of regions) {
    const a = at(r.from), b = at(r.to);
    const x = (a.x + b.x) / 2;
    const text = r.count === -1 ? "无穷多" : r.count === 0 ? "无实交点" : r.count + " 个交点";
    const pad = pen.width(text, 10.5, 560) / 2 + 6;
    if (b.x - a.x > 2 * pad + 24 && x > pad && x < view.width - pad &&
      !occupied.some(([lo, hi]) => lo < x + pad && hi > x - pad))
      pen.label(point(x, K.y - 17), text, hues[r.kind], 10.5, 560);
  }
  const hit = events.find(e => e.k === current), tone = hit ? amber : teal;
  pen.dot(K, dragging === "K" ? 14 : 12, tone + "1c");
  pen.dot(K, 7.7, tone, "#fff", 2);
  for (let i of [-1, 1]) pen.segment(offset(K, i * 1.6, -2.4), offset(K, i * 1.6, 2.4), "#fff", 1.2);
  const label = p.name + relation(current, 5, hit?.approximate);
  const short = pen.width(label, 12, 630) > start.x - 22;
  pen.label(offset(start, -15, 0), short ? p.name : label, tone, 12, 630, "right");
}

function markRoot(pen, view, clip, result, dots, obstacles, cache) {
  const { l, t, r, b } = clip;
  const positions = [];
  const compactMode = view.width < 470;
  for (const [i, root] of result.points.entries()) {
    const a = dots[i];
    const name = result.kind === "tangent" ? "切点" : i ? "B" : "A";
    if (!a) {
      const q = view.screen(root);
      const arrow = q.x < l ? "←" : q.x > r ? "→" : q.y < t ? "↑" : "↓";
      const note = arrow + "  " + name + " (" + compact(root.x, 4) + ", " + compact(root.y, 4) + ")";
      const w = Math.min(pen.width(note, 11.5, 620) + 14, (r - l) * .41);
      const x = q.x < (l + r) / 2 ? l + 4 : r - w - 4;
      const y = t + 6 + (i && !dots[0] ? 26 : 0);
      pen.box(x, y, w, 21, 6, "#fffaf1", "#efd2b2");
      pen.label(point(x + w / 2, y + 10.5), note, amber, 11.5, 620, "center", w - 7, null);
      positions.push({ x, y, w, h: 21 });
      continue;
    }
    const adjacent = dots[1 - i], tight = adjacent && Math.hypot(adjacent.x - a.x, adjacent.y - a.y) < 14;
    const text = tight ? name : name + " (" + compact(root.x, 4) + ", " + compact(root.y, 4) + ")";
    const size = compactMode ? 11 : 12;
    const w = Math.min(pen.width(text, size, 620) + 16, (r - l) * .55), h = 23;
    let best, cost = Infinity;
    const id = "root" + i, old = cache.get(id);
    for (const side of [i ? 1 : -1, i ? -1 : 1, 0]) for (const above of [-1, 1]) {
      for (const step of [0, 1, 2]) {
        const cx = clamp(a.x + side * (15 + w / 2), l + w / 2, r - w / 2);
        const cy = clamp(a.y + above * ((side ? 22 : 33) + step * 22), t + h / 2, b - h / 2);
        const x = cx - w / 2, y = cy - h / 2;
        let score = step * 18 + (side ? 0 : 6) + (above === -1 ? 0 : 4) + Math.hypot(a.x - cx, a.y - cy) * .09;
        if (old && (old.side !== side || old.above !== above)) score += 9;
        if (positions.some(q => x < q.x + q.w + 4 && q.x < x + w + 4 && y < q.y + h + 4 && q.y < y + h + 4))
          score += 2000;
        for (const q of obstacles)
          if (q.x > x - 9 && q.x < x + w + 9 && q.y > y - 9 && q.y < y + h + 9) score += 1000;
        for (let j = 0; j <= 5; j++) {
          const u = view.world(point(x + w * j / 5, cy)).x;
          for (const c of [result.left, result.right])
            if (Math.abs(view.screen(point(u, polynomialValue(c, u))).y - cy) < h / 2 + 2) score += 12;
        }
        if (score < cost) { cost = score; best = { x, y, w, h, side, above }; }
      }
    }
    if (cost < 1000) {
      const { x, y, side, above } = best;
      cache.set(id, { side, above });
      positions.push(best);
      pen.segment(a, point(clamp(a.x, x + 3, x + w - 3), clamp(a.y, y, y + h)), "#d3a47c", 1.1);
      pen.box(x, y, w, h, 6, "#fffaf1", "#efd2b2");
      pen.label(point(x + w / 2, y + h / 2), text, "#954913", size, 620, "center", w - 8, null);
    }
    pen.dot(a, 9, "#dd86252b");
    pen.dot(a, 5.4, "#d47a1a", "#fff", 1.9);
  }
}

export function paintIntersections(ctx, view, shot, { input, measure = [], cache = new Map(), dragging }) {
  const protocol = input.intersections, { source } = protocol;
  const { points, vars, objects } = shot, { screen, width: w, height: h } = view;
  const result = intersectionSolver(source).solve(vars.k);
  const pen = tools(ctx);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const top = legend(pen, w, result, source);
  const railY = source.parameter ? screen(points.K).y : Infinity;
  const showRail = railY < h - 8;
  const high = showRail && railY > h - 49 ? top + 36 : 0;
  const clip = { l: 16, r: w - 16, t: high || top, b: showRail ? railY - 28 : h - 48 };
  const P = screen(points.P);
  const dots = result.points.map(({ x, y }) => {
    const q = screen(point(x, y));
    return q.x >= clip.l && q.x <= clip.r && q.y >= clip.t && q.y <= clip.b ? q : null;
  });
  const avoid = [P, ...dots.filter(Boolean)];
  axes(pen, view, clip, avoid, result);
  pen.segment(point(P.x, clip.t + 3), point(P.x, clip.b), "#8ca5ae", 1.2, [4, 4]);
  curve(ctx, view, clip, result.left, teal, false);
  curve(ctx, view, clip, result.right, blue, true);
  const probes = probeValues(result, vars.probe).map(y => screen(point(vars.probe, y)));
  if (probes.every(q => q.y >= clip.t && q.y <= clip.b))
    pen.segment(...probes, "#839aa7", 2.5);
  for (const [i, q] of probes.entries()) {
    if (q.y >= clip.t && q.y <= clip.b) {
      pen.dot(q, 4, "#fff", i ? blue : teal, 2);
      avoid.push(q);
    }
  }
  pen.dot(P, dragging === "P" ? 13 : 11, "#334f6022");
  pen.dot(P, 6.7, "#375565", "#fff", 1.7);
  pen.label(offset(P, 14, 0), "P", ink, 11.5, 620);
  if (points.H) {
    const H = screen(points.H), color = protocol.level.side === "left" ? teal : blue;
    pen.dot(H, dragging === "H" ? 15 : 12, color + "28");
    pen.dot(H, 8.5, color, "#fff", 1.6);
    for (const n of [-1, 1]) for (const d of [-1, 1])
      pen.segment(offset(H, 0, n * 4.8), offset(H, d * 3, n * 1.8), "#fff", 1.55);
    avoid.push(H);
  }
  markRoot(pen, view, clip, result, dots, avoid, cache);
  if (showRail) parameterRail(pen, view, protocol, shot, dragging);
  footer(pen, view, result, high);
  const selected = measure.map(screen);
  if (selected.length === 2) {
    pen.segment(...selected, paper, 4);
    pen.segment(...selected, amber, 1.7, [5, 3]);
  }
  for (const q of selected) pen.dot(q, 4.8, "#fff", amber, 2.2);
  ctx.restore();
  return objects.filter(o => o.label && ["P", "K", "H"].includes(o.refs[0])).map(o => ({ id: o.index }));
}
