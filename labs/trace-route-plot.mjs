// The positions depend only on the graph topology. Editing a weight or
// changing extraction order must never move a vertex under the pointer.
const ink = "#243f50",
  slate = "#718893",
  jade = "#0b796a",
  blue = "#305fa6",
  amber = "#ac571c",
  purple = "#75539d";
const font = (size, weight = 650) =>
  weight + " " + size + 'px "Avenir Next","PingFang SC",system-ui,sans-serif';
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const add = (a, b, k = 1) => ({ x: a.x + k * b.x, y: a.y + k * b.y });
const dir = (a, b) => {
  const d = dist(a, b) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
};
const normal = (u) => ({ x: -u.y, y: u.x });
const start = (ctx, p) => ctx.moveTo(p.x, p.y);
const to = (ctx, p) => ctx.lineTo(p.x, p.y);

function positions(s, w, h, r) {
  const { source, target, nodes } = s,
    mid = nodes.filter((x) => x !== source && x !== target);
  const x0 = r + 15,
    y0 = r + 16,
    cx = w / 2,
    cy = h / 2;
  const points = new Map();
  const put = (key, x, y) => points.set(key, { x, y });
  const arc = (k, n, side) => ({
    x: cx - (cx - x0) * Math.cos((Math.PI * k) / n),
    y: cy + side * (cy - y0) * Math.sin((Math.PI * k) / n),
  });
  if (source === target) {
    nodes.forEach((v, i) => {
      const t = (2 * i * Math.PI) / nodes.length;
      put(v, cx - (cx - x0) * Math.cos(t), cy - (cy - y0) * Math.sin(t));
    });
  } else {
    put(source, x0, mid.length === 1 ? h * 0.72 : cy);
    put(target, w - x0, mid.length === 1 ? h * 0.72 : cy);
    const top = Math.ceil(mid.length / 2),
      low = mid.length - top;
    mid.forEach((v, i) => points.set(v, i < top ? arc(i + 1, top + 1, -1) : arc(i - top + 1, low + 1, 1)));
  }
  return points;
}

