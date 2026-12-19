import { element } from "./lab-dom.mjs";
import { statisticsMath, sampleExtent, displayNumber } from "../math-mcp/domains/statistics-core.mjs";
import { statisticsChart } from "../math-mcp/domains/statistics-plot.mjs";

const style = `
main[data-kind=statistics]{gap:9px;min-width:0}
main[data-kind=statistics] .stage{min-width:0;overflow:hidden}
.sample-key{display:flex;gap:7px 15px;align-items:center;flex-wrap:wrap;color:#4b686e;font-size:12px}
.sample-key span{display:inline-flex;gap:5px;align-items:center;white-space:nowrap}
.sample-key i{display:inline-block;width:9px;height:9px;border-radius:50%;border:1.6px solid var(--dot)}
.sample-key span:first-child i{border-radius:0;border:5px solid transparent;border-top:7px solid var(--dot);height:0;width:0;margin-top:5px}
.sample-key span:last-child i{background:#ffdfa5}
main[data-kind=statistics] .metrics{grid-template-columns:repeat(5,minmax(0,1fr));gap:0;row-gap:7px;padding-block:9px}
main[data-kind=statistics] .metrics .measure{padding:1px 9px;background:transparent;min-width:0}
main[data-kind=statistics] .measure:nth-child(5n+1){border-left:0}
main[data-kind=statistics] .measure span{font-size:12px}
main[data-kind=statistics] .measure strong{font-size:16px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
main[data-kind=statistics] .measure:nth-child(n+6) strong{font-size:14px;color:var(--ink)}
main[data-kind=statistics] .measure:nth-child(2) strong{color:#285da3}
main[data-kind=statistics] .measure[data-outlier] strong{color:#b33751}
main[data-kind=statistics] .status{font-size:13px;line-height:1.6;min-height:1.6em}
main[data-kind=statistics] .toolbar select{min-width:0;max-width:65%;font:inherit;font-size:13px;min-height:32px;border:1px solid #b7cdcc;border-radius:8px;padding:3px 10px;color:var(--ink);background:white}
main[data-kind=statistics] .control.sample-value{display:grid;grid-template-columns:1fr auto;align-items:center}
main[data-kind=statistics] .control.sample-value input[type=number]{min-width:0;width:112px;padding:2px 6px;margin:0;font-size:13px;font-weight:630;text-align:right}
.sample-value input[type=range]{grid-column:1/-1}
.sample-data{border-top:1px solid var(--line);padding-top:6px;color:var(--sub);font-size:13px;min-width:0}
.sample-data summary{cursor:pointer;color:var(--accent);font-weight:600;padding:4px 1px}
.sample-data p{margin:6px 0;overflow-wrap:anywhere}
.sample-data button{font-size:12px;min-height:31px;padding:4px 9px}
.sample-data .sample-items{display:grid;gap:5px;grid-template-columns:repeat(auto-fit,minmax(min(100%,96px),1fr));max-height:206px;overflow:auto;margin-top:8px;padding:2px}
.sample-items button{font-size:13px;padding:5px 3px;overflow-wrap:anywhere;font-weight:580}
.sample-items button small{font-size:11px;color:var(--sub);display:block;font-weight:480}
.sample-items button[aria-pressed=true]{background:#ffedcc;color:#924709;border-color:#ce8531}
.sample-items button[data-outlier]{border-color:#bd455c}
.sample-items button[data-outlier] small{color:#ac2840}
@media(max-width:610px){
  main[data-kind=statistics] .metrics .measure{padding-inline:6px}
  main[data-kind=statistics] .measure span{font-size:11px}
  main[data-kind=statistics] .measure strong{font-size:14px}
  main[data-kind=statistics] .toolbar button{font-size:12px;padding:5px 8px}
  .sample-key{font-size:11px;gap:5px 10px}
}
@media(max-width:490px){
  main[data-kind=statistics] .metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
  main[data-kind=statistics] .measure:nth-child(n){border-left:1px solid var(--line)}
  main[data-kind=statistics] .measure:nth-child(3n+1){border-left:0}
  main[data-kind=statistics] .measure:last-child:nth-child(10){grid-column:1/-1}
  main[data-kind=statistics] .measure:last-child:nth-child(10) span{display:inline;margin-right:8px}
}
`;

