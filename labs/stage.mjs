import { stageAxes, chartView, chartPoints, chartStatus } from "./stage-axes.mjs";
import { transferPick, transferStatus } from "./stage-transition-view.mjs";
import { readingText } from "./reading-text.mjs";
import { cameraBlend } from "./stage-finish.mjs";
import { layersScene } from "./stage-layers.mjs";
import { accumulationScene } from "./stage-accumulation.mjs";
import { imagingScene } from "./stage-imaging.mjs";
import { helixScene } from "./stage-helix.mjs";
import { quotientScene } from "./stage-quotient.mjs";
import { levelStatus } from "./stage-levels.mjs";
import { projectionsScene } from "./stage-projections.mjs";
import { intersectionsStatus } from "./stage-intersections.mjs";
import { fieldStatus, snapFieldProbe } from "./stage-field.mjs";
import { stageCompiler, stageReadings, onGrid, pulleyMotion } from "./stage-model.mjs";
import { camera, invertPath } from "./stage-layout.mjs";
import { profileChart } from "./stage-profile.mjs";
import { linkReadings } from "./stage-focus.mjs";
import { paintStage, stageTone } from "./stage-painter.mjs";
import { trendsScene } from "./stage-trends.mjs";
import { railMotion, railLocus } from "./stage-chain.mjs";

const format = readingText;

// Apply display precision to the named values in saved stop captions, but
// keep exact thresholds, formulae, event targets and slider settings intact.
export function displayStops(input) {
  const escape = text => String(text).replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const scalar = "([+−-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+−-]?\\d+)?)";
  const fields = [...input.controls, ...input.readings].filter(f => f.label).map(({ label, unit = "" }) => ({
    pattern: new RegExp(escape(label) + "(\\s*≈\\s*|\\s+)" + scalar + "\\s*" + escape(unit) +
      "(?=$|[。；，、：,;）)！!?？])", "g"),
    label, unit,
  }));
  const render = text => {
    if (!text) return text;
    for (const { pattern, label, unit } of fields) {
      text = text.replace(pattern, (raw, gap, token) => {
        const value = Number(token.replaceAll("−", "-"));
        if (!Number.isFinite(value)) return raw;
        const suffix = unit && !/^[%％°]/.test(unit) ? " " + unit : unit;
        return label + gap + format(value) + suffix;
      });
    }
    return text;
  };
  return input.stops.map(stop => ({ ...stop, title: render(stop.title), note: render(stop.note) }));
}