function curve(A, B, r, paired, c) {
  if (A === B) {
    const u = dir(A, c),
      v = normal(u),
      a = add(add(A, u, r * 0.5), v, -r * 0.87),
      b = add(add(A, u, r * 0.5), v, r * 0.87);
    const m = add(A, u, r + 53),
      p = add(m, v, -r * 1.7),
      q = add(m, v, r * 1.7);
    return Array.from({ length: 36 }, (_, i) => {
      const t = i / 35;
      return mix(mix(mix(a, p, t), mix(p, q, t), t), mix(mix(p, q, t), mix(q, b, t), t), t);
    });
  }
  const d = dist(A, B),
    n = normal(dir(A, B));
  const m = add(mix(A, B, 0.5), n, paired ? Math.min(d * 0.41, 48) : 0);
  const at = (t) => mix(mix(A, m, t), mix(m, B, t), t);
  let lo = 0,
    hi = 0.5;
  for (let i = 0; i < 16; i++) {
    const k = (lo + hi) / 2;
    if (dist(A, at(k)) < r + 2) lo = k;
    else hi = k;
  }
  return Array.from({ length: 37 }, (_, i) => at(hi + ((1 - 2 * hi) * i) / 36));
}
function path(ctx, edge, directed) {
  const { points, color, dash, weight } = edge;
  const head = points.at(-1),
    u = dir(points.at(-3), head),
    v = normal(u),
    len = weight > 2 ? 10 : 8;
  const end = add(head, u, -len * 0.8);
  const trace = (stroke, width, dashes) => {
    ctx.beginPath();
    start(ctx, points[0]);
    for (const p of points.slice(1)) if (!directed || dist(p, head) > len * 0.7) to(ctx, p);
    if (directed) to(ctx, end);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dashes);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  trace("#fcfefd", weight + 3, []);
  trace(color, weight, dash);
  if (directed) {
    const base = add(head, u, -len);
    ctx.beginPath();
    start(ctx, head);
    to(ctx, add(base, v, len * 0.47));
    to(ctx, add(base, v, -len * 0.47));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function placeLabels(ctx, w, h, edges, nodes, r) {
  const labels = [];
  for (const edge of [...edges].sort((a, b) => a.points.length - b.points.length || a.length - b.length)) {
    const text = String(edge.value);
    const size = text.length > 6 ? 11.5 : 13;
    ctx.font = font(size, 670);
    const width = Math.max(26, ctx.measureText(text).width + 13),
      height = 23;
    let best;
    for (const t of [0.5, 0.36, 0.64, 0.24, 0.76, 0.14, 0.86]) {
      const p = edge.points[Math.round(t * (edge.points.length - 1))];
      if (p.x - width / 2 < 3 || p.x + width / 2 > w - 3 || p.y < height / 2 + 2 || p.y + height / 2 > h - 2)
        continue;
      if (
        labels.some(
          (l) => Math.abs(p.x - l.x) < (l.width + width) / 2 + 4 && Math.abs(p.y - l.y) < height + 4,
        )
      )
        continue;
      if (
        [...nodes.values()].some(
          (q) =>
            Math.hypot(
              Math.max(0, Math.abs(p.x - q.x) - width / 2),
              Math.max(0, Math.abs(p.y - q.y) - height / 2),
            ) <
            r + 5,
        )
      )
        continue;
      let cost = Math.abs(t - 0.5) * 20;
      for (const segment of edges) {
        if (segment === edge) continue;
        if (
          segment.points.some(
            (q) => Math.abs(q.x - p.x) < width / 2 + 4 && Math.abs(q.y - p.y) < height / 2 + 4,
          )
        )
          cost += 20;
      }
      if (!best || best.cost > cost) best = { x: p.x, y: p.y, width, height, size, cost, id: edge.id, text };
    }
    if (best) labels.push(best);
  }
  return labels;
}

function highlight(s, route, u, v) {
  return route?.some(
    (node, i) =>
      i > 0 && ((node === v && route[i - 1] === u) || (!s.directed && node === u && route[i - 1] === v)),
  );
}
export function paintRoute(ctx, w, h, frame, editing, alternative) {
  const { source: s, route, current, order, events } = frame;
  const r = Math.max(14, Math.min(22, (w - 72) / (2.4 * Math.ceil(s.nodes.length / 2)), h / 10));
  const nodes = positions(s, w, h, r),
    c = { x: w / 2, y: h / 2 };
  const edges = s.edges.map(([u, v, value], id) => {
    const A = nodes.get(u),
      B = nodes.get(v);
    const paired = s.directed && s.edges.some(([a, b]) => a === v && b === u);
    const points = curve(A, B, r, paired, c);
    const active = highlight(s, route, u, v),
      alt = highlight(s, alternative, u, v);
    const recent = events.find((e) => e.edge === id);
    const color = active
      ? jade
      : alt
        ? purple
        : recent?.result === "better"
          ? blue
          : recent?.result === "equal"
            ? purple
            : slate;
    return {
      id,
      points,
      length: dist(A, B),
      value,
      color,
      dash: !active && alt ? [6, 5] : [],
      weight: active ? 3.1 : alt ? 2.55 : recent ? 2 : 1.4,
    };
  });
  ctx.save();
  ctx.fillStyle = "#fbfdfd";
  ctx.fillRect(0, 0, w, h);
  ctx.lineJoin = ctx.lineCap = "round";
  for (const e of [...edges].sort((a, b) => a.weight - b.weight)) path(ctx, e, s.directed);
  const labels = placeLabels(ctx, w, h, edges, nodes, r);
  for (const { x, y, text, width, height, id, size } of labels) {
    const e = edges[id],
      chosen = id === editing;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, 6);
    ctx.fillStyle = chosen ? "#fff1d9" : "#fff";
    ctx.fill();
    ctx.strokeStyle = chosen ? amber : e.weight > 2 ? e.color : "#bfd0d5";
    ctx.lineWidth = chosen ? 1.6 : 1;
    ctx.stroke();
    ctx.fillStyle = chosen ? amber : e.weight > 2 ? e.color : ink;
    ctx.font = font(size, 670);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.4);
  }
  const aliases = [];
  for (const [i, name] of s.nodes.entries()) {
    const { x, y } = nodes.get(name),
      now = current === name,
      fixed = order.includes(name),
      onRoute = route.includes(name);
    const fg = now ? "#fff" : fixed || onRoute ? jade : ink;
    if (now || onRoute) {
      ctx.fillStyle = now ? "#dce8f7" : "#dcf1eb";
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = now ? blue : fixed ? "#e1f3ee" : "#fff";
    ctx.fill();
    ctx.strokeStyle = now ? blue : fixed || onRoute ? jade : "#75919d";
    ctx.lineWidth = now ? 2.4 : 1.8;
    ctx.stroke();
    ctx.font = font(r > 18 ? 15 : 13, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fg;
    const label = ctx.measureText(name).width <= r * 1.72 ? name : "#" + (i + 1);
    aliases.push(label);
    ctx.fillText(label, x, y + 0.4);
  }
  ctx.restore();
  return { labels, aliases };
}