function sampleTable(lab, tools, pick) {
  const {
    input: { values, unit = "", quartiles, scale },
  } = lab.scene;
  const details = element("details", undefined, "sample-data");
  const toggle = element("summary", "原始次序、异常项与计算依据");
  const notes = element("p"),
    row = element("div", undefined, "row"),
    items = element("div", undefined, "sample-items");
  const rule = element(
    "p",
    tools.ruleText(quartiles, values.length) +
      "。下围栏为 Q1 − 1.5 × 四分位距，上围栏为 Q3 + 1.5 × 四分位距。须端取围栏内最靠外的实测值，等于围栏不算异常。",
  );
  const bins = element("p");
  details.append(toggle, rule, bins, notes, row, items);
  let current,
    order = 0,
    key;
  const options = ["原始次序", "从小到大", "只看异常项"].map((label, i) =>
    lab.button(
      label,
      () => {
        order = i;
        render();
      },
      false,
      row,
    ),
  );
  const buttons = values.map((_, i) => {
    const b = element("button");
    b.type = "button";
    b.onclick = () => pick(i);
    return b;
  });
  function render() {
    if (!details.open || !current) return;
    const { index, changed, stats: s, selectedBin: b, selectedCount } = current;
    const { histogram: g } = s;
    const next = [order, index, changed[index], g.count].join("/");
    if (key === next) return;
    key = next;
    const shown = order === 0 ? values.map((_, i) => i) : order === 1 ? s.order : s.outlierIndices;
    const outs = new Set(s.outlierIndices);
    for (const [i, button] of options.entries()) button.setAttribute("aria-pressed", String(i === order));
    const at =
      g.count === 1 && s.minimum === s.maximum
        ? "同值 " + displayNumber(s.minimum)
        : "[" +
          displayNumber(g.edges[b]) +
          ", " +
          displayNumber(g.edges[b + 1]) +
          (b === g.count - 1 ? "]" : ")");
    bins.textContent =
      "各组左闭右开，最后一组包含最大值。当前组 " +
      at +
      " 有 " +
      selectedCount +
      " 项，频率 " +
      selectedCount +
      "/" +
      s.sampleSize +
      "。柱上数字是个数。" +
      (scale === "density"
        ? s.minimum === s.maximum
          ? "全部相等时组距为零，图中只显示计数。"
          : "柱高等于频率除以组距，柱面积等于频率。"
        : "");
    notes.textContent =
      "位置按原编号识别，换项时上一项复原。" + (shown.length ? "点选一项即可定位。" : "当前没有异常项。");
    for (const i of shown) {
      const button = buttons[i];
      const v = displayNumber(changed[i]) + unit;
      const note = "第 " + (i + 1) + " 项" + (outs.has(i) ? " · 异常" : "");
      button.replaceChildren(element("small", note), document.createTextNode(v));
      button.setAttribute("aria-pressed", String(i === index));
      button.toggleAttribute("data-outlier", outs.has(i));
      button.title = values[i] === changed[i] ? note + " " + v : "原值 " + displayNumber(values[i]) + unit;
    }
    items.replaceChildren(...shown.map((i) => buttons[i]));
  }
  details.ontoggle = render;
  return {
    details,
    update(frame) {
      current = frame;
      render();
    },
    reset() {
      details.open = false;
      order = 0;
      key = undefined;
    },
  };
}

