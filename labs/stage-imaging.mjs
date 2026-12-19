import { scanScene, horizontalDrag } from "./stage-scan.mjs";
import { fmtLens, imagingStatus, atScreen, beamCaption } from "./stage-imaging-model.mjs";
import { el, stroke, text, pill, ink, muted, line, sea, blue, gold, light } from "./figure.mjs";
const axis = 159,
  left = 36,
  right = 503,
  ruler = 284;
const clear = "#087c76",
  warm = "#ba6925",
  deep = "#193f4c";
function arrow(parent, x, base, y, color, weight = 4) {
  const height = Math.abs(y - base),
    head = Math.min(height * 0.35, 10) * Math.sign(y - base);
  stroke(parent, x, base, x, y - head * 0.7, color, Math.min(weight, height * 0.24));
  const w = Math.abs(head) * 0.6;
  el(parent, "polygon", {
    points: [
      [x - w, y - head],
      [x + w, y - head],
      [x, y],
    ]
      .map((p) => p.join(","))
      .join(" "),
    fill: color,
  });
}
function drawBench(host, p, min, max, change) {
  const X = (z) => left + ((right - left) * (z - p.object)) / p.length;
  const H = Math.min(35, 92 / Math.max(1, ...p.sharp.map((z) => (p.screen - z) / (z - p.object))));
  const Y = (h) => axis - H * h;
  const s = el(host, "svg", {
    viewBox: "0 0 708 353",
    role: "group",
    "aria-label": "固定物体和光屏，拖动凸透镜，观察箭头尖端发出的光",
  });
  s.style.cssText =
    "display:block;width:100%;height:auto;max-height:72vh;touch-action:pan-y;user-select:none;-webkit-user-select:none";
  const defs = el(s, "defs");
  el(el(defs, "clipPath", { id: "optical-window" }), "rect", {
    x: left - 1,
    y: 45,
    width: right - left + 3,
    height: 218,
  });
  el(el(defs, "clipPath", { id: "screen-mask" }), "rect", { x: 545, y: 50, width: 145, height: 218 });
  const glass = el(defs, "linearGradient", { id: "lens-glass", x1: "0", x2: "1", y1: "0", y2: "0" });
  for (const [offset, color] of [
    [0, "#73becf"],
    [0.32, "#ffffff"],
    [0.63, "#d2f3fa"],
    [1, "#56aebf"],
  ])
    el(glass, "stop", { offset, "stop-color": color });
  pill(s, 8, 7, 518, 338, "#f8fbfb", line, 13);
  text(s, 24, 27, "近轴光路", ink, 16, 680, "start");
  text(s, 506, 27, "f = " + fmtLens(p.focal) + " " + p.unit, muted, 15, 560, "end", 143);
  pill(s, 535, 7, 166, 338, "#edf4f2", "none", 13);
  const viewTitle = text(s, 618, 27, "光屏正视图", ink, 16, 680);
  pill(s, 545, 50, 145, 218, "white", line, 8);
  for (const y of [axis - H * 2, axis - H, axis + H, axis + H * 2]) stroke(s, 546, y, 553, y, line);
  stroke(s, 549, axis, 685, axis, "#d0dddc", 1.1).setAttribute("stroke-dasharray", "4 4");
  stroke(s, 618, 55, 618, 263, "#d0dddc", 1.1).setAttribute("stroke-dasharray", "4 4");
  stroke(s, left, axis, right, axis, "#98b8b5").setAttribute("stroke-dasharray", "6 5");
  stroke(s, left, ruler, right, ruler, "#6f8e92", 3);
  for (let i = 0; i <= 40; i++) {
    const x = left + ((right - left) * i) / 40;
    stroke(s, x, ruler + 3, x, ruler + (i % 5 ? 7 : 12), line, 1.3);
  }
  for (const [x, txt, anchor] of [
    [left, "物 · " + fmtLens(p.object), "start"],
    [right, "屏 · " + fmtLens(p.screen), "end"],
  ])
    text(s, x, 319, txt, muted, 15, 600, anchor, 118);
  const optics = el(s, "g", { "clip-path": "url(#optical-window)" });
  const screen = el(s, "g", { "clip-path": "url(#screen-mask)" });
  const fx = el(s, "g");
  const target = pill(s, left, 44, right - left, 259, "transparent", "none", 0);
  const stops = [...p.sharp, p.object + p.focal, p.object + p.length / 2].filter((x) => x >= min && x <= max);
  horizontalDrag(s, target, (t) => {
    const z = p.object + ((t - left) / (right - left)) * p.length;
    const hit = stops.reduce((a, b) => (Math.abs(X(a) - t) < Math.abs(X(b) - t) ? a : b));
    change(Math.abs(X(hit) - t) < 6 ? hit : Math.min(max, Math.max(min, +z.toPrecision(6))));
  });
  return (z, r) => {
    const x = X(z);
    for (const g of [optics, screen, fx]) g.replaceChildren();
    const lensTop = axis - 92,
      lensBottom = axis + 92;
    const a = atScreen(p, z, -1),
      b = atScreen(p, z, 1),
      c = atScreen(p, z, 0);
    // Two marginal rays and the chief ray all start at the SAME object tip.
    el(optics, "polygon", {
      fill: "#f7c270",
      "fill-opacity": 0.19,
      points: [
        [left, Y(1)],
        [x, Y(-1)],
        [right, Y(a)],
        [right, Y(b)],
        [x, Y(1)],
      ]
        .map((a) => a.join(","))
        .join(" "),
    });
    el(optics, "path", {
      d: "M " + x + " " + lensTop + " q -22 92 0 184 q 22 -92 0 -184 Z",
      stroke: "#4589aa",
      fill: "url(#lens-glass)",
      "stroke-width": 1.5,
    });
    for (const h of [1, -1, 0]) {
      const y = atScreen(p, z, h),
        color = h === 0 ? sea : warm;
      stroke(optics, left, Y(1), x, Y(h), color, 1.8);
      stroke(optics, x, Y(h), right, Y(y), color, 1.8);
    }
    const img = z + r.v;
    if (r.finite && !r.focused && img > z && img < p.screen) {
      const ix = X(img),
        iy = Y(r.magnification);
      arrow(optics, ix, axis, iy, blue, 3);
      if (
        iy >= 67 &&
        iy < 240 &&
        ix > left + 29 &&
        ix < right - 29 &&
        Math.abs(x - ix) > 25 &&
        Math.abs(ix - X(z + p.focal)) > 26
      )
        text(optics, ix, iy < axis ? iy - 14 : iy + 14, "实像", blue, 14, 620);
    }
    arrow(optics, left, axis, Y(1), ink);
    stroke(optics, right, 49, right, 260, deep, 3.5);
    for (const [h, t] of [
      [-1, "F"],
      [1, "F′"],
    ]) {
      const dx = X(z + h * p.focal);
      if (dx > left + 14 && dx < right - 14 && Math.abs(dx - x) > 17) {
        el(optics, "circle", { cx: dx, cy: axis, r: 3.8, fill: deep, stroke: "white", "stroke-width": 1.4 });
        text(optics, dx, axis + 16, t, ink, 14, 640);
      }
    }
    // A virtual image is always beyond the left end of this bench.
    // Give it its own scale instead of projecting it onto a physical screen.
    viewTitle.textContent = r.magnification > 0 ? "反向延长示意" : "光屏正视图";
    if (r.magnification > 0) {
      const ix = 562,
        lx = 654,
        ox = lx - (lx - ix) / r.magnification,
        y = 184,
        top = y - 73,
        oy = y - 73 / r.magnification;
      pill(screen, 545, 50, 145, 218, "#fbfdfd");
      stroke(screen, 550, y, 685, y, line);
      stroke(screen, lx, 75, lx, 234, blue, 3);
      for (const k of [oy, y]) {
        const col = k === y ? sea : warm;
        stroke(screen, ix, top, lx, k, col, 1.3).setAttribute("stroke-dasharray", "4 4");
        stroke(screen, ox, oy, lx, k, col, 1.8);
        stroke(screen, lx, k, 685, k + ((685 - lx) * (k - top)) / (lx - ix), col, 1.8);
      }
      arrow(screen, ix, y, top, blue, 3);
      arrow(screen, ox, y, oy, deep, 3);
      text(screen, 569, 94, "虚像", blue, 14, 600);
      text(screen, 643, 249, "透镜", muted, 14, 550);
      if (oy < 174) text(screen, Math.min(ox, 624), 207, "物", deep, 14, 600);
      text(fx, 618, 291, "正立虚像", blue, 17, 680);
      text(fx, 618, 318, "光屏接不到虚像", muted, 14, 520);
    } else {
      // Uniform samples across a finite aperture give a blur band on the
      // screen. A sharp image is shown only when all rays meet there.
      const count = r.focused ? 1 : 31,
        spread = (H * Math.abs(b - a)) / 2;
      for (let i = 0; i < count; i++) {
        const d = count === 1 ? 0 : spread * (i / 15 - 1),
          g = el(screen, "g", { opacity: 1 / count });
        arrow(g, 618, axis + d, Y(c) + d, deep, 6);
      }
      if (!r.focused)
        for (const y of [a, b, c]) {
          el(screen, "circle", { cx: 618, cy: Y(y), r: 3.6, fill: y === c ? sea : warm });
        }
      text(fx, 618, 291, r.focused ? "清晰成像" : "未对焦", r.focused ? clear : gold, 17, 680);
      text(
        fx,
        618,
        318,
        r.focused
          ? "各束光在屏上会聚"
          : Math.max(Math.abs(a), Math.abs(b)) > 106 / H
            ? "部分光线超出视野"
            : "色点标出三条射线",
        muted,
        14,
        520,
        "middle",
        152,
      );
    }
    stroke(fx, x, lensBottom, x, ruler, blue, 2);
    for (const t of p.sharp)
      el(fx, "circle", { cx: X(t), cy: ruler, r: 5.3, fill: "white", stroke: clear, "stroke-width": 2 });
    pill(fx, x - 14, ruler - 10, 28, 20, blue, "white", 7);
    for (const k of [-4, 0, 4]) stroke(fx, x + k, ruler - 4, x + k, ruler + 4, "white", 1.2);
    text(fx, (left + right) / 2, 319, "透镜  " + fmtLens(z) + " " + p.unit, blue, 16, 650, "middle", 184);
  };
}
export function imagingScene(lab) {
  const p = lab.scene.input.imaging;
  if (p.parallel) return parallelScene(lab, p);
  return scanScene(lab, {
    play: "扫描光具座",
    seconds: 12,
    tolerance: 1e-10 * p.length,
    mount: (stage, move, { min, max }) => drawBench(stage, p, min, max, move),
    caption: (z) => imagingStatus(p, z),
  });
}

