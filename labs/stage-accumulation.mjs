import { horizontalDrag, scanScene } from "./stage-scan.mjs";
import { el, stroke, text, pill, ink, muted, line, sea, blue, gold } from "./figure.mjs";
import { accumulationCaption, accumulationTerms, numberLabel, crop } from "./stage-accumulation-model.mjs";

const series = (points) => points.map((q) => q.join(",")).join(" ");
const dot = (g, x, y, color, r = 4) =>
  el(g, "circle", { cx: x, cy: y, r, fill: color, stroke: "white", "stroke-width": 1.4 });
function curve(g, pts, color) {
  el(g, "polyline", {
    points: series(pts),
    fill: "none",
    stroke: color,
    "stroke-width": 2.6,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
  });
}
function graph(stage, p, move) {
  const { low, high, nodes, width, maximum, minimum } = p;
  const velocity = p.source.signal === "velocity";
  const sign = velocity ? (p.absolute ? "路程" : "位移") : p.absolute ? "几何面积" : "有向积分";
  const svg = el(stage, "svg", {
    role: "group",
    viewBox: "0 0 720 345",
    "aria-label": "移动区间与累计量曲线，拖动两图中的高亮位置",
  });
  svg.style.cssText =
    "display:block;width:100%;height:auto;max-height:74vh;touch-action:pan-y;user-select:none;-webkit-user-select:none";
  const [xmin, xmax] = [nodes[0][0], nodes.at(-1)[0]];
  const ys = nodes.map((a) => a[1]);
  const ymin = Math.min(...ys, 0),
    ymax = Math.max(...ys, 0);
  const bound = (a, b) => (a === b ? [a - 1, b + 1] : [a, b]);
  const [bottom, top] = bound(ymin, ymax);
  const [min, max] = bound(Math.min(minimum.value, 0), Math.max(maximum.value, 0));
  const X = (x) => 44 + ((x - xmin) / (xmax - xmin)) * 339,
    Y = (y) => 253 - ((y - bottom) / (top - bottom)) * 168;
  const U = (x) => 463 + ((x - low) / (high - low)) * 222,
    A = (a) => 253 - ((a - min) / (max - min)) * 168;
  const label = numberLabel;
  for (const [a, b, z, t, y] of [
    [44, 383, Y(0), velocity ? "v (t)" : "f (x)", top],
    [463, 685, A(0), "A (u)", max],
  ]) {
    pill(svg, a - 36, 8, b - a + 62, 328, "#fbfdfd", line, 11);
    for (let i = 0; i <= 4; i++) stroke(svg, a, 85 + i * 42, b, 85 + i * 42, "#e3eeed", 1);
    stroke(svg, a, 85, a, 253, line);
    stroke(svg, a, z, b, z, "#a4baba", 1.4);
    text(svg, a - 18, 31, t, ink, 17, 680, "start");
    if (y) text(svg, a - 5, 85, label(y), muted, 12, 580, "end", 26);
    text(svg, a - 5, z, "0", muted, 12, 520, "end", 26);
  }
  text(svg, 384, 31, "窗口宽度 " + label(width), muted, 14, 580, "end", 192);
  text(svg, 690, 31, sign + "随 u 的变化", muted, 14, 580, "end", 156);
  for (const [v, t, x] of [
    [xmin, xmax, X],
    [low, high, U],
  ]) {
    text(svg, x(v), 273, label(v), muted, 14, 520, "middle", 58);
    text(svg, x(t), 273, label(t), muted, 14, 520, "middle", 58);
  }
  const paint = el(svg, "g");
  const original = nodes.map(([x, y]) => [X(x), Y(y)]);
  const samples = [
    ...Array.from({ length: 181 }, (_, i) => low + ((high - low) * i) / 180),
    ...p.events,
    ...maximum.intervals.flat(),
    ...minimum.intervals.flat(),
  ].sort((a, b) => a - b);
  curve(
    svg,
    samples.map((x) => [U(x), A(accumulationTerms(p, { start: x }).areaNow)]),
    sea,
  );
  curve(svg, original, ink);
  for (const [a, b] of maximum.intervals) {
    if (a === b) dot(svg, U(a), A(maximum.value), gold);
    else stroke(svg, U(a), A(maximum.value), U(b), A(maximum.value), gold, 3);
  }
  const shade = el(svg, "g");
  const handle = pill(svg, 29, 49, 370, 243, "transparent", "none", 0);
  const probe = pill(svg, 448, 49, 252, 243, "transparent", "none", 0);
  let now = low,
    offset = 0;
  const stops = [low, high, ...maximum.intervals.flat(), ...minimum.intervals.flat()];
  function select(x, pixel) {
    const z = Math.min(high, Math.max(low, x));
    const closest = stops.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    move(Math.abs(pixel(closest) - pixel(z)) <= 5 ? closest : z);
  }
  horizontalDrag(svg, handle, (px, first) => {
    const x = xmin + ((px - 44) * (xmax - xmin)) / 339;
    if (first) offset = x >= now - 0.01 * width && x <= now + width * 1.01 ? x - now : width / 2;
    select(x - offset, X);
  });
  horizontalDrag(svg, probe, (px) => select(low + ((px - 463) / 222) * (high - low), U));
  return (x, r) => {
    now = x;
    paint.replaceChildren();
    shade.replaceChildren();
    const end = x + width;
    const slice = crop(nodes, x, end);
    pill(paint, X(x), 70, X(end) - X(x), 190, "#e5f3f1", "none", 2);
    for (let i = 1; i < slice.length; i++) {
      const [a, b] = slice[i - 1],
        [c, d] = slice[i];
      const color = b + d < 0 ? "#ea9864" : "#3bb59e";
      el(paint, "polygon", {
        points: series([
          [X(a), Y(0)],
          [X(a), Y(b)],
          [X(c), Y(d)],
          [X(c), Y(0)],
        ]),
        fill: color,
        "fill-opacity": 0.5,
      });
    }
    for (const [u, y, c] of [
      [x, r.left, blue],
      [end, r.right, gold],
    ]) {
      stroke(shade, X(u), 68, X(u), 260, c, 1.65).setAttribute("stroke-dasharray", "5 4");
      dot(shade, X(u), Y(y), c, 5);
    }
    stroke(shade, X(x), 65, X(end), 65, sea, 2);
    pill(shade, (X(x) + X(end)) / 2 - 10, 59, 20, 12, sea, "white", 5);
    stroke(shade, U(x), A(0), U(x), A(r.integral), sea, 1.9).setAttribute("stroke-dasharray", "3 4");
    dot(shade, U(x), A(r.integral), sea, 6);
    text(shade, 211, 307, "[" + label(x) + ", " + label(end) + "]", ink, 17, 650, "middle", 310);
    text(shade, 571, 307, "A = " + label(r.integral), sea, 18, 680, "middle", 232);
    text(
      shade,
      573,
      60,
      (Math.abs(r.rate) < p.ytol ? "瞬时不变" : r.rate > 0 ? "递增" : "递减") +
        "    A′ = " +
        label(Math.abs(r.rate) < p.ytol ? 0 : r.rate),
      blue,
      14,
      630,
      "middle",
      233,
    );
  };
}
export function accumulationScene(lab) {
  const p = lab.scene.input.accumulation;
  return scanScene(lab, {
    play: "平移窗口",
    mount: (stage, move) => graph(stage, p, move),
    caption: (x) => accumulationCaption(p, x),
    tolerance: p.xtol,
  });
}
