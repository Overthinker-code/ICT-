import { readingText } from "./reading-text.mjs";
import { dragOnCanvas } from "./experiments.mjs";
import { clamp, marketCeiling } from "./models.mjs";
import { canvasView } from "./lab-dom.mjs";

export const drawCeiling = (lab) => {
  const { supply, intercept, demand, offset = 0, next } = lab.scene.input;
  const measure = (cap) => marketCeiling(cap, supply, intercept, demand, offset);
  const eq = measure(0).equilibrium;
  const given = lab.scene.defaults.cap;
  const maximum = Math.max(eq * 1.45, given * 1.15, (next ?? 0) * 1.15);
  const label = (x) => readingText(x);
  const top = 34;
  const priceY = (p, h) => h - 33 - ((h - 33 - top) * p) / maximum;
  const draw = canvasView(lab.stage, (ctx, w, h, { cap, price, supply: qs, demand: qd, shortage }) => {
    const l = 54,
      r = w - 20,
      t = top,
      b = h - 33;
    const green = "#0c7866",
      blue = "#345ea4",
      orange = "#b65a12",
      muted = "#5b7174";
    const point = (q, p) => [l + ((r - l) * q) / intercept, b - ((b - t) * p) / maximum];
    function text(s, x, y, color, align = "center", maxWidth = 76) {
      ctx.textAlign = align;
      ctx.fillStyle = color;
      ctx.font = "600 12px system-ui";
      ctx.fillText(s, x, y, maxWidth);
    }
    function line(a, b, color, dashes = []) {
      ctx.setLineDash(dashes);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(...point(...a));
      ctx.lineTo(...point(...b));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    text("价格", 12, 20, muted, "left");
    text("供给", w * 0.29, 20, green);
    text("需求", w * 0.48, 20, blue);
    text("最高限价 " + label(cap), w - 14, 20, orange, "right", w * 0.36);
    text("数量", r, b + 24, muted, "right");
    text("0", l - 8, b + 4, muted, "right");
    for (let i = 1; i < 5; i++) {
      const p = (i * maximum) / 5;
      line([0, p], [intercept, p], "#edf2f2", [2, 5]);
    }
    const qStar = supply * eq + offset;
    const [ex, ey] = point(qStar, eq);
    line([0, eq], [qStar, eq], "#bac8c7", [3, 4]);
    line([0, 0], [0, maximum], "#a2b6b3");
    line([0, 0], [intercept, 0], "#a2b6b3");
    const supplyStart = Math.max(0, -offset / supply),
      supplyEnd = Math.min(maximum, (intercept - offset) / supply),
      demandEnd = Math.min(maximum, intercept / demand);
    line([Math.max(0, offset), supplyStart], [supply * supplyEnd + offset, supplyEnd], green);
    if (supplyStart > 0) line([0, 0], [0, supplyStart], green);
    if (next != null && cap !== given) line([0, given], [intercept, given], "#cfaf8a", [2, 5]);
    line([intercept, 0], [intercept - demand * demandEnd, demandEnd], blue);
    line([0, cap], [intercept, cap], orange, [6, 4]);
    const cy = priceY(cap, h);
    text(label(eq), l - 7, ey + 4, muted, "right", 43);
    if (cap > 0 && cy < b - 16 && Math.abs(cy - ey) > 15)
      text(label(cap), l - 7, cy + 4, orange, "right", 43);
    const [left] = point(qs, price),
      [right] = point(qd, price);
    const gap = right - left;
    if (shortage > 1e-8) {
      ctx.fillStyle = "#c9643721";
      ctx.fillRect(left, priceY(price, h), gap, b - priceY(price, h));
      line([qs, price], [qd, price], "#bd503c");
      if (gap > 83 && priceY(price, h) < b - 32) {
        text(
          "短缺 " + label(shortage),
          (left + right) / 2,
          priceY(price, h) + 19,
          "#9c4824",
          "center",
          gap - 8,
        );
      }
      if (gap > 58) {
        text(label(qs), left, b + 15, green, "center", 46);
        text(label(qd), right, Math.min(b + 15, h - 19), blue, "center", 36);
      }
    }
    for (const [q, color] of [
      [qs, green],
      [qd, blue],
    ]) {
      line([q, price], [q, 0], color + "4d", [3, 4]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(...point(q, price), 4, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(ex, ey, 5, 0, 2 * Math.PI);
    ctx.fillStyle = "#193f44";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text("E", ex > r - 30 ? ex - 14 : ex + 13, ey + (cy < ey && ey - cy < 26 ? 16 : -8), "#193f44");
    const cx = r - 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, 2 * Math.PI);
    ctx.fillStyle = orange + "2d";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, 2 * Math.PI);
    ctx.fillStyle = orange;
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  });
  const sliderStep = 10 ** Math.floor(Math.log10(maximum / 500));
  lab.control("cap", "最高限价", 0, maximum, sliderStep);
  dragOnCanvas(lab.stage, (_x, y, _w, h) => {
    const offset = y - priceY(lab.state.cap, h);
    if (Math.abs(offset) > 18) return;
    return (_x, next, _width, height) => {
      const value = clamp(((height - 33 - next + offset) * maximum) / (height - 33 - top), 0, maximum);
      const near = [eq, given, next]
        .filter(Number.isFinite)
        .sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
      const snap = (Math.abs(value - near) * (height - 33 - top)) / maximum < 4;
      lab.set({ cap: snap ? near : Number((Math.round(value / sliderStep) * sliderStep).toPrecision(10)) });
    };
  });
  if (next != null) {
    lab.button("限价 " + label(given), () => lab.set({ cap: given }));
    lab.button("限价 " + label(next), () => lab.set({ cap: next }));
  }
  lab.button("移到均衡价", () => lab.set({ cap: eq }));
  const plot = lab.stage.querySelector("canvas");
  plot.tabIndex = 0;
  plot.setAttribute("role", "slider");
  plot.setAttribute("aria-label", "最高限价，按方向键移动");
  plot.setAttribute("aria-valuemin", "0");
  plot.setAttribute("aria-valuemax", maximum);
  plot.onkeydown = (e) => {
    const cap = lab.state.cap;
    const stride = (e.shiftKey ? 10 : 1) * sliderStep;
    const v = {
      ArrowLeft: cap - stride,
      ArrowDown: cap - stride,
      ArrowUp: cap + stride,
      ArrowRight: cap + stride,
      Home: 0,
      End: maximum,
    }[e.key];
    if (typeof v === "number") {
      e.preventDefault();
      lab.set({ cap: clamp(+v.toPrecision(10), 0, maximum) });
    }
  };
  return {
    cues: {
      given: () => ({ cap: given }),
      changed: () => ({ cap: next ?? given }),
      binding: () => ({ cap: eq * 0.6 }),
      free: () => ({ cap: eq * 1.18 }),
    },
    render({ cap }) {
      const result = measure(cap);
      plot.setAttribute("aria-valuenow", cap);
      draw({ cap, ...result });
      lab.status.textContent =
        "实际成交 " +
        label(result.supply) +
        " 个单位。" +
        (cap < eq
          ? "需求超过供给 " + label(result.shortage) + "，红线表示短缺量。"
          : "上限没有压低价格，市场仍在 E 点出清。") +
        "上下拖动橙色线，对照成交量。";
      return result;
    },
  };
};
