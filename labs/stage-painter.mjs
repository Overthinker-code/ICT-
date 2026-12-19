import { pitchCurve } from "./stage-profile.mjs";
import { arrange, rect } from "./stage-layout.mjs";

const tones = {
  jade: ["#0c7770", "#c5ebe3"],
  blue: ["#375da0", "#d9e7fc"],
  amber: ["#b15a15", "#ffe5bc"],
  rose: ["#ab4867", "#f7d9e3"],
  ink: ["#344d53", "#d5e2e3"],
  mist: ["#637e84", "#dce9eb"],
};
const ink = "#243f44";
const defaults = {
  guide: "mist",
  ray: "amber",
  rope: "ink",
  track: "mist",
  source: "amber",
  pin: "ink",
  tank: "blue",
  dimension: "ink",
  arrow: "amber",
  area: "jade",
};
const font = ' "Avenir Next", "PingFang SC", system-ui,sans-serif';
const round = (n, places = 4) => Number(n.toPrecision(places));
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const shift = (p, x, y) => ({ x: p.x + x, y: p.y + y });
function niceScale(scale) {
  const units = 74 / scale,
    base = 10 ** Math.floor(Math.log10(units));
  return base * (units < 2 * base ? 1 : units < 5 * base ? 2 : 5);
}
const ranks = {
  area: -5,
  guide: -4,
  trail: -3,
  track: -2,
  band: -1,
  point: 6,
  pin: 4,
  ball: 3,
  dimension: 5,
  arrow: 4,
  ray: 4,
};