function riggingStatus(law, {vars,measurements}) {
  if (law.system==="fixedPulley") {
    const {speed:v,origin}=pulleyMotion(law,vars[law.time]);
    const y=law.heavyDownSign*measurements[law.dropKey];
    const side=law.heavy==="left"?"左侧":"右侧";
    const motion=v===0 ? (vars[law.time]===0?"从静止释放":"瞬时停住，即将反向") :
      v>0?"正在下降":"正在上升";
    const shift=origin ? "在起点" :
      "比起点"+(y>0?"低 ":"高 ")+format(Math.abs(y))+" "+law.unit;
    return side+"较重，"+motion+"，"+shift+"。"+
      (law.arrow==="acceleration"?"箭头表示加速度。两块速度反向时，重块的加速度仍然向下。":"一侧放出的绳长等于另一侧收回的绳长。");
  }
  if (law.system==="springSupport") {
    const d=vars[law.displacement];
    const active=law.supports.filter(x=>d>x.gap+1e-10).length;
    const slope=law.supports.reduce((s,x)=>d+1e-10>=x.gap?s+x.k:s,0);
    const n=law.supports.filter(x=>Math.abs(d-x.gap)<1e-10).length;
    return (n?n+" 根刚好接触，尚未受压。":"")+active+" 根受压，合力 "+format(measurements[law.totalKey])+
      " N。继续下压时，当前合力变化率为 "+format(slope)+" N/"+law.unit+"。";
  }
}
function stepValue(c, x, dir, from, until) {
  // Step and play follow the same signed stroke. The requested goal can
  // fall between two ticks, or land just beyond a rounded grid point.
  const sign = Math.sign(until - from);
  const step = c.step ?? (c.max - c.min) / 100;
  const value = x + dir * sign * step;
  const eps = Math.min(step * 1e-6, Math.abs(until - from) * 1e-9);
  if ((value - from) * sign <= eps) return from;
  if ((value - until) * sign >= -eps) return until;
  return c.discrete ? onGrid(c, value) : value;
}
function transmissionStatus(input, { vars: { angle }, measurements: m }) {
  const { source: s } = input.transmission;
  const unit = s.angleUnit === "°" ? "度" : s.angleUnit === "rad" ? "弧度" : "圈";
  const rotation = x => !x ? "处于起点" :
    (x < 0 ? "顺时针 " : "逆时针 ") + format(Math.abs(x)) + " " + unit;
  const rate = s.rpm ? "输入 " + format(s.rpm) + " r/min，播放仅示意。" : "";
  if (s.kind === "belt")
    return rate + (m.ratio < 0 ? "交叉带" : "开口带") + "，主动轮" + rotation(angle) +
      "，从动轮" + rotation(m.output) + "。" + (s.exampleDistance ? "轴距、带长和包角为示例。" : "");
  return rate + "从" + (s.view === "right" ? "右" : "左") + "端看，" + (s.hand === "right" ? "右旋" : "左旋") +
    "丝杠" + rotation(angle) + "，螺母" + (!m.shift ? "处于起点" :
      "相对起点向" + (m.shift < 0 ? "左" : "右") + " " + format(Math.abs(m.shift)) + " " + input.unit) + "。";
}
function sliderStatus(input,{measurements:m}) {
  const {unit,offset,source}=input.slider;
  const n=format;
  if(m.gap>0)return "宽度超出杆长 "+n(m.gap)+unit+"。图中平放是极限位置，红色间隙无法接合。";
  const dh=m.height-Math.sqrt(Math.max(0,source.length**2-source.initial**2));
  const height="高度 "+n(m.height)+unit;
  const delta=source.initial<=source.length&&Math.abs(dh)>1e-8*source.length?"，较初始"+(dh>0?"升高 ":"降低 ")+n(Math.abs(dh))+unit:"";
  return height+delta+"。"+(offset===null?"拖动底端 B，杆长保持不变。":"P = ("+n(m.px)+", "+n(m.py)+")，距底端 B 始终为 "+n(offset)+unit+"。");
}
function spanStatus(input, { measurements: m, vars }) {
  const unit = input.unit ? " " + input.unit : "";
  if (!m.reachable) return (m.base < m.lower
    ? "跨距小于两杆长度之差，需拉开支点。"
    : "跨距大于两杆长度之和，需移近支点。") + "杆端最小缺口为 " + format(m.gap) + unit + "。";
  if (!m.base) return "两支点重合，等长杆可在圆周上任一点接合，缺口为零。底边方向不唯一，图中只示一种接法。";
  if (!m.height) return "两杆" + (m.base < (m.upper + m.lower) / 2 ? "折叠" : "拉直") +
    "共线，接点与垂足重合，高和面积为零。";
  if (vars.tall) return "较短的一杆与底边垂直，垂足和支点重合。高达到最大值 " + format(m.height) + unit + "。";
  const outside = m.foot < 0 ? "H 在 A 的左侧延长线上。" :
    m.foot > m.base ? "H 在 B 的右侧延长线上。" : "";
  const peak = Math.hypot(...input.span.source.lengths);
  const right = Math.abs(m.base - peak) <= 32 * Number.EPSILON * peak;
  return "接点 C 在底边" + (vars.side > 0 ? "上方" : "下方") +
    "，虚线为镜像。" + outside + (right ? "两杆垂直，面积达到最大值。" : "面积等于 AB × CH ÷ 2。");
}
function railStatus(input, { vars, measurements: m, points }) {
  const [, joint, slider] = input.chain.names ?? ["基点", "铰点", "滑块"];
  const xy = p => "(" + format(p.x) + ", " + format(p.y) + ")";
  const target = slider + " " + xy(points.T) + "。";
  if (!vars.reachable)
    return target + (m.span < vars.inner ? "两端过近" : "两端过远") +
      "，无法接合。杆端距滑块至少还差 " + format(m.residual) + (input.unit ? " " + input.unit : "") + "。";
  if (vars.singular)
    return target + "两端重合且两杆等长，有无穷多解。" + joint + " 可在圆周上任取一点，图中只示一种。";
  if (!vars.bipose)
    return target + (vars.reach === vars.inner ? "折叠" : "拉直") + "后两杆共线，" +
      joint + " 只有一个位置 " + xy(points.J) + "。";
  const mirror = input.chain.names ? joint + "′" : "另一支";
  return "沿轨拖动 " + target + "实线 " + joint + " " + xy(points.J) + "，点虚线 " + mirror + " " + xy(points.K) + " 可切换。";
}
function railRegion(input, overview) {
  const { bounds, chain: { origin: [x, y], lengths: [a, b] } } = input;
  if (!overview) return bounds;
  const r = a + b;
  return {
    left: Math.min(bounds.left, x - r), right: Math.max(bounds.right, x + r),
    bottom: Math.min(bounds.bottom, y - r), top: Math.max(bounds.top, y + r),
  };
}
function armRegion(input, shot, tight) {
  const {
    lengths: [a, b],
    origin: [x, y],
    targets,
  } = input.chain;
  // Frame the mechanism and its requested goals, rather than every corner
  // of the square swept by the two independent target sliders.
  const span = a + b;
  const near = targets.filter(([u, v]) => Math.hypot(u - x, v - y) <= span * 1.5);
  const r = Math.max(a * 0.75, span * 0.29);
  // Keep the inner reach limit in view without reserving a full link's
  // width behind an arm whose targets all lie on one side.
  const pad = tight ? Math.min(r, Math.max(span * .15, Math.abs(a - b) * 1.1)) : r;
  const pts = [
    shot.points.T,
    shot.points.J,
    shot.points.P,
    ...shot.objects.filter((o) => o.type === "guide").flatMap((o) => o.nodes),
  ];
  const xs = [...near.map((p) => p[0]), ...pts.map((p) => p.x)],
    ys = [...near.map((p) => p[1]), ...pts.map((p) => p.y)];
  return {
    left: Math.min(x - pad, ...xs),
    right: Math.max(x + pad, ...xs),
    bottom: Math.min(y - r * 0.5, ...ys),
    top: Math.max(y + r, ...ys),
  };
}
function make(tag, cls, owner) {
  const el = document.createElement(tag);
  el.className = cls;
  owner.append(el);
  return el;
}
function pathsFor(model, input, state) {
  const ids = [...new Set(input.objects.filter((o) => o.type === "trail").map((o) => o.at))];
  const paths = Object.fromEntries(ids.map((id) => [id, []]));
  if (!ids.length) return paths;
  const c = model.driver,
    n = c.discrete ? Math.min(192, Math.round((c.max - c.min) / c.step)) : 160;
  const previous = new Map();
  for (let i = 0; i <= n; i++) {
    const value = c.min + ((c.max - c.min) * i) / n;
    let points;
    try {
      points = model.probe({ ...state, [c.key]: c.discrete ? onGrid(c, value) : i === n ? c.max : value });
    } catch {
      previous.clear();
      continue;
    }
    for (const id of ids) {
      const a = previous.get(id),
        b = points[id];
      const jump =
        a &&
        Math.hypot(a.x - b.x, a.y - b.y) >
          Math.hypot(input.bounds.right - input.bounds.left, input.bounds.top - input.bounds.bottom) * 0.16;
      if (!a || jump) paths[id].push([]);
      paths[id].at(-1).push(b);
      previous.set(id, b);
    }
  }
  return paths;
}

