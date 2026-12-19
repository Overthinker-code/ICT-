import { affineModel, afNumber as fmt } from "./affine-model.mjs";
import { affineBounds, drawAffine, colors } from "./affine-view.mjs";

function div(parent, cls) {
  const el = document.createElement("div");
  el.className = cls;
  parent.append(el);
  return el;
}
const romans = ["", "Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"];
const equation = ({ m, b }) =>
  m
    ? (m === 1 ? "" : m === -1 ? "−" : fmt(m)) +
      "x" +
      (b ? " " + (b < 0 ? "−" : "+") + " " + fmt(Math.abs(b)) : "")
    : fmt(b);
function status(model, f, inside) {
  const { x, y, root } = f.read;
  if (model.composition) {
    const result =
      f.read.gap === 0
        ? "输入和输出相同。"
        : "输出比输入" + (f.read.gap < 0 ? "小 " : "大 ") + fmt(Math.abs(f.read.gap)) + "。";
    return (
      result +
      (model.composition.mode === "all"
        ? "绿色直线与 y = x 重合，每个输入都成立。"
        : model.composition.mode === "none"
          ? "两条直线平行，不会相交。"
          : !f.read.gap
            ? "此处两条直线相交，试着移开圆点。"
            : "左右拖动，让橙色线段缩短到零。")
    );
  }
  if (model.triangle) {
    if (f.read.area === undefined) return "直线水平，与两坐标轴没有围成三角形。";
    if (!f.read.area) return "两个截点在原点重合，面积为 0。";
    const off = inside === false ? "横截点在视窗外。" : "";
    return (
      off +
      "底 " +
      fmt(Math.abs(root)) +
      " × 高 " +
      fmt(Math.abs(f.read.b)) +
      " ÷ 2 = " +
      fmt(f.read.area) +
      "。截距有正负，长度总取绝对值。"
    );
  }
  if (f.mode === "parallel") return "两条直线的斜率相同，截距不同，没有交点。";
  if (f.mode === "coincident") return "两条直线重合，整条线上的点都是公共点。";
  if (model.wedge) {
    const { buyerChange, sellerChange } = f.read;
    const unit = model.control.unit || "";
    if (!x) return "成交量降至零。图中两点表示停止交易的临界价格，此时没有实际税收。";
    if (!f.u) return "没有价差。买卖双方以同一单价 " + fmt(y) + unit + " 成交。";
    const relief = f.u < 0;
    return (
      "原均衡价 " +
      fmt(model.baseline.y) +
      unit +
      "。买方每单位" +
      (relief ? "少付 " : "多付 ") +
      fmt(Math.abs(buyerChange)) +
      unit +
      "，卖方" +
      (relief ? "多收 " : "少收 ") +
      fmt(Math.abs(sellerChange)) +
      unit +
      "。两项合计 " +
      fmt(Math.abs(f.u)) +
      unit +
      "。"
    );
  }
  if (model.map) {
    const { min, max } = model.control;
    const [lo, hi] = [min, max].map((u) => model.frame({ u }).read.y).sort((a, b) => a - b);
    const range = "定义域 [" + fmt(min) + ", " + fmt(max) + "]，值域 [" + fmt(lo) + ", " + fmt(hi) + "]。";
    if (!model.inverse) return range;
    return (
      range +
      (lo === hi
        ? "交换坐标后得到竖直线段，无法定义反函数。"
        : "交换横纵坐标，蓝点为 (" + fmt(y) + ", " + fmt(x) + ")。")
    );
  }
  const hits = f.quadrants.map((n) => romans[n]).join("、");
  const place = model.pair
    ? (inside ? "交点" : "当前画面外的交点") + (hits ? "位于第 " + hits + " 象限。" : "落在坐标轴上。")
    : hits
      ? "直线经过第 " + hits + " 象限。"
      : "整条直线与横轴重合。";
  const target = model.quadrant;
  if (target)
    return (
      place +
      (f.quadrants.includes(target) ? "符合" : "不符合") +
      "第 " +
      romans[target] +
      " 象限的要求，坐标轴上的点不计。"
    );
  if (!model.pair)
    return (
      place +
      (root !== undefined
        ? "在 x = " + fmt(root) + " 处穿过横轴。"
        : f.read.b
          ? "水平线与横轴平行。"
          : "没有唯一的横截距。")
    );
  return place + "此处两个纵坐标相等。";
}