function parallelScene(lab, p) {
  const fixed = p.fixedScreen;
  const power = lab.scene.input.controls.find(c => c.key === "brightness");
  return scanScene(lab, {
    play: fixed ? "逐渐增亮" : "移动光屏",
    seconds: fixed ? 5 : 10,
    tolerance: fixed ? 1e-10 : p.focal * 8 * Number.EPSILON,
    mount: (stage, move, driver) => drawParallel(stage, p, lab.state, driver, move),
    caption: (_, r) => beamCaption(p, r),
    extras: () => {
      if (!fixed) lab.control(power.key, power.label, power.min, power.max, 0.01, power.unit);
    },
  });
}

function drawParallel(stage, p, state, driver, move) {
  const x = 150, y = 144, end = 490, bench = 249, cx = 618;
  const max = p.fixedScreen ? Math.max(p.screen, p.focal) : driver.max;
  const X = z => x + (end - x) * (z / max);
  const xf = X(p.focal), scale = Math.max(1, max / p.focal - 1);
  const height = 75 / scale, radius = 57 / scale;
  const s = el(stage, "svg", {
    viewBox: "0 0 708 337", role: "group",
    "aria-label": "沿主轴平行入射的光经薄凸透镜折射，右侧是光屏正视图。" +
      (p.fixedScreen ? "镜屏距离固定。" : "拖动青色光屏，观察光斑变化。"),
  });
  s.style.cssText = "display:block;width:100%;height:auto;max-height:72vh;touch-action:pan-y;user-select:none;-webkit-user-select:none";
  pill(s, 8, 7, 518, 322, "#f8fbfb", line, 13);
  pill(s, 535, 7, 166, 322, "#edf4f2", "none", 13);
  text(s, 25, 28, "平行入射 · 近轴光路", ink, 16, 670, "start");
  text(s, 507, 28, "f = " + fmtLens(p.focal) + " " + p.unit, muted, 15, 570, "end", 146);
  text(s, cx, 28, "光屏正视图", ink, 16, 670);
  const screenBg = "#18343d";
  pill(s, 546, 48, 144, 192, screenBg, "none", 9);
  stroke(s, 555, y, 681, y, "#41616b", 1).setAttribute("stroke-dasharray", "4 4");
  stroke(s, cx, 57, cx, 230, "#41616b", 1).setAttribute("stroke-dasharray", "4 4");
  stroke(s, 22, y, 511, y, "#94acae", 1).setAttribute("stroke-dasharray", "5 4");
  stroke(s, x, bench, end, bench, "#6f8e92", 2);
  for (let i = 0; i <= 20; i++) {
    const loc = x + (end - x) * i / 20;
    stroke(s, loc, bench + 1, loc, bench + (i % 5 ? 6 : 9), line, 1.3);
  }
  stroke(s, xf, bench - 7, xf, bench + 8, gold, 2);
  text(s, xf, bench + 22, "F", gold, 16, 680);
  text(s, x, bench + 22, "O", blue, 16, 680);
  text(s, 22, bench + 19, "薄凸透镜", blue, 15, 630, "start");
  // The drawn lens has finite thickness only as a visual marker. All ray
  // deflections take place at the same principal plane.
  const body = el(s, "path", {
    d: "M150 49 Q125 144 150 239 Q175 144 150 49Z",
    fill: "#d4edf6", stroke: "#5e92af", "stroke-width": 1.5,
  });
  stroke(s, x, 49, x, bench, blue, 1.3);
  const beam = el(s, "g"), panel = el(s, "g"), info = el(s, "g");
  if (!p.fixedScreen) {
    const target = pill(s, x - 5, 40, end - x + 17, 239, "transparent", "none", 0);
    target.setAttribute("data-screen-drag", "");
    horizontalDrag(s, target, at => {
      const z = Math.max(driver.min, Math.min(driver.max, max * (at - x) / (end - x)));
      move(Math.abs(at - xf) <= 5 ? p.focal : +z.toPrecision(8));
    });
  }
  return (_, r) => {
    for (const g of [beam, panel, info]) g.replaceChildren();
    const xs = X(r.screenGap);
    // Switch to the thin optical plane when there is no room between it
    // and the screen for a curved glass symbol.
    body.setAttribute("opacity", Math.max(0, Math.min(1, (xs - x - 13) / 8)));
    const factor = -r.offset / p.focal;
    const intensity = state.brightness;
    const alpha = 0.16 + 0.84 * intensity / 3;
    const display = el(beam, "g", { opacity: alpha, "data-beam": "rays" });
    el(display, "polygon", {
      points: [[25, y - height], [x, y - height], [xs, y - height * factor],
        [xs, y + height * factor], [x, y + height], [25, y + height]].map(t => t.join(",")).join(" "),
      fill: "#f7b342", "fill-opacity": 0.32,
    });
    for (const h of [-1, -0.5, 0, 0.5, 1]) {
      const start = y - h * height, hit = y - h * height * factor;
      const color = Math.abs(h) === 1 ? "#b36019" : "#d98919";
      stroke(display, 25, start, x, start, color, 2.3);
      el(display, "path", {d: "M75 " + (start - 4) + "l9 4-9 4Z", fill:color});
      const ray = stroke(display, x, start, xs, hit, color, 2.3);
      ray.setAttribute("data-ray", h);
    }
    stroke(info, xf, y + 6, xf, bench - 10, "#a48454", 1).setAttribute("stroke-dasharray", "3 5");
    el(info, "circle", { cx: xf, cy: y, r: 3.6, fill: "white", stroke: gold, "stroke-width": 2 });
    stroke(info, xs, 59, xs, bench, clear, Math.min(5, xs - x)).setAttribute("data-screen", "");
    if (!p.fixedScreen) {
      pill(info, xs - 15, bench - 11, 30, 21, clear, "white", 7);
      for (const dx of [-4, 0, 4]) stroke(info, xs + dx, bench - 4, xs + dx, bench + 4, "white", 1.1);
    }
    text(info, Math.max(xs, x + 13), 48, "屏", clear, 14, 680);
    text(info, 26, 304, (p.fixedScreen ? "屏位固定" : "拖动光屏") +
      "  ·  w = " + fmtLens(r.screenGap) + " " + p.unit, clear, 15, 630, "start", 273);
    text(info, 505, 304, "入射光强 × " + fmtLens(intensity), muted, 15, 550, "end", 177);
    // Tone-map incident irradiance / area ratio for a uniform circular beam.
    // A geometric point is marked symbolically, without claiming finite irradiance.
    const power = r.focused ? alpha : intensity / (intensity + r.spotRatio ** 2);
    el(panel, "circle", {
      cx, cy: y, r: r.focused ? 3.1 : radius * r.spotRatio, fill: "#ffdc7a",
      "fill-opacity": 0.12 + 0.88 * power, "data-spot": r.focused ? "point" : "disk",
    });
    el(panel, "circle", {
      cx, cy: y, r: radius, fill: "none", stroke: "#dceef0", "stroke-width": 1.1, "stroke-dasharray": "4 4",
    });
    text(panel, cx, 222, "虚线为入射束径", "#dce7eb", 13, 510);
    text(panel, cx, 266, r.focused ? "焦平面 · 点" : r.offset < 0 ? "焦前 · 收拢" : "焦后 · 发散",
      r.focused ? clear : gold, 16, 680);
    text(panel, cx, 301, p.diameter ? "直径 " + fmtLens(r.spotWidth) + " " + p.unit :
      "束径比 " + fmtLens(r.spotRatio), ink, 15, 630, "middle", 146);
  };
}
