import { el, text, line, pill, ink, muted, sea, stroke } from "./figure.mjs";
import { element } from "./lab-dom.mjs";
import { stageCompiler } from "./stage-model.mjs";
import { composite, displayRGB, layerStatus, rgbText } from "./stage-layers-model.mjs";

const rounded = (n) => Number(n.toPrecision(4));
const percent = (x) => rounded(100 * x) + "%";
const colorLabel = (x) => "(" + x.map(rounded).join(", ") + ")";
const channelColors = ["#bb4838", "#07846c", "#315ec3"];

// SVG's native alpha blending is normally performed on display-encoded
// channels. Partition the intersections instead and color each region with
// the same linear-space compositor used for the probe and measurements.
function overlap(svg, p, state, height) {
  const n = p.source.layers.length;
  const bounds = p.source.layers.map((_, i) => {
    const u = i / (n - 1);
    return { x: 8 + u * 82, y: 6 + u * height * 0.24, w: 141, h: height * 0.76 - 12 };
  });
  pill(svg, 425, 43, 239, height, displayRGB(p.source.background), "#153b4124", 8);
  const xs = bounds.flatMap((r) => [r.x, r.x + r.w]).sort((a, b) => a - b);
  const ys = bounds.flatMap((r) => [r.y, r.y + r.h]).sort((a, b) => a - b);
  const pixels = el(svg, "g", { "shape-rendering": "crispEdges" });
  for (let i = 1; i < xs.length; i++)
    for (let j = 1; j < ys.length; j++) {
      const a = xs[i - 1],
        b = ys[j - 1],
        sample = { ...state };
      let top = -1;
      for (const k of p.orders[state.order]) {
        const r = bounds[k];
        if (a >= r.x && a < r.x + r.w && b >= r.y && b < r.y + r.h) top = k;
        else sample["alpha" + k] = 0;
      }
      if (top < 0) continue;
      const color = composite(p, sample).rgb;
      const dot = el(pixels, "rect", {
        x: 425 + a,
        y: 43 + b,
        width: xs[i] - a,
        height: ys[j] - b,
        fill: displayRGB(color),
      });
      el(dot, "title", {}, "线性 RGB " + colorLabel(color));
    }
  for (const r of bounds) pill(svg, 425 + r.x, 43 + r.y, r.w, r.h, "none", "#ffffff70", 0);
  const center = 43 + height / 2;
  for (const [color, width] of [
    ["#13293895", 3.6],
    ["#fff", 1.6],
  ]) {
    el(svg, "circle", { cx: 544.5, cy: center, r: 7, stroke: color, fill: "none", "stroke-width": width });
    for (const sign of [-1, 1]) {
      stroke(svg, 544.5 + sign * 12, center, 544.5 + sign * 18, center, color, width);
      stroke(svg, 544.5, center + sign * 12, 544.5, center + sign * 18, color, width);
    }
  }
}
function draw(panel, p, state) {
  const {
    source: { background, layers },
  } = p;
  const { stack, rgb, uncovered } = composite(p, state);
  const steps = [
    { label: "底色", output: background, rgb: background, alpha: 1, share: uncovered },
    ...stack.map((r) => ({ ...layers[r.index], ...r })),
  ];
  panel.replaceChildren();
  const h = steps.length * 62 + 92;
  const svg = el(panel, "svg", {
    viewBox: "0 0 688 " + h,
    role: "img",
    "aria-label": "从底色逐层覆盖，合成结果 " + rgbText(rgb),
  });
  svg.style.cssText = "width:100%;display:block";
  pill(svg, 1, 1, 686, h - 2, "#fbfdfc", "#d5e2de", 14);
  text(svg, 19, 24, "从底向上合成", ink, 15, 660, "start");
  text(svg, 219, 24, "每一步的颜色", muted, 14, 550, "start");
  text(svg, 427, 24, "重叠处", ink, 15, 660, "start");
  text(svg, 665, 24, "线性 RGB", muted, 14, 500, "end");
  stroke(svg, 393, 16, 393, h - 16, line, 1);
  for (const [i, row] of steps.entries()) {
    const y = 43 + i * 62;
    const center = y + 21;
    pill(svg, 20, y, 42, 42, displayRGB(row.rgb), "#0b2f3224");
    text(svg, 73, y + 11, row.label, ink, 15, 650, "start", 117);
    text(svg, 73, y + 33, i ? "不透明度 " + percent(row.alpha) : "不透明", muted, 13, 500, "start", 120);
    text(svg, 201, center, "→", muted, 16, 500);
    pill(svg, 220, y, 42, 42, displayRGB(row.output), "#0b2f3224");
    text(svg, 271, y + 11, "贡献 " + percent(row.share), sea, 14, 660, "start", 109);
    text(svg, 271, y + 33, colorLabel(row.output), ink, 13, 540, "start", 111);
    if (i !== steps.length - 1) stroke(svg, 241, y + 45, 241, y + 57, line, 2);
  }
  const rectH = h - 201;
  overlap(svg, p, state, rectH);
  rgb.forEach((v, i) => {
    const y = h - 133 + i * 28;
    text(svg, 425, y, "RGB"[i], ink, 14, 670, "start");
    pill(svg, 450, y - 4, 146, 8, "#e1ebe9");
    if (v > 0) pill(svg, 450, y - 4, 146 * v, 8, channelColors[i]);
    text(svg, 664, y, rounded(v), ink, 15, 660, "end", 61);
  });
  stroke(svg, 20, h - 51, 665, h - 51, line, 1);
  text(
    svg,
    20,
    h - 26,
    "当前颜色  =  本层颜色 × 不透明度  +  下方合成色 × (1 − 不透明度)",
    ink,
    15,
    570,
    "start",
    635,
  );
}

export function layersScene(lab) {
  const {
    stage,
    state,
    set,
    status,
    button,
    scene: { input, defaults },
  } = lab;
  const p = input.layers,
    model = stageCompiler(input);
  stage.style.cssText = "display:block;min-height:0;height:auto";
  const panel = element("div");
  stage.append(panel);
  const bar = element("div", undefined, "stage-stops");
  status.before(bar);
  const swap = (a, b) => {
    const seq = [...p.orders[state.order]];
    [seq[a], seq[b]] = [seq[b], seq[a]];
    set({ order: p.orders.findIndex((v) => v.every((x, i) => x === seq[i])) });
  };
  if (p.source.layers.length === 2) button("交换上下层", () => swap(0, 1), true, bar);
  else
    for (let i = 1; i < p.source.layers.length; i++)
      button("交换第 " + i + "、" + (i + 1) + " 层", () => swap(i - 1, i), false, bar);
  for (const c of model.controls.slice(1)) lab.control(c.key, c.label, 0, 1, 0.001);
  const cues = Object.fromEntries(input.stops.map(({ set: at }, i) => ["stop" + i, () => ({ ...at })]));
  const buttons = input.stops.map((s, i) => button(s.title, () => set(cues["stop" + i]()), false, bar));
  return {
    cues,
    chapter() {
      const i = input.stops.findIndex((s) => s.set.order === state.order);
      return i < 0 ? undefined : i;
    },
    reset() {
      set(defaults);
    },
    render() {
      const { measurements } = model.frame(state);
      draw(panel, p, state);
      buttons.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(input.stops[i].set.order === state.order)),
      );
      status.textContent = layerStatus(p, state);
      return measurements;
    },
  };
}
