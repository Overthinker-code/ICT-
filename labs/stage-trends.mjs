import { element } from "./lab-dom.mjs";
import { stageCompiler } from "./stage-model.mjs";
import {
  trendAt,
  decimalDifference,
  thresholdLabel,
  thresholdSigns,
  trendPosition,
  gapLabel,
  gapUnit,
  thresholdUnit,
} from "./stage-trends-model.mjs";
import { nearestTrend, paintTrends, trendColors, trendData, trendWindow } from "./stage-trends-painter.mjs";

const styles = String.raw`
[data-kind="dynamicScene"] .stage.trend-stage {
 display:grid; grid-template-columns:minmax(0,1fr) clamp(190px,29%,236px);
 align-content:stretch; align-items:center; gap:0; min-width:0; color:#1b3e48;
}
.trend-stage canvas { min-width:0; outline-offset:-3px; cursor:ew-resize; touch-action:pan-y }
.trend-stage aside {
 display:grid; gap:10px; padding:14px 13px; min-width:0;
 border-inline-start:1px solid #d4e3e5; background:#f2f7f8; align-content:center; align-self:stretch;
 font-variant-numeric:tabular-nums; overflow-wrap:anywhere; line-height:1.4;
}
.trend-head,.trend-detail,.trend-row span { display:flex; align-items:center; gap:4px; justify-content:space-between }
.trend-head { color:#1b3e48; flex-wrap:wrap; font-size:16px; line-height:1.36 }
.trend-head small {font-size:11.5px;font-weight:600;color:#526c77}
.trend-head small[data-future="true"] { color:#8a4e1e }
.trend-table,.trend-details { display:grid; gap:5px; min-width:0 }
button.trend-row {
 display:grid; grid-template-columns: minmax(0,1fr) auto; gap:3px 6px; text-align:start;
 border:1px solid transparent; border-radius:7px; background:transparent; line-height:1.45;
 align-items:center; font-size:13px; padding:6px 5px; color:#233f48; min-width:0;
}
button.trend-row:hover,button.trend-row[aria-pressed="true"] {background:#fff;border-color:var(--series);color:#233f48}
.trend-row span {justify-content:start; font-weight:570; min-width:0 }
.trend-row i {background:var(--series);height:9px;width:9px;flex:none;border-radius:50%;margin-inline:2px}
.trend-row:nth-child(3n+2) i {border-radius:1px;transform:rotate(45deg)}
.trend-row:nth-child(3n) i {border-radius:1px}
.trend-row strong {font-size:17px;font-weight:680;color:var(--series);max-width:108px;text-align:right}
.trend-row small {font-size:11.5px; color:#526c77; grid-column:1/-1; text-align:right}
.trend-table[data-many="true"] {gap:1px}
.trend-table[data-many="true"] .trend-row {padding-block:3px}
.trend-table[data-many="true"] strong {font-size:14px}
.trend-details {border-top:1px solid #d3e1e3; padding-top:10px; font-size:12px; line-height:1.5; gap:7px}
.trend-details:empty {display:none}
.trend-detail {align-items:baseline;gap:6px; color:#4d6670}
.trend-detail strong {color:#1f4351;text-align:right;max-width:55%;font-weight:660; font-size:13px; flex:none}
.trend-stage .trend-detail[data-stack="true"] {display:grid;gap:1px}
.trend-stage .trend-detail[data-stack="true"] strong {max-width:100%;text-align:start}
.trend-rule {font-size:12px;color:#7d471d}
.trend-rule strong {color:inherit}
.trend-count {display:flex; gap:4px}
.trend-count span {height:5px;background:#d7e4e6;flex:1;border-radius:3px}
.trend-count .on {background:#b76927}
.trend-stage .trend-row .long-value {font-size:12.5px}
.trend-notes {font-size:12px; color:#4a626e; line-height:1.5}
[data-kind="dynamicScene"] .stage.trend-stage[data-wide="true"] {grid-template-columns:minmax(0,1fr)}
.trend-stage[data-wide="true"] aside {border-inline-start:0;border-top:1px solid #d4e3e5;padding:10px 13px;gap:6px}
.trend-stage[data-wide="true"] .trend-table {grid-template-columns:repeat(var(--columns),minmax(0,1fr))}
.trend-stage[data-wide="true"] button.trend-row {grid-template-columns:minmax(0,1fr);padding:3px 5px}
.trend-stage[data-wide="true"] .trend-row :is(strong,small) {text-align:left;padding-inline-start:17px;max-width:100%}
.trend-stage[data-wide="true"] .trend-detail strong {max-width:72%}
@media(max-width:610px){
 [data-kind="dynamicScene"] .stage.trend-stage {grid-template-columns:minmax(0,1fr)}
 .trend-stage aside {border-inline-start:0;border-top:1px solid #d4e3e5;padding:9px 11px;gap:6px}
 .trend-head {font-size:14px}
 .trend-table,.trend-stage[data-wide="true"] .trend-table {grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}
 .trend-details {padding-top:6px;gap:4px}
 button.trend-row {padding:3px 4px; grid-template-columns:minmax(0,1fr);gap:0;font-size:12px}
 .trend-row strong {text-align:left;padding-inline-start:17px;font-size:15px;max-width:100%}
 .trend-row small {text-align:left;padding-inline-start:17px;font-size:11px}
 .trend-table[data-many="true"] .trend-row {grid-template-columns:minmax(0,1fr) minmax(0,auto)}
 .trend-table[data-many="true"] strong {padding-inline-start:0;max-width:74px}
}
`;

