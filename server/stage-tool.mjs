import { repairRotorMarkers } from "./stage-rotation-repair.mjs";
import { normalizeStage } from "./stage-recovery.mjs";
import { repairEnvelope, envelopeRestored } from "./stage-envelope.mjs";
import { evaluateTransitionQueries } from "./stage-query.mjs";
import { compileSystem, systemGuide } from "./stage-system.mjs";
import { recoverEquations } from "./stage-equation-repair.mjs";
import { bindStageSymbols, bindControlNames, unmeasuredOutput } from "./stage-symbols.mjs";
import { compileShapes, shapesGuide, regionGuide } from "./stage-shapes.mjs";
import { focusDraws } from "./draws-audit.mjs";
import { bindHandles } from "./stage-handles.mjs";
import { alignWindow, alignProjections } from "./stage-origin.mjs";
import { compileLayers, layersGuide } from "./stage-layers.mjs";
import { compileAccumulation, accumulationGuide } from "./stage-accumulation.mjs";
import { compileHelix, helixGuide } from "./stage-helix.mjs";
import { alignBeam, compileImaging, imagingGuide } from "./stage-imaging.mjs";
import { compileQuotient, quotientGuide } from "./stage-quotient.mjs";
import {compileRig,rigSchemas} from "./rigging-input.mjs";
import { prepareRigging } from "./stage-rigging.mjs";
import { compileLevels,levelsGuide } from "./stage-levels.mjs";
import { composeDiscrete, discreteGuide } from "./discrete-tool.mjs";
import { composeAffine, affineGuide } from "./affine-tool.mjs";
import { composeTrace, traceGuide } from "./trace-tool.mjs";
import { stageEvidence, stageOpening } from "./stage-evidence.mjs";
import { compileIntersections, intersectionsGuide } from "./stage-intersections.mjs";
import { compileProjections, projectionsGuide } from "./stage-projections.mjs";
import { compileField, fieldGuide } from "./stage-field.mjs";
import { compileTrends,trendsGuide } from "./stage-trends.mjs";
import {compileSlider,sliderGuide,checkAnchor} from "./stage-slider.mjs";
import { compileSpan, spanGuide } from "./stage-span.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { compileRolling, rollingGuide } from "./stage-rolling.mjs";
import { compileTransmission, transmissionGuide } from "./stage-transmission.mjs";
import { compileFlight, flightGuide } from "./stage-flight.mjs";
import { compileProfile, profileGuide } from "./stage-profile.mjs";
import { compileMotion, motionGuide } from "./stage-motion.mjs";
import { compileChain } from "./stage-chain.mjs";
import { compileRayPath, hingedMirrors } from "./stage-optics.mjs";
import { compileLinkage, linkageGuide, prepareLinkage } from "./stage-linkage.mjs";
import { balanceGuide, compileBalance } from "./stage-balance.mjs";
import { clockModel } from "./stage-clock.mjs";
import { spanAlternative } from "./stage-spans.mjs";
import { mirrorAlternative } from "./stage-vectors.mjs";
import { locateEvents, includeEvents, eventsGuide } from "./stage-events.mjs";
import { assumesRolling, completeMotionGeometry, rigidMember } from "./scene-invariants.mjs";
import { scanStage } from "./stage-audit.mjs";
import { buildConceptArtifact } from "./concept-artifact.mjs";

