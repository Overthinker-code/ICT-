import { readingText } from "./reading-text.mjs";
// Evaluate the ideal radial pitch curve in the rotating frame. Each knot
// is a vertex, even when the angular span is smaller than one sample.
export function pitchCurve(profile, progress) {
  const {
    source: { knots },
    base,
  } = profile;
  const path = [];
  for (let i = 1; i < knots.length; i++) {
    const [a, h] = knots[i - 1],
      [b, k] = knots[i],
      n = Math.ceil((b - a) / 2);
    for (let j = 0; j < n; j++) {
      const t = j / n,
        theta = ((progress - a - (b - a) * t) * Math.PI) / 180;
      const r = base + h + (k - h) * t;
      path.push({ x: -r * Math.sin(theta), y: r * Math.cos(theta) });
    }
  }
  return path;
}

function node(el, tag, attrs = {}, content) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v);
  if (content != null) item.textContent = content;
  el.append(item);
  return item;
}

// A second view of the same parameter. Signed area is shown on the plot;
// the physical object, arrow and total stay on the main stage.
export function profileChart({ stage, scene, set }, stop) {
  const {
    source: { kind, knots },
    axis,
    quantity,
    xUnit,
    yUnit,
  } = scene.input.profile;
  const wrap = document.createElement("div");
  wrap.className = "profile-strip";
  const title = document.createElement("div");
  title.className = "profile-axis";
  const xTitle = document.createElement("span"),
    yTitle = document.createElement("strong");
  xTitle.textContent = axis + " / " + xUnit;
  yTitle.textContent = quantity + (yUnit ? " / " + yUnit : "");
  title.append(yTitle, xTitle);
  wrap.append(title);
  stage.after(wrap);
  const svg = node(wrap, "svg", {
    viewBox: "0 0 640 80",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
  });
  const [min] = knots[0],
    [max] = knots.at(-1);
  const ys = [0, ...knots.map((p) => p[1])],
    low = Math.min(...ys),
    high = Math.max(...ys);
  const left = 25,
    right = 615;
  const X = (v) => left + ((v - min) / (max - min)) * (right - left),
    Y = (v) => 9 + (48 * (high - v)) / (high - low);
  const path = (points) => points.map(([u, v], i) => (i ? "L" : "M") + X(u) + " " + Y(v)).join("");
  const from = Y(0);
  const area = kind !== "lift" ? node(svg, "path", { fill: "#54ae9b", "fill-opacity": 0.23 }) : null;
  node(svg, "path", { d: "M" + left + " " + from + "H" + right, stroke: "#b2c9c7" });
  let prior = -Infinity;
  for (const [u, value] of knots) {
    node(svg, "path", {
      d: "M" + X(u) + " " + Y(value) + "V" + from,
      stroke: "#abbfbd",
      "stroke-dasharray": "3 3",
    });
    if (u !== max && (X(u) < prior + 62 || X(u) > right - 62)) continue;
    node(
      svg,
      "text",
      { x: X(u), y: 76, fill: "#476061", "text-anchor": "middle", "font-size": 13 },
      +u.toPrecision(5),
    );
    prior = X(u);
  }
  node(svg, "path", {
    d: path(knots),
    fill: "none",
    stroke: "#187565",
    "stroke-linejoin": "round",
    "stroke-width": 2.4,
  });
  const guide = node(svg, "path", { stroke: "#aa5322", "stroke-width": 1.7, "stroke-dasharray": "3 2" });
  const dot = node(svg, "circle", { fill: "#ad5417", r: 5.3, stroke: "#fff", "stroke-width": 1.8 });
  const read = node(svg, "text", { fill: "#88451a", "font-weight": 600, "font-size": 14 });
  function update(e) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(
      1,
      Math.max(0, (((e.clientX - rect.left) * 640) / rect.width - left) / (right - left)),
    );
    let progress = min + (max - min) * ratio;
    let distance = 7;
    for (const [u] of knots) {
      const offset = (Math.abs(X(u) - X(progress)) * rect.width) / 640;
      if (offset < distance) {
        distance = offset;
        progress = u;
      }
    }
    set({ progress: Math.max(min, Math.min(max, +progress.toPrecision(10))) });
  }
  svg.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    stop();
    svg.setPointerCapture(e.pointerId);
    update(e);
  };
  svg.onpointermove = (e) => {
    if (svg.hasPointerCapture(e.pointerId)) update(e);
  };
  return ({ vars: { progress: u, level: v } }) => {
    const x = X(u),
      y = Y(v);
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    guide.setAttribute("d", "M" + x + " 4V59");
    read.setAttribute("x", x + (x > 475 ? -12 : 12));
    read.setAttribute("y", y < 29 ? y + 21 : y - 9);
    read.setAttribute("text-anchor", x > 475 ? "end" : "start");
    read.textContent = readingText(v);
    if (area) area.setAttribute("d", path([[min, 0], ...knots.filter(([a]) => a < u), [u, v], [u, 0]]) + "Z");
  };
}
