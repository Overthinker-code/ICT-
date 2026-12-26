import { readingText } from "./reading-text.mjs";

// A spatial scene must retain a Euclidean camera. A bare numerical aspect
// ratio is never enough to reinterpret physical geometry as a chart.
const chartKinds = new Set(["line", "guide", "arrow", "point", "curve", "area", "trail"]);
const spatial = /^(?:[kcdnumμ]?m|ft|in|米|厘米|毫米|千米|公里)$/i;

// Two graphs enclosing a region provide stronger evidence than an aspect
// ratio. Only use implicit x/y for dimensionless functions. In particular,
// line segments in a mechanism or a general parametric path are not graphs.
function ribbonChart(input) {
  const boundaries = input.objects.filter((o) => o.type === "area");
  if (!boundaries.length) return false;
  const graph = (o) => o?.type === "curve" && typeof o.param === "string" && o.x === o.param;
  const dimensionless = (unit) => !unit || unit === "1" || unit === "平方单位";
  if (
    !dimensionless(input.unit) ||
    [...input.controls, ...input.readings].some((row) => !dimensionless(row.unit)) ||
    input.objects.some((o) => o.role || o.material || (!graph(o) && !["line", "point", "guide", "area"].includes(o.type)))
  )
    return false;
  return boundaries.every((region) => {
    const ids = region.boundaries;
    if (!Array.isArray(ids) || ids.length !== 2 || ids[0] === ids[1] || region.points?.length !== 2) return false;
    const pair = ids.map((i) => input.objects[i]);
    return pair.some(graph) && pair.every((o) => graph(o) || o?.type === "line");
  });
}

// Compare time-dependent scalar profiles using one fixed vertical scale
// across playback. Never stretch an apparatus, a path or a vector field.
function profileAxes(input, dx, dy) {
  if (dx < 48 * dy || !spatial.test(input.unit) ||
      input.controls.length !== 1 || !/^(?:s|ms|秒|毫秒)$/.test(input.controls[0].unit) ||
      !input.readings.length || !input.readings.every(r => spatial.test(r.unit)) ||
      input.points.some(p => p.drag || p.dragY)) return;
  const curves = input.objects.filter(o => o.type === "curve");
  if (curves.length < 2 || !curves.every(o => o.x === o.param && o.param &&
      Number.isFinite(o.min) && o.min === curves[0].min && o.max === curves[0].max &&
      Number.isFinite(o.max) && o.baseY == null)) return;
  const horizontal = o => {
    const pts = [o.from, o.to].map(id => input.points.find(p => p.id === id));
    return pts.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y)) && pts[0].y === pts[1].y;
  };
  if (input.objects.some(o => o.material || o.role || !(
    o.type === "curve" || o.type === "point" || (["guide","line"].includes(o.type) && horizontal(o))
  ))) return;
  const unit = input.unit;
  const metric = unit === "m" || unit === "米";
  const factor = metric && dy < 0.01 ? 1000 : metric && dy < 1 ? 100 : 1;
  const display = factor === 1000 ? "mm" : factor === 100 ? "cm" : unit;
  return { x: { label: "x", unit }, y: { label: "y", unit, display, factor }, magnified: true };
}

