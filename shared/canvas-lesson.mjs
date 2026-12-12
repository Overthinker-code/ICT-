import { instrumentSteps } from "./instrument-scenes.mjs";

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
  const dihedral=[
    ["solid","定位两个面","转动几何体，找出构成二面角的两个面。"],
    ["edge","找到公共棱","确定交线，在两面内分别作公共棱的垂线。"],
    ["dihedral","观察平面角","从公共棱方向观察两条射线形成的角。"]
  ];
  const steps=instrumentSteps(scene)??{
    right_pyramid_sphere:[
      ["planes","辨认底面与侧面","找出底面和侧面内的垂直关系。"],
      ["sphere","定位球心","比较球心到各球面点的距离。"],
      ["angle","比较两条直线","将异面直线的方向放在同一平面上比较。"]
    ],
    pyramid_dihedral:dihedral,solid_dihedral:dihedral,
    pyramid_parallel:[
      ["projection","找到辅助线","转动几何体，看清直线与平面的相对位置。"],
      ["parallel","比较平行关系","找到平面内与目标直线平行的直线。"],
      ["plane","核对线面平行","确认目标直线不在该平面内。"]
    ],
    rectangular_pyramid:[
      ["edges","查看棱长","辨认已知棱和题中所求的量。"],
      ["foot","找到垂足","确定对应点在目标平面上的正投影。"],
      ["height","观察高度","比较垂距和斜线段的长度。"]
    ],
    solid_projection:[
      ["base","确定底面","确认用于计算的底面。"],
      ["foot","连接垂足","观察对应于底面的高度。"],
      ["volume","核对体积","将底面积和对应的高代入体积公式。"]
    ],
    apparent_depth:[
      ["actual","确定水下的位置","沿筷子找到真实端点，读出水深。"],
      ["rays","沿光线找到眼睛","比较水中与空气中光线相对法线的夹角。"],
      ["apparent","反向延长找虚像","把相邻出射光线反向延长，观察局部虚像。"],
      ["view","换个角度观察","移动眼睛，比较局部视深和近轴近似。"]
    ],
    prism:[
      ["incidence","第一界面的折射","拖动光源，比较入射光和进入棱镜后的光。"],
      ["dispersion","不同颜色的折射率","切换白光和单色光，观察各波长对应的偏折。"],
      ["exit","观察出射方向","比较经过两个界面后的光线和偏向角。"],
      ["critical","检查全反射","改变入射角，观察第二个界面是否还有出射光。"]
    ],
    spring_oscillator:[
      ["equilibrium","原长与平衡位置","比较弹簧的原长与物块受力平衡时的位置。"],
      ["motion","观察振动","沿振动方向拖动物块，看位移和速度如何变化。"],
      ["energy","核对能量","在端点和平衡位置比较动能、势能与总能量。"]
    ],
    cuboid_surface_path:[
      ["faces","确定经过的两个面","找到相邻两面以及它们的公共棱。"],
      ["unfold","沿公共棱展开","将两个面摊平，用线段连接起点和终点。"],
      ["compare","比较三种展开","比较不同展开图的对角线，判断最短距离。"]
    ],
    velocity_integral:[
      ["direction","找换向的时刻","拖动时刻，观察速度变号的位置。"],
      ["displacement","合并有向面积","横轴下方的面积按负值计入位移。"],
      ["distance","累计路程","各段面积取绝对值后相加，比较路程和位移。"]
    ],
    polynomial_monotonicity:[
      ["slope","移动切点","拖动曲线上的切点，观察切线倾斜方向和导数读数。"],
      ["signs","导数符号与单调性","看导函数落在横轴的哪一侧，再对照原函数的升降。"],
      ["extrema","判别极值","比较驻点两侧的导数符号。导数为零时仍需判断单调性是否改变。"]
    ],
    incline_forces:[
      ["resolve","分解受力","改变倾角，比较沿斜面和垂直斜面的分量。"],
      ["friction","判断摩擦","对照所需静摩擦力和最大静摩擦力，观察摩擦方向。"],
      ["motion","观察运动","保持其余条件不变，越过临界角，观察速度与受力变化。"]
    ],
    point_charges:[
      ["field","观察电场线","拖动点电荷，观察场线的方向与疏密。"],
      ["vectors","合成场强","拖动探针 P，比较各自的场强分量和合场强。"],
      ["potential","观察等势线","沿电场方向移动探针，核对电势的变化。"],
      ["midpoint","比较两电荷中点","比较等量同号与异号电荷，判断场强和电势谁为零。"]
    ],
    unit_circle:[["rotation","定位角度","沿圆周拖动点 P，比较终边。"],["projection","比较投影","横坐标是余弦，纵坐标是正弦。"],["wave","观察周期","对照下方曲线和当前角度。"]],
    reciprocal:[["pole","找出间断点","观察竖直渐近线与曲线的间隙。"],["limit","比较两侧","拖动探针，从两侧靠近间断点。"],["asymptote","远处趋势","逐渐移远探针，比较读数与水平渐近线。"]],
    ...(scene?.inputs?.reference && {sine_wave:[["period","比较周期","测量两条曲线的周期。"],["shift","找同相位点","对照初相和横移的正负。"],["probe","移动探针","在同一横坐标比较两条曲线的值。"]]}),
    circuit:[["voltage","并联电压","两条支路接在同一对节点上。"],["branch","支路电流","分别查看两个电阻及支路电流。"],["total","汇合处","闭合开关，核对支路电流与总电流。"]],
    ellipse_foci:[["foci","定位焦点","长轴方向决定焦点坐标。"],["radii","拖动焦半径","拖动点 P，观察蓝线和红线的长度。"],["sum","核对两段之和","对照两段之和与长轴长。"]],
    parabola_line:scene?.inputs?.variable==="m"?
      [["delta","联立求交","观察判别式的符号。"],["tangency","找到临界斜率","观察虚线，检查判别式等于零时的相切条件。"],["count","转动直线","拖动金点，固定纵截距比较交点数。"]]:[["delta","联立求交","观察判别式的符号。"],["tangency","找到临界位置","虚线是同斜率下的相切位置。"],["count","移动直线","拖动 b，比较交点数的变化。"]],
    stopping_distance:[["reaction","反应阶段","读出匀速时的矩形面积。"],["braking","制动阶段","速度降到零时，三角形面积表示制动距离。"],["distance","合计路程","改变初速度，比较反应距离与制动距离。"]]
  }[scene?.type];
  if(Array.isArray(steps)){
    for(const [key,title,guidance] of steps)add(title,{kind:"plot",key},{guidance});
    return targets;
  }
  if(scene?.type==="solid_section") {
    add("定位截平面",{kind:"plot",key:"section"},{guidance:"转动几何体，先找截平面穿过的棱。橙色区域表示截面。"});
    add("交点与顺序",{kind:"plot",key:"vertices"},{guidance:"沿截面边界核对编号。右侧正视图沿法线方向看，便于核对形状。"});
    add("测量截面",{kind:"plot",key:"area"},{guidance:"调节平面常数，观察截面形状、顶点数和面积。恢复题设后重新核对。"});
    return targets;
  }
  if(scene?.type==="constructed_plot" && scene.inputs?.translation) {
    add("比较两个顶点",{kind:"plot",key:"compare"},{guidance:"先看橙色原曲线与绿色移动曲线。虚线连接两个顶点，拖动 P 可以改变位移。"});
    const horizontal=()=>add("横向平移",{kind:"plot",key:"horizontal"},{guidance:"比较顶点的横坐标，观察括号内符号与移动方向。"});
    const vertical=()=>add("竖向平移",{kind:"plot",key:"vertical"},{guidance:"比较顶点的纵坐标，观察括号外常数与移动方向。"});
    if(scene.inputs.translation.first==="vertical"){vertical();horizontal();}
    else {horizontal();vertical();}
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
