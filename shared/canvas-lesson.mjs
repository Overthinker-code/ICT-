export function eventCueTime(events, action) {
  if (action?.kind !== "event" || typeof action.label !== "string" || !Number.isInteger(action.occurrence) || action.occurrence < 0) return null;
  const match = events?.filter(event => event.label === action.label)[action.occurrence];
  return Number.isFinite(match?.t) ? match.t : null;
}

export function lessonTargets(scene, events) {
  const targets = [];
  function add(label, action, detail) {
    targets.push({ id: "v" + (targets.length + 1), label, action, ...(detail && { detail }) });
  }
  if(scene?.type==="solid_section") {
    add("定位截平面",{kind:"plot",key:"section"},{guidance:"转动几何体，先找截平面穿过的棱。橙色区域表示截面。"});
    add("交点与顺序",{kind:"plot",key:"vertices"},{guidance:"沿截面边界核对编号。右侧正视图沿法线方向看，便于核对形状。"});
    add("测量截面",{kind:"plot",key:"area"},{guidance:"调节平面常数，观察截面形状、顶点数和面积。恢复题设后重新核对。"});
    return targets;
  }
  if(scene?.type==="constructed_plot" && scene.inputs?.translation) {
    add("比较两个顶点",{kind:"plot",key:"compare"},{guidance:"先看橙色原曲线与绿色移动曲线。虚线连接两个顶点，拖动 P 可以改变位移。"});
    add("横向平移",{kind:"plot",key:"horizontal"},{guidance:"先让两个顶点等高，比较括号内符号与移动方向。"});
    add("竖向平移",{kind:"plot",key:"vertical"},{guidance:"横坐标保持不变，再观察纵坐标与括号外常数的关系。"});
    return targets;
  }
  if (scene?.type === "calculus") {
    const mode = scene.inputs?.mode ?? "relationship";
    if (mode === "derivative" || mode === "relationship") {
      add("从割线观察平均变化率", {kind:"plot",key:"secant"}, {guidance:"拖动 Q，观察割线斜率怎样随区间变化。"});
      add("从割线过渡到切线", {kind:"plot",key:"tangent"}, {guidance:"观察 Q 接近 P 时，割线斜率是否趋近于同一个值。"});
    }
    if (mode === "integral" || mode === "relationship") {
      add("用矩形逼近定积分", {kind:"plot",key:"rectangles"}, {guidance:"观察矩形逐层变细。再改变取样位置，比较黎曼和与参考积分。"});
      add("区分正面积和负面积", {kind:"plot",key:"signed"}, {guidance:"蓝色区域在轴上方，红色在轴下方。拖动端点，观察有向积分如何变化。"});
    }
    if (mode === "accumulation") {
      add("沿上限观察累积面积", {kind:"plot",key:"accumulation"}, {guidance:"拖动上限 x，观察上图面积和下图 A(x) 如何一起变化。"});
    }
    if (mode === "relationship" || mode === "accumulation") {
      add("观察新增面积与累积曲线", {kind:"plot",key:"strip"}, {guidance:"把窄条带的新增面积除以宽度，再对照下方累积曲线的局部斜率。"});
    }
    return targets;
  }
  if (scene?.type === "spatial_construction") {
    const { edges = [], faces = [], measures = [] } = scene.inputs ?? {};
    for (const [index, names] of edges.entries()) add("线段 " + names.join("–"), { kind: "edge", index });
    for (const [index, names] of faces.entries()) add("平面 " + names.join("–"), { kind: "face", index });
    for (const { key, label, kind, points } of measures) {
      add(label, { kind: "measure", key }, { kind, points, ...(kind === "pointPlaneDistance" && { shows: "垂线及垂足" }) });
    }
  }
  if (["mechanics_track", "banded_friction_track", "spring_capture_track", "spring_ramp_return", "magnetic_gap", "field_stages", "induction_same_landing", "coupled_spring_collision", "spring_vertical_track", "water_jet", "water_jet_scaled",
    "collision_1d", "magnetic", "magnetic_cylinder", "magnetic_channel", "projectile",
    "spring_friction_track", "faraday_half_loop"].includes(scene?.type)) {
    const occurrences = new Map();
    let source = Array.isArray(events) ? events : [];
    if (scene.type === "collision_1d" && source.length === 1 && source[0]?.t > 0 && scene.parameters?.duration > source[0].t) {
      source = [{label:"碰前", t:0}, ...source, {label:"碰后", t:scene.parameters.duration}];
    }
    if(scene.type==="projectile" && scene.parameters && !source.some(item=>item.label==="最高点")){
      const {vy,g}=scene.parameters;
      if(Number.isFinite(vy) && g>0 && source.some(item=>item.label==="落地"))
        source=[{label:"起点",t:0},{label:"最高点",t:Math.max(0,vy/g)},...source];
    }
    const milestones = scene.type === "banded_friction_track"
      ? source.filter(event => /正碰|^P (?:离开第|停止)/.test(event?.label))
      : source;
    const visible = milestones.length>20 && scene.type==="banded_friction_track"
      ? [...milestones.slice(0,18),...milestones.slice(-2)] : milestones.slice(0,20);
    for (const { label, t } of visible) {
      if (typeof label !== "string" || !label.trim() || !Number.isFinite(t)) continue;
      const occurrence = occurrences.get(label) ?? 0;
      occurrences.set(label, occurrence + 1);
      add(label, { kind: "event", label, occurrence }, { time: t, occurrence: occurrence + 1 });
    }
  }
  return targets;
}

export function plainLessonTitle(value) {
  const marks = { parallel: "∥", perp: "⊥", angle: "∠", theta: "θ", alpha: "α", beta: "β", pi: "π", sqrt: "√", times: "×" };
  const subscripts = "₀₁₂₃₄₅₆₇₈₉";
  return String(value ?? "")
    .replace(/\\(?:dfrac|tfrac|frac)\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\([A-Za-z]+)/g, (_, name) => marks[name] ?? name)
    .replace(/_\{?(\d)\}?/g, (_, n) => subscripts[Number(n)])
    .replace(/[$\x60{}\\]|[*/]{2,}/g, "")
    .trim();
}

export function canvasCue(id) {
  return "[看图](#canvas-" + id + ") ";
}

export function stripCanvasCues(text) {
  return String(text ?? "").replace(/(?:\[看图\]\(#canvas-[a-z0-9-]{1,75}\))[ \t]?/g, "");
}

// Explicit target IDs survive wording changes. Older answers use the
// beginning of a paragraph so a summary mentioning a step can't own its cue.
export function narrationAnchors(steps, blocks, keys = []) {
  const normalize = value => plainLessonTitle(value).normalize("NFKC")
    .toLowerCase().replace(/[\s\p{P}]/gu, "");
  const prose = blocks.map(normalize);
  const used = new Set();
  const hasExplicit = keys.some(Boolean);
  return steps.flatMap((step, index) => {
    const ids = step.bindings ?? [];
    let block = ids.length ? keys.findIndex((value, i) =>
      !used.has(i) && value?.split(" ").some(key => ids.includes(key))) : -1;
    if (block < 0 && (!hasExplicit || !ids.length)) {
      const phrases = [...(step.anchors ?? []), step.title, ...(step.labels ?? [])];
      block = phrases.map(normalize).filter(key => key.length >= 3)
        .map(key => prose.findIndex((value, i) => !keys[i] && !used.has(i) && value.startsWith(key)))
        .find(i => i >= 0) ?? -1;
    }
    if (block < 0) return [];
    used.add(block);
    return [{ index, block }];
  }).sort((a, b) => a.block - b.block);
}