export function dynamicScene(lab) {
  if (lab.scene.input.helix)return helixScene(lab);
  if (lab.scene.input.accumulation)return accumulationScene(lab);
  if (lab.scene.input.layers)return layersScene(lab);
  if (lab.scene.input.imaging)return imagingScene(lab);
  if (lab.scene.input.quotient)return quotientScene(lab);
  if (lab.scene.input.trends) return trendsScene(lab);
  if (lab.scene.input.projections) return projectionsScene(lab);
  return mechanicalScene(lab);
}

export function mechanicalScene(lab) {
  const { stage, state, set, button, scene, control } = lab;
  const { input } = scene,
    model = stageCompiler(input),
    driver = model.driver;
  const axes = stageAxes(input);
  let coordinates = true;
  const rendered = axes ? { ...input, points: chartPoints(input) } : input;
  const movable = rendered.points.filter((p) => p.drag);
  const cache = new Map(),
    handles = [];
  let view,
    shot,
    drag = null,
    zoom = 1,
    focus,
    selected,
    measure = [],
    ruler = false,
    pathKey,
    paths;
  const span = driver.max - driver.min;
  const rail = input.chain?.rail && railMotion(input.chain);
  const locus = rail && railLocus(input.chain, rail);
  const travel = input.rolling ?? input.transmission ?? rail,
    directed =
      Number.isFinite(travel?.target) && Number.isFinite(travel.start) && travel.target !== travel.start;
  const clip = directed ? { from: travel.start, until: travel.target } : {};
  const { from = driver.min, until = driver.max } = clip;
  const sign = Math.sign(until - from);
  const transfer = input.transmission;
  // Slow the illustration for step-up drives and for a large number of
  // thread starts. Keep repeated detail from appearing to run backwards.
  const detail = transfer?.source.kind === "belt"
    ? transfer.source.radii[0] / transfer.source.radii[1] : (transfer?.source.starts ?? 1) / 4;
  const seconds = transfer ? Math.max(5, Math.abs(transfer.target) / transfer.period * Math.max(1, detail) * .8) : rail ? 8 : 5;
  const speed =
    directed && !driver.discrete
      ? Math.abs(travel.target - travel.start) / seconds
      : driver.discrete
        ? span / (Math.max(3, Math.min(12, span / driver.step)) * driver.step)
        : span / 9;
  // The shared player advances a discrete control in whole units. For a
  // non-unit lattice advance a separate tick index below.
  const playback =
    driver.discrete && driver.step !== 1
      ? discreteClock(lab, driver, from, until)
      : lab.animate("播放", driver.key, driver.max, speed, {
          min: driver.min,
          once: true,
          discrete: driver.discrete,
          ...clip,
        });
  const stop = () => playback();
  const plot = input.profile ? profileChart(lab, stop) : null;
  function stepBy(dir) {
    stop();
    set({ [driver.key]: stepValue(driver, state[driver.key], dir, from, until) });
  }
  const back = button("上一步", () => stepBy(-1));
  const next = button("单步", () => stepBy(1));
  let mirror;
  for (const c of input.controls) {
    if (input.transmission?.source.compare && c.key === "weave") {
      const group = make("div","stage-branches",stage);
      lab.choice(c.key,[["开口带",0],["交叉带",1]],group);
    } else if (input.span && c.key === "side") {
      mirror = make("div", "stage-branches", stage);
      lab.choice(c.key, [["上侧", 1], ["下侧", -1]], mirror);
    } else if (input.chain && c.key === "branch") {
      const group = make("div", "stage-branches", stage);
      if (rail) mirror = group;
      lab.choice(c.key, rail ? [["分支 1", 1], ["分支 2", 0]] : [["装配 A", 1], ["装配 B", 0]], group);
    } else control(c.key, c.label, c.min, c.max, rail ? "any" : c.step ?? (c.max - c.min) / 240, c.unit);
  }
  const tools = make("div", "stage-tools", stage);
  const measureButton = button(
    input.unit ? "测距" : "图上测距",
    () => {
      stop();
      measure = [];
      ruler = !ruler;
      set({});
    },
    false,
    tools,
  );
  measureButton.hidden = !!(input.balance || input.levels || input.transition || axes);
  let midpoint = false;
  const s = input.slider;
  const compareMid = s && s.offset !== null && Math.abs(2*s.offset-s.source.length)>1e-8*s.source.length &&
    button("对照中点",()=>{midpoint=!midpoint;cache.clear();set({})},false,tools);
  const host = stage.ownerDocument?.defaultView;
  const mist = () => stage.ownerDocument?.documentElement.dataset.look === "mist";
  let transition, animation;
  function stopTransition() {
    if (animation != null) host.cancelAnimationFrame(animation);
    transition = animation = undefined;
  }
  function changeView() {
    stopTransition();
    if (view && host?.requestAnimationFrame && mist() && !host.matchMedia("(prefers-reduced-motion: reduce)").matches)
      transition = { start: view, time: host.performance.now() };
    set({});
  }
  function frameView(target) {
    if (!transition) return target;
    const {start, time} = transition;
    const elapsed = host.performance.now() - time;
    if (elapsed >= 220 || drag || target.width !== start.width || target.height !== start.height) {
      stopTransition();
      return target;
    }
    animation ??= host.requestAnimationFrame(() => {
      animation = undefined;
      if (stage.isConnected && shot) draw(state);
      else stopTransition();
    });
    return cameraBlend(start, target, elapsed/220);
  }
  host?.addEventListener("huiyu:repaint", () => {
    stopTransition();
    cache.clear();
    if (shot) draw(state);
  });
  let overview = false;
  const regionButton =
    input.chain || input.assembly
      ? button(
          input.chain ? "可达区域" : "两圆全景",
          () => {
            stop();
            overview = !overview;
            zoom = 1;
            focus = undefined;
            cache.clear();
            changeView();
          },
          false,
          tools,
        )
      : null;
  const zoomButton = button(
    "局部放大",
    () => {
      stop();
      zoom = zoom === 1 ? 1.8 : 1;
      focus = shot?.points[selected ?? movable[0]?.id];
      changeView();
    },
    false,
    tools,
  );
  let coordinateButton, aspectButton;
  if (axes?.magnified) {
    aspectButton = button("等比例查看", () => {
      axes.magnified = !axes.magnified;
      aspectButton.textContent = axes.magnified ? "等比例查看" : "放大纵轴";
      cache.clear();
      set({});
    }, false, tools);
  }
  if (axes) {
    zoomButton.hidden = true;
    coordinateButton = button("显示坐标", () => {
      coordinates = !coordinates;
      coordinateButton.setAttribute("aria-pressed", String(coordinates));
      set({});
    }, false, tools);
    coordinateButton.setAttribute("aria-pressed", "true");
  }
  let linked, flowFocus;
  if (input.transition) {
    zoomButton.hidden = true;
    // Keyboard alternative to pointing at a destination in the canvas.
    const cycle = button("逐项看来源", () => {
      stop();
      const index = flowFocus?.startsWith("R") ? Number(flowFocus.slice(1)) + 1 : 0;
      flowFocus = index < input.transition.labels.length ? "R" + index : undefined;
      set({ turn: state.turn || 1 });
    }, false, tools);
    cycle.title = "依次查看各状态的来源，再按一次恢复全部流带";
  }
  const draw = lab.canvasView(stage, (ctx, width, height) => {
    if (!(width > 1 && height > 1) || !shot) return;
    const { start, target } = travel ?? {};
    const normal =
      input.primary &&
      (target == null ||
        start == null ||
        start === target ||
        (state[driver.key] - start) * (state[driver.key] - target) <= 0) &&
      model.controls.every((c) => c === driver || state[c.key] === c.value);
    // Do not move the scale under a finger. The initial envelope covers
    // the entire driving stroke at the original settings.
    const region = input.field || input.levels || input.intersections ? input.bounds : rail ? railRegion(input, overview) : overview
      ? input.bounds
      : input.chain
        ? armRegion(input, shot, mist())
        : normal || input.assembly
          ? input.primary
          : input.bounds;
    const frame = drag?.frame ?? region;
    if (drag) drag.frame = frame;
    // A slider, unlike a point marker, extends up to 20 px beyond either
    // end of a vertical or oblique rail. Keep it clear of the controls.
    view = axes ? chartView(input.bounds, width, height, axes, coordinates)
      : frameView(camera(frame, width, height, focus, zoom, rail ? Math.min(height * .23, 66) : undefined));
    const labels = paintStage(ctx, view, shot, {
      input: rendered,
      cache,
      paths,
      selected,
      highlighted:input.transition ? flowFocus : linked?.index,
      midpoint,
      locus: overview && locus,
      dragging: drag?.id,
      measure: measure.map((p) => shot.points[p.id] ?? p),
    });
    linked?.update(labels);
    // Preserve uncommon crowded labels in the key below, never stack them.
    const visible = new Set(labels.map((t) => t.id));
    const hidden = shot.objects.filter((o) => o.label && !visible.has(o.index));
    const key = hidden.map((o) => o.label).join(" · ");
    if (legend.textContent !== key) {
      legend.textContent = key;
      legend.hidden = !key;
    }
    for (const { el, p } of handles) {
      const pos = view.screen(shot.points[p.id]);
      el.style.left = pos.x + "px";
      el.style.top = pos.y + "px";
      el.hidden = pos.x < 0 || pos.x > width || pos.y < 0 || pos.y > height;
      el.setAttribute("aria-valuenow", transfer && p.id === "N" ? shot.measurements.shift : state[p.drag]);
      if (transfer) el.setAttribute("aria-valuetext", transmissionStatus(input, shot));
      if (rail) el.setAttribute("aria-valuetext", railStatus(input, shot));
      if (input.levels) el.setAttribute("aria-valuetext", levelStatus(input.levels,shot));
      if (input.intersections) el.setAttribute("aria-valuetext", intersectionsStatus(input.intersections,shot));
      if (input.field) el.setAttribute("aria-valuetext", fieldStatus(input.field, shot));
    }
  });
  const canvas = stage.querySelector("canvas");
  canvas.dataset.minHeight = "288";
  if (lab.metricBlocks && mist() && !input.transition && !input.field && !input.levels && !input.intersections) {
    linked = linkReadings(input, canvas, lab.metricBlocks, stageTone, () => {
      if (shot && stage.isConnected) draw(state);
    });
  }
  const legend = document.createElement("div");
  legend.className = "stage-key";
  legend.hidden = true;
  stage.after(legend);
  const snap = make("div", "stage-stops", stage.parentElement);
  stage.parentElement.insertBefore(snap, lab.status);
  const cues = {},
    buttons = [];
  const stops = displayStops(input);
  for (const [i, item] of stops.entries()) {
    const key = "stop" + i;
    cues[key] = () => ({ ...item.set });
    const b = button(
      item.title,
      () => {
        stop();
        set(cues[key]());
      },
      false,
      snap,
    );
    b.title = item.note;
    buttons.push(b);
  }
  function match() {
    return input.stops.findIndex((stop) =>
      Object.entries(stop.set).every(([k, v]) => Math.abs(v - state[k]) <=
        (rail ? rail.tolerance : (input.levels || input.intersections) ? 0 : input.span ? 32 * Number.EPSILON * Math.abs(v) : 1e-6 * Math.max(1, Math.abs(v)))),
    );
  }
  for (const p of movable) {
    const el = make("div", "drag-marker", stage);
    const c = model.controls.find((c) => c.key === p.drag);
    const dy = model.controls.find((c) => c.key === p.dragY);
    const name = input.levels?(p.id==="ReadX"?"蓝色探针":"橙色横线"):
      transfer && p.id === "I"
        ? "输入转角标记"
        : p.id === input.rolling?.index?.tip
          ? "主动轮标记"
          : p.id === input.rolling?.index2?.tip
            ? "从动轮标记"
            : p.id === input.rolling?.material
              ? "齿条标记"
              : (input.objects.find((o) => o.at === p.id && o.label)?.label ?? p.id);
    el.tabIndex = 0;
    el.setAttribute("role", "slider");
    if (rail?.axis === 1 || (input.levels && p.id==="Slice") || (input.intersections && p.id==="H")) el.setAttribute("aria-orientation", "vertical");
    const nut = !!transfer && p.id === "N";
    const end = nut ? model.frame({ angle: transfer.target }).measurements.shift : 0;
    const reversed = (nut && end / transfer.target < 0) || (p.id==="H" && input.intersections?.level?.slope<0);
    el.setAttribute("aria-valuemin", nut ? Math.min(0, end) : c.min);
    el.setAttribute("aria-valuemax", nut ? Math.max(0, end) : c.max);
    el.setAttribute("aria-label", rail ? "沿导轨拖动" + name : "拖动" + name + "调节" + c.label);
    el.title = rail ? "拖动滑块或点选导轨" : "拖动" + name + " · " + c.label;
    el.onkeydown = (e) => {
      const axis = dy && ["ArrowUp", "ArrowDown"].includes(e.key) ? dy : c;
      if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      stop();
      // For a sloping guide, arrow keys follow the motion on screen.
      const backward = rail?.axis === null && e.key.startsWith("Arrow") &&
        (["ArrowUp", "ArrowDown"].includes(e.key) ? rail.v < 0 : rail.u < 0);
      const increasing = ["ArrowRight", "ArrowUp", "End"].includes(e.key) !== (reversed || backward);
      if (e.key === "Home" || e.key === "End") set({ [axis.key]: increasing ? axis.max : axis.min });
      else {
        const step = axis.step ?? (axis.max - axis.min) / 100;
        set({ [axis.key]: onGrid(axis, state[axis.key] + (increasing ? step : -step)) });
      }
    };
    handles.push({ el, p });
  }
  const pos = (e) => {
    const b = canvas.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const pointAt = (e, items) => {
    const t = pos(e);
    let closest,
      dist = 24;
    for (const p of items) {
      const a = view.screen(shot.points[p.id]),
        d = Math.hypot(a.x - t.x, a.y - t.y);
      if (d < dist) {
        closest = p;
        dist = d;
      }
    }
    return closest;
  };
  const move = (e) => {
    if (!drag || !view || drag.pointer !== e.pointerId) return;
    const at = view.world(pos(e));
    if (rail) {
      if (e.clientX === drag.down.x && e.clientY === drag.down.y && !drag.moved) return;
      drag.moved = true;
      at.x += drag.offset.x;
      at.y += drag.offset.y;
    }
    if (drag.dragY) {
      if (axes && drag.x === drag.drag && drag.y === drag.dragY) {
        const [cx,cy] = [drag.drag, drag.dragY].map(key => model.controls.find(c => c.key === key));
        set({ [cx.key]: onGrid(cx, at.x), [cy.key]: onGrid(cy, at.y) });
        return;
      }
      if (input.field) {
        set(snapFieldProbe(input.field, at, view.scale));
        return;
      }
      set({ [drag.drag]: at.x, [drag.dragY]: at.y });
      return;
    }
    if (axes && (drag.x === drag.drag || drag.y === drag.drag)) {
      const axis = model.controls.find(c => c.key === drag.drag);
      set({ [axis.key]: onGrid(axis, drag.x === axis.key ? at.x : at.y) });
      return;
    }
    const v = invertPath(model, state, drag, at, view.scale, view.scaleY);
    const c = model.controls.find((c) => c.key === drag.drag);
    set({ [c.key]: c.discrete ? onGrid(c, v) : v });
  };
  stage.onpointerdown = (e) => {
    if (e.button !== 0 || !view || !shot || e.target.closest("button") || drag) return;
    const livePoints = ruler && input.intersections ?
      input.points.filter(p=>["A","B","L","R","H"].includes(p.id) && shot.objects.some(o=>o.refs.includes(p.id))) :
      ruler && input.slider ? input.points.filter(p=>["O","A","B","C","D","P"].includes(p.id)&&
        (!shot.measurements.gap||p.id!=="P")) :
      ruler && (input.span || input.field || rail) ?
      input.points.filter(p => shot.objects.some(o => o.refs.includes(p.id))) : input.points;
    let P = pointAt(e, ruler ? livePoints : movable);
    if (!P && input.transition) {
      const { key, turn } = transferPick(view, shot, input.transition, pos(e));
      stop();
      if (turn != null) set({ turn });
      else {
        flowFocus = flowFocus === key ? undefined : key;
        set({});
      }
      return;
    }
    if (ruler) {
      stop();
      if (measure.length >= 2) measure = [];
      measure.push(P ? { id: P.id } : view.world(pos(e)));
      set({});
      return;
    }
    if(!P && input.intersections?.level && Math.abs(view.screen(shot.points.H).y-pos(e).y)<9)
      P=movable.find(p=>p.id==="H");
    if(!P && input.levels){
      const at=view.world(pos(e));
      const inX=at.x>=0 && at.x<=8;
      const inY=at.y>=0 && at.y<=4.6;
      if(inX && inY){
        const dx=Math.abs(shot.points.ReadX.x-at.x);
        const dy=Math.abs(shot.points.Slice.y-at.y);
        if(Math.min(dx,dy)*view.scale<10)P=movable.find(p=>p.id===(dx<dy?"ReadX":"Slice"));
      }else if(inY && at.x>8 && (at.x-8)*view.scale<58 && Math.abs(shot.points.Slice.y-at.y)*view.scale<14){
        P=movable.find(p=>p.id==="Slice");
      }else if(at.y<0 && at.y*view.scale>-38 && Math.abs(shot.points.ReadX.x-at.x)*view.scale<33){
        P=movable.find(p=>p.id==="ReadX");
      }
    }
    if (!P && rail) {
      const at = view.world(pos(e));
      const { K } = shot.points;
      if (shot.vars.bipose && Math.hypot(K.x - at.x, K.y - at.y) * view.scale < 14) {
        stop();
        e.preventDefault();
        set({ branch: 1 - state.branch });
        return;
      }
      const [x, y] = rail.at(rail.project([at.x, at.y]));
      if (Math.hypot(at.x - x, at.y - y) * view.scale < 11) {
        stop();
        P = movable[0];
        set({ [driver.key]: invertPath(model, state, P, at, view.scale) });
      }
    }
    if (!P) {
      if (zoom > 1) {
        focus = view.world(pos(e));
        changeView();
      }
      return;
    }
    stop();
    e.preventDefault();
    drag = { ...P, pointer: e.pointerId };
    if (rail) {
      const at = view.world(pos(e));
      drag.down = { x: e.clientX, y: e.clientY };
      drag.offset = { x: shot.points.T.x - at.x, y: shot.points.T.y - at.y };
    }
    selected = P.id;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add("dragging");
    draw(state);
  };
  stage.onpointermove = move;
  function release(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    drag = null;
    stage.classList.remove("dragging");
    set({});
  }
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = release;
  return {
    stop,
    cues,
    reset() {
      stopTransition();
      measure = [];
      ruler = false;
      midpoint = false;
      overview = false;
      zoom = 1;
      selected = focus = flowFocus = undefined;
      if (aspectButton) {
        axes.magnified = true;
        aspectButton.textContent = "等比例查看";
      }
      coordinates = true;
      coordinateButton?.setAttribute("aria-pressed", "true");
      linked?.reset();
      cache.clear();
      set(scene.defaults);
    },
    chapter() {
      const i = match();
      return i < 0 ? undefined : i;
    },
    render() {
      try {
        shot = model.frame(state);
      } catch {
        stop();
        shot = null;
        view = null;
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        for (const { el } of handles) el.hidden = true;
        legend.hidden = true;
        for (const b of buttons) b.setAttribute("aria-pressed", "false");
        lab.status.textContent = "当前组合不满足约束，已暂停读数。请调回上一状态或重置实验。";
        return {};
      }
      const key = model.controls
        .filter((c) => c !== driver)
        .map((c) => state[c.key])
        .join(",");
      if (key !== pathKey) {
        pathKey = key;
        paths = pathsFor(model, input, state);
      }
      draw(state);
      plot?.(shot);
      const index = match();
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
      if (mirror) for (const b of mirror.querySelectorAll("button"))
        b.disabled = rail ? !shot.vars.bipose : !shot.vars.open && !shot.vars.ring;
      back.disabled = (state[driver.key] - from) * sign <= 0;
      next.disabled = (state[driver.key] - until) * sign >= 0;
      measureButton.setAttribute("aria-pressed", String(ruler));
      canvas.classList.toggle("ruler", ruler);
      if(compareMid)compareMid.setAttribute("aria-pressed",String(midpoint));
      if (regionButton) {
        regionButton.textContent = overview ? "聚焦机构" : input.chain ? "可达区域" : "两圆全景";
        regionButton.setAttribute("aria-pressed", String(overview));
      }
      zoomButton.textContent = zoom > 1 ? "全景" : "局部放大";
      const P = measure.map((p) => shot.points[p.id] ?? p);
      const status = ruler
        ? P.length < 2
          ? P.length
            ? "再点一个位置，近处的点会自动吸附。"
            : "在画面中点选测量起点和终点。"
          : (input.unit ? "距离 " : "图上距离 ") +
            format(Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y)) +
            (input.unit ? " " + input.unit : "") +
            "。再点一次可重新测量。"
        : (axes && chartStatus(axes, shot, movable, selected, stops[index]?.note)) ||
          (input.transition && transferStatus(input.transition, shot, flowFocus)) || (input.rigging?.law && riggingStatus(input.rigging.law,shot)) || (input.levels && levelStatus(input.levels,shot)) || (input.intersections && intersectionsStatus(input.intersections,shot)) || (input.field && fieldStatus(input.field, shot)) || (rail && railStatus(input, shot)) || (input.slider && sliderStatus(input,shot)+(midpoint?" 对照中点 M 到原点的距离恒为 "+format(input.slider.source.length/2)+input.unit+"。":"")) || (input.span && spanStatus(input, shot)) || stops[index]?.note || (transfer && transmissionStatus(input, shot)) ||
          (input.flight && shot.vars.h === 0
            ? "出口贴地，没有空中飞行段。"
            : input.flight && shot.measurements.head === 0
              ? "没有供能落差，当前未飞出。飞行时长和射程按零显示。"
              : input.motion
                ? shot.vars.direction
                  ? "切向加速度 " +
                    format(shot.vars.aT) +
                    "，法向加速度大小 " +
                    format(shot.vars.aN) +
                    " " +
                    input.motion.accelUnit +
                    "。速度与加速度箭头分别按固定倍率绘制。"
                  : "此刻速度接近零，切向与法向的方向不确定。"
                : input.chain
                  ? shot.measurements.residual > 1e-8
                    ? "红色箭头表示目标超出可达范围的距离。"
                    : "拖动目标改变两段的方向。虚线表示同一目标的另一种装配。"
                  : movable.length
                    ? "拖动圆环可改变" +
                      model.controls.find((c) => c.key === movable[0].drag).label +
                      "，对照下方读数。"
                    : "播放或单步改变" + driver.label + "，对照下方读数。");
      if (lab.status.textContent !== status) lab.status.textContent = status;
      return stageReadings(input, shot.measurements);
    },
  };
}

function discreteClock({ button, state, set }, c, from, until) {
  let timer;
  const sign = Math.sign(until - from);
  const reset = () => {
    clearInterval(timer);
    timer = null;
    play.textContent = "播放";
  };
  const play = button(
    "播放",
    () => {
      if (timer) {
        reset();
        return;
      }
      if ((state[c.key] - until) * sign >= 0 || (state[c.key] - from) * sign < 0) set({ [c.key]: from });
      play.textContent = "暂停";
      timer = setInterval(() => {
        const next = stepValue(c, state[c.key], 1, from, until);
        set({ [c.key]: next });
        if ((next - until) * sign >= 0) reset();
      }, 480);
    },
    true,
  );
  return reset;
}
