import { cellLimits, occlusion, orthographic } from "./stage-projections-model.mjs";

const ink = "#183c48",
  soft = "#59727a",
  blue = "#315f9a",
  jade = "#0b786c",
  gold = "#985414";
const font = ' "Avenir Next","PingFang SC",system-ui,sans-serif';
const clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const point = (x, y) => ({ x, y });
const rect = (x, y, w, h) => ({ x, y, w, h });
const inBox = (p, b) => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h;

// Front and plan view share the x scale. The front row is at the bottom
// of the plan and at the left edge of the right-hand view.
export function projectionLayout(w, h, cols, rows, peak) {
  const high = Math.max(peak, 1),
    compact = w < 565;
  const solid = compact
    ? rect(0, 0, w, h - Math.min(h * 0.58, Math.max(170, 66 + 14 * Math.max(high, rows))))
    : rect(0, 0, Math.round(w * 0.49), h);
  const panel = compact ? rect(0, solid.h, w, h - solid.h) : rect(solid.w, 0, w - solid.w, h);
  const sections = compact ? [cols, rows, cols] : [cols, rows];
  const gap = compact ? 13 : 28,
    minSlot = compact ? 50 : 80,
    margin = compact ? 9 : 16;
  const available = panel.w - 2 * margin - gap * (sections.length - 1);
  const widths = (u) => sections.map((n) => Math.max(minSlot, n * u));
  const room = (u) => widths(u).reduce((a, b) => a + b, 0);
  let u = Math.max(
    2,
    Math.min(
      55,
      available / sections.reduce((a, b) => a + b, 0),
      compact ? (panel.h - 68) / Math.max(high, rows) : (panel.h - 145) / (high + rows),
    ),
  );
  while (u > 2 && room(u) > available + 0.1) u -= 0.25;
  const slots = widths(u);
  const start = panel.x + margin + (available - room(u)) / 2;
  const centres = slots.map(
    (size, i) => start + size / 2 + slots.slice(0, i).reduce((n, s) => n + s + gap, 0),
  );
  const slack = compact ? 0 : Math.max(0, panel.h - 145 - (high + rows) * u);
  const base = compact ? h - 24 : 54 + slack * 0.27 + u * high;
  const block = (cx, n, m, y) => rect(cx - (u * n) / 2, y - u * m, n * u, m * u);
  const front = block(centres[0], cols, high, base),
    right = block(centres[1], rows, high, base);
  const top = block(compact ? centres[2] : centres[0], cols, rows, compact ? base : h - 33 - slack * 0.23);
  return { solid, panel, compact, u, front, right, top, base, centres, slots };
}

