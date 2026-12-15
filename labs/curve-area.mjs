// The difference polynomial is k(x−left)(right−x). Integrate in normalized
// coordinates to avoid subtracting large, nearly equal antiderivatives.
export function curveAreaReadings(s, { upper, lower, left, right }) {
  const k = lower[0] - upper[0],
    width = right - left;
  const t = s.sweep / 100,
    u = s.probePercent / 100;
  const area = (k * width ** 3) / 6;
  return {
    area,
    painted: area * t * t * (3 - 2 * t),
    probeX: left + u * width,
    gap: k * width ** 2 * u * (1 - u),
  };
}

const teal = "#067a6b",
  gold = "#bf591f",
  ink = "#345469",
  violet = "#6350ae";
const fmt = (x) => Number(x.toPrecision(5));
const value = (c, x) => (c[0] * x + c[1]) * x + c[2];
export function curveArea({ scene, stage, button, control, animate, status, set, canvasView }) {
  const { left, right, upper, lower, labels } = scene.input;
  const width = right - left,
    low = left - width * 0.14,
    high = right + width * 0.14;
  const sample = (n, i) => low + ((high - low) * i) / n;
  const ys = [upper, lower].flatMap((poly) =>
    Array.from({ length: 241 }, (_, i) => value(poly, sample(240, i))),
  );
  const y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const scale = 10 ** Math.floor(Math.log10((y1 - y0) / 5));
  const step = scale * [1, 2, 2.5, 5, 10].find((n) => n * scale >= (y1 - y0) / 5);
  const firstTick = Math.ceil(y0 / step);
  function paint(c, w, h, s) {
    const { probeX, gap } = curveAreaReadings(s, scene.input);
    const X = (x) => 42 + ((w - 60) * (x - low)) / (high - low),
      Y = (y) => h - 50 - ((h - 108) * (y - y0)) / (y1 - y0);
    function line(a, b, color, lw = 1) {
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(...b);
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.stroke();
    }
    function text(t, x, y, color, max = 90, align = "center") {
      c.font = "600 " + (w < 380 ? 11 : 13) + "px system-ui";
      c.fillStyle = color;
      c.textAlign = align;
      c.textBaseline = "middle";
      c.fillText(String(t), x, y, max);
    }
    [upper, lower].forEach((_, i) => {
      const x = 14 + i * w * 0.5,
        color = i ? gold : teal;
      line([x, 20], [x + 18, 20], color, 3);
      text("y = " + labels[i], x + 25, 20, color, w * 0.5 - 43, "left");
    });
    for (let i = 0; i <= 6; i++) {
      const y = (firstTick + i) * step;
      if (y > y1) break;
      line([X(low), Y(y)], [X(high), Y(y)], "#e2ecec");
      text(fmt(y), 37, Y(y), ink, 33, "right");
    }
    for (let i = 0; i <= 4; i++) {
      const x = left + (width * i) / 4;
      line([X(x), Y(y0)], [X(x), Y(y1)], "#e2ecec");
      text(fmt(x), X(x), h - 29, ink, (w - 60) * 0.17);
    }
    if (y0 <= 0 && 0 <= y1) line([X(low), Y(0)], [X(high), Y(0)], "#7b979a");
    if (low <= 0 && 0 <= high) line([X(0), Y(y0)], [X(0), Y(y1)], "#7b979a");
    text("x", w - 18, h - 29, ink);
    text("y", 31, 39, ink);
    const path = (poly, x) => c.lineTo(X(x), Y(value(poly, x)));
    c.beginPath();
    c.moveTo(X(left), Y(value(upper, left)));
    for (let i = 1; i <= 160; i++) path(upper, left + (width * s.sweep * i) / 16000);
    for (let i = 160; i >= 0; i--) path(lower, left + (width * s.sweep * i) / 16000);
    c.fillStyle = "rgba(0,153,124,.22)";
    c.fill();
    for (const poly of [upper, lower]) {
      c.beginPath();
      c.moveTo(X(low), Y(value(poly, low)));
      for (let i = 1; i <= 240; i++) path(poly, sample(240, i));
      c.strokeStyle = poly === upper ? teal : gold;
      c.lineWidth = 2.8;
      c.stroke();
    }
    function dot(x, y, color, r) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
      c.strokeStyle = "#fff";
      c.lineWidth = 1.5;
      c.stroke();
    }
    for (const x of [left, right]) dot(X(x), Y(value(upper, x)), ink, 5);
    const top = Y(value(upper, probeX)),
      bottom = Y(value(lower, probeX)),
      x = X(probeX);
    line([x, top], [x, bottom], violet, 3);
    dot(x, top, violet, 5);
    dot(x, bottom, violet, 5);
    // Keep the live label above the graph, including near steep crossings.
    const labelX = Math.max(97, Math.min(w - 72, x));
    line([x, 51], [x, top - 6], "rgba(99,80,174,.27)");
    text("Δy ≈ " + fmt(gap), labelX, 42, violet, 108);
  }
  const draw = canvasView(stage, paint);
  const stop = animate("从左涂色", "sweep", 100, 18, { once: true });
  control("sweep", "涂色进度", 0, 100, 0.1, "%");
  control("probePercent", "截线位置", 0, 100, 0.1, "%");
  button("最大间距", () => {
    stop();
    set({ probePercent: 50 });
  });
  const canvas = stage.querySelector("canvas");
  canvas.style.cssText = "height:clamp(300px,58vw,420px);touch-action:none;cursor:ew-resize";
  function move(e) {
    const r = canvas.getBoundingClientRect();
    const x = low + ((high - low) * (e.clientX - r.left - 42)) / (r.width - 60);
    set({ probePercent: Math.max(0, Math.min(100, Math.round((1000 * (x - left)) / width) / 10)) });
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    stop();
    canvas.setPointerCapture(e.pointerId);
    move(e);
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) move(e);
  };
  return {
    stop,
    cues: {
      intersections: () => ({ sweep: 0, probePercent: 0 }),
      height: () => ({ sweep: 50, probePercent: 50 }),
      area: () => ({ ...scene.defaults }),
    },
    render(s) {
      const r = curveAreaReadings(s, scene.input);
      draw(s);
      status.textContent =
        "拖动紫色截线。在 x ≈ " +
        fmt(r.probeX) +
        " 处，上下高度差约 " +
        fmt(r.gap) +
        "。已涂面积约 " +
        fmt(r.painted) +
        "，占总面积的 " +
        fmt((100 * r.painted) / r.area) +
        "%。";
      return r;
    },
  };
}
