import { element } from "./lab-dom.mjs";
import { stageCompiler, stageReadings } from "./stage-model.mjs";

// One continuous driver shared by the diagram, animation, lesson anchors
// and measurement recorder. A pointer edit always interrupts playback.
export function scanScene(lab, { play, seconds = 10, mount, caption, extras, tolerance = 0 }) {
  const {
    stage,
    state,
    set,
    button,
    status,
    scene: { input, defaults },
  } = lab;
  const model = stageCompiler(input),
    { key, min, max, unit, label } = model.driver;
  stage.style.cssText = "display:block;overflow:hidden;height:auto;min-height:0";
  const stop = lab.animate(play, key, max, (max - min) / seconds, { min, once: true });
  function move(x) {
    stop();
    set({ [key]: Math.max(min, Math.min(max, x)) });
  }
  const paint = mount(stage, move, model.driver);
  lab.control(key, label, min, max, (max - min) / 1000, unit);
  const anchors = element("div", undefined, "stage-stops");
  status.before(anchors);
  const cues = {};
  const buttons = input.stops.map(({ title, set: at, note }, i) => {
    cues["stop" + i] = () => ({ ...at });
    const btn = button(title, () => move(at[key]), false, anchors);
    btn.title = note;
    return btn;
  });
  extras?.(move);
  // Singularities use exact equality. Do not snap a near-limit value.
  const current = () => input.stops.findIndex((s) => Math.abs(s.set[key] - state[key]) <= tolerance);
  return {
    stop,
    cues,
    reset() {
      stop();
      set(defaults);
    },
    chapter() {
      const i = current();
      return i < 0 ? undefined : i;
    },
    render() {
      const r = model.frame(state).measurements;
      paint(state[key], r);
      const index = current();
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
      status.textContent = caption(state[key], r);
      return stageReadings(input, r);
    },
  };
}

// Transform the pointer with SVG's actual client matrix, including letterboxing.
export function horizontalDrag(s, target, apply) {
  target.style.cursor = "ew-resize";
  const sample = (e, first) => {
    const m = s.getScreenCTM();
    if (!m) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    apply(pt.x, first);
  };
  target.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    sample(e, true);
  });
  target.addEventListener("pointermove", (e) => {
    if (target.hasPointerCapture(e.pointerId)) sample(e, false);
  });
}
