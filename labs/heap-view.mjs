import { heapTrace } from "./heap-model.mjs";
import { motionSetting, keyLabels } from "./algorithm-motion.mjs";
import { element, block } from "./trace-dom.mjs";

const labels = {
  start: "待建堆",
  build: "自底向上建堆",
  extract: "取出堆顶",
  sift: "向下调整",
  finish: "排序完成",
};
const ns = "http://www.w3.org/2000/svg";
export function heapSort(lab) {
  const { scene, stage, status, state, button, set } = lab;
  const { values, descending } = scene.input;
  const { frames, tag } = heapTrace(scene.input);
  const moving = motionSetting(stage);
  const label = keyLabels(stage);
  const n = values.length,
    last = frames.length - 1;
  const first = frames.findIndex((f) => f.phase === "extract");
  const again = frames.findIndex((f, i) => i > first && f.phase === "extract");
  const visits = {
    start: 0,
    built: first - 1,
    extract: first,
    ...(again > first + 1 ? { repair: again - 1 } : {}),
    finish: last,
  };
  const stop = lab.animate("播放", "step", last, 1.3, { once: true, discrete: true });
  const seek = (step) => {
    stop();
    set({ step: Math.min(last, Math.max(0, step)) });
  };
  const prev = button("上一步", () => seek(state.step - 1));
  const next = button("下一步", () => seek(state.step + 1));
  button("建好堆", () => seek(visits.built));
  button("首轮交换", () => seek(first));
  button("下一轮", () => {
    const k = frames.findIndex((f, i) => i > state.step && f.phase === "extract");
    seek(k < 0 ? last : k);
  });
  lab.control("step", "建堆与下沉", 0, last, 1);
  stage.dataset.panel = "heap";
  const head = block(stage, "hp-head");
  const title = element(head, "strong"),
    count = element(head, "span");
  const tree = block(stage, "hp-tree");
  const height = 56 + Math.floor(Math.log2(n)) * 70;
  tree.style.height = height + "px";
  const edges = document.createElementNS(ns, "svg");
  edges.setAttribute("aria-hidden", "true");
  edges.setAttribute("preserveAspectRatio", "none");
  edges.setAttribute("viewBox", "0 0 600 " + height);
  tree.append(edges);
  const points = values.map((_, i) => {
    const level = Math.floor(Math.log2(i + 1)),
      width = 2 ** level;
    return { x: 100 * ((i + 1.5 - width) / width), y: 28 + 70 * level };
  });
  const wires = points.map(({ x, y }, i) => {
    if (!i) return null;
    const p = points[Math.floor((i - 1) / 2)],
      path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M" + p.x * 6 + " " + p.y + " L" + x * 6 + " " + y);
    edges.append(path);
    return path;
  });
  const mark = block(stage, "hp-mark");
  element(mark, "strong", null, "数组下标");
  const size = element(mark, "span");
  const row = block(stage, "hp-strip");
  const legend = block(stage, "hp-legend");
  for (const label of ["堆内", "当前操作", "已归位"]) element(legend, "span", null, label);
  const hint = block(stage, "hp-help");
  const slot = (i) => (100 * (i + 0.5)) / n + "%";
  const cols = 2 ** Math.floor(Math.log2(n));
  tree.style.setProperty("--cols", cols);
  row.style.setProperty("--cols", n);
  let cursor = -1,
    selected = -1;
  const pair = values.map((_, i) => {
    element(row, "span", "hp-caption", i).style.left = slot(i);
    return [tree, row].map((host, j) => {
      const token = element(host, "button", "hp-key", tag(i));
      label(token, tag(i));
      token.type = "button";
      token.style.setProperty("--size", Math.min(3.5, 125 / ((j ? n : cols) * (tag(i).length + 0.6))) + "cqw");
      token.onclick = () => {
        stop();
        select(selected === i ? -1 : i);
      };
      return token;
    });
  });
  function select(id) {
    selected = id;
    for (const [i, tokens] of pair.entries())
      for (const token of tokens) token.setAttribute("aria-pressed", String(id === i));
    if (id < 0) hint.textContent = "点选树或数组中的一个数，追踪它每次交换后的去向。";
    else {
      const index = frames[cursor].order.indexOf(id);
      hint.textContent =
        tag(id) +
        "　原下标 " +
        id +
        "　当前下标 " +
        index +
        "　" +
        (index >= frames[cursor].size
          ? "已归位"
          : index === 0
            ? "堆顶"
            : "父节点下标 " + Math.floor((index - 1) / 2));
    }
  }
  function render({ step }) {
    const k = Math.round(step),
      f = frames[k];
    if (cursor === k) return f.read;
    const animate = moving() && cursor >= 0 && Math.abs(cursor - k) === 1;
    const tokens = pair.flat();
    const before = animate ? tokens.map((t) => t.getBoundingClientRect()) : null;
    cursor = k;
    title.textContent = labels[f.phase] + " · " + (descending ? "小顶堆" : "大顶堆");
    count.textContent = k + " / " + last;
    size.textContent = "堆内 " + f.size + " 项　已归位 " + (n - f.size) + " 项";
    f.order.forEach((id, i) => {
      const active = f.active.includes(i),
        outside = i >= f.size;
      if (i) wires[i].setAttribute("class", outside ? "out" : active ? "hot" : "");
      pair[id].forEach((t, j) => {
        t.getAnimations()
          .filter((a) => a.id === "shift")
          .forEach((a) => a.cancel());
        t.style.left = j ? slot(i) : points[i].x + "%";
        if (!j) t.style.top = points[i].y + "px";
        t.dataset.state = outside ? "out" : active ? "hot" : "";
        t.setAttribute("aria-label", (j ? "数组" : "树") + "下标 " + i + "，追踪 " + tag(id));
      });
    });
    select(selected);
    // Reverse seeks start at the current painted position. Separate arcs
    // keep the two exchanging keys legible at the crossing.
    if (animate)
      tokens.forEach((t, i) => {
        const pos = t.getBoundingClientRect();
        const dx = before[i].left - pos.left,
          dy = before[i].top - pos.top;
        if (Math.hypot(dx, dy) < 1) return;
        const lift = Math.sign(dx || dy) * (i % 2 ? 16 : 20);
        const at = (x, y) => ({ translate: x + "px " + y + "px", zIndex: 3 });
        t.animate([at(dx, dy), at(dx / 2 + Math.sign(dy) * 12, dy / 2 + lift), at(0, 0)], {
          id: "shift",
          duration: 365,
          easing: "cubic-bezier(.37,.06,.22,1)",
        });
      });
    status.textContent = f.caption;
    prev.disabled = k === 0;
    next.disabled = k === last;
    return f.read;
  }
  return {
    render,
    stop,
    reset: () => select(-1),
    cues: Object.fromEntries(Object.entries(visits).map(([id, step]) => [id, () => ({ step })])),
    chapter: ({ step }) => Object.values(visits).findLastIndex((i) => i <= step),
  };
}
