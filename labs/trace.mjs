import { cacheCompare } from "./cache-compare.mjs";
import { dpScene } from "./trace-dp-view.mjs";
import { routeScene } from "./trace-route-view.mjs";
import { isStepTrace } from "./trace-steps-model.mjs";
import { stepsScene } from "./trace-steps-view.mjs";
import { topoScene } from "./trace-topo-view.mjs";
import { sparseScene } from "./trace-sparse-view.mjs";
import { traceModel, labels, showNumber as fmt } from "./trace-model.mjs";

import { element, block, note, cells } from "./trace-dom.mjs";
import { distribution, observations } from "./trace-data-view.mjs";
function tiles(panel, frame, source, cursor, view, go) {
  const { values, active, rows, cols, read } = frame;
  const dual = source.kind === "scan";
  const cellLabel = (i) => "第 " + (Math.floor(i / cols) + 1) + " 行，第 " + ((i % cols) + 1) + " 列";
  if (!dual) {
    const holder = block(panel, "tr-locate");
    note(holder, rows + " 行 × " + cols + " 列", view ? "从上往下，逐列编号" : "从左到右，逐行编号");
    cells(holder, values, {
      cols,
      active,
      tag: cellLabel,
      select: (j) => go(values[j] - (source.base ?? 1) + 1),
      focus: "loc",
    });
    const i = cursor - 1,
      divisor = view ? rows : cols;
    block(
      holder,
      "tr-equation",
      i + " = " + Math.floor(i / divisor) + " × " + divisor + " + " + (i % divisor),
    );
    return (
      "编号 " +
      read.number +
      " 在第 " +
      read.row +
      " 行、第 " +
      read.column +
      " 列。用编号减去起始编号，商表示已走过几" +
      (view ? "列，余数是列内偏移。" : "行，余数是行内偏移。")
    );
  }
  const { results, targetH, targetW, kernel, factors, h, w, op } = frame;
  const split = block(panel, "tr-split");
  if (Math.max(cols, targetW) >= 7 && values.concat(results).some((v) => String(fmt(v)).length > 4))
    split.classList.add("tr-dense");
  const origin = block(split, "tr-pane");
  note(origin, "输入 · " + rows + " × " + cols, "窗口 " + h + " × " + w);
  cells(origin, values, {
    cols,
    active,
    tag: cellLabel,
    select: (j) => {
      const stride = source.stride ?? 1;
      const col = Math.min(targetW - 1, Math.floor((j % cols) / stride)),
        row = Math.min(targetH - 1, Math.floor(Math.floor(j / cols) / stride));
      go(row * targetW + col + 1);
    },
    focus: "source",
  });
  const side = block(split, "tr-pane");
  if (kernel) {
    note(side, "权重", "对应相乘，不翻转");
    cells(side, kernel.flat(), { cols: w, flag: () => "kernel" });
  }
  note(side, "输出 · " + targetH + " × " + targetW, "第 " + cursor + " 格");
  cells(
    side,
    results.map((v, i) => (view || i < cursor ? v : "·")),
    { cols: targetW, active: [cursor - 1], focus: "answer", select: (i) => go(i + 1) },
  );
  const term = (n) => (n < 0 ? "(−" + fmt(-n) + ")" : fmt(n));
  const pieces = active.map((id, j) =>
    kernel ? term(values[id]) + "×" + term(kernel[Math.floor(j / w)][j % w]) : term(values[id]),
  );
  const approximate = [...active.map((i) => values[i]), ...(kernel?.flat() ?? []), read.output].some(
    (n) => Number(fmt(n)) !== n,
  );
  const suffix = (approximate ? " ≈\u00a0" : " =\u00a0") + fmt(read.output);
  if (pieces.length <= 9) {
    const formula =
      op === "mean"
        ? "(" + pieces.join(" + ") + ") / " + pieces.length
        : op === "sum" || op === "dot"
          ? pieces.join(" + ")
          : labels[op] + "(" + pieces.join("，") + ")";
    block(panel, "tr-equation", formula + suffix);
  } else block(panel, "tr-equation", factors.length + " 项 · " + labels[op] + suffix);
  return (
    "窗口左上角在输入第 " + read.row + " 行、第 " + read.column + " 列。点选任意输出格，可回看它使用的输入。"
  );
}
function sequence(panel, frame, s, cursor, view, go, total) {
  const { kind, items } = s;
  const { active, read, before, after } = frame;
  const position = (i) => Math.min(total, 1 + Math.floor(i / (s.stride ?? 1)));
  if (kind === "window") {
    note(panel, "输入序列", "窗口宽 " + s.width + " · 步长 " + (s.stride ?? 1));
    cells(panel, items, { active, number: true, select: (i) => go(position(i)), focus: "source" });
    block(
      panel,
      "tr-equation",
      items
        .slice(read.left - 1, read.right)
        .map(fmt)
        .join("，") +
        "   →   " +
        labels[frame.op] +
        " " +
        fmt(read.output),
    );
    note(panel, "逐窗结果", "点选任意窗口");
    cells(panel, frame.results, { active: [cursor - 1], select: (i) => go(i + 1), focus: "answer" });
    return (
      "当前取第 " +
      read.left +
      " 到第 " +
      read.right +
      " 项。" +
      (cursor < total
        ? "再向右移动 " + (s.stride ?? 1) + " 格，观察哪些元素离开或进入。"
        : "最右侧已不足以开启下一个完整窗口。")
    );
  }
  if (kind === "cycle") {
    note(panel, "循环顺序", items.length + " 个位置");
    const ring = block(panel, "tr-wheel");
    const len = items.length;
    if (len <= 10 && items.every((x) => String(fmt(x)).length <= (len > 6 ? 2 : 4))) {
      for (const [i, value] of items.entries()) {
        const theta = (2 * Math.PI * i) / len,
          card = block(ring, "tr-satellite", fmt(value));
        card.style.left = 50 + Math.sin(theta) * 39 + "%";
        card.style.top = 50 - Math.cos(theta) * 39 + "%";
        if (active[0] === i) card.dataset.active = "true";
      }
      const hand = block(ring, "tr-pointer");
      hand.style.transform = "rotate(" + 360 * (active[0] / len) + "deg)";
    } else {
      ring.remove();
      cells(panel, items, { active });
    }
    const from = Math.max(0, frame.past.length - 12);
    note(panel, "经过的状态", "时刻 " + (from + (s.start ?? 0)) + " – " + read.tick);
    cells(
      panel,
      frame.past.slice(from).map((i) => items[i]),
      { active: [frame.past.length - 1 - from], select: (i) => go(from + i + 1), focus: "past" },
    );
    return (
      "时刻 " +
      read.tick +
      " 显示「" +
      items[active[0]] +
      "」。" +
      (cursor === total
        ? "已到观察终点。"
        : read.stride === 0
          ? "下一步保持当前状态。"
          : "下一步沿序列" + (read.stride > 0 ? "前进" : "后退") + Math.abs(read.stride) + " 格。")
    );
  }
  if (kind === "cache") {
    note(panel, "访问次序", "点击重放至当前请求");
    cells(panel, items, { active, select: (i) => go(i + 1), focus: "source" });
    const value = items[cursor - 1];
    const order = view ? "最早进入在左" : "最久未访问在左";
    const status = read.hit
      ? "命中"
      : frame.evicted === undefined
        ? "未命中 · 还有空位"
        : "未命中 · 淘汰 " + frame.evicted;
    const slots = (values) => values.concat(Array(s.capacity - values.length).fill("—"));
    note(panel, "访问前", order);
    cells(panel, slots(before), {
      flag: (i) =>
        i >= before.length ? "empty" : before[i] === frame.evicted ? "out" : before[i] === value ? "hit" : "",
    });
    block(panel, "tr-equation", "访问 " + value + "   ·   " + status);
    note(panel, "访问后", read.slots + " / " + s.capacity);
    cells(panel, slots(after), {
      active: [after.indexOf(value)],
      flag: (i) => (i >= after.length ? "empty" : ""),
    });
    return read.hit
      ? view
        ? "命中后不改变进入次序。"
        : "命中后把该项放在最近访问的一端。"
      : frame.evicted !== undefined
        ? "已满，先移除最左侧的项，再在右侧放入新项。"
        : "直接放入右侧空位。";
  }
  const { op, a, b, focus } = frame;
  if (s.target) {
    const { swaps, minimum, remaining } = read;
    const index = after.map((d) => d.value);
    note(panel, "目标序列", "只交换相邻两项");
    cells(panel, s.target, { number: true });
    if (swaps) {
      note(panel, "交换前", "从左到右数，第 " + a + "、" + b + " 位");
      cells(
        panel,
        before.map((d) => (view ? "#" + d.id : d.value)),
        { number: true, active: [a - 1, b - 1] },
      );
      block(panel, "tr-equation", fmt(before[a - 1].value) + "   ⇄   " + fmt(before[b - 1].value));
    }
    note(panel, swaps ? "交换后" : "初始序列", view ? "编号随元素移动" : "已交换 " + swaps + " 次");
    cells(panel, view ? after.map((d) => "#" + d.id) : index, {
      number: true,
      active: swaps ? [a - 1, b - 1] : [],
    });
    const marks = block(panel, "tr-inversions");
    const track = element(marks, "progress", "tr-distance");
    track.max = minimum || 1;
    track.value = minimum ? swaps : 1;
    track.setAttribute("aria-label", "已消去的逆序对占比");
    block(marks, "tr-stat", "逆序对 " + minimum + " → " + remaining);
    return remaining
      ? "按目标顺序看，仍有 " + remaining + " 对元素的先后颠倒。只交换相邻两项，最多能消掉其中一对。"
      : swaps
        ? "这 " + minimum + " 次交换每次都恰好消掉一对逆序，已经达到最少次数。"
        : "初始顺序已经是目标顺序，不需要交换。";
  }
  const stepLabel = {
    swap: "交换位置 " + a + " 与 " + b,
    move: "将第 " + a + " 项移到位置 " + b,
    reverse: "反转区间 " + a + " – " + b,
    push: "从右端加入 " + a,
    unshift: "从左端加入 " + a,
    pop: "取出右端 " + frame.removed?.value,
    shift: "取出左端 " + frame.removed?.value,
  };
  const paint = (row) =>
    cells(
      panel,
      row.map((d) => (view ? "#" + d.id : d.value)),
      { number: true, active: row.flatMap((d, i) => (focus.includes(d.id) ? [i] : [])) },
    );
  note(panel, "操作前", "第 " + cursor + " 步");
  paint(before);
  block(panel, "tr-equation", stepLabel[op]);
  note(panel, "操作后", view ? "编号随元素移动" : "高亮本次操作的元素");
  paint(after);
  return (
    "比较上下两排。" +
    stepLabel[op] +
    " 后，序列长度为 " +
    after.length +
    "。" +
    (view ? "元素编号按首次加入顺序确定。" : "可切换编号追踪同值元素。")
  );
}

