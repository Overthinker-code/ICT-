import { showNumber as fmt } from "./trace-model.mjs";
import { element, block, note } from "./trace-dom.mjs";

function button(parent, cls, index, active, text, go) {
  const target = element(parent, "button", cls);
  target.type = "button";
  target.setAttribute("aria-pressed", String(active));
  target.setAttribute("aria-label", text);
  target.dataset.focus = "cell-" + index;
  target.onclick = go;
  return target;
}
const proportion = (n) => (n === 0 ? "0" : n === 1 ? "1" : n < 0.001 ? "<.001" : String(+n.toFixed(3)));
export function distribution(panel, frame, source, cursor, view, go) {
  const { table, weights, scores, read } = frame;
  const n = table.length;
  note(panel, "权重矩阵", view ? "斜线上方是不可见的未来位置" : "每一行可见全部位置");
  const split = block(panel, "tr-probability");
  const matrix = block(split, "tr-table");
  matrix.style.setProperty("--tr-count", n);
  element(matrix, "span", "tr-axis", "Q＼K");
  for (let c = 1; c <= n; c++) element(matrix, "span", "tr-axis", c);
  for (let row = 0; row < n; row++) {
    const selected = row === cursor - 1;
    const index = button(matrix, "tr-row", row, selected, "查询第 " + (row + 1) + " 行", () => go(row + 1));
    index.textContent = row + 1;
    for (let col = 0; col < n; col++) {
      const hidden = view && col > row;
      const value = table[row][col];
      const cell = button(
        matrix,
        "tr-weight",
        n + row * n + col,
        selected,
        "第 " +
          (row + 1) +
          " 行第 " +
          (col + 1) +
          " 列，" +
          (hidden ? "已遮挡，权重为零" : "权重 " + fmt(value)),
        () => go(row + 1),
      );
      const text = hidden ? "×" : proportion(value);
      cell.title = hidden ? "此位置没有参与归一化" : fmt(scores[row][col]) + " → " + fmt(value);
      cell.textContent = text;
      if (hidden) cell.dataset.hidden = "true";
      else {
        cell.style.setProperty("--heat", Math.round(5 + 92 * Math.sqrt(value)) + "%");
        cell.style.color = value >= 0.38 ? "#fff" : "#092926";
        if (text.length >= 5) cell.classList.add("tr-prob-wide");
      }
    }
  }
  const details = block(split, "tr-detail");
  note(details, "第 " + cursor + " 行", "分数 → 权重");
  for (let i = 0; i < n; i++) {
    const item = block(details, "tr-measure");
    element(item, "small", "", i + 1);
    element(item, "span", "", i < read.visible ? fmt(scores[cursor - 1][i]) : "−∞");
    const rail = block(item, "tr-rail");
    block(rail, "tr-fill").style.width = weights[i] * 100 + "%";
    element(item, "strong", "", i >= read.visible ? "遮挡" : fmt(weights[i]));
    if (i >= read.visible) item.dataset.masked = "true";
  }
  const equal = scores[cursor - 1].slice(0, read.visible).every((v) => v === scores[cursor - 1][0]);
  block(
    panel,
    "tr-equation",
    equal
      ? "同分的 " +
          read.visible +
          " 个位置各占 1 / " +
          read.visible +
          (view && read.visible < n ? "，后 " + (n - read.visible) + " 个位置权重为 0" : "")
      : "对可见分数除以温度 " + fmt(source.temperature ?? 1) + "，再取指数，除以这一行可见项的指数和。",
  );
  return (
    "点选矩阵中的一行，查看每个位置的分数和归一化权重。" +
    (view ? "× 表示先遮挡，再在可见位置间分配权重。" : "切回因果遮挡，对照这一行能看到哪些位置。")
  );
}

export function observations(panel, frame, source, cursor, view, go) {
  const {
    label,
    values,
    limits: [min, max],
    unit,
    read,
  } = frame;
  note(
    panel,
    (view ? "相邻两期的变化" : label) + (unit ? " · " + unit : ""),
    "第 " + cursor + " → " + (cursor + 1) + " 期",
  );
  const chart = block(panel, "tr-bars");
  chart.style.setProperty("--tr-total", values.length);
  const y = (v) => 100 * (1 - (v - min) / (max - min || 1));
  const origin = y(0);
  for (const [i, v] of values.entries()) {
    const active = i === cursor || (!view && i === cursor - 1);
    const text = v == null ? "无前一期" : fmt(v) + unit;
    const point = button(chart, "tr-bar", i, active, "第 " + (i + 1) + " 期，" + text, () =>
      go(Math.max(1, i)),
    );
    point.title = "第 " + (i + 1) + " 期 · " + text;
    const field = block(point, "tr-scale");
    const axis = block(field, "tr-zero");
    axis.style.top = origin + "%";
    if (v !== null) {
      const bar = block(field, "tr-rod");
      if (v < 0) point.dataset.down = "true";
      bar.style.top = Math.min(origin, y(v)) + "%";
      bar.style.height = Math.abs(y(v) - origin) + "%";
      const mark = element(field, "span", "tr-height", fmt(v));
      mark.style.top = y(v) + "%";
      if (String(fmt(v)).length > 4 || values.length > 12) mark.dataset.crowded = "true";
    } else element(field, "span", "tr-before", "—");
    element(point, "span", "tr-caption", i + 1);
  }
  const minus = (n) => (n < 0 ? "(" + fmt(n) + ")" : fmt(n));
  block(
    panel,
    "tr-equation",
    "第 " +
      (cursor + 1) +
      " 期 − 第 " +
      cursor +
      " 期 = " +
      fmt(read.to) +
      " − " +
      minus(read.from) +
      " = " +
      fmt(read.change) +
      " " +
      unit,
  );
  return (
    (view
      ? "相邻两期相减。第 1 期没有前一期，因此未画增量。"
      : "点选后一期再切换到相邻增量，可以区分数值最高与增加最快。") + " 数值沿用题设的观测间隔。"
  );
}
