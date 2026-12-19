const width = 700;
const ink = "#123b43",
  sea = "#00786d",
  light = "#def3ea",
  muted = "#536e73",
  blue = "#386b9a",
  gold = "#9a5015",
  line = "#c7d9d7";
function el(parent, name, attrs = {}, content) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, String(v));
  if (content != null) item.textContent = content;
  parent.append(item);
  return item;
}
function text(parent, x, y, value, fill = ink, size = 16, weight = 550, anchor = "middle", len = Infinity) {
  const props = {
    x,
    y,
    fill,
    "font-size": size,
    "font-weight": weight,
    "text-anchor": anchor,
    "dominant-baseline": "central",
  };
  const units = Array.from(String(value)).reduce(
    (n, c) => n + (c.codePointAt(0) < 128 || c === "−" ? 0.61 : 1),
    0,
  );
  if (units * size > len) {
    props.textLength = len;
    props.lengthAdjust = "spacingAndGlyphs";
  }
  return el(parent, "text", props, value);
}
function stroke(parent, x1, y1, x2, y2, color = line, w = 1.5) {
  return el(parent, "line", { x1, y1, x2, y2, stroke: color, "stroke-linecap": "round", "stroke-width": w });
}
function pill(parent, x, y, w, h, fill, stroke = "none", rx = 7) {
  return el(parent, "rect", { x, y, width: w, height: h, rx, fill, stroke });
}
function svg(host, height, label) {
  const box = el(host, "svg", {
    viewBox: "0 0 " + width + " " + height,
    "aria-label": label,
    role: "group",
    class: "ds-figure",
  });
  el(box, "title", {}, label);
  return box;
}
function action(g, value, fn, label) {
  g.setAttribute("aria-label", label);
  g.setAttribute("tabindex", 0);
  g.setAttribute("role", "button");
  g.dataset.target = value;
  g.addEventListener("click", () => fn(value));
  g.addEventListener("keydown", (ev) => {
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      fn(value);
    }
  });
}
export { el, text, stroke, pill, svg, action, width, ink, sea, light, muted, blue, gold, line };