function inferred(input, dim) {
  const points = input.points;
  const fields = [...input.controls, ...input.readings];
  const unitSet = new Set(),
    stems = new Set();
  for (const p of points) {
    const token = p[dim];
    if (typeof token !== "string" || !/^[a-zA-Z]\w*$/.test(token)) return;
    const field = fields.find((k) => k.key === token);
    if (field?.unit) unitSet.add(field.unit);
    const stem = token.endsWith(p.id) ? token.slice(0, -p.id.length).replace(/_$/, "") : "";
    if (!stem) return;
    stems.add(stem);
  }
  if (stems.size !== 1 || unitSet.size > 1) return;
  return { label: [...stems][0], unit: [...unitSet][0] ?? "" };
}
export function stageAxes(input) {
  if (
    !input.bounds ||
    input.transition ||
    input.profile ||
    input.assembly ||
    input.chain ||
    input.span ||
    input.field ||
    input.transmission ||
    input.levels ||
    input.intersections ||
    input.rigging ||
    input.rolling ||
    input.slider ||
    input.motion ||
    input.optics ||
    input.flight ||
    input.balance ||
    input.rotaryHandles?.length ||
    input.objects.some((o) => !chartKinds.has(o.type) || o.tangentTo) ||
    input.points.some(
      (p) => p.foot || p.meet || p.angle != null || p.center || p.secant || p.cross || p.between,
    ) ||
    input.readings.some((r) => r.angle || r.distance || r.overlap)
  )
    return;
  const { left, right, bottom, top } = input.bounds;
  const dx = right - left,
    dy = top - bottom;
  if (!(dx > 0 && dy > 0)) return;
  const explicit = input.axes?.x?.label && input.axes?.y?.label;
  if (!explicit) {
    const profile = profileAxes(input, dx, dy);
    if (profile) return profile;
  }
  if (!explicit && ribbonChart(input))
    return { x: { label: "x", unit: "" }, y: { label: "y", unit: "" } };
  if (!explicit && (input.unit || input.points.length < 2 || Math.max(dx / dy, dy / dx) < 8)) return;
  const x = explicit ? input.axes.x : inferred(input, "x");
  const y = explicit ? input.axes.y : inferred(input, "y");
  if (!x || !y || x.label === y.label || (spatial.test(x.unit) && spatial.test(y.unit))) return;
  if (
    !explicit &&
    ((!x.unit && !y.unit) ||
      x.unit === y.unit ||
      (!x.unit && spatial.test(y.unit)) ||
      (!y.unit && spatial.test(x.unit)) ||
      (/^(x|y|z)$/i.test(x.label) && /^(x|y|z)$/i.test(y.label)))
  )
    return;
  return { x, y };
}
function extent(min, max, pixels, gap) {
  const span = max - min;
  const low = min >= 0 && min <= 0.4 * span ? 0 : min - 0.06 * span;
  const high = max <= 0 && max >= -0.4 * span ? 0 : max + 0.06 * span;
  const raw = (high - low) / Math.max(2, Math.floor(pixels / gap));
  const scale = 10 ** Math.floor(Math.log10(raw));
  const step = scale * ([1, 2, 2.5, 5, 10].find((x) => scale * x >= raw) ?? 10);
  const ticks = [];
  const first = Math.ceil(low / step - 1e-11);
  for (let k = 0; k < 24; k++) {
    const value = (first + k) * step;
    if (value > high + step * 1e-10) break;
    if (ticks.length && readingText(value) === readingText(ticks.at(-1))) continue;
    ticks.push(value);
  }
  return { low, high, ticks };
}
export function chartView(box, width, height, axes, showCoordinates = true) {
  const l = Math.min(67, width * 0.18),
    r = width - 34,
    t = 47,
    b = height - 48;
  const x = extent(box.left, box.right, r - l, 64);
  const factor = axes.y.factor ?? 1;
  const y = extent(box.bottom * factor, box.top * factor, b - t, 43);
  y.low /= factor;
  y.high /= factor;
  y.ticks = y.ticks.map(v => v / factor);
  let sx = (r - l) / (x.high - x.low),
    sy = (b - t) / (y.high - y.low);
  // The angle and magnitude of a phasor (or any pair of components)
  // rely on a single Euclidean scale. Expand the shorter extent instead
  // of stretching the arrows to fill a wide viewport.
  if (axes.x.unit && axes.x.unit === axes.y.unit && !axes.magnified) {
    const scale = Math.min(sx,sy);
    for (const [axis,pixels] of [[x,r-l],[y,b-t]]) {
      const pad = Math.max(0,(pixels / scale - (axis.high-axis.low))/2);
      axis.low -= pad;
      axis.high += pad;
    }
    sx = sy = scale;
    if (axes.magnified === false) y.ticks = y.ticks.filter(v => v === 0);
  }
  return {
    width,
    height,
    scale: sx,
    scaleY: sy,
    chart: { x, y, l, r, t, b, axes, showCoordinates },
    screen: ({ x: a, y: c }) => ({ x: l + (a - x.low) * sx, y: b - (c - y.low) * sy }),
    world: ({ x: a, y: c }) => ({ x: x.low + (a - l) / sx, y: y.low + (b - c) / sy }),
  };
}

