import { discreteModel, explainFrame, neat } from "./discrete-model.mjs";
import { views } from "./discrete-view.mjs";

function block(parent, name) {
  const item = document.createElement("div");
  item.className = "ds-" + name;
  parent.append(item);
  return item;
}
const captions = {
  index: (model, f) => [
    model.example ? "三级索引 · 下层为示例" : "三级索引 · 叶键升序",
    "第 " + f.read.route + " 支  →  第 " + f.read.leaf + " 页",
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
    key === "cursor" ? animate("播放", key, max, 1.1, { min, once: true, discrete: true }) : () => {};
  const go = (value) => {
    play();
    set({ [key]: Math.min(max, Math.max(min, Math.round(value))) });
  };
  const changes = steps.map((s) => button(s.label, () => go(s.set[key]), false, row));
  if (kind === "portion") block(row, "hint").textContent = "点击绿色条带改变第二组";
  if (kind === "index") block(row, "hint").textContent = "点击叶页中的键试查";
  const back = button("上一步", () => go(state[key] - 1)),
    next = button("下一步", () => go(state[key] + 1));
  control(key, label, min, max, 1, unit);
  const cues = Object.fromEntries(steps.map(({ set }, i) => ["stop" + i, () => ({ ...set })]));
  let prev, frame;
  return {
    stop: play,
    cues,
    reset() {
      play();
      set(scene.defaults);
    },
    chapter() {
      const k = steps.findIndex((s) => s.set[key] === state[key]);
      return k < 0 ? undefined : k;
    },
    render() {
      if (frame && state[key] === prev) return frame.read;
      frame = model.frame(state);
      prev = state[key];
      const focus = diagram.contains(document.activeElement) ? document.activeElement.dataset.target : null;
      [title.textContent, tag.textContent] = captions[kind](model, frame);
      diagram.replaceChildren();
      views[kind](diagram, model, frame, go);
      if (focus != null)
        Array.from(diagram.querySelectorAll("[data-target]"))
          .find((e) => e.dataset.target === focus)
          ?.focus({ preventScroll: true });
      back.disabled = prev <= min;
      next.disabled = prev >= max;
      changes.forEach((item, i) => item.setAttribute("aria-pressed", String(steps[i].set[key] === prev)));
      lab.status.textContent = explainFrame(kind, model, frame);
      return frame.read;
    },
  };
}
