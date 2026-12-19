import { openBoxNet, crossedBars, enclosurePlot, rotatingVessel, vesselPlot } from "./plot-physics.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { row } from "./store.mjs";
import { isSubjectTool } from "./subject-tools.mjs";
import { physicalQuestion } from "../physics-mcp/source-evidence.mjs";
import { springRampRequest } from "../physics-mcp/spring-ramp-source.mjs";
import { springRampType } from "../physics-mcp/spring-ramp.mjs";
import { bindSpatialConstraints, spatialAngleExtremum, spatialProofs } from "../math-mcp/spatial-proofs.mjs";
import { mathBuildSchema } from "../math-mcp/service.mjs";
import { frustumAngle } from "../math-mcp/frustum-angle.mjs";
import { proofFromSource } from "../math-mcp/proof-readouts.mjs";
import { symbolicInclineRig } from "../physics-mcp/incline-collision.mjs";
import { trackRig } from "../physics-mcp/track-rig.mjs";
import { physicsStatementKind, physicsStatementPlan } from "../physics-mcp/statement-plans.mjs";
import { validParameter } from "../shared/lab-parameters.mjs";
import { lessonTargets } from "../shared/canvas-lesson.mjs";
import { domainTypes } from "../math-mcp/domains/index.mjs";
import { sceneChanges } from "./scene-changes.mjs";
import { prepareRevision } from "./scene-revision.mjs";
export { revisionError } from "./scene-revision.mjs";

function sceneRecord(owner, chat, server, ref) {
  return row(
    `SELECT a.id,a.title,a.scene,a.defaults,a.parameter_keys,a.parent_artifact,a.evidence_selection,a.optional_parameters,
            a.html IS NOT NULL AS visible FROM artifacts a
     JOIN messages m ON m.id=a.message JOIN chats c ON c.id=m.chat
     WHERE c.user=? AND c.id=? AND a.server=? AND a.scene IS NOT NULL ` +
      (ref ? "AND a.id=? " : "") + "ORDER BY m.id DESC,a.rowid DESC LIMIT 1",
    owner, chat, server, ...(ref ? [ref] : []),
  );
}

export function recentScene(owner, chat, server) {
  const record = sceneRecord(owner, chat, server);
  if (!record) return null;
  const scene = JSON.parse(record.scene);
  return { sceneRef: record.id, server, title: record.title, type: scene.type, version: scene.version };
}

// Send only selectable objects. Geometry and solver inputs stay on the server.
function cueScope(scene, server) {
  if (server !== "math" && server !== "physics") return;
  if (["mechanics_track", "spring_capture_track", "spring_ramp_return", "banded_friction_track",
    "projectile", "spring_friction_track"].includes(scene.type)) return { kind:"trajectory" };
  const targets = lessonTargets(scene).map(item => item.action);
  if (scene.type === "spatial_construction") return { kind:"spatial", targets };
  if (targets.length) return { kind:domainTypes.includes(scene.type) ? "plot" : "action", targets };
}

export function sceneDetails(owner, item) {
  if (!item.scene) return {};
  const scene = JSON.parse(item.scene);
  const ref = scene.source?.reference;
  const source = typeof ref === "string" && row(
    `SELECT d.id,d.name,d.mime,(SELECT count(*) FROM material_pages p WHERE p.material=d.id) AS pages
     FROM materials d WHERE d.id=? AND d.user=? AND EXISTS(
       SELECT 1 FROM message_materials mm JOIN messages m ON mm.message=m.id
       WHERE mm.material=d.id AND m.chat=?)`, ref, owner, item.chat,
  );
  const page = scene.source?.page;
  const selection = item.evidence_selection && JSON.parse(item.evidence_selection);
  const parent = item.parent_artifact && sceneRecord(owner, item.chat, item.server, item.parent_artifact);
  let previous;
  if (parent) {
    const prior = JSON.parse(parent.scene);
    previous = { id: parent.id, title: parent.title, visible: !!parent.visible, version:prior.version,
      ...sceneChanges(prior, scene) };
  }
  return {
    version: scene.version, source: scene.source ?? null, previous, cueScope:cueScope(scene, item.server),
    sourceDocument: source && Number.isInteger(page) && page > 0 && page <= source.pages
      && (source.mime === "application/pdf" || source.mime.startsWith("image/"))
      ? { id: source.id, name: source.name, page, selection } : null,
  };
}

