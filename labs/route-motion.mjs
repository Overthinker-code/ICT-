import { readingText } from "./reading-text.mjs";
const fmt = readingText;
export function routeReading({ travelPercent }, input) {
  const part = travelPercent / 100;
  if (input.legs) {
    let displacement = 0,
      distance = 0;
    for (const [i, dx] of input.legs.entries()) {
      const segment = dx * Math.max(0, Math.min(1, input.legs.length * part - i));
      displacement += segment;
      distance += Math.abs(segment);
    }
    return { distance, displacement };
  }
  const { speed, acceleration, duration, stop } = input;
  const time = duration * part,
    elapsed = stop ? Math.min(time, -speed / acceleration) : time;
  const position = (t) => speed * t + (acceleration * t * t) / 2;
  const t0 = -speed / acceleration,
    displacement = position(elapsed);
  const distance =
    t0 > 0 && t0 < elapsed
      ? 2 * Math.abs(position(t0)) + Math.sign(acceleration) * displacement
      : Math.abs(displacement);
  return { distance, displacement, time, velocity: speed + elapsed * acceleration };
}

export function routeMotion({ scene, stage, canvasView, control, button, set, status, animate }) {
  const input = scene.input,
    at = (travelPercent) => routeReading({ travelPercent }, input);
  const ends = input.legs ? input.legs.map((_, i) => (100 * (i + 1)) / input.legs.length) : [100];
  const zero = (-100 * input.speed) / (input.acceleration * input.duration);
  if (zero > 0 && zero < 100) ends.unshift(zero);
  const knots = [0, ...ends].map((t) => at(t).displacement);
  const low = Math.min(...knots),
    high = Math.max(...knots);
  const teal = "#087466",
    ink = "#214644",
    amber = "#aa591d",
    blue = "#4068a5";
  const draw = canvasView(stage, (c, w, h, s) => {
    const p = s.travelPercent,
      m = at(p),
      X = (d) => 40 + ((w - 80) * (d - low)) / (high - low);
    function line(x, y, u, v, color, width = 2) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
    function label(str, x, y, color = ink, align = "center") {
      c.font = "600 13px system-ui";
      c.textAlign = align;
      c.fillStyle = color;
      c.fillText(str, x, y, w - 40);
    }
    label(input.legs ? "沿直线走过的每一段" : "沿直线运动 · " + fmt(m.time) + " s", 18, 24, ink, "left");
    label("正方向 · " + input.positive + " →", w - 18, 24, teal, "right");
    const y = 61;
    line(26, y, w - 26, y, "#97b6b0");
    for (const d of [low, high]) {
      line(X(d), y - 5, X(d), y + 5, ink);
      label(fmt(d) + " m", X(d), y + 23);
    }
    const x = X(m.displacement);
    c.fillStyle = teal;
    c.beginPath();
    c.arc(x, y, 8, 0, Math.PI * 2);
    c.fill();
    label("起点", X(0), y - 12);
    const stride = (h - (input.legs ? 215 : 325)) / ends.length;
    for (const [i, t] of ends.entries()) {
      const prev = ends[i - 1] ?? 0,
        start = X(knots[i]),
        end = X(knots[i + 1]),
        v = 104 + i * stride + stride / 2;
      const color = end >= start ? teal : amber;
      line(start, v, end, v, "#dde8e5", 5);
      if (p > prev) {
        const tip = X(at(Math.min(p, t)).displacement);
        line(start, v, tip, v, color, 5);
        if (Math.abs(tip - start) > 12) {
          for (const d of [-6, 6]) line(tip, v, tip - Math.sign(tip - start) * 10, v + d, color, 3);
        }
      }
      label(String(i + 1), 14, v + 4, color);
      if (start === end) label("停止", start, v + 4);
    }
    if (!input.legs) {
      const velocityEnd = at(100).velocity,
        initial = input.speed;
      const V = Math.max(Math.abs(initial), Math.abs(velocityEnd));
      const axis = h - 159,
        T = (f) => 52 + (f * (w - 84)) / 100,
        Y = (v) => axis - (42 * v) / V;
      line(T(0), axis, T(100), axis, "#90aca6");
      line(T(0), axis - 46, T(0), axis + 46, "#90aca6");
      label("v", 55, axis - 50);
      label("t", w - 18, axis + 3);
      ends.forEach((t, i) => {
        const prev = ends[i - 1] ?? 0;
        const start = at(prev).velocity,
          end = at(t).velocity;
        if (p > prev) {
          const right = Math.min(t, p);
          c.beginPath();
          c.moveTo(T(prev), axis);
          c.lineTo(T(prev), Y(start));
          c.lineTo(T(right), Y(at(right).velocity));
          c.lineTo(T(right), axis);
          c.fillStyle = start + end < 0 ? "#ae60152b" : "#08746625";
          c.fill();
        }
        line(T(prev), Y(start), T(t), Y(end), start + end < 0 ? amber : teal, 2.5);
      });
      line(T(p), axis - 45, T(p), axis + 45, blue, 1);
      label(fmt(initial), 25, Y(initial) + 5);
      label(fmt(velocityEnd), w - 32, Y(velocityEnd) - 5, ink, "right");
    }
    const max = at(100).distance;
    for (const [i, n] of [m.distance, Math.abs(m.displacement)].entries()) {
      const v = h - 72 + i * 45,
        color = i ? blue : teal;
      label(i ? "位移大小" : "实际路程", 18, v, color, "left");
      label(fmt(n) + " m", w - 18, v, color, "right");
      line(18, v + 12, w - 18, v + 12, "#dfebe9", 6);
      line(18, v + 12, 18 + ((w - 36) * n) / max, v + 12, color, 6);
    }
  });
  stage.querySelector("canvas").style.height = input.legs ? "350px" : "415px";
  const stop = animate("从起点出发", "travelPercent", 100, 18, { once: true });
  control("travelPercent", input.legs ? "分段进度" : "时间进度", 0, 100, 0.1, "%");
  if (ends.length > 1)
    button(input.legs ? "到第一段终点" : "速度为零", () => {
      stop();
      set({ travelPercent: ends[0] });
    });
  return {
    stop,
    cues: {
      start: () => ({ travelPercent: 0 }),
      leg: () => ({ travelPercent: ends[0] }),
      finish: () => ({ travelPercent: 100 }),
    },
    render(s) {
      draw(s);
      const r = at(s.travelPercent);
      status.textContent =
        "当前位置 " +
        fmt(r.displacement) +
        " m。" +
        (r.distance - Math.abs(r.displacement) > 1e-8
          ? "折返的部分计入路程，计算位移时两个方向相互抵消。"
          : "还没有折返，路程等于位移大小。");
      return r;
    },
  };
}