const signed = (n) => (n > 0 ? "+" : "") + n;
function notes(p, a) {
  const { source: s, stop, best } = p;
  const label = s.series[(s.monitor ?? 2) - 1].label;
  const place = (i) => trendPosition(p, i);
  const bestAt = (i) =>
    place(i) + "（" + s.series[(s.monitor ?? 2) - 1].values[i - 1] + (s.unit ?? "") + "）";
  if (a.hypothetical)
    return "虚线表示假想后续。" + place(stop) + "已经停止，仍应恢复至" + bestAt(best) + "。";
  if (a.cursor === stop)
    return (
      "连续 " + s.patience + " 项未严格改善，首次停止。恢复时取" + label + "最佳的" + bestAt(best) + "。"
    );
  if (s.direction) {
    const direction = s.direction === "min" ? "低" : "高";
    if (a.best === a.cursor) {
      if (stop && a.cursor === best)
        return "这里是停止前" + label + "首次达到最" + direction + "值的位置。选“首次停止”比较两处的读数。";
      return (
        label +
        (a.cursor === 1 ? "从这项开始比较，越" + direction + "越好。" : "在这里刷新最" + direction + "值。") +
        (s.patience && a.cursor === p.x.length ? "本组观测未触发早停。" : "")
      );
    }
    return (
      label +
      (a.bestValue === a.value ? "与已有最佳值持平，不算改善。" : "没有刷新最" + direction + "值。") +
      "截至此项，最先在" +
      bestAt(a.best) +
      "达到最佳。" +
      (s.patience && a.cursor === p.x.length ? "未触发早停。" : "")
    );
  }
  if (a.threshold) {
    if (s.comparison)
      return p.firstMatch
        ? "首次满足条件的观测在" + place(p.firstMatch) + "。拖动读数线，核对相邻观测。"
        : "给定的观测中没有满足条件的项。";
    return (
      thresholdLabel(s) +
      (a.threshold.delta === 0 ? "正好等于" : a.threshold.delta > 0 ? "高于" : "低于") +
      "阈值。拖动读数线，核对相邻观测。"
    );
  }
  return "横向拖动读数线，对齐各组观测。点选组名可以突出一条曲线。";
}