const rows = (description) => ({ type: "array", items: { type: "object" }, description });
export const stageTool = {
  server: "visual",
  name: "compose_scene",
  title: "搭建并核验动态场景",
  description:
    "用有尺寸的实物、连接和约束组合交互实验。适合专用求解器未覆盖的机械、光路、几何构造、流量和多阶段运动。按同一比例建模，x向右 y向上，角为弧度，所有长度用同一单位。按 controls → values → points → readings 的顺序定义，禁用代码，自定义名由字母数字和下划线组成，以字母开头，最多 31 位，不能用常量 e、pi。同名读数直接引用原量，换算或新公式须另取读数名。表达式可用 + - * / ^、pi、sin cos tan asin acos atan abs sqrt exp ln floor、min(a,b) max(a,b) clamp(x,lo,hi) hypot(x,y) atan2(y,x) mod(a,b) select(x,非负分支,负分支) 或 select(x<y,真分支,假分支)，条件可用 and、or 连接完整比较，如 x>0 and x<1，禁止连写不等式，各分支须有定义。后续表达式可引用先定义点的 A_x A_y。只绘制 objects 中的对象，标题、标注简短中文。",
  inputSchema: {
    type: "object",
    required: ["title"],
    properties: {
      title: { type: "string" },
      unit: { type: "string", description: "图中长度单位" },
      axes: {
        type: "object",
        description: '仅用于两个不同量的坐标图，按轴分别定标。{x:{label,unit},y:{label,unit}}，只用 point/line/area/guide/curve/arrow/trail。空间装置和几何图省略。',
      },
      optics: {
        type: "object",
        description:
          "平面反射镜光路必用。两面镜子只比较夹角时，只需传 title 和 optics:{angles:[初始度数,其它度数,...]}。否则另给 controls + points；optics:{surfaces:[{edge:[镜面端点名,端点名],hit:反射点名},...],span?:首尾光段长度}。按路径排列。单镜另填source:光源点名。两面镜只给面及两个反射点（可取各自中点），程序按光路可逆性计算入射和出射方向。自动画镜面、光线与角度读数。省略 objects 和 readings 亦可。",
      },
      linkage: { type: "object", description: linkageGuide },
      discrete: { type: "object", description: discreteGuide },
      affine: { type: "object", description: affineGuide },
      layers: {type:"object",description:layersGuide},
      accumulation: {type:"object",description:accumulationGuide},
      ...rigSchemas,
      helix: {type:"object",description:helixGuide},
      imaging: {type:"object",description:imagingGuide},
      quotient: {type:"object",description:quotientGuide},
      levels: {type:"object",description:levelsGuide},
      intersections: { type:"object",description:intersectionsGuide },
      projections: { type:"object",description:projectionsGuide },
      field: { type: "object", description: fieldGuide },
      trends: {type:"object",description:trendsGuide},
      slider: { type:"object",description:sliderGuide },
      span: { type: "object", description: spanGuide },
      transmission: { type: "object", description: transmissionGuide },
      flight: { type: "object", description: flightGuide },
      trace: { type: "object", description: traceGuide },
      profile: { type: "object", description: profileGuide },
      motion: { type: "object", description: motionGuide },
      chain: {
        type: "object",
        description:
          "两杆定长逆解只传 title、unit 和 chain:{lengths:[杆长1,杆长2],origin:[基点x,基点y],names:[固定点名,铰点名,目标点名]}，names 可省。自由拖动给 targets:[[x,y],…]。滑块沿直线必须给 rail:[[起点x,起点y],[终点x,终点y]]，限段内一维运动，targets 可省或给轨上目标。自动显示镜像装配、共线与不可达。闭合四杆用 linkage。",
      },
      rolling: { type: "object", description: rollingGuide },
      balance: {type:"object",description:balanceGuide},
      controls: rows(
        "1–8 个 {key,label,unit,min,max,value,step?,discrete?}。min<max，value 必须是问题初值，离散量 discrete:true 需步长。时间轴须覆盖所有要比较的事件，行程到达后用 min(时间,到达时刻) 截止，给出同单位到达时刻读数。",
      ),
      driver: { type: "string", description: "播放时实际驱动物体变化的控件 key" },
      system: {type:"object",description:systemGuide},
      values: rows("0–42 个中间量 {key,expr}，不要重复声明读数和点坐标。"),
      points: rows(
        "总计至多 44 个锚点 {id,x,y,drag?}，包括隐式坐标和矩形角点。x,y 取数或表达式。也可将 x,y 换成 {center:点名,radius,angle} 或 {between:[点名,点名],ratio}、{foot:[源点,A,B]} 求垂足、{cross:[A,B,C,D]} 取直线 AB 与 CD 交点、{secant:[A,B,圆心点名],radius,side:1或-1} 取直线与圆交点（从垂足沿 A 到 B 为正，允许相切），或两圆交点 {meet:[点名,点名],radii:[杆长,杆长],side:1或-1}。A 等均填点名。drag 填改变这个点位置的控件 key。",
      ),
      objects: rows(
        "1–64 个物件 {type,label?,tone?,readout?}。虚线 dashed:true。rod 只画定长刚杆，绳索 rope、弹簧 spring、变量间距 line。直线段与圆相切时，在线段上声明 tangentTo:[圆心点名,...]，切点须在线段上。标注动态量时 label 只给名称，readout 仅给控件、读数或已定义中间量的 key，中间量须有明确 label，点坐标给 @xy。不要把初值写死在标签中。加以下定位与尺寸字段。tone 可选 jade blue amber rose ink mist。point pin ball source 用 at:点名；circle wheel gear 用 at,r,angle?,teeth?；block tank lens 用 at 为中心,w,h,angle?。tank 用 fill 表达液位占高，用 shade 表达颜色深浅，二者独立，均在0–1。体积不变时 fill 固定，浓度、温度等用 shade 表达。block、area、rect 的 fill 只表示填充不透明度。图片淡入淡出用 block,texture:'landscape',fill 逐帧联动；line guide rod rope spring arrow ray track dimension band 用 from,to，填点名或 [x,y]。arrow 推荐 {from:点名,dx,dy} 按向量画，或用独立终点 to。直滑道和杆的端点距离须等于标称长度。时间轴须覆盖目标事件，到达终点后位置和速度按同一阶段处理；rack 为齿条，需 from,to,r,teeth，后两项取自配对齿轮；" + shapesGuide + "trail 用 at 示运动轨迹。show? 表达式>0才显示。",
      ),
      readings: rows(
        "1–9 个 {key,label,unit,expr} 、{key,label,unit,distance:[点名,点名]} 或 {key,label,unit,area:[按周界依次列点名]}。量三点夹角用 {key,label,unit:'°'或'rad',angle:[A,B,C]}，B为顶点，读取BA与BC间的无向小角，端点不得与B重合，不另传expr。" + regionGuide + "两区域交集面积直接用 {key,label,unit,overlap:[区域名1,区域名2]}，不得再传 expr。在 objects 中两个实际 circle、rect 或凸多边形 area 各填唯一英文 shape，保持可见，程序逐帧计算并高亮相交部分。速度等变化率另加 rateOf:被求导的读数名，按 driver 差分核验。",
      ),
      checks: rows(
        "至多 12 条约束或守恒关系 {label,left,op,right}，op 为 eq ge le，左右各为合法数式，应在全区间成立。",
      ),
      events: rows(eventsGuide),
      stops: rows("2–4 个关键时刻 {title,set:{参数名:数},note}，解释物体此时的变化。"),
    },
  },
};

