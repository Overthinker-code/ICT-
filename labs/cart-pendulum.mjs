export function cartReadings({ cartAccel: a, gravity: g }) {
  return { tilt: (-Math.atan2(a, g) * 180) / Math.PI, effective: Math.hypot(g, a) };
}

function drawCart(c, w, h, s) {
  if (w < 10 || h < 10) return;
  const a = s.cartAccel,
    g = s.gravity,
    theta = (cartReadings(s).tilt * Math.PI) / 180;
  const ink = "#183d44",
    green = "#00796c",
    gold = "#ad5715",
    blue = "#3e6aab";
  const x = w * 0.32,
    y = 55,
    r = Math.min(w * 0.24, (h - 117) * 0.86);
  const bx = x + r * Math.sin(theta),
    by = y + r * Math.cos(theta);
  function line(x, y, u, v, color, size = 2, dash = []) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = size;
    c.setLineDash(dash);
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
    c.setLineDash([]);
  }
  function arrow(x, y, u, v, color) {
    const angle = Math.atan2(v - y, u - x);
    if (Math.hypot(u - x, v - y) < 1) return;
    line(x, y, u, v, color, 2.5);
    for (const turn of [-0.5, 0.5])
      line(u, v, u - 7 * Math.cos(angle + turn), v - 7 * Math.sin(angle + turn), color);
  }
  function label(t, x, y, color = ink) {
    c.textAlign = "center";
    c.fillStyle = color;
    c.font = "600 13px system-ui";
    c.fillText(t, x, y);
  }
  function disk(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  c.lineCap = "round";
  const floor = h - 36;
  c.fillStyle = "#eef6f4";
  c.beginPath();
  c.roundRect(12, y - 6, 2 * x - 24, floor - y + 6, 15);
  c.fill();
  line(14, floor, 2 * x - 14, floor, ink, 4);
  line(6, h - 14, 2 * x - 6, h - 14, "#b4c8c5");
  for (const wheel of [x * 0.46, x * 1.54]) {
    disk(wheel, floor + 11, 10, ink);
    disk(wheel, floor + 11, 5, "white");
  }
  label(a === 0 ? "匀速直行" : "车厢加速度", x, 18, gold);
  if (a) arrow(x - Math.sign(a) * w * 0.1, 32, x + Math.sign(a) * w * 0.1, 32, gold);
  line(x, y, x, floor - 12, "#7c989a", 1.5, [4, 4]);
  if (Math.abs(theta) > 0.03) {
    c.beginPath();
    c.arc(x, y, r * 0.44, Math.PI / 2, Math.PI / 2 - theta, theta > 0);
    c.strokeStyle = gold;
    c.stroke();
  }
  line(x, y, bx, by, ink, 2.5);
  disk(x, y, 4, ink);
  disk(bx, by, 16, "#80c5b966");
  disk(bx, by, 11, green);
  disk(bx - 3, by - 3, 3, "#a8e4df");
  const cx = w * 0.81,
    top = h * 0.32,
    scale = Math.min((w * 0.118) / Math.max(1, Math.abs(a)), (h * 0.38) / g);
  label("车内参考系", cx, 29);
  const ex = cx - a * scale,
    ey = top + g * scale;
  line(ex, top, ex, ey, "#aac2cc", 1, [3, 4]);
  line(cx, ey, ex, ey, "#aac2cc", 1, [3, 4]);
  arrow(cx, top, cx, ey, blue);
  if (a) arrow(cx, top, ex, top, gold);
  if (Math.abs(ex - cx) > 3) arrow(cx, top, ex, ey, green);
  disk(cx, top, 3, ink);
  label("−a", cx, top - 12, gold);
  label("g", cx + (a >= 0 ? 13 : -13), ey + 12, blue);
  label("等效重力方向", cx, h - 38, green);
  label(a > 0 ? "左下" : a < 0 ? "右下" : "竖直向下", cx, h - 17, green);
}

export function cartPendulum({ stage, canvasView, state, set, control, button, status, scene }) {
  const draw = canvasView(stage, drawCart);
  const canvas = stage.querySelector("canvas");
  canvas.style.cssText = "cursor:grab;touch-action:none;min-height:245px";
  control("cartAccel", "水平加速度", -20, 20, 0.1, " m/s²");
  control("gravity", "重力加速度", 1, 20, 0.1, " m/s²");
  button("加速度反向", () => set({ cartAccel: -state.cartAccel || 4 }));
  button("匀速", () => set({ cartAccel: 0 }));
  canvas.onpointerdown = (e) => {
    if (e.offsetX > canvas.clientWidth * 0.64) return;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const a = ((canvas.clientWidth * 0.32 - e.offsetX) * state.gravity) / Math.max(12, e.offsetY - 55);
    set({ cartAccel: Math.round(10 * a) / 10 });
  };
  const original = scene.defaults.cartAccel;
  return {
    cues: {
      balance: () => scene.defaults,
      forces: () => scene.defaults,
      reverse: () => ({ cartAccel: -original || -4 }),
    },
    render(s) {
      draw(s);
      status.textContent = s.cartAccel
        ? "平衡时摆球向" + (s.cartAccel > 0 ? "左" : "右") + "偏。拖动摆球，比较偏角与加速度的关系。"
        : "匀速时绳沿竖直线，改变车速大小不会改变这个平衡位置。";
      return cartReadings(s);
    },
  };
}
