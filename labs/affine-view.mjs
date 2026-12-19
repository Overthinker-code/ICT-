import { afNumber as show } from "./affine-model.mjs";

const ink = "#234549",
  label = "#537071",
  grid = "#dce8e6",
  jade = "#007567",
  blue = "#3768b3",
  amber = "#b05c27";
export const colors = [jade, blue];
const pair = (x, y) => "(" + show(x) + ", " + show(y) + ")";
function extent(values) {
  let l = Math.min(0, ...values),
    r = Math.max(0, ...values);
  if (l === r) {
    l -= 1;
    r += 1;
  }
  const padding = (r - l) * 0.13;
  return [l - padding, r + padding];
}
function ticks([min, max], limit) {
  const increment = (max - min) / limit;
  const pow = 10 ** Math.floor(Math.log10(increment));
  const dx = [1, 2, 2.5, 5, 10].find((x) => x * pow >= increment) * pow;
  const marks = [];
  if (Number.isFinite(dx) && dx > 0)
    for (let i = Math.ceil(min / dx); i * dx <= max && marks.length < 30; i++) marks.push(i * dx);
  return marks;
}
// Keep a fixed camera when a line becomes parallel or passes through an
// axis. Off-screen intersections are reported numerically without changing
// the scale by orders of magnitude while the pointer is moving.
export function affineBounds(model) {
  const { min, max } = model.control;
  if (model.map) {
    const ends = [min, max].map((u) => model.frame({ u }).read.y);
    if (model.inverse) {
      const all = extent([min, max, ...ends]);
      return [all, all];
    }
    return [extent([min, max]), extent(model.composition ? [...ends, min, max] : ends)];
  }
  const probes = model.references.map((u) => model.frame({ u }));
  if (model.wedge) {
    const { baseline } = model;
    const maxQ = Math.max(baseline.x, ...probes.map((f) => f.read.x));
    const x = maxQ * 1.33;
    const range = extent([
      baseline.b,
      baseline.y,
      ...probes.flatMap((f) => [f.read.y, f.read.net, f.series[0].b]),
    ]);
    return [[-x * 0.035, x], range];
  }
  if (model.triangle) {
    const roots = probes
      .map((f) => f.read.root)
      .filter(Number.isFinite)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    const ref = Math.max(1e-6, Math.abs(roots[Math.floor(roots.length / 2)] ?? 1));
    const useful = roots.filter((r) => Math.abs(r) <= ref * 8 || r === model.initial.read.root);
    const offsets = probes.map((f) => f.read.b);
    // Keep the two axis intercepts on screen without letting one almost
    // horizontal asymptote shrink every other state.
    if (useful.length && useful.some((n) => n !== 0)) return [extent(useful), extent(offsets)];
  }
  const offsets = probes.flatMap((f) => f.series.map((l) => l.b));
  const size = Math.max(1, ...offsets.map(Math.abs)),
    steepness = Math.max(1, ...probes.flatMap((f) => f.series.map((l) => Math.abs(l.m))));
  let x;
  if (model.pair) {
    const xs = probes
      .map((f) => f.read.x)
      .filter(Number.isFinite)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    const bound = Math.max(size / steepness, Math.abs(xs[Math.floor(xs.length / 2)] ?? 1));
    x = extent([bound * 0.4, ...xs.filter((v) => Math.abs(v) <= bound * 3.2)]);
    if (!xs.length || Math.max(...xs.map(Math.abs)) < 1e-8) x = extent([-bound, bound]);
  } else {
    const bound = (2.5 * size) / Math.sqrt(steepness);
    x = extent([-bound, bound]);
  }
  const values = probes.flatMap((f) => f.series.flatMap((l) => x.map((v) => l.m * v + l.b)));
  if (!model.pair) values.push(size, -size);
  return [x, extent(values)];
}