function text(value, n, fallback = "") {
  if (value == null) return fallback;
  if (typeof value !== "string") throw Error("标题、单位和标签使用纯文本。");
  const s = value.trim().replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "");
  if (s.length > n) throw Error("请缩短标题或标签「" + s.slice(0, 12) + "…」。");
  return s || fallback;
}
function rowList(value, key, keys) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 64) throw Error(key + " 需为有限数组。");
  return value.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw Error(key + " 每项需为对象。");
    return Object.fromEntries(keys.filter((k) => Object.hasOwn(row, k)).map((k) => [k, row[k]]));
  });
}
const numeric = (x) => (typeof x === "string" && x.trim() && Number.isFinite(+x) ? +x : x);
const series = (args, k, fields) => rowList(args[k], k, fields.split(" "));
const objectFields = "type boundaries dashed role material shape tangentTo from to at points vertices x y dx dy param count halfplanes min max baseY w h r angle teeth fill shade show label tone readout texture";
const readingFields = "key label unit expr distance angle area region fractionOf overlap rateOf";
const toneNames = ["jade", "blue", "amber", "rose", "ink", "mist"];

// Preserve real spatial units only. Litres describe inventory, never the
// length of a freely drawn segment on a schematic.
function spatialUnit(raw) {
  const unit = text(raw, 12);
  return /^(?:[pnuμµmcdhkM]?m|in|ft|km|ly|au|英寸|英尺|公里|光年|天文单位|[千分毫厘微纳皮]?米)$/i.test(unit)
    ? unit
    : "";
}
// Short protocols expand into the same bounded scene as a free construction.
// Only metadata returned by our compiler may assert a verified physical law.
const specializations = {
  layers: compileLayers,
  accumulation: compileAccumulation,
  helix: compileHelix,
  imaging: compileImaging,
  quotient: compileQuotient,
  levels: compileLevels,
  intersections: compileIntersections,
  projections: compileProjections,
  field: compileField,
  trends: compileTrends,
  slider: compileSlider,
  span: compileSpan,
  transmission: (args, unit) =>
    compileTransmission(args?.kind === "belt" ? { ...args, compare: true } : args, unit),
  flight: compileFlight,
  profile: compileProfile,
  motion: compileMotion,
  linkage: compileLinkage,
  chain: compileChain,
  balance: (args, unit, previous, question) => compileBalance(args, previous?.input?.balance?.current, question),
};
const protocolFields = [
  "layers",
  "accumulation",
  "helix",
  "imaging",
  "quotient",
  "levels",
  "intersections",
  "projections",
  "field",
  "trends",
  "slider",
  "span",
  "transmission",
  "flight",
  "profile",
  "motion",
  "chain",
  "assembly",
  "balance",
  "rolling",
];
function resolveProtocol(raw, previous, question) {
  const types = [...Object.keys(specializations), "rolling", "optics"].filter((k) => raw[k] != null);
  if (types.length > 1) throw Error("请只选一种装配约束。");
  const [type] = types;
  if(type==="imaging" && raw.imaging?.parallel===true)
    return compileImaging(alignBeam(raw.imaging,question),spatialUnit(raw.unit));
  if(type==="helix"){
    const lab=compileHelix(raw.helix,spatialUnit(raw.unit),question);
    const turns=previous?.input?.helix && previous.state?.turn;
    if(Number.isFinite(turns) && turns>=0 && turns<=2)lab.controls[0].value=turns;
    return lab;
  }
  if(type==="projections")return compileProjections(alignProjections(raw.projections,question),spatialUnit(raw.unit));
  if(type==="accumulation")return compileAccumulation(alignWindow(raw.accumulation,question));
  if (type && Object.hasOwn(specializations, type))
    return specializations[type](raw[type], type==="trends"? text(raw.unit,12):spatialUnit(raw.unit), previous, question);
  return raw.optics?.angles ? hingedMirrors(raw.optics) : compileRolling(raw, question);
}
function describeProtocol(input) {
  if(input.transition) return {system:{transition:input.transition},stops:input.stops};
  if(input.rigging?.spec)return {...input.rigging.spec,unit:input.unit,stops:input.stops};
  const { stops, unit, points, objects, values, readings } = input;
  if (input.optics)
    return {
      path: input.optics,
      stops,
      interaction: "镜面与反射点随控件变化，角度从实际光段测得。入射角以法线为基准。",
    };
  if(input.layers) return {layers:input.layers.source,stops};
  if(input.accumulation) return {accumulation:input.accumulation.source,stops};
  if(input.helix) return {helix:input.helix.source,unit,stops};
  if(input.imaging) return {imaging:input.imaging.source,unit,stops};
  if(input.quotient) return {quotient:input.quotient.source,stops};
  if(input.levels) return {levels:input.levels.source,stops};
  if(input.intersections) return {intersections:input.intersections.source,stops};
  if(input.trends)return {trends:input.trends.source,stops};
  if(input.projections) return {projections:input.projections.source,stops};
  if (input.field) return { field: input.field.source, unit, stops };
  if (input.chain)
    return {
      chain: input.chain,
      stops,
      interaction: input.chain.rail
        ? "沿导轨拖滑块，虚线是另一支。共线时两支重合，等长折回时有无穷多解。越界只示最近杆端和缺口。"
        : "拖动目标，虚线显示另一种装配。内外圈之间可达，基点处等长链的转向不唯一。",
    };
  const type = protocolFields.find((k) => input[k]);
  return type ? { [type]: input[type], stops } : {
    points, objects, values, readings, stops, unit,
    ...(input.axes && { axes: input.axes }),
    ...(input.checks?.length && { checks: input.checks }),
  };
}
export function stageLab(args, previous, question = "") {
  let lab;
  try {
    lab = buildStage(args, previous, question);
  } catch (error) {
    // Never silently rewrite a saved experiment, a dedicated protocol or a
    // model whose explicit constraints cannot be solved. Retry at most once.
    if (previous || !error.message?.startsWith("约束未满足：")) throw error;
    const candidate = recoverEquations(args);
    if (!candidate) throw error;
    lab = buildStage(candidate, previous, question);
    lab.repairedSource = candidate;
    lab.verification.solvedOutputs = candidate.system.unknowns;
  }
  if (!previous && lab.input.objects.some(o => o.type === "arrow")) {
    try {
      const mirror = mirrorAlternative(lab.repairedSource ?? args, lab.input, question);
      if (mirror) {
        const adjusted = buildStage(mirror.source, undefined, question);
        if (mirror.verify(adjusted.input)) {
          adjusted.repairedSource = mirror.source;
          adjusted.verification.directionRestored = true;
          if (lab.verification.solvedOutputs) adjusted.verification.solvedOutputs = lab.verification.solvedOutputs;
          return adjusted;
        }
      }
    } catch { /* retain the draft for independent direction checks */ }
  }
  // Only retarget static solids when their original dimensions prove a
  // unique chain of moving end faces. Never alter an existing user edit.
  if (!previous && !lab.repairedSource && lab.input.shapeSource &&
      Array.isArray(args.objects) && args.objects.some(o => o?.type === "rect")) {
    try {
      const span = spanAlternative(args, lab.input, question);
      if (span) {
        const candidate = buildStage(span.source, undefined, question);
        if (span.verify(candidate.input)) {
          candidate.repairedSource = span.source;
          candidate.verification.spanRestored = true;
          return candidate;
        }
      }
    } catch { /* keep the original graph for independent review */ }
  }
  if (!previous && !lab.repairedSource && lab.input.objects.some(o => o.type === "track")) {
    // Optional local repair. Any ambiguity leaves the original review
    // evidence intact, rather than treating an exception as a correction.
    try {
      const candidate = repairEnvelope(args,lab.input,question);
      if (candidate) {
        const repaired = buildStage(candidate,undefined,question);
        if (envelopeRestored(lab.input,repaired.input,question)) {
          repaired.repairedSource = candidate;
          repaired.verification.adjustedRail = true;
          return repaired;
        }
      }
    } catch { /* defer to independent review */ }
  }
  return lab;
}
// Presentation metadata cannot change the mechanics. A flexible link may
// only replace a misdeclared rod when *both* the object and the problem
// unambiguously describe an adjustable cord. Never discard a length check.
function stageObject({ dashed, role, material, ...o }, question) {
  const label = text(o.label, 22);
  if (o.type === "rod" && !rigidMember(o, question) &&
      /^(?:[上下左右前后]|第[一二三四五六七八九]根)?(?:轻质|轻|细)?绳(?:索|子)?[A-Za-z0-9]*$/.test(label) &&
      /(?:调节|调整|改变|调短|调长|缩短|延长|收放).{0,6}绳长|绳长.{0,4}(?:可调|可变)/.test(question) &&
      !/不可伸长|不可伸缩|定长|绳长不变|长度固定/.test(question))
    o.type = "rope";
  return {
    ...o, label, tone: toneNames.includes(o.tone) ? o.tone : undefined,
    ...(dashed === true && { dashed: true }),
    ...(o.type === "line" && typeof role === "string" && { role: text(role, 16) }),
    ...(o.type === "line" && typeof material === "string" && { material: text(material, 16) }),
  };
}