export function subjectRequest(call, { owner, chat, experiment, mode, confirmed, photo, query, tool }) {
  if (!isSubjectTool(call.server, call.name)) return { call };
  let args = { ...call.arguments };
  if (call.server === "math" && tool?.inputSchema.properties?.question) args.question = query;
  if (call.server === "physics" && call.name === "physics_build" && args.type === "field_stages" &&
      tool?.inputSchema.properties?.question && query?.trim()) args.question = query.slice(0, 4000);
  if (mode === "text") args.output = "compute";
  else if (mode === "canvas") args.output = "canvas";
  if (call.server === "math" && call.name === "math_build" && mode === "canvas") {
    const vessel=!photo && rotatingVessel(query);
    if (!photo) Object.assign(args, vessel ? vesselPlot(vessel) : enclosurePlot(query) ?? crossedBars(query) ?? openBoxNet(query));
    if (!photo && query && args.type==="constructed_plot" && args.source?.originalText) {
      const {known, targets, ...source} = args.source;
      args.source=source;
    }
    const raw=args.source?.originalText ?? "";
    const proof=frustumAngle(query,query) ?? frustumAngle(raw,query) ??
      proofFromSource(query,query) ?? proofFromSource(raw,query);
    if (proof) {
      args.type=proof.type ?? "spatial_construction";
      args.inputs=proof.inputs;
      args.parameters=proof.parameters;
    }
  }
  if (call.server === "math" && mode === "canvas" && args.type === "spatial_construction") {
    const { controls, measures } = args.inputs ?? {};
    if (/垂距|垂足|线面距离|到平面.{0,14}距离/.test(query) &&
        !(Array.isArray(measures) && measures.some(item => item?.kind === "pointPlaneDistance")))
      return { repairCanvas: true, error: "题目要求垂距。请用 pointPlaneDistance 测量线段上的一个点到指定平面的垂足与长度。" };
    if (Object.keys(controls || {}).length && Array.isArray(measures)) {
      const namedFoot = measures.find(item => item?.kind === "distance" &&
        /垂线|垂足|垂距/.test(item.label ?? ""));
      if (namedFoot && Array.isArray(namedFoot.points) &&
          namedFoot.points.every(name => !args.inputs?.points?.[name]?.ontoPlane))
        return { repairCanvas: true, error: "独立命名的垂足必须随参数重新投影。用 {from:原点,ontoPlane:[平面三点]} 定义垂足，或省略命名点及额外线段，仅以 pointPlaneDistance 自动显示垂足。" };
    }
  }
  if (call.server === "math" && mode === "canvas" && args.type === "spatial_construction" &&
      /二面角.{0,28}余弦/.test(query) &&
      !args.inputs?.measures?.some?.(item => item?.kind === "dihedralCos")) {
    return { repairCanvas: true, error: "题目要求二面角余弦，请用 dihedralCos 作为测量类型。传共棱两端与两个半平面各一个点。" };
  }
  if (call.server === "physics" && args.quality === "studio" &&
      (mode === "text" || !/blender|高清(?:渲染|定帧|静帧)|离线(?:渲染|定帧)|精渲/i.test(query ?? "") ||
        /(?:别|不(?:要|必|用|需要)).{0,8}(?:blender|高清(?:渲染|定帧|静帧)|离线渲染|精渲)/i.test(query ?? "")))
    args.quality = "interactive";
  // Each confirmed selection was read on this turn under this learner's account.
  // Preserve uncertainty newly noticed by the tool-calling model.
  let candidates = confirmed;
  if (new Set(confirmed.map((r) => r.confirmedQuestion)).size > 1) {
    candidates = confirmed.filter(({ source }) =>
      (source.reference === args.source?.reference || (source.question && source.question === args.source?.question)) &&
      (!args.source?.page || source.page === args.source.page));
    if (new Set(candidates.map((r) => r.confirmedQuestion)).size !== 1)
      return { error: "本轮有多道已选题目。请指定用于这个实验的题号和页码。" };
  }
  const matched = candidates.find((r) => r.source.page === args.source?.page) ?? candidates[0];
  if (matched) {
    const uncertainties = [...new Set([...(matched.source.uncertainties || []),
      ...(Array.isArray(args.source?.uncertainties) ? args.source.uncertainties : [])])];
    args.source = { ...args.source, ...matched.source, uncertainties };
  } else if (photo && call.name.endsWith("_build")) {
    args.source = { ...args.source, reference: photo.id, page: photo.page };
  }
  if (call.server === "math" && call.name === "math_build") {
    const checked = mathBuildSchema.safeParse(args);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const keys = issue.path.map(String).filter(key => /^[\p{L}\d_]{1,40}$/u.test(key));
      const unexpected = issue.code === "unrecognized_keys"
        ? issue.keys.filter(key => /^[\p{L}\d_]{1,30}$/u.test(key)).slice(0, 3).join("、") : "";
      const fix = unexpected ? "请移除未声明的字段 " + unexpected + "。"
        : keys[0] === "parameters" ? "只传数值，根式先求值。"
        : "请按 math_build 工具结构修正这一字段。";
      return { repairCanvas: true, error: "数学建模字段 " + (keys.join(".") || "题目输入") + " 格式不符。" + fix };
    }
  }
  if (call.server === "math" && call.name === "math_build" && args.type === "spatial_construction" && args.inputs && mode === "canvas") {
    const statement=[query,args.source?.originalText].filter(Boolean).join("\n");
    const draggable=/拖动|可拖|调参|可调参数/.test(query);
    const bound=bindSpatialConstraints(args.inputs,args.parameters,statement,draggable);
    if (draggable && (!Object.keys(bound.inputs.drag).length || !Object.keys(bound.inputs.controls).length))
      return { repairCanvas: true, error: "该空间画布必须可以拖动题设中的点。请设置有界 controls，将 drag 的点名绑定到能改变该点的参数，并保留原题读数。" };
    const proof=spatialProofs(bound.inputs,bound.parameters,statement);
    if (proof.error) return { repairCanvas:true, error:proof.error };
    args.inputs=proof.inputs;
    args.parameters=spatialAngleExtremum(proof.inputs,proof.parameters ?? bound.parameters,statement,query);
  }
  if (call.server === "physics" && call.name === "physics_build") {
    delete args.graphReadings;
    const ramp=springRampRequest(args,query);
    if (ramp?.needsNumbers && mode==="canvas")
      return {repairCanvas:true,error:"请用 spring_ramp_return。只录入题图的 B 入射速率、速度图交点的共速速度和时刻、A 的位移、坡角，以及弹簧在哪块上；这些原始观测足以反求斜面摩擦。"};
    if (ramp && !ramp.needsNumbers) {
      Object.assign(args,{...ramp,type:springRampType});
      delete args.rig;
      delete args.network;
      delete args.points;
      if (query?.trim()) args.question=query.slice(0,4000);
    }
  }
  physicalQuestion({ ...call, arguments: args }, query, matched?.source);
  if (call.server === "physics" && call.name === "physics_build" && mode === "canvas") {
    const question = [query, args.source?.originalText, args.source?.figure].filter(Boolean).join(" ").normalize("NFKC");
    if (args.type === "magnetic" && sceneAffinity(question)?.protocol === "helix")
      return {repairCanvas:true,error:"平面圆轨道没有轴向位移。请改用 compose_scene 的 helix，保留质量、电量、磁场与平行和垂直两个速度分量的单位。"};
    const expectedType = physicsStatementKind(query) ?? physicsStatementKind(question);
    if (expectedType) {
      const verified = physicsStatementPlan(query,expectedType) ?? physicsStatementPlan(question,expectedType);
      if (verified && !args.source?.uncertainties?.length) {
        Object.assign(args,verified);
        delete args.rig;
        delete args.network;
        delete args.points;
        delete args.time;
      } else if (args.type !== expectedType) {
        const label = {
          spring_friction_track:"水平弹簧只推不拉，按题设区分全程粗糙（roughFromStart=1）和原长后才进入粗糙段（roughFromStart=0）",
          magnetic:"粒子沿正 x 方向进入匀强磁场，B 正数表示纸外，纸内用负值，正电荷与负电荷须区分",
          faraday_half_loop:"固定线框下半部处于变化磁场，保留磁场方向、磁感应强度变化率和观测时长",
        }[expectedType];
        return { repairCanvas:true,error:"请用 "+expectedType+"，保留题设："+label+"。" };
      }
    }
    const springAfterRamp = /弹簧/.test(question) && /粗糙斜面/.test(question) &&
        /分离后/.test(question) && /再次碰撞|二次碰撞/.test(question) &&
        !/两根弹簧|双弹簧|两个对称/.test(question);
    if (springAfterRamp && args.type!==springRampType) {
      const rig=args.rig;
      const resolve=value=>typeof value==="string"?args.parameters?.[value]:value;
      const roughRamp=rig?.zones?.some?.(zone=>resolve(zone.acceleration)<0 && resolve(zone.resistance)>0);
      if (args.type!=="mechanics_track" || rig?.bodies?.length!==2 || rig?.springs?.length!==1 ||
          rig.springs[0]?.mode!=="compression" || !roughRamp || rig.incline) {
        return {repairCanvas:true,error:"原题有一个只在接触时压缩的弹簧。水平段保持光滑，斜面要独立设置向下沿轨加速度和摩擦，并保留往返后的第二次碰撞。使用 mechanics_track 的两个物块、一根 compression 弹簧和独立粗糙区段；如果无法保留条件，请说明画布未通过核对。"};
      }
    }
    if (/沿.{0,6}轴线.{0,12}(?:射入|进入)/.test(question) && /管壁/.test(question) && /(?:管道|圆管).{0,42}(?:另一端|长度)|从另一端/.test(question) && args.type !== "magnetic_channel")
      return { repairCanvas:true, error:"按长管的轴向平面建模，用 magnetic_channel 保留两端开口与管壁反弹；圆形横截面内的侧孔轨迹不符合此题。" };
    // A block returning to the spring can also be described as “反弹”.
    // That does not add a wall to an already identified spring mechanism.
    const returningToSpring=args.type===springRampType && expectedType===springRampType && !/挡板|墙壁|撞墙/.test(question);
    const repeatedSlope = !returningToSpring && /斜面/.test(question) && /碰撞|正碰/.test(question) && /挡板|反弹/.test(question) &&
      /多次|再次|第\s*(?:n|二|2|三)\s*次|反复/.test(question);
    if (repeatedSlope) {
      const normalized = symbolicInclineRig(query) ?? symbolicInclineRig(question);
      if (normalized) {
        args.type = "mechanics_track";
        args.rig = normalized.rig;
        args.parameters = normalized.parameters;
        delete args.network;
        delete args.points;
        delete args.time;
        args.source = { ...args.source, scaleNote: "演示采用初速、斜面重力分力和质量比作为基准。斜角取 30°，重力加速度取 2，挡板距离由题设下界得到。" };
      }
      const rig = args.rig;
      if (args.type !== "mechanics_track" || !rig?.incline || !rig.walls || !rig.collision)
        return { repairCanvas: true, error: "题设是多次斜面碰撞。使用 mechanics_track 的 incline、walls 和 collision 建模，保留斜面重力、挡板和后续碰撞。碰撞过程起点由题设决定。" };
      if (/无摩擦|不同.{0,5}摩擦/.test(question) && /动摩擦|静摩擦/.test(question) &&
          !(rig.bodies?.some?.(body => body.frictionRatio !== undefined && body.frictionRatio !== 0)))
        return { repairCanvas: true, error: "物块的摩擦不同。用各自的 frictionRatio=μ/tanθ，光滑的物块取 0。不要用统一的区段动摩擦力代表两个物块。" };
      if (/从.{0,24}(?:首次|第一次).{0,7}(?:碰|相碰)/.test(query) && rig.bodies?.length === 2 &&
          rig.bodies.every(body => !body.radius) && rig.bodies[0].position !== rig.bodies[1].position)
        return { repairCanvas: true, error: "原题从首次相碰开始，v₀ 是碰前瞬间速度。两个按质点处理的物块要设为同一起点 A，靠挡板方向先填写入射物块。不要增加一段题外上滑造成减速。" };
    }
    const entrance = /(?:两|2)(?:个|段|半径|个半径).{0,45}(?:四分之一|1\s*\/\s*4).{0,14}圆|两段圆弧|双圆弧/.test(question);
    const whole = /碰前|从.{0,7}(?:入管|入轨|入射|圆弧).{0,20}(?:粘|碰)|完整.{0,8}(?:过程|轨迹)/.test(query);
    const sticking = /(?:碰.{0,10}|碰后.{0,10})(?:粘|黏)|粘连|黏连/.test(query) && /弹簧/.test(question);
    if (entrance && whole && sticking && args.type !== "spring_capture_track" &&
        (args.type !== "mechanics_track" || !args.rig?.entry || !args.rig?.collision?.stick)) {
      return { repairCanvas: true, error: "画布须含双圆弧入口、入射滑块与弹簧一端物体粘连。匹配时使用 spring_capture_track，直接填写三物体质量、圆弧半径、上端初速、劲度、重力加速度。" };
    }
  }
  if (call.server === "physics" && (args.type === "mechanics_track" || args.rig !== undefined)) {
    const result = trackRig.safeParse(args.rig);
    if (!result.success) {
      const issue = result.error.issues[0];
      const path = ["rig", ...issue.path].filter(key => typeof key === "number" || /^[a-zA-Z0-9_]+$/.test(String(key)));
      return { repairCanvas: true, error: "建模字段 " + path.join(".") + " 缺失或格式不符。请按工具结构修正该字段，保留原题条件。" };
    }
  }
  let parent;
  if (call.name.endsWith("_revise")) {
    const ref = args.sceneRef ?? (experiment?.server === call.server ? experiment.id : undefined);
    if (ref !== undefined && (typeof ref !== "string" || !ref || ref.length > 80))
      return { error: "无法识别实验引用。请在当前对话中选择原实验。" };
    parent = sceneRecord(owner, chat, call.server, ref);
    if (!parent) return { error: "当前对话中没有匹配的实验版本，请先构建实验或引用已有实验。" };
    delete args.sceneRef;
    args.scene = JSON.parse(parent.scene);
    if (experiment?.id === parent.id && experiment.version && experiment.version !== args.scene.version)
      return { error: "所引用的读数与实验版本不一致，请重新选择原实验。" };
    if (!args.reset && experiment?.id === parent.id) {
      const defaults = JSON.parse(parent.defaults);
      const optional = JSON.parse(parent.optional_parameters || "{}");
      const keys = JSON.parse(parent.parameter_keys || "null");
      const changed = Object.entries(experiment?.values ?? {}).filter(([key, value]) =>
        (!keys || keys.includes(key)) && validParameter(defaults, optional, key, value) && value !== defaults[key]);
      args.changes = { ...Object.fromEntries(changed), ...args.changes };
    }
    const prepared = prepareRevision(args);
    if (prepared.error) return { repairCanvas: true, error: prepared.error };
    args = prepared.args;
  }
  const selection = matched
    ? { id: matched.confirmedQuestion, pages: matched.regions?.map((part) => part.page).slice(0, 12) ?? [],
        conditions: matched.conditions, target: matched.target }
    : parent?.evidence_selection && JSON.parse(parent.evidence_selection);
  return { call: { ...call, arguments: args }, parentId: parent?.id, selection };
}
