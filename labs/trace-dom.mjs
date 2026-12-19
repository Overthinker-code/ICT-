import { showNumber as fmt } from "./trace-model.mjs";
const element = (parent, tag, cls, text) => {
  const el = document.createElement(tag);
  el.className = cls;
  if (text != null) el.textContent = text;
  parent.append(el);
  return el;
};
const block = (owner, name, text) => element(owner, "div", name, text);
function note(owner, name, info = "") {
  const line = block(owner, "tr-heading");
  element(line, "strong", "", name);
  if (info) element(line, "span", "", info);
}
function cells(owner, values, { cols, active = [], select, focus, tag, number = false, flag } = {}) {
  const row = block(owner, "tr-cells");
  if (!values.length) {
    block(row, "tr-none", "空");
    return;
  }
  const digits = Math.max(0, ...values.map((v) => (typeof v === "number" ? String(fmt(v)).length : 0)));
  const wide = values.some((x) => typeof x === "string" && x.length > 5);
  const perRow = wide ? 5 : values.length > 10 ? Math.ceil(values.length / 2) : 10;
  row.style.setProperty("--tr-cols", cols ?? Math.min(values.length, perRow));
  const positions = new Set(active);
  for (const [i, item] of values.entries()) {
    const value = fmt(item);
    const el = element(row, select ? "button" : "div", "tr-cell");
    if (select) {
      el.type = "button";
      el.onclick = () => select(i);
      el.dataset.focus = focus + "-" + i;
      el.setAttribute("aria-pressed", String(positions.has(i)));
      el.setAttribute("aria-label", (tag ? tag(i) : "第 " + (i + 1) + " 项") + "，" + value);
    }
    if (positions.has(i)) el.dataset.active = "true";
    if (flag) el.dataset.mark = flag(i);
    if (number) element(el, "small", "", i + 1);
    const rendered = element(el, "span", "tr-value", value);
    if (String(value).length > 5) el.classList.add("tr-many");
    if (typeof item === "number") {
      el.title = String(item);
      if (select) el.setAttribute("aria-label", (tag ? tag(i) : "第 " + (i + 1) + " 项") + "，" + item);
      if (digits > 4) {
        rendered.classList.add("tr-digit");
        rendered.style.setProperty("--tr-digits", digits);
      }
    }
  }
}

export { element, block, note, cells };
