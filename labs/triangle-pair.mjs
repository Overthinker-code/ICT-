export function triangleReadings({ triBase, triHeight, apexRatio, joining }) {
  if (
    !(
      triBase >= 1 &&
      triBase <= 20 &&
      triHeight >= 1 &&
      triHeight <= 20 &&
      apexRatio >= -40 &&
      apexRatio <= 140 &&
      joining >= 0 &&
      joining <= 100
    )
  )
    return null;
  const pairArea = triBase * triHeight;
  return { area: pairArea / 2, pairArea };
}

// Turning the first piece around the midpoint of BC sends A to B+C-A.
// Slide that rigid copy in from the right; its area never changes.
export function trianglePoints({ triBase: b, triHeight: h, apexRatio, joining }) {
  const x = (b * apexRatio) / 100;
  const gap = b * 0.28 * (1 - joining / 100);
  return [
    [
      [0, 0],
      [b, 0],
      [x, h],
    ],
    [
      [x + b + gap, h],
      [x + gap, h],
      [b + gap, 0],
    ],
  ];
}

const fmt = (x) => String(+x.toFixed(5));
function draw(c, w, h, s) {
  if (w < 150 || h < 105) return;
  const [a, b] = trianglePoints(s);
  const left = Math.min(0, a[2][0]);
  const right = Math.max(s.triBase, a[2][0] + s.triBase) + 0.28 * s.triBase;
  const scale = Math.min((w - 135) / (right - left), (h - 97) / s.triHeight);
  const baseY = (h + s.triHeight * scale) / 2 - 1;
  const x0 = (w - (right + left) * scale) / 2 + 13;
  const X = (x) => x0 + x * scale,
    Y = (y) => baseY - y * scale;
  const green = "#067267",
    amber = "#b15c16",
    ink = "#193f43";
  const top = Y(s.triHeight),
    cx = X(a[2][0]),
    end = X(s.triBase);
  const text = (t, x, y, color = ink) => {
    c.font = "600 13px system-ui";
    c.fillStyle = color;
    c.textAlign = "center";
    c.fillText(t, x, y);
  };
  function line(x, y, u, v, color, dash = []) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = color;
    c.lineWidth = 1.25;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function piece(points, color) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(X(x), Y(y));
    c.closePath();
    const fill = c.createLinearGradient(0, top, 0, baseY);
    fill.addColorStop(0, color + "1a");
    fill.addColorStop(1, color + "47");
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.stroke();
  }
  c.lineJoin = "round";
  text("水平拖动绿点 · 底和高不变", w / 2, 19);
  const rail = Math.min(x0, cx) - 12;
  line(rail, top, cx, top, "#a0b9b5", [3, 3]);
  line(rail, baseY, Math.max(end, cx), baseY, "#a0b9b5", [3, 3]);
  line(rail, baseY, rail, top, ink);
  for (const y of [top, baseY]) line(rail - 3, y, rail + 3, y, ink);
  text("高 " + fmt(s.triHeight), rail - 26, (baseY + top) / 2 + 4);
  piece(a, green);
  if (s.joining > 0) {
    c.globalAlpha = Math.min(1, s.joining / 15);
    piece(b, amber);
    c.globalAlpha = 1;
    if (s.joining === 100) line(cx, top, end, baseY, green, [4, 3]);
  }
  line(cx, top, cx, baseY, ink, [4, 4]);
  const sign = cx >= end ? -1 : 1;
  if (baseY - top > 18 && end - x0 > 18) {
    line(cx, baseY - 7, cx + sign * 7, baseY - 7, ink);
    line(cx + sign * 7, baseY - 7, cx + sign * 7, baseY, ink);
  }
  c.beginPath();
  c.arc(cx, top, 7, 0, Math.PI * 2);
  c.fillStyle = green;
  c.fill();
  c.strokeStyle = "white";
  c.stroke();
  text("底 " + fmt(s.triBase), (x0 + end) / 2, baseY + 20, green);
  const { area, pairArea } = triangleReadings(s);
  text(
    s.joining === 100
      ? fmt(pairArea) + " ÷ 2 = " + fmt(area) + " cm²"
      : s.joining
        ? "两块一样大，沿对应边拼合"
        : "沿水平方向拖动绿点",
    w / 2,
    h - 7,
    s.joining ? amber : green,
  );
  return { cx, top, scale };
}

export function trianglePair({ canvasView, stage, control, animate, button, set, state, status, scene }) {
  let geometry, start;
  const paint = canvasView(stage, (...args) => {
    geometry = draw(...args);
  });
  const canvas = stage.querySelector("canvas");
  canvas.dataset.minHeight = "245";
  canvas.style.cssText = "touch-action:none;cursor:ew-resize";
  control("triBase", "底", 1, 20, 0.1, " cm");
  control("triHeight", "高", 1, 20, 0.1, " cm");
  control("apexRatio", "顶点位置", -40, 140, 1, "%");
  control("joining", "拼合进度", 0, 100, 1, "%");
  const stop = animate("演示拼合", "joining", 100, 38, { once: true });
  button("只看一块", () => {
    stop();
    set({ joining: 0 });
  });
  button("完成拼合", () => {
    stop();
    set({ joining: 100 });
  });
  canvas.onpointerdown = (e) => {
    if (!geometry || Math.hypot(e.offsetX - geometry.cx, e.offsetY - geometry.top) > 30) return;
    stop();
    start = { x: e.offsetX, ratio: state.apexRatio, unit: state.triBase * geometry.scale };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!start || !canvas.hasPointerCapture(e.pointerId)) return;
    set({ apexRatio: Math.round(start.ratio + ((e.offsetX - start.x) * 100) / start.unit) });
  };
  return {
    stop,
    cues: {
      height: () => ({ ...scene.defaults, joining: 0 }),
      copy: () => ({ ...scene.defaults, joining: 40 }),
      pair: () => ({ ...scene.defaults, joining: 100 }),
      shear: () => ({ ...scene.defaults, joining: 100, apexRatio: -24 }),
    },
    render(s) {
      paint(s);
      const r = triangleReadings(s);
      status.textContent =
        s.joining === 100
          ? "两块拼成平行四边形，每一块都占一半。"
          : s.joining
            ? "橙色三角形已转过半圈。继续向左拼，不能重叠或留缝。"
            : "高是顶点到底边所在直线的垂直距离。" +
              (s.apexRatio < 0 || s.apexRatio > 100 ? "垂足在底边的延长线上。" : "");
      return r;
    },
  };
}