export function drawAffine(ctx, w, h, frame, model, bounds, ghost) {
  const { map, inverse, axes, initial, control } = model;
  const [xx, yy] = bounds,
    { series, read } = frame;
  if (w < 120 || h < 120) return;
  let left = w < 405 ? 52 : 67,
    top = 22,
    W = w - left - 26,
    H = h - top - 44;
  if (inverse) {
    const side = Math.min(W, H);
    left += (W - side) / 2;
    top += (H - side) / 2;
    W = H = side;
  }
  const right = left + W,
    bottom = top + H;
  const sx = W / (xx[1] - xx[0]),
    sy = H / (yy[1] - yy[0]);
  const X = (n) => left + (n - xx[0]) * sx,
    Y = (n) => bottom - (n - yy[0]) * sy;
  const contains = (x, y) => x >= xx[0] && x <= xx[1] && y >= yy[0] && y <= yy[1];
  const segment = (a, b, c, d, color, width = 1, dashes = []) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dashes);
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const line = (p, q, ...rest) => segment(X(p[0]), Y(p[1]), X(q[0]), Y(q[1]), ...rest);
  const text = (s, x, y, align = "center", color = label, size = 12, bold = false, max = 72) => {
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.font = (bold ? "600 " : "400 ") + size + 'px "Avenir Next", system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, max);
  };
  const dot = (x, y, color, r = 4.7) => {
    ctx.beginPath();
    ctx.arc(X(x), Y(y), r, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  if (model.quadrant) {
    const q = model.quadrant,
      west = q === 2 || q === 3,
      north = q <= 2;
    const xa = west ? left : X(0),
      xb = west ? X(0) : right,
      ya = north ? top : Y(0),
      yb = north ? Y(0) : bottom;
    const hit = frame.quadrants.includes(q);
    ctx.fillStyle = hit ? "#dff4ed" : "#f4f1ea";
    ctx.fillRect(xa, ya, xb - xa, yb - ya);
    if (xb - xa > 58 && yb - ya > 45)
      text(
        ["", "Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"][q],
        west ? xa + 19 : xb - 19,
        north ? ya + 20 : yb - 20,
        "center",
        hit ? "#82b8aa" : "#b9b39f",
        19,
        true,
      );
  }
  for (const n of ticks(xx, Math.max(3, Math.floor(W / 63)))) {
    segment(X(n), top, X(n), bottom, n === 0 ? "#7d9899" : grid, n === 0 ? 1.4 : 0.85);
    text(show(n), X(n), bottom + 14, "center", label, 11.5, false, 52);
  }
  for (const n of ticks(yy, Math.max(3, Math.floor(H / 39)))) {
    segment(left, Y(n), right, Y(n), n === 0 ? "#7d9899" : grid, n === 0 ? 1.4 : 0.85);
    text(show(n), left - 9, Y(n), "right", label, 11.5, false, left - 14);
  }
  text(axes[1], left, 10, "left", ink, 12, true, W);
  text(axes[0], right, bottom + 33, "right", ink, 12, true, W);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, W, H);
  ctx.clip();
  const domain = map ? [control.min, control.max] : model.wedge ? [0, xx[1]] : xx;
  const plot = ({ m, b }, i, draft = false) => {
    const points = domain.map((x) => [x, m * x + b]);
    const c = colors[i];
    if (draft) {
      line(...points, c + "68", 1.65, [5, 5]);
      return;
    }
    line(...points, c, 2.9);
    if (map) {
      points.forEach(([x, y]) => dot(x, y, c, 4));
      if (inverse) {
        line(...points.map(([x, y]) => [y, x]), blue, 2.8);
        points.forEach(([x, y]) => dot(y, x, blue, 4));
      }
    }
  };
  if (model.composition) {
    line([xx[0], xx[0]], [xx[1], xx[1]], blue, 1.9, [7, 4]);
    const u = model.composition.fixed;
    if (u !== undefined) {
      dot(u, u, blue, 6.2);
      dot(u, u, "white", 3.4);
    }
    const { x, y } = read;
    if (Math.abs(Y(x) - Y(y)) > 3) {
      line([x, x], [x, y], amber, 2.8);
      dot(x, x, blue, 4);
    }
  }
  if (model.triangle) {
    function shade(m, draft) {
      if (!m.area) return;
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      ctx.lineTo(X(m.root), Y(0));
      ctx.lineTo(X(0), Y(m.b));
      ctx.closePath();
      ctx.fillStyle = draft ? "#3267ac16" : "#018a7526";
      ctx.fill();
      ctx.strokeStyle = draft ? "#3f6ca890" : "#007866a8";
      ctx.lineWidth = 1.8;
      if (draft) ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (draft || !contains(m.root, 0)) return;
      const width = Math.abs(m.root * sx),
        height = Math.abs(m.b * sy);
      if (width >= 135 && height >= 94)
        text("S = " + show(m.area), X(m.root * 0.31), Y(m.b * 0.3), "center", jade, 14, true, width * 0.46);
    }
    if (ghost && frame.u !== initial.u) shade(initial.read, true);
    shade(read, false);
  }
  if (inverse) line([xx[0], xx[0]], [xx[1], xx[1]], "#708785", 1.3, [5, 5]);
  if (model.wedge) {
    const base = model.baseline;
    plot(base, 1, true);
    if (ghost && frame.u) {
      line([0, base.y], [base.x, base.y], "#738c8f", 1.3, [4, 4]);
      dot(base.x, base.y, "#758887", 4.2);
    }
  } else if (ghost && !model.composition) initial.series.forEach((l, i) => plot(l, i, true));
  if (
    model.pair &&
    !model.wedge &&
    initial.read.x != null &&
    ghost &&
    frame.u !== initial.u &&
    contains(initial.read.x, initial.read.y)
  )
    dot(initial.read.x, initial.read.y, "#8e9c9a", 4);
  series.forEach((l, i) => plot(l, i));
  const { x, y } = read;
  const guide = (x, y, color) => {
    if (!contains(x, y)) return;
    line([x, 0], [x, y], color, 1.23, [4, 4]);
    line([0, y], [x, y], color, 1.23, [4, 4]);
    dot(x, y, color);
  };
  if (inverse) {
    line([x, y], [y, x], amber, 1.7, [3, 4]);
    guide(y, x, blue);
  }
  if (model.wedge && frame.u) {
    guide(x, read.net, blue);
    line([x, y], [x, read.net], amber, 4.3);
    dot(x, read.net, blue, 5.6);
    line([0, y], [x, y], jade, 1.25, [3, 4]);
    dot(x, y, jade, 5.6);
  } else if (contains(x, y)) guide(x, y, amber);
  if (frame.mode === "line") {
    dot(0, read.b, jade, 5);
    if (contains(read.root, 0) && Math.abs(read.root) * sx > 10) dot(read.root, 0, amber);
  }
  ctx.restore();
  // Select a draggable point where dy/du has high magnitude. Latching its
  // x coordinate on pointerdown avoids moving the target underneath a drag.
  let handle;
  if (map) handle = { x: X(x), y: Y(y), mapping: true };
  else {
    let best = 0;
    for (let j = 0; j < model.lines.length; j++) {
      const { m, b } = model.lines[j];
      for (let i = 1; i < 20; i++) {
        const a = xx[0] + ((xx[1] - xx[0]) * i) / 20,
          c = series[j].m * a + series[j].b;
        const sensitivity = m[1] * a + b[1];
        if (Y(c) < top + 11 || Y(c) > bottom - 11 || Math.abs(sensitivity) < 1e-11) continue;
        const space = Number.isFinite(x) ? Math.min(1, Math.hypot(X(x) - X(a), Y(y) - Y(c)) / 62) : 1;
        const score = Math.abs(sensitivity) * space * (1 - Math.abs(i - 11) / 20);
        if (score > best) {
          best = score;
          handle = { x: X(a), y: Y(c), offset: m[0] * a + b[0], sensitivity, color: colors[j] };
        }
      }
    }
  }
  if (handle) {
    const c = handle.color ?? jade;
    const dotAt = (r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(handle.x, handle.y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    dotAt(13, c + "24");
    dotAt(9, "#fff");
    dotAt(7.3, c);
    dotAt(3.3, "#fff");
  }
  if (contains(x, y)) {
    const s = pair(x, y),
      length = Math.min(W - 10, 16 + Math.max(76, s.length * 7));
    const alignRight = X(x) > left + W * 0.55;
    const candidates = [];
    for (const dx of [alignRight ? -length - 12 : 12, alignRight ? 12 : -length - 12])
      for (const dy of [-37, 11]) {
        const tx = Math.max(left + 3, Math.min(right - length - 3, X(x) + dx)),
          ty = Y(y) + dy;
        if (ty < top + 1 || ty + 26 > bottom - 1) continue;
        const near = (x, y) => x > tx - 9 && x < tx + length + 9 && y > ty - 9 && y < ty + 35;
        if (handle && near(handle.x, handle.y)) continue;
        if (inverse && near(X(y), Y(x))) continue;
        if (model.wedge && near(X(x), Y(read.net))) continue;
        if (model.composition && near(X(x), Y(x))) continue;
        const occupied = model.composition ? [...series, { m: 1, b: 0 }] : series;
        const freespace = occupied.reduce(
          (acc, l) =>
            Math.min(acc, Math.abs(Y(l.m * (xx[0] + (tx + length / 2 - left) / sx) + l.b) - (ty + 13))),
          Infinity,
        );
        candidates.push({ tx, ty, freespace });
      }
    const choice = candidates.sort((a, b) => b.freespace - a.freespace)[0];
    if (choice) {
      const { tx, ty } = choice;
      ctx.beginPath();
      ctx.roundRect(tx, ty, length, 26, 6);
      ctx.fillStyle = "#fffcf6f2";
      ctx.fill();
      ctx.strokeStyle = "#eddac7";
      ctx.lineWidth = 1;
      ctx.stroke();
      text(s, tx + length / 2, ty + 13, "center", "#8c471e", 12, true, length - 8);
    }
  }
  ctx.restore();
  return { handle, left, top, W, H, sx, sy, inside: contains(x, y), xx, yy };
}
