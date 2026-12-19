import { el, text, stroke, pill, svg, action, sea, blue, ink, muted, gold, line, light } from "./figure.mjs";

// Keep the input samples separate. A connecting analog signal would imply
// continuous observation even though transitions only happen at a sample.
export function drawSwitches(host, { channels, samples, unit }, { cursor, detail }, go) {
  const n = samples.length,
    w = 520 / n,
    X = (i) => 142 + w * (i - 0.5);
  const values = [...samples, ...channels.flatMap((c) => [c.on.at, c.off.at])];
  const low = Math.min(...values),
    high = Math.max(...values);
  const Y = (x) => (high === low ? 88 : 136 - (96 * (x - low)) / (high - low));
  const H = 170 + channels.length * 91;
  const s = svg(host, H, detail);
  const cursorX = cursor ? X(cursor) : 110;
  if (cursor > 0) pill(s, cursorX - Math.min(30, w) / 2, 9, Math.min(30, w), H - 23, "#ecf6f2", "none", 6);
  text(s, 17, 21, "采样值", ink, 16, 670, "start");
  text(s, 17, 48, cursor ? samples[cursor - 1] + unit : "尚未采样", sea, 17, 680, "start", 103);
  text(s, 17, 92, "实心  已读取", muted, 14, 550, "start");
  text(s, 17, 116, "空心  待读取", muted, 14, 550, "start");
  const labels = [...new Set(values)].sort((a, b) => b - a),
    selected = [high];
  for (const v of labels.slice(1, -1))
    if (Y(v) - Y(selected.at(-1)) >= 21 && Y(low) - Y(v) >= 21) selected.push(v);
  if (high !== low) selected.push(low);
  for (const v of selected) {
    const y = Y(v);
    stroke(s, 142, y, 662, y, line, 1).setAttribute("stroke-dasharray", "3 4");
    text(s, 685, y, v, muted, 12, 550, "middle", 28);
  }
  for (let i = 1; i <= n; i++) {
    const x = X(i),
      y = Y(samples[i - 1]),
      color = i <= cursor ? sea : "#8ea6ac";
    stroke(s, x, 141, x, y, color, i === cursor ? 2.5 : 1);
    el(s, "circle", {
      cx: x,
      cy: y,
      r: i === cursor ? 5.6 : Math.min(4.5, w * 0.31),
      fill: i <= cursor ? sea : "white",
      stroke: color,
      "stroke-width": 1.6,
    });
    if (n <= 24 || i === n || (i % Math.ceil(n / 15) === 1 && n - i > 1))
      text(s, x, 156, i, i === cursor ? ink : muted, 12, 560);
    if (cursor === i) text(s, x, 20, samples[i - 1], sea, 14, 700, "middle", 62);
  }
  stroke(s, 15, 172, 683, 172);
  channels.forEach(({ label, rows, enter, leave }, k) => {
    const y = 177 + k * 91,
      c = [sea, blue, gold][k],
      current = rows[cursor];
    // Paired live indicator and edge counter stay together as the trace grows.
    const cx = 30,
      cy = y + 19;
    el(s, "circle", { cx, cy, r: 14, fill: current.value ? light : "#f1f5f6" });
    el(s, "circle", {
      cx,
      cy,
      r: 8,
      fill: current.value ? c : "white",
      stroke: current.value ? c : "#97a6a8",
      "stroke-width": 2,
    });
    text(s, 52, y + 18, label, c, 16, 680, "start", 80);
    text(s, 17, y + 45, "开 " + enter, ink, 14, 570, "start", 110);
    text(s, 17, y + 65, "关 " + leave, muted, 14, 570, "start", 110);
    text(s, 142, y + 16, "累计接通 " + current.rise + " 次", c, 14, 650, "start");
    text(s, 662, y + 16, current.reason, muted, 14, 570, "end");
    const baseline = y + 71,
      level = (i) => baseline - 36 * rows[i].value;
    stroke(s, 142, baseline, 662, baseline, line, 1);
    stroke(s, 142, baseline - 36, 662, baseline - 36, line, 1).setAttribute("stroke-dasharray", "3 4");
    for (const v of [0, 1]) text(s, 685, baseline - v * 36, v, muted, 12);
    let d = "M142 " + level(0);
    for (let i = 1; i <= cursor; i++) {
      const x = X(i);
      d += "H" + x + " V" + level(i);
      if (rows[i].rise !== rows[i - 1].rise) el(s, "circle", { cx: x, cy: level(i), r: 4, fill: c });
    }
    d += "H" + (142 + cursor * w);
    el(s, "path", {
      d,
      fill: "none",
      stroke: c,
      "stroke-width": 2.7,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    if (!cursor) el(s, "circle", { cx: 142, cy: level(0), r: 4, fill: c });
    if (k < channels.length - 1) stroke(s, 15, y + 85, 683, y + 85);
  });
  if (cursor) {
    const probe = (a, b) =>
      stroke(s, cursorX, a, cursorX, b, "#537e75", 1.1).setAttribute("stroke-dasharray", "2 4");
    probe(31, 142);
    for (let k = 0; k < channels.length; k++) probe(204 + 91 * k, 254 + 91 * k);
  }
  for (let i = 1; i <= n; i++) {
    const rect = pill(s, 142 + (i - 1) * w, 7, w, H - 20, "transparent", "none", 0);
    rect.setAttribute("cursor", "pointer");
    action(rect, i, go, "读到第 " + i + " 项 · " + samples[i - 1] + unit);
  }
}