function chartAxes(axes) {
  const axis = (a) => ({ label: text(a?.label, 16), unit: text(a?.unit, 12) });
  const x = axis(axes?.x), y = axis(axes?.y);
  return x.label && y.label ? { axes: { x, y } } : {};
}

function buildStage(args, previous, question) {
  if (!args || typeof args !== "object" || JSON.stringify(args).length > 26000)
    throw Error("请精简场景数据。");
  const title = text(args.title, 52, "动态实验");
  const prescribedRig=compileRig(args,previous,question);
  const raw = prescribedRig?.graph ?? args;
  args = resolveProtocol(raw, previous, question);
  if (raw.slider) checkAnchor(question,raw.slider,spatialUnit(raw.unit));
  const protocol = args !== raw ? protocolFields.find((k) => args[k]) : null;
  if (!protocol && !args.rolling && !args.optics) args = bindControlNames(normalizeStage(args));
  const objects = series(args, "objects", objectFields);
  const counts = new Set(objects.filter(o => o.type === "contour").map(o => o.count));
  const controls = series(args, "controls", "key label unit min max step value discrete").map((c) => ({
    ...c,
    label: text(c.label, 20, c.key),
    unit: text(c.unit, 14),
    discrete:
      c.discrete === true ||
      (c.discrete == null && (counts.has(c.key) || numeric(c.min) === 0 && numeric(c.max) === 1 && numeric(c.step) === 1)),
    min: numeric(c.min),
    max: numeric(c.max),
    value: numeric(c.value),
    step: numeric(c.step) ?? (counts.has(c.key) && c.discrete !== false ? 1 : undefined),
  }));
  const input = {
    ...(protocol ? { [protocol]: args[protocol] } : {}),
    ...chartAxes(args.axes),
    unit: spatialUnit(args.unit),
    driver: args.driver ?? controls[0]?.key,
    controls,
    values: series(args, "values", "key expr"),
    points: series(args, "points", "id x y foot cross secant between ratio center radius angle meet radii side drag dragY"),
    objects: objects.map((o) => stageObject(o, question)),
    readings: series(args, "readings", readingFields).map((r) => ({
      ...r,
      label: text(r.label, 24, r.key),
      unit: text(r.unit, 14),
    })),
    checks: series(args, "checks", "label left right op").map((c) => ({
      ...c,
      label: text(c.label, 32, "约束"),
    })),
  };
  compileShapes(input);
  if (input.assembly && raw.linkage.initial == null && previous?.input?.assembly) {
    for (const c of controls) {
      const v = previous.state?.[c.key];
      if (Number.isFinite(v) && v >= c.min && v <= c.max) c.value = v;
    }
  }
  if (input.rolling) {
    // Keep editable authoring data separate from the generated contacts,
    // dimensions, guards and check results. Never treat it as a verified frame.
    const r = input.rolling;
    const rack = raw.objects?.find(
      (o) => o.type === "rack" || (r.rack?.includes(o.from) && r.rack.includes(o.to)),
    );
    input.rollingSource = {
      driver: input.driver,
      rolling: raw.rolling ?? {
        kind: r.kind,
        gear: r.gear,
        ...(r.mate ? { mate: r.mate } : rack ? { rack: [rack.from, rack.to] } : {}),
      },
      controls: series(raw, "controls", "key label unit min max step value discrete"),
      values: series(raw, "values", "key expr"),
      points: series(raw, "points", "id x y foot cross secant between ratio center radius angle meet radii side drag dragY"),
      objects: series(raw, "objects", objectFields),
      readings: series(raw, "readings", readingFields),
      checks: series(raw, "checks", "label left right op"),
    };
  }
  if (args.system != null) {
    const original = input.checks.slice();
    compileSystem(input, args.system);
    // Original labels, inequalities and equation order survive recovery.
    // Do not count a copied equation as additional independent evidence.
    input.checks = input.checks.filter((c, i) => i < original.length || !original.some((row) =>
      (row.op ?? "eq") === "eq" && row.left === c.left && row.right === c.right));
  }
  const aliases = bindStageSymbols(input);
  // User-facing queries keep the author's name, including an explicitly
  // shadowed constant whose internal control had to be renamed.
  if (raw !== args && Array.isArray(raw.controls)) {
    const index = raw.controls.findIndex(c => c?.key === "e");
    const key = controls[index]?.key;
    if (key && key !== "e" && aliases.has(key)) aliases.set("e", aliases.get(key));
  }
  if (!protocol && !args.optics) {
    const stops = prepareRigging(input, series(args, "stops", "title set note"), previous, question, !!prescribedRig?.spec?.springBed);
    if(prescribedRig){
      if(!input.rigging)throw Error("装置状态与输入规律不一致，未生成未经核验的图解。");
      input.rigging.spec=prescribedRig.spec;
    }
    if (stops) args = { ...args, stops };
  }
  compileRayPath(input, args.optics, question);
  if (input.optics && raw.optics?.angles) input.optics.angles = [...new Set(raw.optics.angles)];
  const linkage = prepareLinkage(input, question);
  if (linkage) input.linkage = linkage;
  const { model: compiled, stops: clockStops } = protocol || input.optics || input.assembly
    ? { model: stageCompiler(input) }
    : clockModel(input, question, args.stops);
  const model = protocol || input.optics || input.assembly ? compiled : bindHandles(input, compiled);
  const { driver, defaults } = model;
  const names = new Set(controls.map((c) => c.key));
  input.stops = clockStops ?? series(args, "stops", "title set note")
    .slice(0, 5)
    .map((stop, i) => {
      const pairs = Object.entries(stop.set ?? {});
      if (!pairs.length || pairs.some(([k, v]) => !names.has(k) || !Number.isFinite(numeric(v))))
        throw Error("关键时刻必须指定现有控件的有限数值。");
      const set = Object.fromEntries(pairs.map(([k, v]) => [k, numeric(v)]));
      model.frame({ ...defaults, ...set });
      return { title: text(stop.title, 26, "观察 " + (i + 1)), set, note: text(stop.note, 180) };
    });
  if (!input.stops.length) {
    const c = driver;
    input.stops = Array.from(new Set([c.min, c.value, c.max]))
      .sort((a, b) => a - b)
      .map((x) => ({
        title: c.label + " " + x + c.unit,
        set: { [c.key]: x },
        note: "观察物体位置和读数的变化。",
      }));
  }
  if (args.events!=null) {
    input.events=series(args,"events","key op target").map(e=>({...e,key:aliases.get(e.key)??e.key}));
    input.stops=includeEvents(input.stops,locateEvents(input,model),model);
  }
  if (!protocol && !input.optics && !input.assembly && !input.rigging && !input.rolling &&
      (!input.linkage || !input.linkage.controls?.length && assumesRolling(question)))
    completeMotionGeometry(input, question, aliases);
  if (!previous && !protocol) repairRotorMarkers(input, question);
  const { bounds, primary, verification, initial, vectorDisplay } = scanStage(input, defaults);
  if (vectorDisplay) input.vectorDisplay = vectorDisplay;
  input.bounds = bounds;
  input.primary = primary;
  const quantities = Object.fromEntries(input.readings.map(({ key, label, unit }) => [key, { label, unit }]));
  return {
    kind: "dynamicScene",
    ...(aliases.size && { readingAliases: Object.fromEntries(aliases) }),
    title,
    input,
    defaults,
    quantities,
    verification,
    initial,
    steps: input.stops.map((s, i) => ["stop" + i, s.title, s.note]),
    opening:
      "改变" +
      driver.label +
      "，观察" +
      input.readings
        .map((r) => r.label)
        .slice(0, 2)
        .join("、") +
      "如何变化。",
  };
}

