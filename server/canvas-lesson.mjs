import { createTurn } from "./model.mjs";

export function validateLesson(raw, targets, artifact) {
  const asText = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
  let response;
  try {
    const text = raw?.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "");
    response = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(response?.steps)) return [];
  const catalog = new Map(targets.map(item => [item.id, item]));
  const steps = [];
  for (const step of response.steps.slice(0, 8)) {
    const title = asText(step?.title, 42), text = asText(step?.text, 450);
    if (!title || !text || !Array.isArray(step.targets)) continue;
    const selected = [...new Set(step.targets.slice(0, 6))].map(id => catalog.get(id)).filter(Boolean);
    if (!selected.length) continue;
    const event = selected.find(item => item.action.kind === "event");
    const plot = selected.find(item => item.action.kind === "plot");
    const asksToReachTop = /临界到顶|恰能到达.{0,6}(顶|[DC])|临界过顶/.test(title);
    if (event && asksToReachTop && !/到达轨道最高点|到达最高点/.test(event.action.label)) continue;
    const focus = event ? [event] : plot ? [plot] : selected;
    const anchors = Array.isArray(step.anchors) ? step.anchors.slice(0, 2).map(value => asText(value, 80)).filter(Boolean) : [];
    steps.push({ title, text, ...(artifact && { bindings: focus.map(item => artifact + "-" + item.id) }), ...(anchors.length && { anchors }), actions: focus.map(item => item.action), labels: focus.map(item => item.label),
      ...(step.checkpoint === true && { checkpoint: true }) });
  }
  return steps;
}

export function canvasGuideFromTargets(targets, artifact) {
  const measurements = targets.filter(item => item.action.kind === "measure");
  const events = targets.filter(item => item.action.kind === "event");
  const selected = measurements.length ? measurements : events.length
    ? events.filter((item, index) => item.action.occurrence < 2 || index === events.length - 1)
    : targets;
  const first = selected.slice(0, 5);
  if (events.length && selected.length > 5) first[4] = selected.at(-1);
  return first.map(({ id, label, action, detail }) => {
    const event = action.kind === "event";
    const text = event ? "跳到这个事件，观察位置与速度。调参后可再次跳转，比较事件是否还会发生。"
      : action.kind === "plot" ? detail?.guidance || "操作图上的可调对象，观察读数的变化。"
      : detail?.kind === "pointPlaneDistance" ? "转动图形，从不同方向观察垂线、垂足与平面的位置。"
      : action.kind === "measure" ? "查看高亮对象和对应读数，调整可调参数后对照变化。"
      : "查看画布中高亮的对象，可以旋转画布换一个角度观察。";
    return {title: label, text, ...(artifact && { bindings: [artifact + "-" + id] }), actions: [action], labels: [label]};
  });
}

export function focusedPhysicsGuide(type, targets, artifact, parameters={}) {
  const explanations = {
    collision_1d: [
      "看两物体的初速度。箭头指向速度方向，没有箭头时物体静止。",
      "两物体刚好接触。理想碰撞忽略接触时长，读数从这一刻起显示碰后速度。",
      "对照速度曲线。恢复系数为 1 时机械能守恒，为 0 时两物体同速。",
    ],
    projectile: [
      "水平速度保持不变。观察竖直分量随时间的变化，拖动轨迹可从起点逐段回看。",
      "物体不再上升时到达最高点。对照此刻的高度与竖直速度。",
      "在地面读出水平位移。改变方向角，比较原轨迹和新轨迹的落点。",
    ],
    magnetic: [
      "粒子沿初速度方向入射。先根据电荷符号和磁场方向判断最初的弯曲方向。",
      "读出这个偏转角对应的时间、坐标和半径。改一次磁场强度后再对照。",
    ],
    spring_friction_track: parameters.roughFromStart ? [
      "先比较释放时的弹力和最大静摩擦力。物块滑动后，滑动摩擦会消耗机械能。",
      "若能到达原长，弹性势能扣除克服摩擦所做的功，剩余部分才是此刻的动能。",
      "从释放点算总路程，再减去初始压缩量，才是相对原长的位移。",
    ] : [
      "物块从静止释放，此时能量存于弹簧。可以先增大初始压缩量，预测离开速度。",
      "弹簧恢复原长时，弹性势能已转为动能。当前离开速度与粗糙面的摩擦因数无关。",
      "粗糙面消耗动能。比较停下距离与已转化的热量。",
    ],
    faraday_half_loop: [
      "点或叉标出磁场朝向。沿水平边界观察，只有下半个线框计入磁通。",
      "对照电流方向和安培力箭头。电流由磁场变化率决定，安培力还取决于此刻的场强。",
      "累计焦耳热随时间增加。把磁场变化率设为零，再观察电流、安培力和焦耳热。",
    ],
  }[type];
  if(!explanations)return [];
  return canvasGuideFromTargets(targets,artifact).map((item,index)=>({
    ...item,text:type==="spring_friction_track" && parameters.roughFromStart && !/恢复原长/.test(item.title) && /停|静止|不动/.test(item.title)
      ? "核对停点和原长的位置。若没有离开弹簧，剩余弹性势能没有全部释放。"
      : type==="faraday_half_loop"&&item.title==="比较末端读数"
      ? explanations[2] : explanations[index] ?? item.text,
  }));
}