export function drawAxes(ctx, view, objects, { segment, arrow }) {
  const {
    screen,
    width,
    height,
    chart: { x, y, l, r, t, b, axes },
  } = view;
  ctx.save();
  ctx.font = '500 12px -apple-system, "PingFang SC", sans-serif';
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#496564";
  for (const tick of x.ticks) {
    const px = screen({ x: tick, y: 0 }).x;
    segment({ x: px, y: t }, { x: px, y: b }, tick === 0 ? "#99afbd" : "#d7e5eb", 1);
    ctx.textAlign = "center";
    ctx.fillText(readingText(tick), px, b + 15, 58);
  }
  for (const tick of y.ticks) {
    const py = screen({ x: 0, y: tick }).y;
    segment({ x: l, y: py }, { x: r, y: py }, tick === 0 ? "#99afbd" : "#d7e5eb", 1);
    ctx.textAlign = "right";
    ctx.fillText(readingText(tick * (axes.y.factor ?? 1)), l - 9, py, l - 12);
  }
  const base = { x: l, y: b };
  for (const end of [
    { x: r + 9, y: b },
    { x: l, y: t - 9 },
  ]) {
    segment(base, end, "#597879", 1.35);
    arrow(base, end, "#597879", 7);
  }
  const title = (axis) => axis.label + (axis.unit ? " / " + axis.unit : "");
  ctx.font = '600 13px -apple-system, "PingFang SC", sans-serif';
  ctx.fillStyle = "#244946";
  ctx.textAlign = "left";
  const vertical = axes.magnified === undefined ? title(axes.y)
    : axes.magnified ? "y / " + axes.y.display + "　纵向放大 ×" + readingText(view.scaleY / view.scale)
    : title(axes.y) + "　等比例";
  ctx.fillText(vertical, l - 3, t - 24, Math.max(64, width - l - 140));
  ctx.textAlign = "right";
  ctx.fillText(title(axes.x), r, b + 34, width * 0.65);
  ctx.restore();
  objects.push(
    { x: 0, y: 0, w: l - 1, h: height, weight: 80 },
    { x: l, y: b + 1, w: width - l, h: height - b, weight: 80 },
    { x: l, y: 0, w: width - l, h: t - 11, weight: 70 },
  );
}

// Bind only visible points whose coordinate is the control itself. Derived
// curves and constrained points retain the authored inverse-drag protocol.
export function chartPoints(input) {
  const controls = new Set(input.controls.map((c) => c.key));
  const visible = new Set(input.objects.filter((o) => o.type === "point" && o.show == null).map((o) => o.at));
  return input.points.map((p) => {
    if (p.drag || !visible.has(p.id)) return p;
    const x = controls.has(p.x),
      y = controls.has(p.y);
    if (!x && !y) return p;
    return { ...p, drag: x ? p.x : p.y, ...(x && y && p.x !== p.y ? { dragY: p.y } : {}) };
  });
}

export function chartStatus(axes, shot, movable, selected, note) {
  if (note && note !== "观察物体位置和读数的变化。") return note;
  const p = movable.find((p) => p.id === selected) ?? movable[0];
  if (!p) return "沿横、纵坐标读出对应的量，调整下方参数作比较。";
  const point = shot.points[p.id];
  const describe = (axis, value) =>
    axis.label + " " + readingText(value) + (axis.unit ? " " + axis.unit : "");
  return (
    "拖动 " + p.id + " 点，沿虚线读数。" + describe(axes.x, point.x) + "，" + describe(axes.y, point.y) + "。"
  );
}
