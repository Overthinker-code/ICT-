import { discreteModel, explainFrame, neat } from "./discrete-model.mjs";
import { memoryDetail } from "./memory-trace.mjs";
import { views } from "./discrete-view.mjs";

function block(parent, name) {
  const item = document.createElement("div");
  item.className = "ds-" + name;
  parent.append(item);
  return item;
}
const memoryCaption = (m, f) => [
  m.heading,
  "第 " + f.cursor + " 步 · " + (m.resumeAt === f.cursor ? "上轮末态" : f.action),
];
const captions = {
  mixture: (m, f) => ["均匀混合 · " + m.basis, "已完成 " + f.cursor + " / " + m.count + " 次"],
  deque: memoryCaption,
  forest: memoryCaption,
  heap: memoryCaption,
  switches: (m, f) => ["输入与开关状态", "第 " + f.cursor + " 次  /  " + m.samples.length + "  次"],
  draws: (m, f) => ["条件概率 · 两次抽取", f.label + "   " + f.rate],
  parts: (m, f) => [
    m.mix ? "按原始权重分配" : m.repeat ? "按同一长度分段" : "分量与整体",
    f.cursor + " / " + m.segments.length + (m.mix ? "  组" : "  份"),
  ],
  marks: (m, f) => ["从小到大 · 同一刻度", "选中 " + m.ordered[f.cursor].labels.join(" = ")],
  index: (model, f) => [
    model.example ? "三级索引 · 下层为示例" : "三级索引 · 叶键升序",
    model.scan ? "已读 " + f.read.pages + " 页 · 命中 " + f.read.hits + " 条"
      : "第 " + f.read.route + " 支  →  第 " + f.read.leaf + " 页",
  ],
  merge: (model, f) => [
    "优先队列 · 同权先入先取",
    f.pending.length
      ? "待合并  " + f.pending.map((i) => neat(model.nodes[i].w)).join("  +  ")
      : "带权路径长度  " + neat(f.read.cost),
  ],
  portion: (_, f) => [
    "两组样本 · 分母保持不变",
    "占比差  " + (f.read.points > 0 ? "+" : "") + neat(f.read.points) + " 个百分点",
  ],
  dial: (model, f) => [
    "整步观察 · 顺时针为正",
    "第 " + f.cursor + " " + model.unit + "  /  " + model.controls[0].max + " " + model.unit,
  ],
};
export function discreteScene(lab) {
  const { stage, state, button, control, animate, scene, set } = lab;
  const { source } = scene.input,
    { kind } = source;
  const model = discreteModel(source),
    { controls, steps } = model;
  const { key, label, min, max, unit } = controls[0];
  stage.dataset.panel = "discrete";
  const heading = block(stage, "heading"),
    title = block(heading, "title"),
    tag = block(heading, "tag");
  const diagram = block(stage, "diagram");
  const row = block(stage, "events");
  const play =
    key === "cursor" ? animate("播放", key, max, kind === "mixture" ? Math.min(36, Math.max(1.1, max / 20)) : 1.1,
      { min, from: model.resumeAt ?? min, once: true, discrete: true }) : () => {};
  const adjustable = model.scan?.adjustable;
  const go = (value) => {
    play();
    if (adjustable) {
      const nearer=value<=(state.lower+state.upper)/2?"lower":"upper";
      set({[nearer]:value});
    } else set({ [key]: Math.min(max, Math.max(min, Math.round(value))) });
  };
  const changes = steps.map((s) => button(s.label, () => adjustable ? set(s.set) : go(s.set[key]), false, row));
  if (model.resumeAt !== undefined) button("回看原操作", () => go(0), false, row);
  if (kind === "portion") block(row, "hint").textContent = "点击绿色条带改变第二组";
  if (kind === "index") block(row, "hint").textContent = adjustable ? "点叶键移动较近的端点" : model.scan ? "点选扫描路径中的叶页跳转" : "点击叶页中的键试查";
  const back = button("上一步", () => go(state[key] - 1)),
    next = button("下一步", () => go(state[key] + 1));
  if (kind === "draws" || adjustable) {
    if (adjustable) {
      const {min,max}=controls[0];
      control("lower",controls[0].label,min,max,1,"",v=>({upper:Math.max(v,state.upper)}));
      control("upper",controls[1].label,min,max,1,"",v=>({lower:Math.min(v,state.lower)}));
    } else {
      row.hidden = true;
      row.style.display = "none";
    }
    back.hidden = next.hidden = true;
    back.style.display = next.style.display = "none";
  } else control(key, label, min, max, 1, unit);
  const matches=s=>s.set[key]===state[key] && (!adjustable || s.set.upper===state.upper);
  const cues = Object.fromEntries(steps.map(({ set }, i) => ["stop" + i, () => ({ ...set })]));
  let prev, prevUpper, frame;
  if (kind === "mixture") {
    let small = diagram.clientWidth < 540;
    const landmarks = () => {
      // A short history already has a keyboard button for every round.
      row.hidden = max <= (small ? 4 : 7);
      row.style.display = row.hidden ? "none" : "";
    };
    landmarks();
    let pending = false;
    if (typeof ResizeObserver === "function")
      new ResizeObserver(() => {
        if (pending || small === (diagram.clientWidth < 540)) return;
        // Redrawing changes the diagram height. Leave the notification
        // cycle first to avoid a resize loop in WebKit.
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          const compact = diagram.clientWidth < 540;
          if (compact === small) return;
          small = compact;
          landmarks();
          prev = undefined;
          set({}, false);
        });
      }).observe(diagram);
    const scrub = e => {
      const track = diagram.querySelector("[data-track=cursor]");
      if (!track) return;
      const box = track.getBoundingClientRect();
      if (box.width) go(((e.clientX - box.left) / box.width) * max);
    };
    diagram.style.touchAction = "pan-y";
    diagram.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0 || !e.target.closest('[role="slider"]')) return;
      diagram.setPointerCapture(e.pointerId);
      scrub(e);
    });
    diagram.addEventListener("pointermove", e => {
      if (diagram.hasPointerCapture(e.pointerId)) scrub(e);
    });
  }
  if (kind === "parts" || kind === "marks" || kind === "switches") {
    const choose = (event) => {
      const figure = diagram.querySelector("svg");
      const box = figure?.getScreenCTM();
      if (!box) return;
      const { x } = new DOMPoint(event.clientX, event.clientY).matrixTransform(box.inverse());
      if (kind === "switches") return go(Math.ceil(((x - 142) * model.samples.length) / 520));
      const u = (x - 44) / 612;
      const values =
        kind === "marks" ? model.ordered.map((g) => g.u) : [0, ...model.segments.map((s) => s.right)];
      go(values.reduce((best, v, i) => (Math.abs(v - u) < Math.abs(values[best] - u) ? i : best), 0));
    };
    diagram.style.touchAction = "pan-y";
    let origin;
    diagram.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      const target = e.target.closest("[data-target]");
      // Capture on the stable container before updating the SVG. A tap on a
      // label selects it precisely, a horizontal drag scrubs the whole scale.
      diagram.setPointerCapture(e.pointerId);
      origin = target ? e.clientX : undefined;
      if (target) go(Number(target.dataset.target));
      else choose(e);
    });
    diagram.addEventListener("pointermove", (e) => {
      if (!diagram.hasPointerCapture(e.pointerId)) return;
      if (origin !== undefined && Math.abs(e.clientX - origin) < 4) return;
      origin = undefined;
      choose(e);
    });
  }
  return {
    stop: play,
    cues,
    reset() {
      play();
      set(scene.defaults);
    },
    chapter() {
      const k = steps.findIndex(matches);
      return k < 0 ? undefined : k;
    },
    render() {
      if (frame && state[key] === prev && state.upper===prevUpper) return frame.read;
      frame = model.frame(state);
      prev = state[key];
      prevUpper=state.upper;
      const focus = diagram.contains(document.activeElement) ? document.activeElement.dataset.target : null;
      [title.textContent, tag.textContent] = captions[kind](model, frame);
      diagram.replaceChildren();
      const visible=adjustable?{...model,scan:{...model.scan,interval:frame.interval,last:frame.cursor}}:model;
      views[kind](diagram, visible, frame, go);
      if (focus != null)
        Array.from(diagram.querySelectorAll("[data-target]"))
          .find((e) => e.dataset.target === focus)
          ?.focus({ preventScroll: true });
      back.disabled = prev <= min;
      next.disabled = prev >= max;
      changes.forEach((item, i) => item.setAttribute("aria-pressed", String(matches(steps[i]))));
      lab.status.textContent = model.resumeAt !== undefined
        ? memoryDetail(model, frame)
        : explainFrame(kind, model, frame);
      return frame.read;
    },
  };
}
