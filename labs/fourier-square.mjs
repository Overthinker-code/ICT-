import { readingText } from "./reading-text.mjs";
export function partialSum(n, phasePi, A) {
  if (Number.isInteger(phasePi)) return 0;
  let sum = 0;
  for (let k = 1; k < 2 * n; k += 2) sum += Math.sin(k * Math.PI * phasePi) / k;
  return (4 * A * sum) / Math.PI;
}

export function fourierReadings({ termCount: n, squareAmplitude: A, phasePi: x }) {
  if (!(Number.isInteger(n) && n >= 1 && n <= 51 && A >= 0.1 && A <= 5 && x >= -1.2 && x <= 1.2)) return null;
  return {
    harmonic: 2 * n - 1,
    partial: partialSum(n, x, A),
    overshoot: 50 * (partialSum(n, 1 / (2 * n), A) / A - 1),
  };
}
const fmt = readingText;
const maxPhase = 1.2;
function draw(c, w, h, s) {
  if (w < 100 || h < 100) return;
  const { termCount: n, squareAmplitude: A, phasePi: x } = s;
  const { harmonic: m, partial } = fourierReadings(s);
  const green = "#006e63",
    ink = "#204245",
    amber = "#b0641c",
    blue = "#466eac";
  const X = (t) => w / 2 + (t * (w / 2 - 24)) / maxPhase;
  const H = (h - 120) / 2.84,
    mid = 36 + H * 1.42,
    Y = (y) => mid - (y * H) / A;
  function line(x, y, u, v, color, dash = []) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = 1.25;
    c.setLineDash(dash);
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
    c.setLineDash([]);
  }
  function text(t, x, y, color = ink) {
    c.font = "600 12px system-ui";
    c.fillStyle = color;
    c.textAlign = "center";
    c.fillText(t, x, y);
  }
  text("目标方波", w * 0.17, 19, amber);
  text(n + " 项合成", w * 0.5, 19, green);
  text("S = " + fmt(partial), w * 0.82, 19);
  line(12, mid, w - 12, mid, "#a4bab8");
  for (const r of [-1, -0.5, 0, 0.5, 1]) {
    line(X(r), Y(-1.4 * A), X(r), Y(1.4 * A), "#d9e7e5", [3, 3]);
    text({ "-1": "−π", "-0.5": "−π/2", 0: "0", 0.5: "π/2", 1: "π" }[r], X(r), h - 68);
  }
  for (const [l, r, level] of [
    [-1.2, -1, A],
    [-1, 0, -A],
    [0, 1, A],
    [1, 1.2, -A],
  ])
    line(X(l), Y(level), X(r), Y(level), amber, [6, 3]);
  text("+A", 15, Y(A) + 4, amber);
  text("−A", 15, Y(-A) + 4, amber);
  const samples = Math.ceil(Math.max(w * 1.3, 30 * m));
  function plot(fn, color, width) {
    c.beginPath();
    for (let i = 0; i <= samples; i++) {
      const u = maxPhase * ((2 * i) / samples - 1);
      c.lineTo(X(u), fn(u));
    }
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  plot((u) => Y(partialSum(n, u, A)), green, 2.2);
  line(X(x), Y(-1.36 * A), X(x), Y(1.36 * A), ink, [3, 3]);
  c.beginPath();
  c.arc(X(x), Y(partial), 5, 0, Math.PI * 2);
  c.fillStyle = ink;
  c.fill();
  c.strokeStyle = "white";
  c.lineWidth = 1.5;
  c.stroke();
  const zoom = m > 7 ? m : 1;
  text(
    "第 " +
      m +
      " 次谐波 · 振幅 " +
      fmt((4 * A) / (m * Math.PI)) +
      (zoom > 1 ? " · 纵向放大 " + zoom + " 倍" : ""),
    w / 2,
    h - 46,
    blue,
  );
  line(24, h - 22, w - 24, h - 22, "#ccdade");
  plot((u) => h - 22 - (17 * Math.sin(m * Math.PI * u) * zoom) / m, blue, 1.6);
}

export function fourierSquare({ canvasView, stage, control, animate, button, set, state, status, scene }) {
  const paint = canvasView(stage, draw);
  const canvas = stage.querySelector("canvas");
  canvas.dataset.minHeight = "285";
  canvas.style.cssText = "touch-action:none;cursor:crosshair";
  control("termCount", "奇次项数", 1, 51, 1, "");
  control("squareAmplitude", "目标振幅", 0.1, 5, 0.1, "");
  control("phasePi", "观察位置", -1.2, 1.2, 0.001, " π");
  const stop = animate("逐项叠加", "termCount", 51, 6, { min: 1, once: true, discrete: true });
  button("只看基波", () => {
    stop();
    set({ termCount: 1 });
  });
  button("定位首峰", () => {
    stop();
    set({ phasePi: 1 / (2 * state.termCount) });
  });
  button("跳变点", () => {
    stop();
    set({ phasePi: 0 });
  });
  const probe = (e) =>
    set({
      phasePi: +(((e.offsetX - canvas.clientWidth / 2) * maxPhase) / (canvas.clientWidth / 2 - 24)).toFixed(
        4,
      ),
    });
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    probe(e);
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) probe(e);
  };
  return {
    stop,
    cues: {
      base: () => ({ ...scene.defaults, termCount: 1 }),
      stack: () => scene.defaults,
      jump: () => ({ ...scene.defaults, phasePi: 0 }),
      peak: () => ({ ...scene.defaults, termCount: 51, phasePi: 1 / 102 }),
    },
    render(s) {
      paint(s);
      const m = fourierReadings(s);
      status.textContent = Number.isInteger(s.phasePi)
        ? "跳变点上所有正弦项都为零，合成值等于两个单侧极限的平均值。"
        : "拖动竖线查看合成值。首峰超过上平台的部分约占跳幅 2A 的 " + fmt(m.overshoot) + "%。";
      return m;
    },
  };
}
