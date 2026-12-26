import { readingText, transitionText as quantityLabel } from "./reading-text.mjs";

// A two-column Sankey diagram. Vertical extents at both ends are set by the
// same flow, not independently rounded weights. The colour identifies the
// origin even where two bundles cross.
function transferLayout(view, shot, n) {
  const { width: w, height: h, screen, scale } = view;
  const cursor = screen(shot.points.cursor);

  const left = screen(shot.points.L0),
    right = screen(shot.points.R0);
  const inset = Math.max(66, Math.min(118, w * 0.235));
  const x0 = Math.max(inset, left.x),
    x1 = Math.min(w - inset, right.x);
  const rowH = Math.min(scale, (cursor.y - 51) / n);
  const y = (i) => cursor.y - 15 - rowH * (n - i - 0.5);
  const bandH = Math.min(64, 0.74 * rowH);
  return { cursor, left, right, x0, x1, y, bandH, rowH };
}

export function transferPick(view, shot, spec, at) {
  const n = spec.labels.length;
  const { x0, x1, y, left, right, rowH, cursor } = transferLayout(view, shot, n);
  if (Math.abs(cursor.y - at.y) < 16 && at.x >= left.x - 8 && at.x <= right.x + 8)
    return { turn: Math.round(spec.steps * Math.max(0, Math.min(1, (at.x - left.x) / (right.x - left.x)))) };
  const i = Math.round((at.y - y(0)) / rowH);
  if (i < 0 || i >= n) return {};
  if (at.x <= x0 + 18) return { key: "L" + i };
  if (at.x >= x1 - 18) return { key: "R" + i };
  return {};
}

export function transferStatus(spec, { vars }, key) {
  const { labels, matrix } = spec;
  if (!vars.turn) return "第 0 步是初始分布。点选下方刻度，查看对应一步的变化。";
  if (!key) return "点左列看去向，点右列看来源。彩带越宽，转移量越大。虚线表示这一步没有流量的通路。";
  const i = Number(key.slice(1));
  const incoming = key[0] === "R";
  const flows = labels.flatMap((label, j) => {
    const origin = incoming ? j : i;
    const fraction = matrix[origin][incoming ? i : j];
    const before = vars["prev" + origin];
    if (!(fraction * before > 0)) return [];
    return [label + " " + quantityLabel(spec, before) + " × " + readingText(100 * fraction) + "%"];
  });
  const amount = vars[(incoming ? "p" : "prev") + i];
  if (!flows.length)
    return "第 " + vars.turn + " 步，" + labels[i] + (incoming ? "没有收到转入量。" : "没有可转移的量。");
  return (
    labels[i] +
    (incoming ? " 的来源" : " 的去向") +
    "　" +
    flows.join(" ＋ ") +
    " ≈ " +
    quantityLabel(spec, amount)
  );
}

export function paintTransition(ctx, view, shot, spec, focus) {
  const { labels, initial, matrix, steps } = spec;
  const { turn } = shot.vars;
  const { width: w, height: h } = view;
  const amount = initial.reduce((a, b) => a + b, 0);
  const tones = ["#137f75", "#3467b4", "#ae581a", "#7253a1", "#bf436f", "#227d9c", "#677826"];
  const { cursor, left, right, x0, x1, y, bandH, rowH } = transferLayout(view, shot, labels.length);
  const n = labels.length;
  if (!turn) focus = undefined;
  const text = (str, x, y, color, size = 12, align = "center", maxW = w) => {
    ctx.textAlign = align;
    ctx.font = "600 " + size + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, maxW);
  };
  const line = (x, yy, to, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.lineTo(to, yy);
    ctx.stroke();
  };
  const label = (v) => quantityLabel(spec, v);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";
  ctx.fillStyle = "#fbfdfc";
  ctx.fillRect(0, 0, w, h);
  const startY = y(0) - rowH / 2 - 12;
  const origin = Math.max(0, turn - 1);
  text(origin ? "第 " + origin + " 步" : "初始分布", x0 - 12, startY, "#546e6d", 12, "right");
  text(turn ? "第 " + turn + " 步" : "初始分布", x1 + 12, startY, "#164b45", 12, "left");
  text(
    focus ? (focus[0] === "R" ? "查看来源" : "查看去向") : turn ? "转移量  →" : "尚未转移",
    (x0 + x1) / 2,
    startY,
    "#627774",
    11,
    "center",
    Math.max(30, x1 - x0 - 18),
  );
  const positions = (side) => labels.map((_, i) => y(i) - (bandH * shot.vars[side + i]) / amount / 2);
  const sources = positions("prev"),
    targets = positions("p");
  if (turn > 0)
    for (const [i, row] of matrix.entries()) {
      for (const [j, share] of row.entries()) {
        if (!share) continue;
        const active = focus === "L" + i || focus === "R" + j;
        const height = (bandH * share * shot.vars["prev" + i]) / amount;
        const a = sources[i],
          b = targets[j],
          span = x1 - x0;
        ctx.beginPath();
        ctx.moveTo(x0, a);
        ctx.bezierCurveTo(x0 + 0.48 * span, a, x1 - 0.48 * span, b, x1, b);
        if (height > 0) {
          ctx.lineTo(x1, b + height);
          ctx.bezierCurveTo(x1 - 0.48 * span, b + height, x0 + 0.48 * span, a + height, x0, a + height);
          ctx.closePath();
          ctx.fillStyle = tones[i] + (focus ? (active ? "c5" : "14") : "7c");
          ctx.fill();
        } else {
          ctx.strokeStyle = tones[i] + (focus && !active ? "0d" : "40");
          ctx.setLineDash([3, 5]);
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        sources[i] += height;
        targets[j] += height;
      }
    }
  for (const [i, title] of labels.entries())
    for (const current of [false, true]) {
      const value = shot.vars[(current ? "p" : "prev") + i];
      const x = current ? x1 : x0,
        mid = y(i),
        edge = x + (current ? 12 : -12);
      const align = current ? "left" : "right",
        span = (current ? w - x : x) - 20;
      if (focus === (current ? "R" : "L") + i) {
        ctx.fillStyle = tones[i] + "18";
        ctx.beginPath();
        ctx.roundRect(current ? x - 6 : x - span - 17, mid - rowH * 0.46, span + 23, rowH * 0.92, 6);
        ctx.fill();
      }
      ctx.fillStyle = tones[i] + "24";
      ctx.fillRect(x - 3, mid - bandH / 2, 6, bandH);
      const fill = (value / amount) * bandH;
      ctx.fillStyle = tones[i];
      ctx.fillRect(x - 3, mid - fill / 2, 6, fill);
      if (rowH >= 34) {
        text(title, edge, mid - 8, "#374f4c", 12, align, span);
        text(label(value), edge, mid + 8, tones[i], 14, align, span);
      } else text(title + "  " + label(value), edge, mid, tones[i], 12, align, span);
    }
  // Keep the live handle registered in world coordinates for pointer drags.
  line(left.x, cursor.y, right.x, "#d7e5e2", 3);
  line(left.x, cursor.y, cursor.x, "#18887a", 3);
  const tick = Math.max(1, Math.ceil((24 * steps) / (right.x - left.x)));
  for (let i = 0; i <= steps; i++) {
    const x = left.x + ((right.x - left.x) * i) / steps;
    if (i === 0 || i === steps || (i % tick === 0 && i <= steps - tick))
      text(i, x, cursor.y + 16, "#617773", 11);
  }
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, 7, 0, 2 * Math.PI);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#08766c";
  ctx.stroke();
  ctx.restore();
  return [];
}
