import { element } from "./lab-dom.mjs";
import { stageCompiler, stageReadings } from "./stage-model.mjs";
import { el, stroke, text, pill, ink, muted, line, sea, blue, gold, light } from "./figure.mjs";
import { quotientValue, quotientStatus, qtext as fmt, polynomial } from "./stage-quotient-model.mjs";

function grid(lo, hi, n) {
  const raw = (hi - lo) / n,
    unit = 10 ** Math.floor(Math.log10(raw));
  const d = [1, 2, 2.5, 5, 10].find((k) => unit * k >= raw) * unit;
  const ticks = [];
  for (let i = Math.ceil(lo / d); i <= Math.floor(hi / d); i++) ticks.push(i * d);
  return ticks;
}
const left = 47,
  right = 438,
  top = 31,
  bottom = 323;
function plot(stage, p, move) {
  const { x0, x1, y0, y1, cancelled, excluded: h, limit, m, b, roots, yIntercept, allZero, display } = p;
  const X = (x) => left + ((right - left) * (x - x0)) / (x1 - x0);
  const Y = (y) => bottom - ((bottom - top) * (y - y0)) / (y1 - y0);
  const s = el(stage, "svg", {
    viewBox: "0 0 710 365",
    role: "group",
    "aria-label": "原函数、定义域与坐标轴交点",
  });
  s.style.cssText = "display:block;width:100%;height:auto;max-height:74vh;touch-action:pan-y";
  const defs = el(s, "defs");
  el(el(defs, "clipPath", { id: "quotient-graph" }), "rect", {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  });
  pill(s, left, top, right - left, bottom - top, "#fbfdfd", line, 4);
  for (const t of grid(x0, x1, 8)) {
    stroke(s, X(t), top, X(t), bottom, "#e1ebeb", 1);
    text(s, X(t), 340, fmt(t), muted, 13, 560, "middle", 44);
  }
  for (const t of grid(y0, y1, 7)) {
    stroke(s, left, Y(t), right, Y(t), "#e1ebeb", 1);
    text(s, 37, Y(t), fmt(t), muted, 13, 560, "end", 35);
  }
  stroke(s, X(0), top, X(0), bottom, "#729399", 1.5);
  stroke(s, left, Y(0), right, Y(0), "#729399", 1.5);
  text(s, X(0), 15, "y", muted, 16, 620);
  text(s, 450, Y(0), "x", muted, 16, 620);
  const clipped = el(s, "g", { "clip-path": "url(#quotient-graph)" });
  if (!cancelled) {
    stroke(clipped, X(h), top, X(h), bottom, gold, 1.8).setAttribute("stroke-dasharray", "6 5");
    stroke(clipped, left, Y(m * x0 + b), right, Y(m * x1 + b), gold, 1.5).setAttribute(
      "stroke-dasharray",
      "6 5",
    );
  }
  const curve = (a, z) => {
    let d = "";
    for (let j = 0; j <= 400; j++) {
      const x = a + ((z - a) * j) / 400;
      const y = cancelled ? m * x + b : quotientValue(p, x);
      if (y === null) continue;
      d += (d ? "L" : "M") + X(x).toFixed(2) + " " + Math.max(-4000, Math.min(4000, Y(y))).toFixed(2);
    }
    el(clipped, "path", { d, stroke: sea, "stroke-width": 3, fill: "none", "stroke-linejoin": "round" });
  };
  // Two independent paths. Never interpolate across the denominator root.
  if (cancelled) curve(x0, x1);
  else {
    const delta = Math.min(
      (x1 - x0) * 1e-6,
      Math.abs(p.residue) / (Math.abs(m * h + b) + Math.max(Math.abs(y0), Math.abs(y1)) + 10),
    );
    curve(x0, h - delta);
    curve(h + delta, x1);
  }
  const probe = stroke(s, X(h), top, X(h), bottom, blue, 1.6);
  probe.setAttribute("stroke-dasharray", "3 4");
  const valueMark = el(s, "circle", { r: 9, fill: "#cee4fc", stroke: blue, "stroke-width": 2 });
  function marker(x, y, empty = false) {
    el(s, "circle", {
      cx: X(x),
      cy: Y(y),
      r: empty ? 7 : 5,
      fill: empty ? "white" : sea,
      stroke: empty ? gold : "white",
      "stroke-width": empty ? 3 : 1.5,
    });
  }
  roots.forEach((x) => marker(x, 0));
  if (yIntercept != null) marker(0, yIntercept);
  if (cancelled) marker(h, limit, true);
  const knob = pill(s, 0, bottom - 7, 22, 14, blue, "white", 7);
  const synopsis = el(s, "g", {});
  const small = (y, t, c = muted) => text(synopsis, 479, y, t, c, 14, 560, "start", 201);
  const big = (y, t, c = ink) => text(synopsis, 479, y, t, c, 18, 690, "start", 201);
  pill(synopsis, 462, 14, 240, 337, "#eff6f5", "none", 13);
  small(37, "原式");
  big(63, polynomial(p.source.numerator));
  stroke(synopsis, 479, 79, 673, 79, "#7f999a");
  big(97, polynomial(p.source.denominator));
  small(137, cancelled ? "约分后  ·  x ≠ " + display.excluded : "远处趋近", muted);
  big(163, "y = " + display.line, sea);
  small(199, cancelled ? "○  图像缺少的点" : "┊  竖直渐近线", gold);
  big(223, cancelled ? "(" + display.excluded + ", " + display.limit + ")" : "x = " + display.excluded, gold);
  stroke(synopsis, 479, 248, 683, 248, line, 1);
  small(270, "与横轴相交" + (allZero ? "于" : "时的 x"));
  big(294, allZero ? "x ≠ " + display.excluded : roots.length ? roots.map(fmt).join("，") : "无交点");
  small(328, yIntercept == null ? "与纵轴无交点" : "纵轴截距   " + display.intercept, ink);
  const target = pill(s, left, top, right - left, bottom - top + 9, "transparent", "none", 0);
  const stops = [h, 0, ...roots];
  target.style.cursor = "ew-resize";
  const pick = (e) => {
    const transform = s.getScreenCTM();
    if (!transform) return;
    const px = new DOMPoint(e.clientX, e.clientY).matrixTransform(transform.inverse()).x;
    const nearest = stops.reduce((a, b) => (Math.abs(X(b) - px) < Math.abs(X(a) - px) ? b : a));
    const x = x0 + ((px - left) * (x1 - x0)) / (right - left);
    move(Math.abs(X(nearest) - px) <= 7 ? nearest : Number(x.toPrecision(6)));
  };
  target.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    target.setPointerCapture(e.pointerId);
    pick(e);
  });
  target.addEventListener("pointermove", (e) => {
    if (target.hasPointerCapture(e.pointerId)) pick(e);
  });
  return (x) => {
    const xPx = X(x),
      y = quotientValue(p, x);
    knob.setAttribute("x", xPx - 11);
    probe.setAttribute("x1", xPx);
    probe.setAttribute("x2", xPx);
    if (y === null || y < y0 || y > y1) valueMark.setAttribute("visibility", "hidden");
    else {
      valueMark.setAttribute("visibility", "visible");
      valueMark.setAttribute("cx", xPx);
      valueMark.setAttribute("cy", Y(y));
    }
  };
}

