import { element } from "./lab-dom.mjs";
import { signedFactor, sparseAction } from "./trace-sparse-model.mjs";
import { stepStyles } from "./trace-steps-style.mjs";

const sparseStyles = `
.sp-vector{display:grid;grid-template-columns:68px minmax(0,1fr);gap:8px;align-items:center;--accent:#275e9f;--paper:#edf4ff}
.sp-vector+.sp-vector{--accent:#805098;--paper:#f7effb;border-top:1px dashed #d7e2e3;margin-top:8px;padding-top:7px}
.sp-name,.sp-card{display:grid;grid-template-rows:24px 31px 27px;align-items:center;line-height:1.15;text-align:center;min-width:0}
.sp-name{color:#54727a;font-size:12px;font-weight:600}
.sp-name b{color:var(--accent);font-size:17px;overflow-wrap:anywhere}
.sp-window{overflow-x:auto;scrollbar-width:thin;overflow-y:hidden;padding:2px}
.sp-strip{display:grid;gap:7px;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.sp-card span{color:var(--accent);font-weight:700;font-size:13px}
.sp-panel .sp-pair{grid-row:2 / span 2;display:grid;grid-template-rows:1fr 1fr;align-content:center;align-items:center;width:100%;height:100%;min-width:0;color:#294754;background:#f5f8f9;padding:1px 4px;font-size:15px;border-radius:8px;line-height:1.1}
.sp-panel .sp-pair b{font-size:16px}
.sp-panel .sp-pair em{font-style:normal;font-weight:550;color:inherit;border-top:1px solid #dce6e5;padding-top:5px}
.sp-panel .sp-pair[data-state=skipped]{background:#f0f3f4;border:1px solid #e1e8e9;color:#70838b}
.sp-panel .sp-pair[data-state=matched]{background:#e2f4ed;border:1px solid #addec9;color:#0b6855}
.sp-panel .sp-pair[data-state=active]{background:var(--paper);border:2px solid var(--accent);color:var(--accent)}
.sp-panel .sp-pair[data-last=true]{box-shadow:inset 0 -3px var(--accent)}
.sp-panel .sp-pair:hover{border-color:var(--accent);background:var(--paper);color:var(--accent)}
.sp-end{grid-row:2 / span 2;display:grid;place-items:center;height:100%;font-size:12px;color:#667d85;border:1px dashed #cbd8da;border-radius:8px}
.sp-end[data-finished=true]{color:var(--accent);background:var(--paper);border-color:var(--accent);font-weight:650}
.sp-numbers{display:grid;grid-template-columns:minmax(0,1fr) minmax(125px,25%);gap:10px}
.sp-stat{display:grid;gap:3px;text-align:center;background:#e3f4ee;border:1px solid #d3e9e2;border-radius:10px;align-content:center;padding:7px;overflow-wrap:anywhere;color:#0d675a}
.sp-stat strong{font-size:22px;line-height:1.25;font-weight:700}
.sp-stat small{font-weight:600;font-size:12px}
.sp-panel .st-work{align-content:center}
.sp-table .st-line,.sp-table .st-headings{grid-template-columns:.6fr 1.15fr 1.42fr 1.2fr 1.1fr}
.sp-scroll{overflow-x:auto;scrollbar-width:thin}
.sp-scroll .sp-table .st-line,.sp-scroll .sp-table .st-headings{grid-template-columns:var(--sp-columns);white-space:nowrap}
.sp-scroll .sp-table{min-width:var(--sp-width)}
.sp-panel .sp-pair b,.sp-panel .sp-pair em{white-space:nowrap}
.sp-panel .st-work strong,.sp-panel .st-sub{overflow-wrap:anywhere}
.sp-status{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:9px 0 0;font-size:12px;color:#4a6272}
.sp-status b{font-size:13px;color:#1e4561;overflow-wrap:anywhere}
.sp-legend{display:flex;align-items:center;gap:6px;font-size:12px;color:#4f6570}
.sp-legend i{background:#dbe3e6;width:10px;height:10px;border-radius:3px}
.sp-legend i:last-of-type{background:#9cd7bf}
.sp-panel .st-work{min-height:76px}
.sp-dense .sp-pair b,.sp-dense .sp-pair em{font-size:13px}
@media(max-width:610px){
.sp-vector{grid-template-columns:39px minmax(0,1fr);gap:3px}
.sp-strip{gap:4px}.sp-name b{font-size:14px}.sp-name,.sp-end,.sp-card span{font-size:11px}
.sp-name,.sp-card{grid-template-rows:23px 27px 25px}
.sp-numbers{grid-template-columns:minmax(0,1fr) minmax(72px,25%);gap:4px}
.sp-stat strong{font-size:18px}.sp-stat small{font-size:11px}
.sp-panel .sp-pair b{font-size:14px}.sp-panel .sp-pair em{font-size:13px}
.sp-legend{font-size:11px}.sp-status{gap:4px}
.sp-dense .sp-pair b,.sp-dense .sp-pair em{font-size:12px}
}
`;