export function requiresDerivation(question) {
  return /推导|证明|详细|逐步|分步|严谨|多种方法|完整过程|逐式|prove|derive|in detail|step by step/i.test(question);
}
export function composeStage(args, previous, question = "") {
  let lab;
  try {
    if (args?.discrete) {
      if (
        JSON.stringify(args).length > 12000 ||
        Object.keys(args).some((k) => !["title", "discrete", "unit"].includes(k))
      )
        throw Error("离散结构只传题名和 discrete。");
      return composeDiscrete(text(args.title, 52, "观察结构"), previous ? args.discrete : focusDraws(args.discrete,question), question);
    }
    if (args?.affine) {
      if (
        JSON.stringify(args).length > 4500 ||
        Object.keys(args).some((k) => !["title", "affine", "unit"].includes(k))
      )
        throw Error("一次关系族只传题名和 affine。");
      return composeAffine(text(args.title, 52, "一次关系"), args.affine, question);
    }
    if (args?.trace) {
      if (
        JSON.stringify(args).length > 12000 ||
        Object.keys(args).some((k) => !["trace", "title", "unit"].includes(k))
      )
        throw Error("离散过程只传题名和 trace，不混用几何物件。");
      return composeTrace(text(args.title, 52, "逐步观察"), args.trace, question, previous);
    }
    lab = stageLab(args, previous, question);
    // A graph valid in isolation can still lack the requested measurement.
    // Its repair needs new quantities, which a fixed-row patch cannot add.
    const singleGraph = !previous && Array.isArray(args.controls) && !lab.input.optics &&
      !lab.input.rigging && !lab.input.assembly && !protocolFields.some((k) => lab.input[k]);
    const missing = singleGraph && unmeasuredOutput(lab.input, question);
    if (missing) {
      const issue = "读数只重复输入控件，未计算题中要求的" + missing +
        "。从同一组实际几何或状态给出独立输出读数，并与图中物体联动。";
      return { summary:issue, displaySummary:issue, repairCanvas:true, rebuildCanvas:true,
        error:true, status:"needs_clarification" };
    }
  } catch (e) {
    const issue =
      e instanceof TypeError ? "检查各对象的键名、尺寸和引用，控制量与点须先定义。" : e.message.slice(0, 220);
    return {
      summary: "未通过动态场景核验。" + issue + " 请只修改不满足条件的部分，重新调用 compose_scene。",
      displaySummary: issue,
      repairCanvas: true,
      status: "needs_clarification",
      error: true,
    };
  }
  const evidence = stageEvidence(lab, describeProtocol(lab.input).points ? question : "");
  if (lab.input.transition && lab.verification.checked && lab.verification.ok !== false) {
    const answers = evaluateTransitionQueries(lab.input, args.queries);
    if (answers.length) evidence.answers = answers;
  }
  lab.opening = stageOpening(lab.input, { ...evidence, displayQuestion:question, displayInitial:lab.initial });
  const artifact = buildConceptArtifact(lab);
  const { input, initial, verification } = lab;
  // A task with replayed numeric witnesses can use the same one-pass
  // narration as the closed solvers. A free drawing or a self-reported
  // algebraic identity alone is not such a witness.
  const measured = verification.checked && (!!input.transition || input.events?.length>0 ||
    input.readings.some(r=>r.rateOf || r.overlap || r.area || r.region) || input.points.some(p=>p.foot) && input.readings.some(r=>r.distance));
  const needsReasoning = requiresDerivation(question);
  const visible = stageReadings(input, initial);
  const values = Object.fromEntries(
    input.readings
      .filter((r) => Object.hasOwn(visible, r.key))
      .map(({ key, label, unit }) => [key, { value: initial[key], label, unit }]),
  );
  artifact.lessonTargets = lab.steps.map(([key, label, guidance], i) => ({
    id: "v" + (i + 1),
    label,
    action: { kind: "plot", key },
    detail: { guidance },
  }));
  artifact.displaySummary =
    input.transition ? input.transition.labels.length+" 个状态 · 已逐步复算流向与总量" :
    input.projections ? (input.projections.source.top ? "三视图联动" : "正视与右视联动")+" · 最少 "+input.projections.minimum+" 块 · 最多 "+input.projections.maximum+" 块" :
    input.trends ? input.trends.source.series.length+" 组 · "+input.trends.x.length+" 项观测 · "+(input.trends.source.patience ? (input.trends.stop ? "第 "+input.trends.stop+" 项首次停止" : "未触发早停") : "逐项同步对照") :
    input.layers ? "线性 RGB · 已核对各层可见权重和合成通道" :
    input.accumulation ? "移动积分 · 已核对每段面积和两端变化率" :
    input.rigging ? (input.rigging.kind==="pulley"?"定滑轮 · 已核对张力、位移和绳长":"压板 · 已核对接触位置、受力和力矩") :
    input.helix ? (input.helix.field?"磁场中的回旋":"空间螺线")+" · 已核对半径、螺距与旋向" :
    input.imaging?.parallel ? "平行光束 · 已核对光线交点、亮度与光斑直径比" :
    input.imaging ? "薄透镜成像 · 已复核光心与边缘射线在屏上的交点" :
    input.quotient ? "分母零点 · "+(input.quotient.cancelled?"可去间断点":"竖直渐近线")+" · 已核对轴截点" :
    input.levels ? input.levels.edges.length+" 条线段 · "+input.levels.heights.length+" 个分界高度 · 已逐段核对交点" :
    input.intersections ? "核对交点坐标、根数与方程退化条件" :
    input.objects.length +
    " 个物件 · " +
    input.controls.length +
    " 个参数 · 已检查 " +
    verification.samples +
    " 组状态";
  artifact.verified = {
    // The numerical solver has closed these systems. An explanatory pass
    // can use its frames directly; leave open-ended derivations to the tutor.
    type: lab.kind,
    evidence,
    solvedByConstraint:
      !!(input.optics || input.rigging?.spec || protocolFields.some((k) => input[k]) || measured && !needsReasoning) &&
      (!input.field || input.field.complete) &&
      !/详细推导|严谨证明|证明题|逐式|prove|derive in detail/i.test(question),
    controls: input.controls,
    values,
    verification,
    driver: input.driver,
    ...(lab.readingAliases && { readingAliases:lab.readingAliases }),
    stage: describeProtocol(input),
  };
  artifact.summary = lab.opening;
  return artifact;
}