export function statistics(lab) {
  const {
    stage,
    scene: { defaults: initial, input, quantities },
    status,
    set,
    button,
  } = lab;
  const { values, unit = "", quartiles } = input;
  const tools = { ...statisticsMath(), number: displayNumber, extent: sampleExtent };
  const chart = statisticsChart(tools, values, initial.value, unit, input.scale);
  const n = values.length,
    defaultBins = input.bins ?? Math.ceil(Math.sqrt(n));
  const source = tools.summarize(values, defaultBins, quartiles);
  const main = stage.parentElement;
  const metrics = main.querySelector(".metrics"),
    settings = main.querySelector(".controls");
  document.head.append(element("style", style));
  const legend = element("div", undefined, "sample-key");
  for (const [name, color] of [
    ["均值", "#087b71"],
    ["中间项", "#285da3"],
    ["异常值", "#bb3d55"],
    ["选中项", "#b35a16"],
  ]) {
    const label = element("span", name),
      icon = element("i");
    icon.style.setProperty("--dot", color);
    label.prepend(icon);
    legend.append(label);
  }
  // Let a multiline live status reflow independently of WebKit grid tracks.
  const caption = element("div");
  status.before(legend, caption);
  caption.append(status);
  let frame, focus;
  const pick = (i) => {
    if (Number.isInteger(i) && i >= 0 && i < n) {
      focus = undefined;
      set({ index: i, value: i === frame?.index ? frame.changed[i] : values[i] });
    }
  };
  const options = element("select");
  options.setAttribute("aria-label", "选择调整的样本");
  for (const [i, v] of values.entries())
    options.add(new Option("第 " + (i + 1) + " 项 · 原值 " + v + unit, String(i)));
  options.onchange = () => pick(Number(options.value));
  const restore = button("还原该点", () => {
    focus = undefined;
    set({ value: values[frame.index] });
  });
  restore.before(options);
  const table = sampleTable(lab, tools, pick);
  const controls = element("div", undefined, "control sample-value");
  const title = element("span", "样本值" + (unit ? "（" + unit + "）" : ""));
  const entry = element("input"),
    slider = element("input");
  entry.type = "number";
  entry.min = "-1000000";
  entry.max = "1000000";
  entry.step = "any";
  entry.inputMode = "decimal";
  entry.setAttribute("aria-label", "样本值数值");
  slider.type = "range";
  slider.setAttribute("aria-label", "样本值");
  slider.step = "any";
  controls.append(title, entry, slider);
  settings.append(controls);
  if ("bins" in initial) lab.control("bins", "直方图组数", 1, 20, 1, " 组");
  settings.after(table.details);
  const change = (value) => {
    focus = undefined;
    set({ value });
  };
  entry.oninput = () => entry.setCustomValidity("");
  entry.onchange = () => {
    const v = entry.valueAsNumber;
    if (!tools.valid(v) || v !== Number(v.toFixed(4))) {
      entry.setCustomValidity("请输入 −100 万到 100 万之间的数，最多四位小数。");
      entry.reportValidity();
      return;
    }
    change(v);
  };
  entry.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      entry.blur();
    }
    if (e.key === "Escape") {
      entry.setCustomValidity("");
      entry.value = lab.state.value;
      entry.blur();
    }
  };
  slider.oninput = () => change(chart.snap(slider.valueAsNumber, chart.range(lab.state.value).step));
  slider.onkeydown = (e) => {
    if (!frame) return;
    const sign = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[
      e.key
    ];
    if (!sign && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const { step } = chart.range(lab.state.value);
    const next =
      e.key === "Home" ? +slider.min : e.key === "End" ? +slider.max : lab.state.value + sign * step;
    change(chart.snap(Math.min(+slider.max, Math.max(+slider.min, next)), step));
  };
  const draw = lab.canvasView(stage, (ctx, w, h) => chart.paint(ctx, w, h, frame));
  const canvas = stage.querySelector("canvas");
  canvas.dataset.minHeight = "374";
  chart.bind(canvas, (state, send) => {
    focus = undefined;
    set(state, send);
  });
  const fmt = (x) => displayNumber(x) + unit;
  function describe(after, i, value) {
    if (focus === "middle") {
      const ids = after.middleIndices.map((k) => "第 " + (k + 1) + " 项");
      return "蓝圈标出排序后的中间项，对应原编号" + ids.join("和") + "，中位数为 " + fmt(after.median) + "。";
    }
    if (focus === "box")
      return (
        tools.ruleText(quartiles, n) +
        "。围栏为 " +
        fmt(after.lowerFence) +
        " 至 " +
        fmt(after.upperFence) +
        "，异常值 " +
        after.outlierCount +
        " 项。"
      );
    if (value !== values[i])
      return (
        "平均数 " +
        fmt(source.mean) +
        " → " +
        fmt(after.mean) +
        "，中位数 " +
        (source.median === after.median
          ? "仍为 " + fmt(after.median)
          : fmt(source.median) + " → " + fmt(after.median)) +
        "。换项时恢复原值。"
      );
    return (
      "横拖点列调整一项，换项时恢复原值。" +
      (new Set(values).size < n ? "点内数字是重复次数，点按可切换同值项。" : "点柱形可以定位组内样本。")
    );
  }
  function cue(key, state = initial) {
    return () => {
      focus = key;
      return state;
    };
  }
  return {
    cues: {
      mean: cue("mean"),
      middle: cue("middle"),
      box: cue("box"),
      explore: cue("explore", { ...initial, value: values[initial.index] }),
    },
    reset() {
      focus = undefined;
      chart.reset();
      table.reset();
      set(initial);
    },
    render(s) {
      const { index: i, value } = s;
      try {
        if (!Number.isFinite(value) || Math.abs(value - Number(value.toFixed(4))) > 1e-9)
          throw Error("样本值最多四位小数。");
        frame = tools.frame(values, i, value, s.bins ?? defaultBins, quartiles);
      } catch (e) {
        frame = undefined;
        chart.reset();
        table.reset();
        restore.disabled = slider.disabled = entry.disabled = true;
        status.textContent = e.message + " 请重置实验。";
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        return {};
      }
      slider.disabled = entry.disabled = false;
      options.value = String(i);
      restore.disabled = value === values[i];
      const { lo, hi } = chart.range(value);
      slider.min = Math.max(-1e6, lo);
      slider.max = Math.min(1e6, hi);
      slider.value = value;
      slider.style.setProperty(
        "--progress",
        (100 * (value - Number(slider.min))) / (Number(slider.max) - Number(slider.min)) + "%",
      );
      if (document.activeElement !== entry) {
        entry.setCustomValidity("");
        entry.value = value;
      }
      const description = describe(frame.stats, i, value);
      if (status.textContent !== description) status.textContent = description;
      const pos = Object.keys(quantities).indexOf("outlierCount");
      if (pos >= 0) metrics.children[pos].toggleAttribute("data-outlier", frame.stats.outlierCount > 0);
      table.update(frame);
      const min = chart.minHeight(frame, canvas.clientWidth);
      canvas.dataset.minHeight = String(min);
      canvas.style.minHeight = min + "px";
      draw(s);
      return Object.fromEntries(Object.keys(quantities).map((k) => [k, frame.readings[k]]));
    },
  };
}