function add(host, cls, text, tag = "div") {
  const n = element(tag, text, cls);
  host.append(n);
  return n;
}
function action(host, cls, key, label, run) {
  const n = add(host, cls, undefined, "button");
  n.type = "button";
  n.dataset.focus = key;
  n.title = label;
  n.setAttribute("aria-label", label);
  n.onclick = run;
  return n;
}
const flags = (a, b) => (a === b ? "=" : a < b ? "<" : ">");
function vector(board, model, frame, axis, go) {
  const { source: s, events, total } = model;
  const name = s.labels[axis],
    id = axis ? "j" : "i",
    position = frame[id];
  const values = axis ? s.v : s.u;
  const row = add(board, "sp-vector");
  const label = add(row, "sp-name");
  add(label, "", name, "b");
  add(label, "", "下标", "small");
  add(label, "", "数值", "small");
  const scroller = add(row, "sp-window"),
    line = add(scroller, "sp-strip");
  const columns = Math.max(3, Math.min(5, Math.max(s.u.length, s.v.length) + 1));
  const length = [...s.u, ...s.v].reduce((m, p) => Math.max(m, String(p[0]).length, String(p[1]).length), 1);
  const min = Math.max(scroller.clientWidth < 390 ? 49 : 70, 16 + length * (length > 6 ? 9 : 11));
  if (length > 6) row.classList.add("sp-dense");
  // Snap automatic scrolling to whole entries. A cut-off 12-digit index
  // would otherwise look like a different, much smaller coordinate.
  const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
  const width = Math.max(min, scroller.clientWidth - 4);
  const visible = Math.min(columns, Math.max(1, Math.floor((width + gap) / (min + gap))));
  const stride = (width + gap) / visible;
  line.style.width = stride * (values.length + 1) - gap + "px";
  for (let p = 0; p <= values.length; p++) {
    const item = values[p],
      current = p === position;
    const card = add(line, "sp-card");
    add(card, "", current ? id + " = " + p + " ↓" : "", "span");
    if (!item) {
      const end = add(card, "sp-end", current ? "读完" : "末端");
      end.dataset.finished = String(current);
      continue;
    }
    const [k, x] = item;
    // Seek to the comparison that consumes this stored entry. An unmatched
    // tail has no fabricated extra step, so selecting it goes to the stop.
    const event = events.find((e) => e[id] === p && e.move !== (axis ? "u" : "v"));
    const seek = event ? event.step + 1 : total;
    const title =
      name + " 下标 " + k + "，数值 " + x + "，" + (event ? "定位比较 " + event.step : "定位结束状态");
    const cell = action(card, "sp-pair", id + p, title, () => go(seek));
    cell.dataset.state =
      current && !frame.done
        ? "active"
        : p < position
          ? event?.move === "both"
            ? "matched"
            : "skipped"
          : "unread";
    if (frame.event?.[id] === p && p < position) cell.dataset.last = "true";
    add(cell, "", k, "b");
    add(cell, "", x, "em");
  }
  if (values.length + 1 > visible)
    scroller.scrollLeft = stride * Math.max(0, position - Math.floor(visible / 2));
}
function summary(panel, model, f) {
  const { source: s, events } = model,
    dot = s.op === "dot";
  const complete = events.slice(0, f.read.comparisons).filter((e) => e.move === "both");
  const row = add(panel, "sp-numbers");
  const work = add(row, "st-work");
  const e = f.event;
  let formula = "从两列的第一项开始",
    detail = "比较原向量下标，跳过较小者。";
  if (!e && f.done) {
    formula = "至少一列为空，直接停止";
    detail = "没有需要比较的下标。";
  } else if (e) {
    const a = e.left[0],
      b = e.right[0];
    if (e.move === "both" && dot)
      formula = e.before + " + " + signedFactor(e.left[1]) + " × " + signedFactor(e.right[1]) + " = " + e.sum;
    else if (e.move === "both") formula = "共同下标　" + complete.map((e) => e.left[0]).join("、");
    else formula = "下标 " + a + " " + flags(a, b) + " " + b + "　·　只移动 " + (e.move === "u" ? "i" : "j");
    detail = e.move === "both" ? "下标 " + a + " 匹配，i、j 同时前进。" : sparseAction(s, e);
  }
  add(work, "", formula, "strong");
  add(work, "st-sub", detail);
  const stat = add(row, "sp-stat");
  add(stat, "", dot ? (f.done ? "最终点积" : "累计点积") : "交集项数", "small");
  add(stat, "", dot ? f.read.dot : f.read.matches, "strong");
}
function ledger(panel, model, f, go) {
  const { source: s, events } = model,
    dot = s.op === "dot";
  if (!events.length) return;
  const viewport = add(panel, "sp-scroll");
  const table = add(viewport, "st-sheet sp-table");
  // A very large coordinate or a cancellation between large values must
  // not wrap halfway through a number and look like two separate indices.
  const maxChars = (fn) => events.reduce((max, e) => Math.max(max, String(fn(e)).length), 1);
  const widths = [
    35,
    Math.max(60, 12 + maxChars((e) => e.left[0] + " < " + e.right[0]) * 8),
    69,
    Math.max(65, 12 + maxChars((e) => (dot ? e.product : e.left[0])) * 8),
    Math.max(58, 12 + maxChars((e) => (dot ? e.sum : events.length)) * 8),
  ];
  table.style.setProperty("--sp-width", widths.reduce((x, y) => x + y, 0) + 17 + "px");
  table.style.setProperty(
    "--sp-columns",
    widths.map((w, i) => "minmax(" + w + "px," + [0.6, 1.15, 1.42, 1.2, 1.1][i] + "fr)").join(" "),
  );
  const headers = add(table, "st-headings");
  for (const label of ["比较", "原下标", "指针移动", dot ? "贡献" : "加入下标", dot ? "累计" : "匹配数"])
    add(headers, "", label, "span");
  const start = Math.max(0, Math.min(events.length - 5, f.read.comparisons - 3));
  let count = events.slice(0, start).filter((e) => e.move === "both").length;
  for (const e of events.slice(start, start + 5)) {
    const future = e.step > f.read.comparisons;
    const row = action(
      table,
      "st-line" + (future ? " st-later" : ""),
      "event" + e.step,
      "回放第 " + e.step + " 次比较",
      () => go(e.step + 1),
    );
    row.setAttribute("aria-pressed", String(e.step === f.read.comparisons));
    const k = e.left[0],
      l = e.right[0],
      both = e.move === "both";
    if (both) count++;
    const values = future
      ? [e.step, "—", "—", "—", "—"]
      : [
          e.step,
          k + " " + flags(k, l) + " " + l,
          both ? "i、j 同进" : e.move === "u" ? "i 前进" : "j 前进",
          dot ? e.product : both ? k : "—",
          dot ? e.sum : count,
        ];
    values.forEach((x, i) => add(row, "", x, i === 4 ? "b" : "span"));
  }
}
function content(panel, model, f, go) {
  const s = model.source,
    dot = s.op === "dot";
  const h = add(panel, "st-head"),
    headline = add(h, "");
  add(headline, "", dot ? "稀疏向量 · 双指针点积" : "稀疏向量 · 非零下标交集", "strong");
  add(
    headline,
    "st-sub",
    "只存非零项　·　" +
      s.u.length +
      " + " +
      s.v.length +
      " 项" +
      (s.size !== undefined ? "　·　" + s.size + " 维" : ""),
  );
  add(h, "st-pill", "比较 " + f.read.comparisons + " 次　·　匹配 " + f.read.matches + " 次");
  const board = add(panel, "st-board");
  vector(board, model, f, 0, go);
  vector(board, model, f, 1, go);
  const status = add(board, "sp-status");
  const [a, b] = s.labels;
  const next = f.done
    ? (f.i === s.u.length && f.j === s.v.length ? "两列均已读完" : (f.i === s.u.length ? a : b) + " 已读完") +
      "，停止比较"
    : "下一次比较　" + a + " 的 " + s.u[f.i][0] + " 与 " + b + " 的 " + s.v[f.j][0];
  add(status, "", next, "b");
  const legend = add(status, "sp-legend");
  add(legend, "", undefined, "i");
  legend.append("跳过");
  add(legend, "", undefined, "i");
  legend.append("匹配");
  summary(panel, model, f);
  ledger(panel, model, f, go);
  if (f.done) {
    if (!model.final.matches) return dot ? "没有共同的非零下标，点积为 0。" : "非零下标的交集为空。";
    const indices = model.final.indices.join("、");
    const tail =
      dot && model.final.matches <= 8
        ? "　·　" +
          model.events
            .filter((e) => e.move === "both")
            .map((e) => signedFactor(e.product))
            .join(" + ") +
          " = " +
          model.final.dot
        : "";
    return "共同的非零下标为 " + indices + tail + "。";
  }
  return "i、j 是两张非零项表中的位置，从 0 开始。点选数对可定位到处理该项的步骤。";
}