export function paintStage(ctx, view, shot, { input, paths, cache, measure, selected, dragging }) {
  const { screen, scale, width: w, height: h } = view;
  const annotations = [],
    objects = [{ x: w - (input.balance ? 96 : 166), y: 0, w: input.balance ? 96 : 166, h: 43, weight: 70 }],
    holes = [];
  function line(nodes, c, width = 1, dash = [], closed = false) {
    if (!nodes.length) return;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (const { x, y } of nodes.slice(1)) ctx.lineTo(x, y);
    if (closed) ctx.closePath();
    ctx.setLineDash(dash);
    ctx.strokeStyle = c;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const segment = (a, b, c, t, d) => line([a, b], c, t, d);
  function dot(p, r, fill, color, width = 1.4) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function poly(ps, fill, c, width = 1) {
    line(ps, c, width, [], true);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  }
  function box(b, r, fill, color, weight = 1) {
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }
  function arrow(a, b, color, size = 9, solid = true) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy);
    if (d < 1.5) return;
    const ux = dx / d,
      uy = dy / d,
      L = Math.min(d * 0.45, size);
    const P = shift(b, -L * ux, -L * uy);
    const wings = [shift(P, -L * uy * 0.47, L * ux * 0.47), b, shift(P, L * uy * 0.47, -L * ux * 0.47)];
    if (solid) poly(wings, color, color, 1);
    else line(wings, color, 1.4);
  }
  function label(id, s, a, c = ink, radius = 0, priority = 1) {
    if (!s) return;
    ctx.font = "600 " + (w < 470 ? 12 : 13) + "px" + font;
    annotations.push({
      id,
      s,
      anchor: a,
      c,
      radius,
      priority,
      w: Math.min(w - 12, ctx.measureText(s).width + 14),
      h: 23,
    });
  }
  function avoidLine(a, b, d) {
    const n = Math.min(28, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 13));
    for (let i = 0; i <= n; i++)
      objects.push(rect(n ? shift(a, ((b.x - a.x) * i) / n, ((b.y - a.y) * i) / n) : a, d, d));
  }
  function dimension(a, b, c, caption, id, offset) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < 1) return;
    const x = (b.y - a.y) / d,
      y = (a.x - b.x) / d;
    const A = shift(a, x * offset, y * offset),
      B = shift(b, x * offset, y * offset);
    if (offset)
      for (const p of [a, b])
        segment(shift(p, x * 5, y * 5), shift(p, x * (offset + 5), y * (offset + 5)), c + "8a", 1);
    segment(A, B, c, 1.2, offset ? [] : [4, 3]);
    arrow(A, B, c, 7, false);
    arrow(B, A, c, 7, false);
    label(id, caption, midpoint(A, B), c, 1, 4);
    avoidLine(A, B, 5);
  }
  function drawLink(o, a, b, c, tint) {
    const u = b.x - a.x,
      v = b.y - a.y,
      len = Math.hypot(u, v),
      center = midpoint(a, b);
    if (len < 1) return;
    const n = { x: -v / len, y: u / len },
      along = (f, m = 0) => shift(a, u * f + n.x * m, v * f + n.y * m);
    if (o.type === "dimension") {
      dimension(a, b, c, o.label || round(len / scale) + (input.unit ? " " + input.unit : ""), o.index, 20);
      return;
    }
    if (o.type === "mirror") {
      segment(a, b, ink, 4.2);
      segment(a, b, "#87b8ca", 1.65);
    } else if (o.type === "guide") segment(a, b, c + "ad", 1.25, [5, 4]);
    else if (o.type === "track") {
      segment(a, b, c, 2.4);
      const count = Math.max(1, Math.floor(len / 9));
      for (let i = 1; i < count; i++) segment(along(i / count), along(i / count - 4 / len, 6), c + "89");
    } else if (o.type === "rack") {
      const count = o.teeth ?? 16;
      const pitch = (2 * Math.PI * o.r * scale) / count;
      const tooth = o.r * scale * Math.min(0.19, 1.65 / count);
      const base = tooth * 2.4;
      const shape = [along(0, -base), along(0, -tooth)];
      // Both wheel and rack use the same physical pitch. In an enlarged
      // view, bound work to the teeth that can intersect the viewport.
      const pixel = ((w / 2 - a.x) * u + (h / 2 - a.y) * v) / len;
      const radius = Math.hypot(w, h) / 2;
      const first = Math.max(0, Math.floor((pixel - radius) / pitch) - 1);
      const end = Math.min(Math.floor(len / pitch + 1e-7), Math.ceil((pixel + radius) / pitch) + 1);
      if (pitch >= 2)
        for (let k = first; k < end; k++) {
          for (const [q, height] of [
            [0.2, -1],
            [0.35, 0.9],
            [0.65, 0.9],
            [0.8, -1],
          ])
            shape.push(along(((k + q) * pitch) / len, tooth * height));
        }
      shape.push(along(1, -tooth), along(1, -base));
      poly(shape, tint, c, 1.45);
      segment(a, b, c + "80", 1, [4, 4]);
      avoidLine(along(0, -tooth), along(1, -tooth), Math.max(6, base));
    } else if (o.type === "rod") {
      segment(a, b, c, 11);
      segment(a, b, tint, 7);
      segment(along(0.03, 1.3), along(0.97, 1.3), "#ffffffb8", 1.6);
      holes.push([a, c], [b, c]);
    } else if (o.type === "rope") segment(a, b, c, 2.7);
    else if (o.type === "spring") {
      const k = 18,
        amp = Math.min(8, len * 0.17);
      line(
        [
          a,
          along(0.14),
          ...Array.from({ length: k - 1 }, (_, i) => along(0.14 + (0.72 * (i + 1)) / k, i % 2 ? -amp : amp)),
          along(0.86),
          b,
        ],
        c,
        2.1,
      );
    } else if (o.type === "arrow" || o.type === "ray") {
      if (o.type === "ray") segment(a, b, c + "21", 7);
      segment(a, b, c, o.type === "arrow" ? 2.8 : 1.9);
      arrow(a, o.type === "arrow" ? b : along(0.61), c);
    } else if (o.type === "band") segment(a, b, c + "45", 12);
    else segment(a, b, c, 2);
    if (o.type !== "guide" && o.type !== "band") avoidLine(a, b, o.type === "rod" ? 11 : 6);
    label(o.index, o.label, center, c, o.type === "spring" ? 9 : 4);
  }
  function rotating(o, p, r, c, tint) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-(o.angle ?? 0));
    const z = { x: 0, y: 0 };
    if (o.type === "gear") {
      const count = o.teeth ?? 16;
      const dr = Math.min(0.19, 1.65 / count);
      const outline = [];
      for (let k = 0; k < count; k++)
        for (const [q, f] of [
          [-0.5, 1 - dr],
          [-0.3, 1 - dr],
          [-0.15, 1 + 0.9 * dr],
          [0.15, 1 + 0.9 * dr],
          [0.3, 1 - dr],
        ]) {
          const a = (2 * Math.PI * (k + q)) / count;
          outline.push({ x: r * f * Math.cos(a), y: r * f * Math.sin(a) });
        }
      poly(outline, tint, c, 1.55);
      ctx.setLineDash([4, 4]);
      dot(z, r, null, c + "96", 0.9);
      ctx.setLineDash([]);
      if (r > 20) dot(z, r * 0.73, "#ffffffa9", c + "64");
    } else {
      dot(z, r, tint + "88", c, 2.5);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        segment(z, { x: Math.cos(a) * r * 0.91, y: Math.sin(a) * r * 0.91 }, c + "90", 1.5);
      }
    }
    segment(z, { x: r * 0.86, y: 0 }, c, 2.5);
    dot({ x: r * 0.86, y: 0 }, Math.min(r * 0.13, 4.6), c, "white", 1.5);
    ctx.restore();
    holes.push([p, c]);
  }
  function drawSolid(o, p, c, tint) {
    const W = o.w * scale,
      H = o.h * scale;
    const b = rect({ x: 0, y: 0 }, W, H);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-(o.angle ?? 0));
    const rad = Math.min(W / 9, H / 9, 6);
    if (o.type === "tank") {
      box(b, 0, "#ffffffcc");
      const liquid = Math.min(1, Math.max(0, o.fill ?? 0)) * H;
      if (liquid) {
        const y = H / 2 - liquid;
        const layer = ctx.createLinearGradient(0, y, 0, H / 2);
        layer.addColorStop(0, c + "44");
        layer.addColorStop(1, c + "91");
        ctx.fillStyle = layer;
        ctx.fillRect(-W / 2, y, W, liquid);
        segment({ x: -W / 2, y }, { x: W / 2, y }, c, 2);
      }
      line(
        [
          { x: b.x, y: b.y },
          { x: b.x, y: H / 2 },
          { x: W / 2, y: H / 2 },
          { x: W / 2, y: b.y },
        ],
        ink,
        3,
      );
      for (let i = 1; i < 10; i++) {
        const y = H * (i / 10 - 0.5);
        segment({ x: b.x + 2, y }, { x: b.x + Math.min(W / 3, i === 5 ? 13 : 7), y }, ink + "88", 1);
      }
    } else if (o.type === "lens") {
      ctx.beginPath();
      ctx.ellipse(0, 0, W / 2, H / 2, 0, 0, 2 * Math.PI);
      ctx.fillStyle = tint + "ad";
      ctx.fill();
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.7;
      ctx.stroke();
    } else {
      const coat = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
      coat.addColorStop(0, "#ffffff");
      coat.addColorStop(0.19, tint);
      coat.addColorStop(1, c + "86");
      box(b, rad, coat, c, 2.1);
    }
    ctx.restore();
    const a = Math.abs(Math.cos(o.angle ?? 0)),
      d = Math.abs(Math.sin(o.angle ?? 0));
    objects.push({ ...rect(p, a * W + d * H, a * H + d * W), weight: o.type === "tank" ? 0.2 : 1 });
    return Math.min(W, H) / 2;
  }
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = "#fbfdfd";
  ctx.fillRect(0, 0, w, h);
  const unit = niceScale(scale),
    grid = (scale * unit) / 2;
  const origin = screen({ x: 0, y: 0 });
  ctx.fillStyle = "#c7d9d7";
  for (let x = ((origin.x % grid) + grid) % grid; x < w; x += grid)
    for (let y = ((origin.y % grid) + grid) % grid; y < h; y += grid) {
      ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    }
  if (input.unit) {
    const left = 16,
      right = 16 + grid * 2,
      y = h - 15;
    ctx.font = "500 11px" + font;
    ctx.fillStyle = "#476568";
    ctx.textAlign = "left";
    const length = round(unit) + " " + input.unit;
    const bw = Math.max(grid * 2, ctx.measureText(length).width) + 16;
    box({ x: 7, y: h - 43, w: bw, h: 39 }, 5, "#fbfdfde6");
    objects.push({ x: 7, y: h - 43, w: bw, h: 39, weight: 8 });
    ctx.fillStyle = "#476568";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(length, left, y - 6);
    line(
      [
        { x: left, y: y - 2 },
        { x: left, y },
        { x: right, y },
        { x: right, y: y - 2 },
      ],
      "#60787b",
      1.25,
    );
  }
  if (input.profile && input.profile.source.kind !== "lift") {
    const {
      source: { kind, knots },
    } = input.profile;
    const x0 = kind === "force" ? knots[0][0] : 0,
      x1 = shot.points.P.x;
    const ground = screen({ x: x1, y: 0 });
    const start = screen({ x: x0, y: 0 });
    const from = shift(start, 0, 24),
      to = shift(ground, 0, 24);
    if (kind === "force") {
      for (const [x] of knots) {
        const p = screen({ x, y: 0 });
        segment(shift(p, 0, 2), shift(p, 0, 12), "#295b72", 1.7);
      }
    }
    if (Math.abs(ground.x - start.x) > 24) {
      segment(from, to, "#367c99", 1.6);
      arrow(from, to, "#367c99");
      label(
        -48,
        (kind === "force" ? "移动 " : "净位移 ") + round(x1 - x0) + " m",
        shift(midpoint(from, to), 0, 13),
        "#305e74",
        2,
        3,
      );
      avoidLine(from, to, 5);
    }
    segment(start, from, "#6994a8", 1.5, [3, 2]);
    dot(from, 3.4, "#326c89");
    objects.push(rect(from, 9, 9));
  }
  if (input.profile?.source.kind === "lift") {
    const profile = input.profile;
    const rim = pitchCurve(profile, shot.vars.progress).map(screen);
    poly(rim, "#c9ebe3", "#0a7e72", 2);
    const O = screen(shot.points.O);
    ctx.save();
    ctx.setLineDash([4, 4]);
    dot(O, profile.base * scale, null, "#17695d85", 1.4);
    ctx.restore();
    const guide = screen({ x: 0, y: profile.base + profile.peak * 1.27 });
    for (const side of [-1, 1])
      box({ x: guide.x + side * 12 - 4, y: guide.y - 13, w: 8, h: 26 }, 2, "#c2d1d6", "#587784");
    objects.push(rect(guide, 35, 28));
    label(-40, "理想凸轮", shift(O, 0, profile.base * scale * 0.76), "#11695d", 5);
  }
  if (input.chain) {
    objects.push({ x: 0, y: 0, w: 165, h: 46, weight: 70 });
    const [a, b] = input.chain.lengths;
    const o = screen(shot.points.O),
      inner = Math.abs(a - b) * scale,
      outer = (a + b) * scale;
    ctx.save();
    ctx.setLineDash([4, 5]);
    dot(o, outer, "#0d938409", "#97c6be", 1.1);
    if (inner > 1) dot(o, inner, "#fdf8f3d8", "#ddab87", 1.1);
    ctx.restore();
    const P = screen(shot.points.P),
      B = screen(shot.points.J);
    const angle = Math.atan2(B.y - o.y, B.x - o.x);
    if (Math.abs(angle) > 0.08) {
      segment(o, shift(o, Math.min(a * scale * 0.85, 57), 0), "#7d8c9280", 1, [3, 3]);
      ctx.beginPath();
      ctx.arc(o.x, o.y, Math.min(a * scale * 0.5, 30), 0, angle, angle < 0);
      ctx.strokeStyle = "#365ca394";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    if (shot.measurements.residual > 1e-8) dot(P, 8, null, "#ca576888", 1.45);
    const h1 = shot.measurements.residual > 1e-8 ? "超出可达范围" : "可达区域";
    const s =
      h1 + "   " + round(Math.abs(a - b)) + " – " + round(a + b) + (input.unit ? " " + input.unit : "");
    ctx.font = "500 12px" + font;
    const bw = ctx.measureText(s).width + 22;
    box({ x: w - bw - 12, y: h - 34, w: bw, h: 24 }, 8, "#ffffffed", "#dfe9e8");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = shot.measurements.residual > 1e-8 ? "#a34a5b" : "#18635e";
    ctx.fillText(s, w - 23, h - 21);
    objects.push({ x: w - bw - 13, y: h - 37, w: bw + 4, h: 30, weight: 30 });
  }
  for (const o of shot.objects.slice().sort((a, b) => (ranks[a.type] ?? 0) - (ranks[b.type] ?? 0))) {
    const nodes = o.nodes.map(screen),
      p = nodes[0];
    if (input.balance?.previous && o.type === "guide" && o.tone === "rose") continue;
    const [c, tint] = tones[o.tone ?? defaults[o.type] ?? "jade"];
    if (o.type === "trail") {
      const path = paths[o.refs[0]] ?? [];
      for (const part of path) line(part.map(screen), c + "b0", 1.7, [4, 4]);
      if (path.length) label(o.index, o.label, screen(path.at(-1).at(-1)), c, 4);
      continue;
    }
    if (o.type === "area") {
      poly(nodes, c + "25", c + "b5", 1.4);
      const q = nodes.reduce((sum, n) => shift(sum, n.x / nodes.length, n.y / nodes.length), { x: 0, y: 0 });
      label(o.index, o.label, q, c, 0);
      continue;
    }
    if (nodes.length === 2) {
      drawLink(o, p, nodes[1], c, tint);
      continue;
    }
    let r = o.r * scale || 6;
    if (o.type === "gear" || o.type === "wheel") rotating(o, p, r, c, tint);
    else if (o.type === "circle") dot(p, r, c + "0e", c, 1.8);
    else if (o.type === "ball") {
      if (!o.r) r = 12;
      const grad = ctx.createRadialGradient(p.x - r * 0.28, p.y - r * 0.34, r * 0.05, p.x, p.y, r);
      grad.addColorStop(0, "#fff");
      grad.addColorStop(0.24, tint);
      grad.addColorStop(1, c);
      dot(p, r, grad, c, 1.25);
    } else if (o.type === "source") {
      dot(p, 14, c + "29");
      dot(p, 8, tint, c, 2);
      dot(p, 4, c);
      r = 13;
    } else if (o.type === "pin") {
      poly([shift(p, 0, -3), shift(p, 10, 13), shift(p, -10, 13)], tint, c, 1.7);
      segment(shift(p, -13, 13), shift(p, 13, 13), ink, 1.7);
      holes.push([p, c]);
      r = 11;
    } else if (o.type === "point") dot(p, 4.6, c, "#fff", 1.8);
    else r = drawSolid(o, p, c, tint);
    if (!o.w && o.type !== "circle") objects.push(rect(p, r * 2, r * 2));
    label(o.index, o.label, p, c, r, 2);
  }
  if (input.optics) {
    const path = input.optics.path.map((id) => screen(shot.points[id]));
    const towards = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
    const short = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    function sector(p, from, to, r, c) {
      const angle = short(to - from);
      if (Math.abs(angle) < 0.012 || r < 5) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, from, from + angle, angle < 0);
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = c + "1a";
      ctx.fill();
    }
    for (const [i, { edge, hit }] of input.optics.surfaces.entries()) {
      const [a, b] = edge.map((id) => screen(shot.points[id]));
      const p = screen(shot.points[hit]),
        t = Math.atan2(b.y - a.y, b.x - a.x);
      const u = 32 * Math.sin(t),
        v = -32 * Math.cos(t);
      segment(shift(p, u, v), shift(p, -u, -v), "#5a777bba", 1.1, [4, 3]);
      const source = path[i],
        out = path[i + 2];
      const incoming = towards(p, source),
        outgoing = towards(p, out);
      const normal = t + (Math.sin(incoming - t) > 0 ? Math.PI / 2 : -Math.PI / 2);
      const size = Math.min(
        21,
        Math.hypot(p.x - source.x, p.y - source.y) * 0.32,
        Math.hypot(p.x - out.x, p.y - out.y) * 0.32,
      );
      sector(p, incoming, normal, size, "#ae5916");
      sector(p, normal, outgoing, size, "#1c7890");
      if (size > 6) objects.push(rect(p, 2 * size, 2 * size));
      dot(p, 3.5, "#174d65", "white");
    }
    // Directions are free vectors: compare the two boundary rays after
    // translating them to one origin without moving either mirror.
    if (w >= 500 && h >= 236) {
      const pts = input.optics.surfaces
        .flatMap((s) => s.edge.map((id) => screen(shot.points[id])))
        .concat(path);
      const gapLeft = Math.min(...pts.map((p) => p.x)),
        gapRight = w - Math.max(...pts.map((p) => p.x));
      if (Math.max(gapLeft, gapRight) > 157) {
        const x = gapRight > gapLeft ? w - 150 : 14,
          y = h / 2 - 78;
        const b = { x, y, w: 136, h: 156, weight: 60 };
        objects.push(b);
        box(b, 13, "#ffffffec", "#d3e7e3");
        const p = { x: x + 68, y: y + 76 };
        const start = towards(path[0], path[1]),
          finish = towards(path.at(-2), path.at(-1));
        sector(p, start, finish, 25, "#087368");
        for (const [t, col, size] of [
          [start, "#ae5916", 47],
          [finish, "#375da0", 38],
        ]) {
          const to = shift(p, size * Math.cos(t), size * Math.sin(t));
          segment(p, to, col, 2.15);
          arrow(p, to, col);
        }
        dot(p, 3, ink);
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#4f676a";
        ctx.font = "600 12px" + font;
        ctx.fillText("入射与出射方向", p.x, y + 16);
        ctx.font = "600 17px" + font;
        ctx.fillStyle = "#087368";
        ctx.fillText(round(shot.measurements.beamChange, 5) + "°", p.x, y + 137);
        ctx.restore();
      }
    }
  }
  if (input.balance?.previous) {
    const prior = shot.objects.find((o) => o.type === "guide" && o.tone === "rose");
    if (prior) {
      const [a, b] = prior.nodes.map(screen);
      segment(a, b, "#ae3757", 2.2, [5, 4]);
      dot(a, 3.5, "#ae3757", "white", 1);
      label(
        prior.index,
        "原条件 " + round(shot.measurements.prior) + input.balance.previous.unit,
        a,
        "#a33858",
        6,
        3,
      );
    }
  }
  for (const [p, c] of holes) {
    dot(p, 5.7, "white", c, 1.8);
    dot(p, 2.2, ink);
  }
  for (const { id, drag } of input.points)
    if (drag) {
      const p = screen(shot.points[id]);
      dot(p, dragging === id ? 17 : 13, "#0b7d740e", dragging === id ? "#0c7770" : "#0c777088", 1.6);
      dot(p, 5.5, "white", "#00776a", 2.2);
      objects.push(rect(p, 24, 24));
    }
  if (selected) dot(screen(shot.points[selected]), 19, "#e5af3822", "#bb7113", 1.5);
  if (measure.length) {
    for (const item of measure) dot(screen(item), 5, "#bb6118", "white", 2);
    if (measure.length === 2) {
      const [a, b] = measure;
      dimension(
        screen(a),
        screen(b),
        "#9f4a0b",
        round(Math.hypot(b.x - a.x, b.y - a.y), 5) + " " + input.unit,
        -1,
        0,
      );
    }
  }
  const labels = arrange(
    annotations.sort((a, b) => b.priority - a.priority),
    objects,
    view,
    cache,
  );
  for (const item of labels) {
    const { anchor: p, box: b, lead, c, s, len, radius } = item;
    if (len > radius + 12) {
      const f = radius / len;
      segment(shift(p, (lead.x - p.x) * f, (lead.y - p.y) * f), lead, c + "9c", 1.05);
    }
    box(b, 5, "#fffffff0", c + "2b");
    ctx.font = "600 " + (w < 470 ? 12 : 13) + "px" + font;
    ctx.fillStyle = c;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, b.x + b.w / 2, b.y + b.h / 2 + 1, b.w - 9);
  }
  ctx.restore();
  return labels;
}
