import { createReadingText } from "../labs/reading-text.mjs";
import { readFileSync } from "node:fs";
import { sourceHTML } from "./math-markup.mjs";
import { hyperbola } from "./hyperbola.mjs";
const css = readFileSync(new URL("./solid.css", import.meta.url), "utf8");
function mount(scene, solve) {
  const p = { ...scene.parameters },
    q = (id) => document.getElementById(id),
    cv = q("hyperbola"),
    ctx = cv.getContext("2d");
  const settings = new Map();
  function draw(report = false) {
    const dpr = Math.min(2, devicePixelRatio || 1),
      w = cv.clientWidth,
      h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#162d24";
    ctx.fillRect(0, 0, w, h);
    const result = solve(p);
    const spanX = Math.max(p.a * 1.85, Math.abs(p.px - p.ox) * 1.3, 0.05),
      spanY = Math.max(p.b * 1.6, Math.abs(p.py - p.oy) * 1.3, 0.05);
    const s = Math.min((w - 38) / (2 * spanX), (h - 31) / (2 * spanY));
    const xy = (x, y) => [w / 2 + (x - p.ox) * s, h / 2 - (y - p.oy) * s];
    function line(pts, stroke, width = 1, dash = []) {
      ctx.beginPath();
      pts.forEach((pt, i) => (i ? ctx.lineTo(...pt) : ctx.moveTo(...pt)));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const grid =
      Math.pow(10, Math.floor(Math.log10(Math.max(1e-5, 42 / s)))) * 2;
    const reach = Math.hypot(w, h) / s;
    for (
      let x = Math.ceil((p.ox - w / (2 * s)) / grid) * grid;
      x < p.ox + w / (2 * s);
      x += grid
    )
      line([xy(x, p.oy - h / s), xy(x, p.oy + h / s)], "#a6c7b222");
    for (
      let y = Math.ceil((p.oy - h / (2 * s)) / grid) * grid;
      y < p.oy + h / (2 * s);
      y += grid
    )
      line([xy(p.ox - w / s, y), xy(p.ox + w / s, y)], "#a6c7b222");
    line([xy(p.ox - w / s, 0), xy(p.ox + w / s, 0)], "#87a394");
    line([xy(0, p.oy - h / s), xy(0, p.oy + h / s)], "#87a394");
    if (q("asym").checked)
      for (const k of [-p.b / p.a, p.b / p.a])
        line(
          [
            xy(p.ox - reach, p.oy - k * reach),
            xy(p.ox + reach, p.oy + k * reach),
          ],
          "#acbbac99",
          1.1,
          [5, 4],
        );
    for (const sign of [-1, 1]) {
      const points = [];
      const maxT = Math.acosh(1 + reach / Math.min(p.a, p.b));
      for (let i = 0; i <= 240; i++) {
        const t = -maxT + (2 * maxT * i) / 240;
        const x =
          p.ox +
          (p.verticalAxis ? p.a * Math.sinh(t) : sign * p.a * Math.cosh(t));
        const y =
          p.oy +
          (p.verticalAxis ? sign * p.b * Math.cosh(t) : p.b * Math.sinh(t));
        points.push(xy(x, y));
      }
      line(points, "#b4edd1", 2.6);
    }
    const d = (p.angle * Math.PI) / 180,
      dx = Math.cos(d),
      dy = Math.sin(d);
    line(
      [
        xy(p.px - reach * dx, p.py - reach * dy),
        xy(p.px + reach * dx, p.py + reach * dy),
      ],
      "#ffc47e",
      2,
    );
    function dot(pt, colour, name) {
      ctx.beginPath();
      ctx.arc(...pt, 4, 0, 2 * Math.PI);
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.fillStyle = colour;
      ctx.font = "italic 15px Georgia";
      ctx.fillText(name, pt[0] + 7, pt[1] - 6);
    }
    dot(xy(p.px, p.py), "#ffce94", "P");
    result.selected.points.forEach((v, i) =>
      dot(xy(...v), "#c5e5fd", i ? "V" : "U"),
    );
    q("count").textContent = result.selected.points.length;
    q("method").textContent = {
      secant: "二次 · 双根",
      linear: "降为一次",
      tangent: "二次 · 重根",
      outside: "无实根",
      asymptote: "渐近线",
    }[result.selected.mode];
    const slopes=result.singleSlopes.map(z=>z.slope);
    const format=new Set(slopes.map(readingText)).size===new Set(slopes).size ? readingText : String;
    q("answer").textContent =
      (result.singleSlopes.map((z) => format(z.slope)).join("、") || "无") +
      (result.vertical ? "；另有竖直线" : "");
    q("jumps").replaceChildren();
    for (const v of result.singleSlopes) {
      const b = document.createElement("button");
      b.textContent =
        "k = " +
        format(v.slope) +
        (v.mode === "linear" ? " · 一次" : " · 相切");
      b.onclick = () =>
        setAngle(((Math.atan(v.slope) * 180) / Math.PI + 180) % 180);
      q("jumps").append(b);
    }
    const vert = document.createElement("button");
    vert.textContent = "检查竖直线";
    vert.onclick = () => setAngle(90);
    q("jumps").append(vert);
    if (report)
      parent.postMessage(
        {
          type: "learning:config",
          values: { ...p, asymptotes: q("asym").checked },
          measurements: result.measurements,
        },
        "*",
      );
  }
  function setAngle(v, report = true) {
    p.angle = v;
    q("angle").value = v;
    q("angle-number").value = Number(v.toPrecision(8));
    draw(report);
  }
  q("angle").oninput = (e) => setAngle(e.target.valueAsNumber);
  q("angle-number").onchange = (e) => {
    const n = e.target.valueAsNumber;
    setAngle(Number.isFinite(n) ? Math.max(0, Math.min(180, n)) : p.angle);
  };
  for (const [key, label] of [
    ["a", "水平半轴"],
    ["b", "竖直半轴"],
    ["px", "P 横坐标"],
    ["py", "P 纵坐标"],
    ["ox", "中心横坐标"],
    ["oy", "中心纵坐标"],
  ]) {
    const l = document.createElement("label"),
      e = document.createElement("input");
    e.type = "number";
    e.step = "any";
    e.value = p[key];
    l.textContent = label + " ";
    l.append(e);
    q("fields").append(l);
    settings.set(key, e);
    e.onchange = () => {
      const x = e.valueAsNumber,
        max = ["a", "b"].includes(key) ? 1000 : 2000,
        min = ["a", "b"].includes(key) ? 1e-6 : -2000;
      if (!Number.isFinite(x) || x < min || x > max) {
        e.value = p[key];
        return;
      }
      p[key] = x;
      draw(true);
    };
  }
  q("asym").onchange = () => draw(true);
  q("reset").onclick = () => {
    Object.assign(p, scene.parameters);
    for (const [k, e] of settings) e.value = p[k];
    setAngle(p.angle);
  };
  addEventListener("message", (e) => {
    if (e.source !== parent || e.data?.type !== "learning:init") return;
    for (const k of Object.keys(p)) {
      const v = e.data.values?.[k];
      if (Number.isFinite(v) && (!["a", "b"].includes(k) || v > 0)) p[k] = v;
    }
    for (const [k, input] of settings) input.value = p[k];
    if (typeof e.data.values?.asymptotes === "boolean")
      q("asym").checked = e.data.values.asymptotes;
    setAngle(p.angle, false);
  });
  setAngle(p.angle, false);
  new ResizeObserver(() => draw()).observe(cv);
}
export function hyperbolaHTML(scene) {
  const payload = JSON.stringify(scene).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}#fields{display:flex;gap:8px;flex-wrap:wrap}#fields input{width:68px}#angle{width:100%}#angle-number{width:64px}#answer{overflow-wrap:anywhere}</style><main><section class="plate"><header><span>双曲线与过点直线</span><label><input id="asym" type="checkbox" checked>渐近线</label></header><canvas id="hyperbola" aria-label="双曲线、渐近线、过点直线和交点"></canvas></section><div class="readings"><div><small>实交点</small><b id="count"></b></div><div><small>联立结果</small><b id="method"></b></div><div><small>唯一交点的斜率</small><b id="answer"></b></div></div><nav id="jumps"></nav><div id="parameters"><label class="control">方向角 °<input id="angle" type="range" min="0" max="180" step="any"><input aria-label="方向角数值" id="angle-number" type="number" min="0" max="180" step="any"></label><button class="reset" id="reset">恢复题设</button></div><details><summary>几何条件与来源</summary><p id="fields"></p><p id="source">${sourceHTML(scene.source)}</p></details></main><script>const readingText = (${createReadingText})();\n(${mount})(${payload},${hyperbola})</script></html>`;
}
