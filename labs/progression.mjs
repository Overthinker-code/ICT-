const fmt = (v) => String(+v.toPrecision(6));
export function sequenceReading({ periodIndex: n }, input) {
  if (!Number.isInteger(n) || n < 1 || n > input.limit) throw Error("项数超出图解范围");
  const { start, delta, rate } = input;
  if (input.mode === "interest") {
    let accrued = start;
    for (let i = 0; i < n; i++) accrued += accrued * rate;
    const simple = start + n * start * rate;
    return { accrued, simple, extra: n === 1 ? 0 : accrued - simple };
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += start + i * delta;
  return { sum, term: start + (n - 1) * delta };
}

export function progression({ scene, stage, control, set, status, button, canvasView }) {
  const { input } = scene,
    interest = input.mode === "interest";
  const read = (periodIndex) => sequenceReading({ periodIndex }, input);
  const green = "#007969",
    blue = "#4167a7",
    ink = "#193e40",
    orange = "#ac5423";
  const draw = canvasView(stage, (c, w, h, s) => {
    const n = s.periodIndex,
      m = read(n);
    const first = read(1),
      last = read(input.limit);
    const high = interest ? last.accrued : Math.max(0, first.term, last.term);
    const low = interest ? 0 : Math.min(0, first.term, last.term);
    const Y = (v) => h - 48 - ((h - 124) * (v - low)) / (high - low || 1);
    const width = (w - 56) / input.limit;
    const X = (i) => 28 + width * (i - 0.5);
    function label(text, x, y, fill = ink, align = "center", size = 13) {
      c.fillStyle = fill;
      c.textAlign = align;
      c.font = "600 " + size + "px system-ui";
      c.fillText(text, x, y, w - 28);
    }
    function segment(x, y, u, v, col = "#b1c6c3") {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.strokeStyle = col;
      c.lineWidth = 1.5;
      c.stroke();
    }
    label(
      interest ? "第 " + n + " 年 · 本息对照" : "前 " + n + " 项 · 每柱代表一项",
      18,
      25,
      ink,
      "left",
      15,
    );
    label(
      interest
        ? "复利 " + fmt(m.accrued) + "　单利 " + fmt(m.simple)
        : "第 " + n + " 项为 " + fmt(m.term) + "　总和 " + fmt(m.sum),
      18,
      50,
      green,
      "left",
    );
    c.fillStyle = "#0087730d";
    c.fillRect(28, 65, width * n, h - 96);
    segment(20, Y(0), w - 20, Y(0));
    for (let i = 1; i <= input.limit; i++) {
      const r = read(i),
        x = X(i);
      c.globalAlpha = i > n ? 0.23 : 1;
      const bar = (center, v, col, factor) => {
        const b = Math.min(42, width * factor);
        c.fillStyle = col;
        c.fillRect(center - b / 2, Y(0), b, Y(v) - Y(0));
      };
      if (interest) {
        bar(x - width * 0.19, r.simple, blue, 0.33);
        bar(x + width * 0.19, r.accrued, green, 0.33);
      } else {
        bar(x, r.term, r.term >= 0 ? green : orange, 0.7);
        if (width > 45 || i === n) label(fmt(r.term), x, Y(r.term) + (r.term >= 0 ? -8 : 16), ink);
      }
      if (width > 25 || i === n || (i % 5 === 0 && Math.abs(i - n) > 1)) label(String(i), x, h - 16, ink);
    }
    c.globalAlpha = 1;
    if (interest) {
      label("单利", w - 88, 24, blue);
      label("复利", w - 38, 24, green);
    }
  });
  control("periodIndex", interest ? "计息年数" : "项数", 1, input.limit, 1, interest ? " 年" : " 项");
  button(interest ? "第一年" : "只看首项", () => set({ periodIndex: 1 }));
  button("回到题设", () => set(scene.defaults));
  const canvas = stage.querySelector("canvas");
  canvas.style.cssText = "height:clamp(290px,54vw,410px);cursor:ew-resize;touch-action:none";
  function seek(e) {
    const w = canvas.clientWidth;
    set({
      periodIndex: Math.max(
        1,
        Math.min(input.limit, Math.floor(((e.offsetX - 28) / (w - 56)) * input.limit) + 1),
      ),
    });
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    seek(e);
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) seek(e);
  };
  return {
    cues: { one: () => ({ periodIndex: 1 }), two: () => ({ periodIndex: 2 }), goal: () => scene.defaults },
    render(s) {
      const r = read(s.periodIndex);
      draw(s);
      status.textContent = interest
        ? "按年结息，不计额外存取。复利比单利多 " + fmt(r.extra) + " 元。"
        : "从首项到当前项，经过 " +
          (s.periodIndex - 1) +
          " 次变化。把前面的每一项相加得到 " +
          fmt(r.sum) +
          "。";
      return r;
    },
  };
}
