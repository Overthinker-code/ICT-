import { horizontalDrag, scanScene } from "./stage-scan.mjs";
import { el, stroke, text, pill, ink, muted, line, sea, blue, gold } from "./figure.mjs";
import {
  affineLabel,
  windowProof,
  partLabel,
  accumulationCaption,
  accumulationTerms,
  numberLabel,
  crop,
} from "./stage-accumulation-model.mjs";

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
  const label = partLabel;
  const tick = (n) => (label(n).length <= 4 ? label(n) : String(+n.toPrecision(3)).replace("-", "−"));
  for (const [a, b, z, t, y] of [
    [44, 383, Y(0), velocity ? "v (t)" : "f (x)", top],
    [463, 685, A(0), "A (u)", max],
  ]) {
    pill(svg, a - 36, 8, b - a + 62, 328, "#fbfdfd", line, 11);
    for (let i = 0; i <= 4; i++) stroke(svg, a, 85 + i * 42, b, 85 + i * 42, "#e3eeed", 1);
    stroke(svg, a, 85, a, 253, line);
    stroke(svg, a, z, b, z, "#a4baba", 1.4);
    text(svg, a - 18, 31, t, ink, 17, 680, "start");
    if (y && z - 85 >= 18) text(svg, a - 5, 85, tick(y), muted, 12, 580, "end", 26);
    const floor = a === 44 ? bottom : min;
    if (floor < 0 && 253 - z >= 18) text(svg, a - 5, 253, tick(floor), muted, 12, 580, "end", 26);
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
  const pieces = [];
  const paintAt = (x, r) => {
    pieces.length = 0;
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
      const piece = el(paint, "polygon", {
        points: series([
          [X(a), Y(0)],
          [X(a), Y(b)],
          [X(c), Y(d)],
          [X(c), Y(0)],
        ]),
        fill: color,
        "fill-opacity": 0.5,
      });
      pieces.push(piece);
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
  function highlight(i) {
    pieces.forEach((piece, k) => {
      piece.setAttribute("fill-opacity", i == null ? ".5" : i === k ? ".84" : ".21");
      piece.setAttribute("stroke", k === i ? ink : "none");
      piece.setAttribute("stroke-width", "1.4");
    });
  }
  return { paintAt, highlight };
}

// The expandable breakdown shares the graph's exact zero crossings. Defer
// formatting the rows until requested, so scrubbing stays inexpensive.
function breakdown(stage, p, highlight) {
  const root = document.createElement("details");
  root.className = "window-breakdown";
  root.style.cssText =
    "margin:6px 0 0;text-align:left;border-bottom:1px solid #d5e5e3;color:#294d4e;font-size:13px;line-height:1.5;font-variant-numeric:tabular-nums";
  stage.append(root);
  const label = document.createElement("summary");
  label.style.cssText = "cursor:pointer; padding:8px 2px; font-weight:620";
  const host = document.createElement("div");
  root.append(label, host);
  const velocity = p.source.signal === "velocity";
  const signal = velocity ? "位移" : "定积分",
    distance = velocity ? "路程" : "几何面积";
  const f = partLabel;
  const relation = (...nums) =>
    nums.every((x) => {
      const displayed = f(x).replace("−", "-");
      return displayed.includes("/") || +displayed === x;
    })
      ? " = "
      : " ≈ ";
  let current,
    selected = null,
    rows = [];
  const choose = (i) => {
    highlight(i);
    rows.forEach((b, k) => {
      b.style.background = i === k ? "#e5f3ef" : "transparent";
      b.setAttribute("aria-pressed", String(k === selected));
    });
  };
  const draw = () => {
    host.replaceChildren();
    rows = [];
    selected = null;
    highlight(null);
    if (!root.open || current == null) return;
    const { positive, negative, oriented, magnitude, cuts } = windowProof(p, current);
    const note = document.createElement("div");
    note.style.cssText = "color:#55716d;font-size:12px;padding:2px 0 6px";
    note.textContent = "按折点与过零点分段。选中一行，在左图中核对该段。";
    host.append(note);
    const list = document.createElement("div");
    list.style.cssText = "max-height:170px;overflow:auto;overscroll-behavior:contain";
    host.append(list);
    const toText = (x) => (x < 0 ? "(" + f(x) + ")" : f(x));
    for (const [i, part] of cuts.entries()) {
      const b = document.createElement("button");
      b.type = "button";
      b.style.cssText =
        "display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:2px 10px;cursor:pointer;width:100%;padding:5px 8px;font:inherit;color:inherit;background:transparent;border:0;border-left:4px solid " +
        (part.signed < 0 ? "#d88a50" : "#29a391") +
        ";border-radius:4px;margin:2px 0";
      const range = document.createElement("span");
      range.textContent = "[" + f(part.from) + ", " + f(part.to) + "]";
      const formula = document.createElement("span");
      formula.textContent =
        "(" +
        f(part.left) +
        " + " +
        toText(part.right) +
        ") × " +
        f(part.to - part.from) +
        " ÷ 2" +
        relation(part.left, part.right, part.to - part.from, part.signed) +
        f(part.signed);
      b.append(range, formula);
      b.onpointerenter = () => choose(i);
      b.onpointerleave = () => choose(selected);
      b.onfocus = () => choose(i);
      b.onblur = () => choose(selected);
      b.onclick = () => {
        selected = selected === i ? null : i;
        choose(selected);
      };
      b.setAttribute("aria-pressed", "false");
      rows.push(b);
      list.append(b);
    }
    const totals = document.createElement("div");
    totals.style.cssText = "display:flex;gap:5px 18px;flex-wrap:wrap;font-weight:600;padding:7px 0";
    for (const [key, op, value] of [
      [signal, "−", oriented],
      [distance, "+", magnitude],
    ]) {
      const out = document.createElement("span");
      out.textContent =
        key +
        "　" +
        f(positive) +
        " " +
        op +
        " " +
        f(negative) +
        relation(positive, negative, value) +
        f(value);
      totals.append(out);
    }
    host.append(totals);
    if (negative > p.atol) {
      const diff = document.createElement("div");
      diff.style.cssText = "color:#8b4e1c;padding:0 0 8px";
      diff.textContent =
        "横轴下方的 " + f(negative) + " 从减项变为加项，两种读数相差 " + f(2 * negative) + "。";
      host.append(diff);
    }
  };
  root.ontoggle = draw;
  return (u, signed, absolute) => {
    if (current !== u) {
      current = u;
      label.textContent = "分段核算　" + signal + " " + f(signed) + "　" + distance + " " + f(absolute);
      if (root.open) draw();
    } else if (root.open) choose(selected);
  };
}
function proofPanel(stage, p, move) {
  if (!p.pieces?.length) return () => {};
  const node = (host, tag, label, css = "") => {
    const el = document.createElement(tag);
    el.style.cssText = css;
    if (label) el.textContent = label;
    host.append(el);
    return el;
  };
  const wrap = node(
    stage,
    "div",
    "",
    "background:#f4f8f7;border:1px solid #dbe9e6;border-radius:10px;padding:9px 12px;margin-top:7px;display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;font-size:12px;color:#345651;text-align:left;font-variant-numeric:tabular-nums",
  );
  const expression = node(wrap, "div", "", "flex:1 1 230px;line-height:1.7");
  const law = node(expression, "b", "", "font-size:14px;color:#006857");
  const detail = node(expression, "div");
  const actions = node(wrap, "div", "", "display:flex;gap:6px;align-items:center");
  const step = (name, dir) => {
    const b = node(
      actions,
      "button",
      name,
      "padding:4px 9px;background:white;border:1px solid #cadcd7;border-radius:7px;color:#285850;cursor:pointer;font:inherit",
    );
    b.type = "button";
    b.onclick = () => {
      const part = p.pieces[idx + dir];
      if (part) move((part.from + part.to) / 2);
    };
    return b;
  };
  let idx = 0;
  const prev = step("上一段", -1),
    position = node(actions, "span"),
    next = step("下一段", 1);
  if (p.pieces.length === 1) actions.style.display = "none";
  const meaning = p.source.signal === "velocity" ? "速度" : "高度";
  return (u) => {
    const pick = p.pieces.findIndex((x) => x.to > u);
    idx = pick < 0 ? p.pieces.length - 1 : pick;
    const r = p.pieces[idx];
    law.textContent =
      "A′(u) = " + affineLabel(r.derivative) + "　" + numberLabel(r.from) + " ≤ u ≤ " + numberLabel(r.to);
    const basis = p.absolute ? (p.source.signal === "velocity" ? "速率" : "高度的绝对值") : meaning;
    detail.textContent =
      "右端" + basis + " " + affineLabel(r.right) + "　减去左端" + basis + " " + affineLabel(r.left);
    position.textContent = idx + 1 + " / " + p.pieces.length;
    for (const [b, off] of [
      [prev, idx === 0],
      [next, idx === p.pieces.length - 1],
    ]) {
      b.disabled = off;
      b.style.opacity = off ? ".48" : "1";
    }
  };
}
export function accumulationScene(lab) {
  const p = lab.scene.input.accumulation;
  return scanScene(lab, {
    play: "平移窗口",
    mount: (stage, move) => {
      const { paintAt, highlight } = graph(stage, p, move),
        proof = proofPanel(stage, p, move),
        explain = breakdown(stage, p, highlight);
      return (u, readings) => {
        paintAt(u, readings);
        proof(u);
        const { integral, companion } = readings;
        if (Number.isFinite(companion))
          explain(u, p.absolute ? companion : integral, p.absolute ? integral : companion);
        else {
          const { oriented, magnitude } = accumulationTerms(p, { start: u });
          explain(u, oriented, magnitude);
        }
      };
    },
    caption: (x) => accumulationCaption(p, x),
    tolerance: p.xtol,
  });
}