function comparisonPanel(lab, p, highlight) {
  const { source: s } = p,
    unit = s.unit ?? "",
    many = s.series.length > 3;
  lab.stage.dataset.wide = String(
    s.series.some((r) => r.label.length > 8 || r.values.some((v) => String(v).length + unit.length > 10)),
  );
  lab.stage.style.setProperty("--columns", s.series.length === 2 || s.series.length === 4 ? "2" : "3");
  const panel = element("aside"),
    head = element("div", undefined, "trend-head");
  panel.setAttribute("aria-label", "所选时刻的各组读数");
  const pos = element("strong"),
    badge = element("small");
  head.append(pos, badge);
  const table = element("div", undefined, "trend-table"),
    foot = element("div", undefined, "trend-details");
  table.dataset.many = String(many);
  const rows = s.series.map(({ label }, i) => {
    const b = lab.button("", () => highlight(i), false, table);
    b.className = "trend-row";
    b.style.setProperty("--series", trendColors[i]);
    const name = element("span"),
      strong = element("strong"),
      change = element("small");
    name.append(element("i"), label);
    b.append(name, strong);
    if (!many) b.append(change);
    return { b, strong, change, label };
  });
  function detail(label, rule = false) {
    const block = element("div", undefined, "trend-detail" + (rule ? " trend-rule" : ""));
    const name = element("span", label),
      value = element("strong");
    block.append(name, value);
    foot.append(block);
    return { name, value };
  }
  const diff =
    s.series.length === 2 || s.thresholdOn === "gap" || s.thresholdOn === "absoluteGap"
      ? detail(gapLabel(s))
      : null;
  const level =
    s.threshold == null
      ? null
      : detail(
          thresholdLabel(s) +
            " " +
            (thresholdSigns[s.comparison] ?? "对照") +
            "\u00a0" +
            s.threshold +
            thresholdUnit(s),
          true,
        );
  const margin = level ? detail("比较量−阈值") : null;
  const record = s.direction ? detail("截至此项最佳") : null;
  const wait = s.patience ? detail("连续未改善") : null;
  const ticks = element("div", undefined, "trend-count");
  if (wait) {
    ticks.setAttribute("aria-hidden", "true");
    foot.append(ticks);
    for (let i = 0; i < (s.patience > 12 ? 1 : s.patience); i++) ticks.append(element("span"));
  }
  const annotations = element("div", undefined, "trend-notes");
  annotations.hidden = true;
  panel.append(head, table, foot, annotations);
  lab.stage.append(panel);
  function update(a, focus) {
    panel.hidden = false;
    pos.textContent = trendPosition(p, a.cursor);
    badge.textContent = a.hypothetical
      ? "假想后续"
      : a.cursor === p.stop
        ? "首次停止"
        : a.cursor === p.best
          ? p.stop
            ? "可恢复"
            : "最优值"
          : a.cursor + " / " + p.x.length;
    badge.dataset.future = String(a.hypothetical || a.cursor === p.stop);
    for (const [i, { b, strong, change, label }] of rows.entries()) {
      const value = a.values[i];
      strong.textContent = value + unit;
      strong.classList.toggle("long-value", strong.textContent.length > 8);
      change.textContent =
        a.cursor === 1
          ? "首项"
          : "比上项 " + signed(decimalDifference(value, s.series[i].values[a.cursor - 2])) + gapUnit(s);
      b.setAttribute("aria-pressed", String(i === focus));
      b.title = i === focus ? "恢复全部曲线" : "突出显示" + label;
      b.setAttribute("aria-label", label + " " + value + unit + "，" + change.textContent + "。" + b.title);
    }
    if (diff) diff.value.textContent = signed(a.gap) + gapUnit(s);
    if (level) {
      const t = a.threshold;
      const relative = t.delta === 0 ? "等于" : t.delta > 0 ? "高于" : "低于";
      level.value.textContent =
        (s.comparison
          ? t.matches
            ? p.firstMatch === a.cursor
              ? "首次满足"
              : "满足"
            : "未满足"
          : relative) +
        " · " +
        t.value +
        thresholdUnit(s);
      margin.value.textContent = signed(t.delta) + gapUnit(s);
    }
    if (record) {
      record.name.textContent = a.stop ? "停止前最佳" : "截至此项最佳";
      record.value.textContent = trendPosition(p, a.best) + " · " + a.bestValue + unit;
    }
    if (wait) {
      wait.value.textContent = a.wait + " / " + s.patience;
      if (s.patience > 12) {
        const end = (a.wait / s.patience) * 100 + "%";
        ticks.firstChild.style.background =
          "linear-gradient(to right,#b76927 " + end + ",#d7e4e6 " + end + ")";
      } else [...ticks.children].forEach((tick, i) => tick.classList.toggle("on", i < a.wait));
    }
    for (const row of [diff, level, margin, record, wait]) {
      if (row) row.value.parentElement.dataset.stack = String(row.value.textContent.length > 13);
    }
  }
  function annotate(view, a) {
    const lines = [];
    if (view && (view.lo > 0 || view.hi < p.x.length - 1))
      lines.push("局部放大第 " + (view.lo + 1) + " 至 " + (view.hi + 1) + " 项。用下方编号切换区域。");
    if (new Set(a.values).size < a.values.length) lines.push("此处有观测重合。点选组名可突出单条曲线。");
    if (view?.edge) lines.push("阈值" + (view.edge > 0 ? "高于" : "低于") + "图示范围。");
    view?.offsets.forEach((base, i) => {
      if (base) lines.push(["横轴", "纵轴", "差值轴"][i] + "按相对 " + base + " 的变化量标度。");
    });
    const text = lines.join(" ");
    annotations.hidden = !text;
    if (annotations.textContent !== text) annotations.textContent = text;
  }
  return { panel, update, annotate };
}

