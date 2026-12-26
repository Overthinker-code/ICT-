import { mergeTrace } from "./merge-model.mjs";
import { motionSetting, keyLabels } from "./algorithm-motion.mjs";
import { element, block, note } from "./trace-dom.mjs";

export function mergeSort(lab) {
  const { scene, stage, status, state, button, set } = lab;
  const { values, descending } = scene.input;
  const { nodes, root, frames, tag } = mergeTrace(scene.input);
  const motion = motionSetting(stage);
  const label = keyLabels(stage);
  const end = frames.length - 1;
  const tie = frames.findIndex((f) => f.choice?.tie);
  const visits = {
    split: 0,
    merge: frames.findIndex((f) => f.phase === "start"),
    ...(tie < 0 ? {} : { tie }),
    finish: end,
  };
  const stop = lab.animate("播放", "step", end, 1.15, { once: true, discrete: true });
  function seek(step) {
    stop();
    set({ step: Math.min(end, Math.max(0, step)) });
  }
  const prev = button("上一步", () => seek(state.step - 1));
  const next = button("下一步", () => seek(state.step + 1));
  if (tie >= 0) button("相等时", () => seek(tie));
  button("最终次序", () => seek(end));
  lab.control("step", "拆分与写入", 0, end, 1);
  stage.dataset.panel = "merge";
  note(stage, descending ? "降序归并" : "升序归并", "点分组回看 · 点数字追踪");
  const tree = block(stage, "mg-tree");
  const n = values.length,
    depth = Math.max(...nodes.map((node) => node.depth));
  tree.style.setProperty("--rows", depth + 1);
  const cx = (node) => (100 * (node.ids[0] + node.ids.length / 2)) / n;
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.setAttribute("viewBox", "0 0 600 " + (depth + 1) * 46);
  wires.setAttribute("preserveAspectRatio", "none");
  wires.setAttribute("aria-hidden", "true");
  tree.append(wires);
  const activeGroup = block(stage, "mg-active");
  const caption = block(activeGroup, "mg-caption"),
    count = block(activeGroup, "mg-number");
  const track = block(stage, "mg-track");
  const inlet = block(track, "mg-inlet");
  const divider = block(track, "mg-divider");
  const tray = block(track, "mg-tray");
  const endLabel = block(stage, "mg-tip");
  let selected,
    cursor = -1;
  const groups = nodes.map((node) => {
    const btn = element(tree, "button", "mg-node");
    btn.type = "button";
    btn.style.left = cx(node) + "%";
    btn.style.top = node.depth * 46 + 23 + "px";
    btn.style.width = "calc(" + (100 * node.ids.length) / n + "% - 5px)";
    btn.onclick = () => seek(node.ids.length === 1 ? node.at : cursor === node.at ? node.merge : node.at);
    const paths = [];
    for (const kid of [node.a, node.b].filter(Boolean)) {
      const path = document.createElementNS(wires.namespaceURI, "path");
      const x = cx(node) * 6,
        y = node.depth * 46 + 23,
        x2 = cx(kid) * 6;
      path.setAttribute(
        "d",
        "M" + x + " " + y + " C" + x + " " + (y + 33) + " " + x2 + " " + (y + 13) + " " + x2 + " " + (y + 46),
      );
      wires.append(path);
      paths.push(path);
    }
    return { node, btn, paths };
  });
  function focus(id) {
    selected = id === selected ? undefined : id;
    for (const [i, item] of chips.entries()) item.setAttribute("aria-pressed", String(selected === i));
    for (const { node, btn } of groups)
      btn.classList.toggle("trail", selected != null && node.ids.includes(selected));
    endLabel.textContent =
      selected == null
        ? tie >= 0
          ? "相同数值的字母沿用输入次序。试着追踪其中一个。"
          : "点下数字，查看它经过的分组和最终位置。"
        : tag(selected) +
          "　原来在第 " +
          (selected + 1) +
          " 位，排好后在第 " +
          (root.sorted.indexOf(selected) + 1) +
          " 位。";
  }
  const chips = values.map((_, i) => {
    const el = element(track, "button", "mg-chip", tag(i));
    label(el, tag(i));
    el.setAttribute("aria-label", "追踪 " + tag(i) + "，输入第 " + (i + 1) + " 位");
    el.type = "button";
    el.onclick = () => focus(i);
    return el;
  });
  focus();
  function render({ step }) {
    const k = Math.round(step),
      f = frames[k];
    if (k === cursor) return f.read;
    const { node, left, right, out, choice } = f;
    const moving = motion() && cursor >= 0;
    const smooth = moving && frames[cursor].node === node;
    const entering = moving && !smooth;
    const prior = chips.map((el) => (smooth && !el.hidden ? el.getBoundingClientRect() : null));
    cursor = k;
    for (const { node: g, btn, paths } of groups) {
      const ready = g.ids.length === 1 || k >= g.end;
      const group = ready ? g.sorted : g.ids;
      const text = group.map(tag).join("  ");
      label(btn, text);
      btn.setAttribute("aria-label", "第 " + (g.depth + 1) + " 层，" + text);
      btn.title = text;
      btn.style.fontSize =
        "clamp(10px," +
        Math.min(2.55, 104 / n / Math.max(...group.map((i) => tag(i).length + 0.65))) +
        "cqw,15px)";
      btn.dataset.state = g === node ? "active" : ready ? "ready" : "pending";
      btn.setAttribute("aria-current", String(g === node));
      for (const p of paths) {
        p.classList.toggle("current", g === node);
        if (!entering) continue;
        p.getAnimations().forEach((a) => a.cancel());
        if (g === node) {
          // Draw towards the children for a split, back to the parent for a merge.
          p.setAttribute("pathLength", "1");
          p.animate(
            [
              { strokeDasharray: "1 1", strokeDashoffset: f.phase === "split" ? 1 : -1 },
              { strokeDasharray: "1 1", strokeDashoffset: 0 },
            ],
            { duration: 290, easing: "ease-out" },
          );
        }
      }
    }
    caption.textContent =
      k === end
        ? "归并完成"
        : f.phase === "split"
          ? "拆分 · 左右两段"
          : f.phase === "start"
            ? "准备归并"
            : choice.tie
              ? "相等 · 左侧优先"
              : choice.pair
                ? "比较队首"
                : "复制余项";
    count.textContent = k + " / " + end;
    const m = node.ids.length,
      a = node.a.ids.length;
    const slot = 100 / m;
    divider.style.left = a * slot + "%";
    inlet.style.setProperty("--cut", a * slot + "%");
    tray.textContent = out.length ? "" : "合并结果";
    const place = (el, id, j, side) => {
      el.hidden = false;
      el.style.width = "min(68px,calc(" + slot + "% - 5px))";
      el.style.left = slot * (j + 0.5) + "%";
      el.style.fontSize = "clamp(10px," + Math.min(3.6, 115 / m / (tag(id).length + 0.7)) + "cqw,21px)";
      el.dataset.side = side;
      el.classList.toggle("fresh", id === choice?.id);
    };
    chips.forEach((el, id) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.hidden = true;
      const l = left.indexOf(id),
        r = right.indexOf(id),
        j = out.indexOf(id);
      if (l >= 0) place(el, id, a - left.length + l, "left");
      if (r >= 0) place(el, id, m - right.length + r, "right");
      if (j >= 0) place(el, id, j, "out");
    });
    // Measure after layout, so rapid reverse seeks start at the visible
    // position rather than the target of the previous, unfinished motion.
    chips.forEach((el, i) => {
      if (el.hidden) return;
      if (entering) {
        el.animate(
          [
            { opacity: 0.25, translate: "0 -5px" },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: 215, easing: "ease-out" },
        );
        return;
      }
      if (!prior[i]) return;
      const pos = el.getBoundingClientRect(),
        dx = prior[i].x - pos.x,
        dy = prior[i].y - pos.y;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      // Leave the source row before moving across the array. This also keeps
      // the moving key above its neighbours when reversing or scrubbing.
      const offset = (x, y) => ({ translate: x + "px " + y + "px", zIndex: 2 });
      const arc = Math.abs(dy) > 32 && Math.abs(dx) > 52;
      const path = arc
        ? [offset(dx, dy), offset(dx * 0.92, dy * 0.54), offset(dx * 0.08, dy * 0.46), offset(0, 0)]
        : [offset(dx, dy), offset(0, 0)];
      el.animate(path, { duration: arc ? 395 : 315, easing: "cubic-bezier(.35,.03,.22,1)" });
    });
    prev.disabled = k === 0;
    next.disabled = k === end;
    status.textContent = f.caption + (k === end ? " 全部元素已排好。" : "");
    return f.read;
  }
  return {
    render,
    stop,
    cues: Object.fromEntries(Object.entries(visits).map(([id, step]) => [id, () => ({ step })])),
    chapter: ({ step }) => Object.values(visits).findLastIndex((i) => i <= step),
  };
}