export function quotientScene(lab) {
  const {
    stage,
    state,
    set,
    button,
    status,
    scene: { input, defaults },
  } = lab;
  const p = input.quotient,
    model = stageCompiler(input);
  stage.style.cssText = "display:block;overflow:hidden;height:auto;min-height:0";
  const speed = (p.x1 - p.x0) / 9;
  const stop = lab.animate("移动探针", "probe", p.x1, speed, { min: p.x0, once: true });
  const go = (x) => {
    stop();
    set({ probe: x });
  };
  const renderPlot = plot(stage, p, go);
  lab.control("probe", "探针 x", p.x0, p.x1, (p.x1 - p.x0) / 1000);
  const anchors = element("div", undefined, "stage-stops");
  status.before(anchors);
  const cues = {};
  const buttons = input.stops.map(({ title, set: at, note }, i) => {
    cues["stop" + i] = () => ({ ...at });
    const btn = button(title, () => go(at.probe), false, anchors);
    btn.title = note;
    return btn;
  });
  for (const sign of [-1, 1])
    button(sign < 0 ? "从左靠近" : "从右靠近", () => {
      const dx = (state.probe - p.excluded) * sign;
      const dist = dx > 0 ? dx / 2 : (p.x1 - p.x0) * 0.07;
      go(dist > 1e-7 ? p.excluded + sign * dist : p.excluded);
    });
  return {
    stop,
    cues,
    reset() {
      stop();
      set(defaults);
    },
    chapter() {
      const i = input.stops.findIndex((s) => s.set.probe === state.probe);
      return i < 0 ? undefined : i;
    },
    render() {
      const shot = model.frame(state);
      renderPlot(state.probe);
      buttons.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(input.stops[i].set.probe === state.probe)),
      );
      status.textContent = quotientStatus(p, state.probe);
      return stageReadings(input, shot.measurements);
    },
  };
}