export function trendsScene(lab) {
  const {
    scene: { input },
    stage,
    state,
    set,
    status,
    button,
  } = lab;
  const p = input.trends,
    n = p.x.length,
    model = stageCompiler(input),
    data = trendData(p);
  let at,
    view,
    drag,
    focus = -1,
    zoom = false,
    range = null;
  stage.classList.add("trend-stage");
  stage.append(element("style", styles));
  const metrics = stage.parentElement.querySelector(".metrics");
  if (metrics) metrics.hidden = true;
  const end = p.stop ?? n;
  const stop = lab.animate(
    p.stop ? "回放至停止" : "逐项播放",
    "cursor",
    n,
    Math.min(5, Math.max(1.5, end / 9)),
    { min: 1, until: end, once: true, discrete: true },
  );
  const jump = (i) => {
    stop();
    set({ cursor: i });
  };
  const previous = button("上一项", () => jump(state.cursor - 1));
  const next = button("下一项", () => jump(state.cursor + 1));
  const lens = button("局部放大", () => {
    stop();
    zoom = !zoom;
    range = null;
    set({});
  });
  lens.title = "放大邻近时刻，保留真实横坐标间隔和原来的纵轴刻度";
  lab.control("cursor", "观测编号", 1, n, 1);
  const anchors = element("div", undefined, "stage-stops");
  const cues = {};
  const choices = input.stops.map(({ title, set: values, note }, i) => {
    cues["stop" + i] = () => {
      zoom = false;
      range = null;
      return { ...values };
    };
    const b = button(title, () => jump(values.cursor), false, anchors);
    b.title = note;
    return b;
  });
  const box = element("div");
  status.before(anchors, box);
  box.append(status);
  const draw = lab.canvasView(stage, (ctx, w, h) => {
    view = at && w >= 178 && h >= 175 ? paintTrends(ctx, w, h, p, at, data, focus, range) : null;
  });
  const canvas = stage.querySelector("canvas");
  const { panel, update, annotate } = comparisonPanel(lab, p, (i) => {
    focus = i === focus ? -1 : i;
    set({});
  });
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "slider");
  canvas.setAttribute("aria-label", "读数线，左右移动选择观测");
  canvas.setAttribute("aria-valuemin", "1");
  canvas.setAttribute("aria-valuemax", String(n));
  canvas.setAttribute("aria-orientation", "horizontal");
  canvas.onkeydown = (e) => {
    const moves = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: 10,
      PageDown: -10,
      Home: 1 - state.cursor,
      End: n - state.cursor,
    };
    if (!Object.hasOwn(moves, e.key)) return;
    e.preventDefault();
    jump(state.cursor + moves[e.key]);
  };
  const pointer = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const hit = ({ x, y }) => view.hits.find((h) => Math.abs(h.y - y) < 13 && Math.abs(h.x - x) <= h.r);
  const nearest = (x) => view.lo + nearestTrend(view.xs, x);
  canvas.onpointerdown = (e) => {
    if (!view || drag || e.button !== 0) return;
    const point = pointer(e),
      tag = hit(point);
    e.preventDefault();
    stop();
    if (tag) {
      jump(tag.index);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, last: e.timeStamp };
    set({ cursor: nearest(point.x) });
  };
  canvas.onpointermove = (e) => {
    if (!view) return;
    const point = pointer(e);
    if (!drag) {
      canvas.style.cursor = hit(point) ? "pointer" : "ew-resize";
      return;
    }
    if (e.pointerId !== drag.id) return;
    const cursor = nearest(point.x);
    if (cursor === state.cursor) return;
    const send = e.timeStamp - drag.last > 90;
    if (send) drag.last = e.timeStamp;
    set({ cursor }, send);
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        if (drag?.id !== e.pointerId) return;
        drag = null;
        set(e.type === "pointerup" && view ? { cursor: nearest(pointer(e).x) } : {});
      };
  return {
    stop,
    cues,
    reset() {
      drag = range = null;
      zoom = false;
      focus = -1;
      set(lab.scene.defaults);
    },
    render(values) {
      let shot;
      try {
        shot = model.frame(values);
        at = trendAt(p, values.cursor);
      } catch {
        at = view = drag = null;
        panel.hidden = true;
        draw(values);
        status.textContent = "请选择有效的整数观测编号，或重置实验。";
        return {};
      }
      update(at, focus);
      const width = canvas.clientWidth;
      lens.hidden = !zoom && (n === 2 || data.step * Math.max(110, width - 90) > 11);
      if (zoom && (!range || range.width !== width || at.cursor <= range.lo || at.cursor > range.hi + 1))
        range = trendWindow(p.x, at.cursor, width);
      lens.textContent = zoom ? "返回全图" : "局部放大";
      lens.setAttribute("aria-pressed", String(zoom));
      previous.disabled = at.cursor === 1;
      next.disabled = at.cursor === n;
      choices.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(input.stops[i].set.cursor === at.cursor)),
      );
      canvas.setAttribute("aria-valuenow", String(at.cursor));
      canvas.setAttribute(
        "aria-valuetext",
        trendPosition(p, at.cursor) +
          "，" +
          p.source.series.map((r, i) => r.label + " " + at.values[i] + (p.source.unit ?? "")).join("，") +
          (at.hypothetical ? "，假想后续" : ""),
      );
      canvas.dataset.minHeight = String((stage.clientWidth < 588 ? 265 : 305) + (data.extra ? 87 : 0));
      draw(values);
      annotate(view, at);
      const msg = notes(p, at);
      if (status.textContent !== msg) status.textContent = msg;
      return shot.measurements;
    },
  };
}