export function sparseScene(lab, model) {
  const { stage, scene, state, set, status, button, animate, control } = lab;
  const { total } = model;
  stage.dataset.panel = "algorithm";
  stage.parentElement.querySelector(".metrics").hidden = true;
  stage.append(element("style", stepStyles + sparseStyles));
  const panel = add(stage, "st-panel sp-panel");
  const stop =
    total > 1 ? animate("逐步播放", "cursor", total, 0.92, { min: 1, once: true, discrete: true }) : () => {};
  const go = (cursor) => {
    stop();
    set({ cursor: Math.max(1, Math.min(cursor, total)) });
  };
  const first = total > 1 ? button("回到开始", () => go(1)) : null;
  const prev = total > 1 ? button("上一步", () => go(state.cursor - 1)) : null;
  const next = total > 1 ? button("下一步", () => go(state.cursor + 1)) : null;
  const last = total > 1 ? button("看结果", () => go(total)) : null;
  if (total > 8) control("cursor", "回放位置", 1, total, 1);
  return {
    cues: Object.fromEntries(scene.input.landmarks.map((cursor, i) => ["stop" + i, () => ({ cursor })])),
    stop,
    chapter() {
      const i = scene.input.landmarks.indexOf(state.cursor);
      return i < 0 ? undefined : i;
    },
    reset() {
      stop();
      set(scene.defaults);
    },
    render() {
      const f = model.frame(state);
      const focused = panel.contains(document.activeElement) ? document.activeElement?.dataset.focus : null;
      panel.replaceChildren();
      status.textContent = content(panel, model, f, go);
      if (focused) panel.querySelector('[data-focus="' + focused + '"]')?.focus({ preventScroll: true });
      if (total > 1) {
        first.disabled = prev.disabled = f.cursor === 1;
        next.disabled = last.disabled = f.done;
      }
      return f.read;
    },
  };
}