function pen(ctx) {
  function text(label, x, y, size = 12, color = ink, weight = 550, align = "center", maxWidth = 1000) {
    ctx.font = weight + " " + size + "px" + font;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(label, x, y, maxWidth);
  }
  function line(a, b, c, t = 1, dash = []) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.setLineDash(dash);
    ctx.strokeStyle = c;
    ctx.lineWidth = t;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function path(nodes, fill, edge, weight = 1) {
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (const p of nodes.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (edge) {
      ctx.lineWidth = weight;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  }
  function box({ x, y, w, h }, fill, edge, border = 1, r = 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (edge) {
      ctx.lineWidth = border;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  }
  function gradient(x1, y1, x2, y2, a, b) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  return { text, line, path, box, gradient };
}

const faces = {
  front: ["#bddafb", "#82add9", "#356599"],
  right: ["#82c5c0", "#52a7a0", "#286d70"],
  top: ["#ffffff", "#d3e8ef", "#497680"],
  back: ["#b6cde0", "#86a8c0", "#456781"],
  left: ["#9dcac5", "#629f9b", "#356e71"],
  activeFront: ["#ffcd78", "#eca343", "#a86425"],
  activeRight: ["#eba54e", "#d88832", "#9d5522"],
  activeTop: ["#fff0bf", "#ffd580", "#b56c26"],
};
function drawSolid(ctx, b, grid, pick, heading, hits, xray, unique) {
  const { text, line, path, gradient } = pen(ctx);
  const { x: cos, y: sin } = heading;
  const rows = grid.length,
    cols = grid[0].length,
    max = Math.max(1, ...grid.flat());
  const compact = b.h < 290,
    pad = compact ? 14 : 23;
  const pitch = (31 * Math.PI) / 180,
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const diagonal = Math.hypot(cols, rows);
  const scale = Math.min(
    (b.w - 2 * pad) / diagonal,
    (b.h - (compact ? 76 : 96)) / (sp * diagonal + max * cp),
    120,
  );
  const centre = point(b.x + b.w / 2, b.y + b.h / 2 + (compact ? 4 : 2));
  const project = (x, y, z) => {
    const u = x - cols / 2,
      v = y - rows / 2;
    return point(
      centre.x + scale * (u * cos + v * sin),
      centre.y + scale * ((u * sin - v * cos) * sp - (z - max / 2) * cp),
    );
  };
  const tile = (x, y, z, w = 1, d = 1) => [
    project(x, y, z),
    project(x + w, y, z),
    project(x + w, y + d, z),
    project(x, y + d, z),
  ];
  const depth = (x, y, z) => (x * sin - y * cos) * cp + z * sp;
  const plate = tile(0, 0, 0, cols, rows);
  const rim = plate.map((p) => point(p.x, p.y + clip(0.09 * scale, 2, 6)));
  ctx.save();
  ctx.shadowBlur = 18;
  ctx.shadowColor = "#214c5235";
  ctx.shadowOffsetY = 6;
  path(rim, "#bfd0d4");
  ctx.restore();
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    path(
      [plate[i], plate[j], rim[j], rim[i]],
      i === 0 ? "#91adca" : i === 1 ? "#78b5ad" : "#a2b6bd",
      "#7a959925",
    );
  }
  path(plate, "#e8f0f2", "#9fb8bd", 1.3);
  const cubes = [];
  const sx = sin >= 0 ? 1 : -1,
    sy = cos >= 0 ? -1 : 1;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const index = y * cols + x,
        n = grid[y][x],
        active = pick === index;
      const base = tile(x, y, 0);
      path(
        base,
        active ? "#ffebba" : (x + y) % 2 ? "#e8f1f3" : "#f3f8f9",
        active ? "#b5762f" : "#a1b9c1",
        active ? 1.7 : 1,
      );
      hits.push({ index, nodes: base });
      for (let z = 0; z < n; z++) {
        const top = z === n - 1;
        const sideX = Math.abs(sin) > 1e-7 && ((xray && active) || z >= (grid[y][x + sx] ?? 0));
        const sideY = Math.abs(cos) > 1e-7 && ((xray && active) || z >= (grid[y + sy]?.[x] ?? 0));
        if (top || sideX || sideY)
          cubes.push({ index, x, y, z, top, sideX, sideY, active, order: depth(x, y, z) });
      }
    }
  // With a parallel camera these axis-aligned unit cells can be painted
  // back to front. Internal faces are culled, even against a taller stack.
  cubes.sort((a, b) => (xray && a.active !== b.active ? (a.active ? 1 : -1) : a.order - b.order));
  const outline = clip(scale * 0.022, 0.65, 1.3);
  for (const { index, x, y, z, top, sideX, sideY, active } of cubes) {
    ctx.globalAlpha = xray && !active ? 0.24 : 1;
    const draw = (nodes, key) => {
      const [a, b, edge] = faces[key];
      const [p, q, r] = nodes;
      path(nodes, gradient(p.x, p.y, r.x, r.y, a, b), edge, outline);
      if (scale > 18) {
        const mid = point((p.x + r.x) / 2, (p.y + r.y) / 2);
        const inside = (t) => point(t.x + ((mid.x - t.x) * 1.8) / scale, t.y + ((mid.y - t.y) * 1.8) / scale);
        line(inside(p), inside(q), "#ffffffa8", outline * 0.9);
      }
      hits.push({ index, nodes });
    };
    if (sideX) {
      const a = x + Number(sx > 0);
      draw(
        [project(a, y, z + 1), project(a, y + 1, z + 1), project(a, y + 1, z), project(a, y, z)],
        active ? "activeRight" : sx > 0 ? "right" : "left",
      );
    }
    if (sideY) {
      const a = y + Number(sy > 0);
      draw(
        [project(x, a, z + 1), project(x + 1, a, z + 1), project(x + 1, a, z), project(x, a, z)],
        active ? "activeFront" : sy < 0 ? "front" : "back",
      );
    }
    if (top) draw(tile(x, y, z + 1), active ? "activeTop" : "top");
  }
  ctx.globalAlpha = 1;
  const selectedX = pick % cols,
    selectedY = Math.floor(pick / cols);
  if (xray && !grid[selectedY][selectedX]) {
    const nodes = tile(selectedX, selectedY, 0);
    path(nodes, "#ffdf9a", "#a8611d", 1.8);
    hits.push({ index: pick, nodes });
  }
  text("立体图", b.x + 16, b.y + 20, 14, ink, 700, "left");
  text(
    unique ? "拖动旋转 · 点选一格" : "横拖旋转 · 竖拖增减",
    b.x + 70,
    b.y + 20,
    11.5,
    soft,
    500,
    "left",
    b.w - 162,
  );
  const obscured = occlusion(grid, pick);
  if (xray || obscured.front || obscured.right)
    text(
      xray ? "浅色积木仍计入总数" : "虚框表示被遮挡的部分",
      b.x + b.w - 14,
      b.y + b.h - 15,
      11.5,
      soft,
      540,
      "right",
    );
  // Compass labels rotate with the object; changing the view does not
  // silently mirror the given silhouettes.
  const origin = point(b.x + 39, b.y + b.h - (compact ? 26 : 35));
  for (const [tx, ty, label, color] of [
    [-sin, cos * sp, "前", blue],
    [cos, sin * sp, "右", jade],
  ]) {
    const len = Math.hypot(tx, ty),
      u = tx / len,
      v = ty / len,
      r = compact ? 11 : 16;
    const at = (a, side = 0) => point(origin.x + u * a - v * side, origin.y + v * a + u * side);
    line(origin, at(r), color, 1.5);
    path([at(r - 4, 2.2), at(r + 1), at(r - 4, -2.2)], color);
    text(label, at(r + 10).x, at(r + 10).y, 11, color, 650);
  }
  return scale * cp;
}

function drawViews(ctx, layout, protocol, grid, pick, tiles) {
  const { text, box, line, path } = pen(ctx);
  const baseline = protocol.plans?.[protocol.initial]?.heights;
  const { u, front, right, top, compact, panel, centres, slots, base } = layout;
  const { x, y, height, min, max } = cellLimits(protocol, grid, pick);
  const hidden = occlusion(grid, pick),
    projected = orthographic(grid);
  const labelSize = compact ? 12 : 13;
  const gridEdge = "#d6e3e7";
  const titleY = panel.y + (compact ? 17 : 22);
  const numberSize = clip(u * 0.43, 10, 14);
  const silhouette = (b, values, selected, label, tint, edge, side) => {
    const center = b.x + b.w / 2;
    text(label, center, titleY, labelSize, side ? jade : blue, 680);
    for (const [col, n] of values.entries()) {
      const left = b.x + col * u;
      const blocked = side ? hidden.right : hidden.front;
      for (let z = 0; z < b.h / u - 0.5; z++) {
        const filled = z < n,
          hot = col === selected && z < height && z >= blocked;
        const q = rect(left, base - (z + 1) * u, u, u);
        box(
          q,
          hot ? "#ffe3a7" : filled ? tint : "#f8fbfc",
          hot ? "#bb7e38" : filled ? edge : gridEdge,
          filled ? 1.1 : 0.8,
        );
      }
      const cy = base - n * u;
      if (col === selected) {
        if (height > blocked)
          box(
            rect(left + 0.6, base - height * u + 0.6, u - 1.2, (height - blocked) * u - 1.2),
            null,
            "#b16c20",
            1.9,
          );
        if (blocked) {
          const inset = Math.min(u * 0.16, 3.5);
          ctx.setLineDash(u > 24 ? [4, 3] : [2, 2]);
          box(
            rect(left + inset, base - blocked * u + inset, u - 2 * inset, blocked * u - 2 * inset),
            null,
            "#9d541a",
            1.7,
          );
          ctx.setLineDash([]);
        }
        if (!height) line(point(left + 2, base - 1), point(left + u - 2, base - 1), "#cd8730", 2.8);
      }
      text(String(n), left + u / 2, cy - 9, numberSize, side ? jade : blue, 700, "center", u + 1);
    }
    line(point(b.x - 2, base + 0.5), point(b.x + b.w + 2, base + 0.5), "#8099a1", 1.1);
    if (side) {
      text("前", b.x, base + 12, 10.5, soft);
      text("后", b.x + b.w, base + 12, 10.5, soft);
    }
  };
  if (!compact) {
    for (let x = 0; x <= protocol.front.length; x++) {
      const edge = front.x + x * u;
      line(point(edge, base + 4), point(edge, top.y - 29), "#a9bfc88c", 0.9, [3, 4]);
    }
    for (let z = 1; z <= Math.max(...protocol.front); z++) {
      const y = base - z * u;
      line(point(front.x + front.w + 4, y), point(right.x - 4, y), "#b6cad18a", 0.9, [3, 4]);
    }
  }
  silhouette(front, projected.front, x, "正视图", "#c9dff8", "#729bd2", false);
  silhouette(right, projected.right, y, "右视图", "#c0e7df", "#68ac9f", true);
  text(
    compact ? "俯视图" : "俯视图 · 堆高",
    top.x + top.w / 2,
    compact ? titleY : top.y - 17,
    labelSize,
    ink,
    670,
  );
  for (const [row, r] of grid.entries())
    for (const [col, n] of r.entries()) {
      const index = row * r.length + col;
      const b = rect(top.x + col * u, top.y + top.h - (row + 1) * u, u, u);
      const selected = index === pick;
      const forbidden = protocol.top?.[row][col] === 0;
      const fill = selected ? "#ffdfa2" : n ? "#dfefee" : forbidden ? "#f0f3f4" : "#fbfdfe";
      box(b, fill, "#a1bac0", 1);
      if (forbidden) {
        const d = u * 0.25;
        line(point(b.x + d, b.y + d), point(b.x + u - d, b.y + u - d), "#b6c6ca", 1.35);
        line(point(b.x + d, b.y + u - d), point(b.x + u - d, b.y + d), "#b6c6ca", 1.35);
      } else
        text(
          String(n),
          b.x + u / 2,
          b.y + u / 2 + 0.5,
          clip(u * 0.45, 10, 17),
          selected ? gold : n ? ink : "#91a7b0",
          650,
          "center",
          u - 1,
        );
      const before = baseline?.[row]?.[col];
      if (before != null && before !== n) {
        // Changes are encoded by both colour and direction, independently
        // of the orange selection. Leave the absolute height unobscured.
        const a = n > before ? 1 : -1;
        const colour = a > 0 ? "#097761" : "#79509b";
        if (u < (n >= 10 ? 31 : 24)) {
          const y = b.y + (a > 0 ? 2.5 : u - 2.5);
          line(point(b.x + u * 0.32, y), point(b.x + u * 0.68, y), colour, 1.6);
        } else {
          const size = Math.min(10, u * 0.23);
          const cx = b.x + u - size * 0.55 - 2.5;
          const cy = b.y + 2.5 + size * 0.55;
          path(
            [point(cx, cy - a * size * 0.55), point(cx + size * 0.55, cy + a * size * 0.4),
              point(cx - size * 0.55, cy + a * size * 0.4)],
            colour,
          );
        }
      }
      tiles[index] = b;
    }
  const active = tiles[pick];
  box(rect(active.x + 1, active.y + 1, u - 2, u - 2), null, "#b16a1d", 2, Math.min(3, u * 0.13));
  text(compact ? "前" : "前排", top.x + top.w / 2, top.y + top.h + 13, 11, soft, 550);
  if (!compact) {
    const cx = centres[1],
      cy = top.y + top.h / 2;
    text("选中格", cx, cy - 27, 12, gold, 650);
    text("第 " + (y + 1) + " 排 · 第 " + (x + 1) + " 列", cx, cy - 5, 12, ink, 550, "center", slots[1] + 9);
    text(
      min === max ? "固定 " + height + " 层" : "可调 " + min + " – " + max + " 层",
      cx,
      cy + 20,
      13,
      jade,
      650,
      "center",
      slots[1] + 10,
    );
  }
}

export function paintProjections(ctx, w, h, p, grid, shot, xray = false) {
  const layout = projectionLayout(w, h, p.front.length, p.right.length, Math.max(...p.front));
  const { solid, compact } = layout;
  const { gradient, box, line } = pen(ctx);
  const hits = [],
    tiles = [];
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  box(rect(0, 0, w, h), "#fff");
  box(solid, gradient(0, 0, solid.w, solid.h, "#fbfefe", "#edf5f6"));
  for (let x = 14; x < solid.w; x += 23)
    for (let y = 43; y < solid.h - 9; y += 23) {
      ctx.fillStyle = "#bfd8db70";
      ctx.fillRect(x, y, 1.25, 1.25);
    }
  const layerPixels = drawSolid(ctx, solid, grid, shot.vars.cell, shot.points.heading, hits, xray, p.unique);
  if (compact) line(point(0, solid.h), point(w, solid.h), "#d4e3e7");
  else line(point(solid.w, 0), point(solid.w, h), "#d4e3e7");
  drawViews(ctx, layout, p, grid, shot.vars.cell, tiles);
  ctx.restore();
  return { layout, hits, tiles, layerPixels };
}

function contains(nodes, p) {
  let sign;
  for (const [i, a] of nodes.entries()) {
    const b = nodes[(i + 1) % nodes.length];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(cross) < 1e-6) continue;
    if (sign != null && sign !== Math.sign(cross)) return false;
    sign = Math.sign(cross);
  }
  return !!sign;
}

export function hitProjection(view, p, grid, selected) {
  const {
    layout: { solid, front, right, u },
    hits,
    tiles,
  } = view;
  if (inBox(p, solid)) {
    for (let i = hits.length - 1; i >= 0; i--) if (contains(hits[i].nodes, p)) return hits[i].index;
    return -1;
  }
  const tile = tiles.findIndex((b) => inBox(p, b));
  if (tile >= 0) return tile;
  // When multiple equally tall stacks overlap, repeated taps cycle them.
  const candidates = [];
  const cols = grid[0].length;
  for (const b of [front, right]) {
    if (!inBox(p, b)) continue;
    const col = Math.min(Math.floor((p.x - b.x) / u + 0.000001), Math.round(b.w / u) - 1);
    const row = b === front ? grid.map((r) => r[col]) : grid[col];
    const max = Math.max(...row);
    for (const [i, h] of row.entries())
      if (h === max) candidates.push(b === front ? i * cols + col : col * cols + i);
  }
  return candidates.length ? candidates[(candidates.indexOf(selected) + 1) % candidates.length] : -1;
}