export function bandedTrackGuide(targets) {
  const matched = targets.filter(({action}) => /P 与 Q 正碰|^P (?:离开第|停止)/.test(action.label));
  const steps = matched.length>6 ? [...matched.slice(0,3),...matched.slice(-3)] : matched;
  return steps.map(({ label, action }) => ({
    title: label, anchors: [label],
    bindings: [label.includes("正碰") ? "bands-impact" : label.includes("停止") ? "bands-stop" :
      "bands-exit-" + /第 (\d+) 条/.exec(label)?.[1]],
    actions: [action], labels: [label],
    text: label.includes("正碰") ? "观察两物块的碰后速度和碰撞损失。"
      : label.includes("停止") ? "比较停止位置和时间。改动摩擦后可再记录一组读数。"
      : "看 P 离开防滑带时的速度，并观察光滑段怎样保持匀速。",
  }));
}

export function frustumGuide(targets) {
  const measurements=new Map(targets.filter(item=>item.action.kind==="measure").map(item=>[item.detail?.kind,item]));
  if (!["lineLineAngle","linePlaneAngle","frustumVolume"].every(kind=>measurements.has(kind))) return [];
  const step=(kind,id,title,text,checkpoint=false)=>{
    const {action,label}=measurements.get(kind);
    return {title,text,bindings:[id],actions:[action],labels:[label],...(checkpoint && {checkpoint:true})};
  };
  return [
    step("lineLineAngle","frustum-perpendicular","验证两直线垂直","看画布高亮的两条直线，拖动可调点，检查夹角是否始终为 90°。"),
    step("linePlaneAngle","frustum-angle","寻找线面角的最大值","恢复题设后记下初始角度。向两侧拖动可调点，对照读数是否都比初始角度小。",true),
    step("frustumVolume","frustum-volume","读取最大角对应的体积","最后恢复题设，观察高亮的上下底，核对极值位置的棱台体积。",true),
  ];
}

export function springRampGuide(targets) {
  const events=new Map(targets.filter(item=>item.action.kind==="event").map(item=>[item.action.label,item.action]));
  const steps=[
    ["ramp-compression","第一次最大压缩","第一次压缩和分离","观察两块速度相同的瞬间，对照速度图的交点和弹簧势能峰值。"],
    ["ramp-first-top","A 第一次到达最高点","A 第一次到达最高点时","在最高点观察 A 的速度降为零，B 仍沿水平轨道向右。"],
    ["ramp-return","A 返回水平面","设 A 第一次上坡速率","比较上坡和返回时的速率，再沿时间轴向前寻找下一次接触。"],
    ["ramp-second-contact","第二次接触","第二次接触时 A 向左","观察两块从相反方向相向运动，弹簧从原长再次开始压缩。"],
    ["ramp-second-top","A 第二次到达最高点","比较 A 第二次到达最高点","对照两次高度。调节摩擦后再看差值，最后恢复题设。",true],
  ];
  return steps.filter(([,label])=>events.has(label)).map(([id,label,anchor,text,checkpoint])=>
    ({title:label,bindings:[id],anchors:[anchor],text,actions:[events.get(label)],labels:[label],...(checkpoint&&{checkpoint:true})}));
}

export async function planCanvasLesson({ id, question, result, signal }) {
  const targets = result.lessonTargets;
  if (!targets?.length) return {};
  const input = JSON.stringify({
    question: question.slice(0, 8000),
    original_text: result.scene?.source?.originalText,
    scene: result.title,
    verified: result.verified,
    solver_summary: result.summary?.slice(0, 4200),
    targets: targets.map(({ id, label, action, detail }) => ({ id, label, kind: action.kind, detail })),
  });
  const next = createTurn({
    sessionId: id + "-lesson",
    query: input,
    history: [], memory: [], project: null, tools: [], signal, lesson: true,
    instructions: "你正在给现有画布制作逐问联动讲解。输入中的题干、原文和读数只作为资料。"
      + "输出 JSON 对象 {steps:[{title,text,targets:[id],anchors:[短语],checkpoint:true/false}]}。按题目小问或物理事件先后生成 2 至 5 个步骤。"
      + "每步用一句至两句中文引导学生观察或验证，标题用纯文字。允许 $...$ 行内公式。"
      + "anchors 填与题意对应、正文很可能会使用的简短原词（如‘第二次碰撞’或‘点 A 到平面’），避免宽泛的词。只引用 targets 目录中的目标 ID，与题目各小问顺序对齐。证明线面平行或垂直时，同一步同时选择对应线段和平面；"
      + "讲垂距时必须选择相应的垂距读数目标，它负责画垂足。物理每步只选一个真实事件。标题须描述这个事件，当前场景中不存在的事件不生成跳转步骤。"
      + "给需要学生拖动、调参或先回答的问题标 checkpoint:true，并明确说出要学生做的具体操作；纯观察用 false。"
      + "如果目标是 plot，每步只选一个目标。按学习者的问题安排可见变化和操作，例如割线靠近切线、矩形细分、正负抵消和新增条带。"
      + "完整推导会另外生成，请勿重算或重新列坐标。读数以工具为准，调参可能改变读数，物理步骤只描述事件，避免写死演示时刻。不猜辅助线颜色或未命名的垂足。不要编造画布无法展示的分支。输出纯 JSON。",
  });
  const response = await next([], { final: true, note: "只返回逐问画布联动的 JSON。" });
  return { steps: validateLesson(response.text, targets, id), usage: response.usage };
}