export function affineScene(lab) {
  const { scene, stage, status: readout, state, set, button, control, canvasView, animate } = lab;
  const { source, landmarks } = scene.input;
  const model = affineModel(source),
    bounds = affineBounds(model);
  const { min, max, value, label, unit = "", step } = model.control;
  stage.dataset.panel = "affine";
  const legends = div(stage, "af-keys");
  const names = model.lines.map(({ name }, i) => {
    const l = div(legends, "af-label");
    l.style.setProperty("--line-hue", colors[i]);
    div(l, "af-name").textContent = name;
    return div(l, "af-eq");
  });
  if (model.inverse) {
    const l = div(legends, "af-label");
    l.style.setProperty("--line-hue", colors[1]);
    div(l, "af-name").textContent = "交换坐标";
    div(l, "af-eq").textContent = "(x, y) → (y, x)";
  }
  let flow;
  if (model.composition) {
    const key = div(legends, "af-label af-identity");
    key.style.setProperty("--line-hue", colors[1]);
    div(key, "af-name").textContent = "输入不变";
    div(key, "af-eq").textContent = "y = x";
    const strip = div(stage, "af-track");
    flow = [null, ...model.composition.pipeline].map((fn, i) => {
      const box = div(strip, "af-hop");
      div(box, "af-operator").textContent = fn ? fn.name + "(x) = " + equation(fn) : "输入 x";
      return div(box, "af-value");
    });
  }
  const split = model.wedge && div(stage, "af-split");
  const paper = div(stage, "af-paper");
  const help = div(stage, "af-legend");
  let ghost = true,
    view,
    grip;
  const draw = canvasView(paper, (ctx, w, h, f) => {
    view = drawAffine(ctx, w, h, f, model, bounds, ghost);
  });
  const canvas = paper.querySelector("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "slider");
  canvas.setAttribute("aria-label", label + "，方向键改变，Home 和 End 到端点");
  canvas.setAttribute("aria-valuemin", min);
  canvas.setAttribute("aria-valuemax", max);
  const stop = animate("播放", "u", max, (max - min) / 9, { min, once: true });
  const seek = (u, snap = false) => {
    stop();
    const rounded = snap ? Math.round((u - min) / step) * step + min : u;
    const v = Math.max(min, Math.min(max, rounded));
    const near = snap && landmarks.find((n) => Math.abs(n - v) < step * 0.82);
    set({ u: typeof near === "number" ? near : v === min || v === max || !snap ? v : +v.toPrecision(12) });
  };
  const pos = (e) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  canvas.onpointerdown = (e) => {
    if (!view?.handle || e.button !== 0 || grip || !e.isPrimary) return;
    const { x, y } = pos(e),
      handle = view.handle;
    if (!model.map && Math.hypot(x - handle.x, y - handle.y) > 26) return;
    stop();
    grip = { ...view, pointer: e.pointerId, delta: y - handle.y };
    canvas.setPointerCapture(e.pointerId);
    canvas.dataset.busy = "";
    if (model.map) seek(view.xx[0] + (x - view.left) / view.sx, true);
  };
  canvas.onpointermove = (e) => {
    const { x, y } = pos(e);
    if (!grip) {
      canvas.style.cursor = model.map
        ? "ew-resize"
        : view?.handle && Math.hypot(x - view.handle.x, y - view.handle.y) < 26
          ? "ns-resize"
          : "default";
    } else if (grip.pointer === e.pointerId) {
      const { xx, yy, handle, sx, sy, delta, left, top } = grip;
      seek(
        model.map
          ? xx[0] + (x - left) / sx
          : (yy[1] - (y - delta - top) / sy - handle.offset) / handle.sensitivity,
        true,
      );
    }
  };
  canvas.onlostpointercapture = () => {
    grip = null;
    delete canvas.dataset.busy;
  };
  canvas.onkeydown = (e) => {
    const delta = step * (e.shiftKey ? 10 : 1);
    const v = {
      Home: min,
      End: max,
      ArrowUp: state.u + delta,
      ArrowRight: state.u + delta,
      ArrowLeft: state.u - delta,
      ArrowDown: state.u - delta,
    }[e.key];
    if (Number.isFinite(v)) {
      e.preventDefault();
      seek(v);
    }
  };
  const stops = div(stage, "af-stops");
  const chips = landmarks.map((u) => {
    const matching =
      model.triangle &&
      u !== value &&
      model.initial.read.area > 0 &&
      Math.abs(model.frame({ u }).read.area - model.initial.read.area) < 1e-9 * model.initial.read.area;
    const prefix = model.composition?.fixed === u ? "交点  " : matching ? "等面积  " : "";
    return button(prefix + fmt(u) + unit, () => seek(u), false, stops);
  });
  if (!model.map) {
    const compare = button(
      model.wedge ? "对照原均衡" : "对照初始位置",
      () => {
        ghost = !ghost;
        compare.setAttribute("aria-pressed", String(ghost));
        draw(model.frame(state));
      },
      false,
      help,
    );
    compare.setAttribute("aria-pressed", "true");
  }
  div(help, "af-hint").textContent = model.map
    ? model.composition
      ? "左右拖动图面，逐层代入"
      : "沿横轴移动圆点，查看对应值"
    : "上下拖动空心圆，改变" + label;
  control("u", label, min, max, step, unit);
  const cues = Object.fromEntries(landmarks.map((u, i) => ["stop" + i, () => ({ u })]));
  return {
    cues,
    stop,
    reset() {
      stop();
      set(scene.defaults);
    },
    chapter() {
      const i = landmarks.indexOf(state.u);
      if (i >= 0) return i;
    },
    render() {
      const f = model.frame(state);
      draw(f);
      canvas.setAttribute("aria-valuenow", state.u);
      canvas.setAttribute("aria-valuetext", fmt(state.u) + unit);
      f.series.forEach((l, i) => {
        names[i].textContent = model.wedge ? "p = " + equation(l).replace("x", "Q") : "y = " + equation(l);
      });
      if (split) {
        const m = f.read;
        split.textContent =
          (m.x ? "买方实付 " : "需求边界 ") +
          fmt(m.y) +
          "  −  " +
          (m.x ? "卖方实收 " : "供给边界 ") +
          fmt(m.net) +
          "  =  " +
          fmt(f.u) +
          unit;
      }
      chips.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(Math.abs(state.u - landmarks[i]) < step * 1e-4)),
      );
      if (flow) {
        flow.forEach((el, i) => (el.textContent = fmt(f.path[i])));
        flow.at(-1).parentNode.toggleAttribute("data-match", f.read.gap === 0);
      }
      readout.textContent = status(
        model,
        f,
        model.triangle ? view && f.read.root >= view.xx[0] && f.read.root <= view.xx[1] : view?.inside,
      );
      return f.read;
    },
  };
}