export function traceScene(lab) {
  const { scene, stage, state, set, button, choice, control, animate } = lab;
  const model = traceModel(scene.input.source);
  const { total, lenses, source } = model;
  if (source.kind === "dijkstra") return routeScene(lab, model);
  if (isStepTrace(source.kind)) return stepsScene(lab, model);
  if (source.kind === "topo") return topoScene(lab, model);
  if (source.kind === "sparse") return sparseScene(lab, model);
  if (source.kind === "paths" || source.kind === "lcs") return dpScene(lab, model);
  stage.dataset.panel = "trace";
  const top = block(stage, "tr-top");
  const count = block(top, "tr-count");
  if (lenses)
    choice(
      "view",
      lenses.items.map((item, i) => [item, i]),
      block(top, "tr-options"),
    );
  const panel = block(stage, "tr-panel");
  const play =
    total > 1 ? animate("播放", "cursor", total, 1.05, { min: 1, once: true, discrete: true }) : () => {};
  const go = (cursor) => {
    play();
    set({ cursor: Math.min(total, Math.max(1, cursor)) });
  };
  const back = total > 1 ? button("上一步", () => go(state.cursor - 1)) : null;
  const next = total > 1 ? button("下一步", () => go(state.cursor + 1)) : null;
  if (total > 1) control("cursor", "观察位置", 1, total, 1);
  const cues = Object.fromEntries(
    scene.input.landmarks.map((stop, i) => ["stop" + i, () => ({ cursor: stop })]),
  );
  let stamp, lastFrame;
  const compare=source.kind==="cache" ? cacheCompare(panel,model,go) : null;
  // Theme changes do not change the experiment cursor or selected policy.
  if (compare) window.addEventListener("huiyu:repaint",()=>{stamp=undefined;widget.render();});
  const widget = {
    cues,
    stop: play,
    reset() {
      play();
      set(scene.defaults);
    },
    chapter() {
      const i = scene.input.landmarks.indexOf(state.cursor);
      return i < 0 ? undefined : i;
    },
    render() {
      const { cursor, view } = state,
        key = cursor + ":" + view;
      if (key === stamp) return lastFrame.read;
      const frame = model.frame(state);
      const focused = panel.contains(document.activeElement) ? document.activeElement?.dataset.focus : null;
      count.textContent =
        source.kind === "arrange" && source.target
          ? "交换 " + (cursor - 1) + " / " + (total - 1) + " 次"
          : "第 " + cursor + " / " + total + " 步";
      if (back) back.disabled = cursor === 1;
      if (next) next.disabled = cursor === total;
      const dual=compare && document.documentElement.dataset.look==="mist";
      if (!dual) panel.replaceChildren();
      const special = { normalize: distribution, series: observations }[source.kind];
      lab.status.textContent = dual ? compare(cursor,view) : special
        ? special(panel, frame, source, cursor, view, go)
        : frame.rows
          ? tiles(panel, frame, source, cursor, view, go)
          : sequence(panel, frame, source, cursor, view, go, total);
      if (focused && !panel.contains(document.activeElement)) panel.querySelector('[data-focus="' + focused + '"]')?.focus({ preventScroll: true });
      lastFrame = frame;
      stamp = key;
      return frame.read;
    },
  };
  return widget;
}
