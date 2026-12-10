// The reference describes the physical problem. Missing SI magnitudes are expected
// when an experiment is constructed in dimensionless coordinates.
const unresolved = /看不清|无法辨认|辨认不了|模糊|遮挡|缺少题干|互相矛盾|图文不一致|场区不清楚/;

function parallelFieldQuestion(args, statement) {
  const p = args.parameters || {};
  const directionName = /(?:电场(?:力)?|E\s*场|场强)(?:的)?\s*方向/i;
  const notes = args.source?.uncertainties || [];
  const restInference = notes.find(note => directionName.test(note) && /从静止|由静止|从 O 点静止|向(?:下|右)加速/.test(note));
  const fromRest = /由静止|从静止|静止释放|初(?:速度|速).{0,5}(?:为零|为\s*0|=\s*0)/.test(statement);
  const vertical = /电场[\s\S]{0,75}上边界|上边界[\s\S]{0,28}(?:静止|释放)/.test(statement) && /磁场[\s\S]{0,75}下边界|下边界.{0,24}相切/.test(statement);
  const tangent = /(?:下|远端|右侧)边界.{0,14}(?:相切|恰好接触)|相切.{0,14}(?:下|远端|右侧)边界/.test(statement);
  const supported = fromRest && vertical && tangent && /匀强电场/.test(statement) && /匀强磁场/.test(statement)
    && !/梯形|斜边|重力不可忽略|斜向|斜射/.test(statement);
  const extracted = p.vertical === 1 && (p.vx ?? 0) === 0 && restInference && /相切/.test(statement);
  if ((!supported && !extracted && args.fieldConstraint !== "far_tangency_from_rest") ||
      /(?:把|将|令).{0,8}(?:场强|电场|磁场).{0,8}(?:改为|改成|设为)/.test(statement)) return;
  const mixedFields = /(?:叠加|复合|重叠|同时存在)的?(?:匀强)?(?:电|磁)场/.test(statement);
  if (mixedFields || (!supported && [p.vx, p.vy, p.ey].some(value => (value ?? 0) !== 0))) return;
  const q = /带负电|(?:电荷量|电量).{0,5}[−-]\s*q/i.test(statement) ? -Math.abs(p.charge) : p.charge;
  const b = /磁场[^。；\n]{0,18}(?:纸面)?向里/.test(statement) ? -Math.abs(p.field) : p.field;
  const equalWidth = /(?:宽度|场区宽度)均为|(?:电场|两区).{0,12}(?:等宽|宽度相等)/.test(statement);
  const electricWidth = p.eWidth ?? (equalWidth ? p.bWidth : undefined);
  const magneticWidth = equalWidth ? electricWidth : p.bWidth;
  const adjoining = /相邻|紧邻|上[、,]下宽度均为.{0,15}匀强电场.{0,10}匀强磁场/.test(statement) &&
    !/无场区|无场段|间隔|间隙/.test(statement);
  const gap = adjoining ? 0 : p.gap ?? 0;
  if (![p.mass, q, b, electricWidth, magneticWidth, gap].every(Number.isFinite)
      || !(p.mass > 0 && q && b && electricWidth > 0 && magneticWidth > 0 && gap >= 0)) return;

  const omega = Math.abs(q*b/p.mass);
  const entrySpeed = omega*magneticWidth;
  const electricField = p.mass*entrySpeed**2/(2*q*electricWidth);
  const down = vertical || p.vertical === 1;
  const explicitField = /匀强电场(?:的?方向|竖直)?(?:是|为)?\s*(向上|向下)/.exec(statement)?.[1];
  if (down && explicitField && (electricField > 0) !== (explicitField === "向下")) return;
  const contactTime = (2*electricWidth+gap)/entrySpeed+Math.PI/(2*omega);
  if (!Number.isFinite(contactTime) || contactTime > 60 || Math.abs(electricField)>1e5) return;
  args.parameters = {...p, charge:q, field:b, vx:0, vy:0, ex:electricField, ey:0,
    eWidth:electricWidth,bWidth:magneticWidth,gap,vertical:Number(down),duration:Math.max(p.duration ?? 0, Math.min(60, contactTime*1.08))};
  if (!args.source) return;
  const uncertainty = args.source.uncertainties || [];
  const scaleNotes = uncertainty.filter(item => /^(?:本图)?(?:演示|展示)(?:用|采用|取|参数取)|^(?:以上|这些|所取)数值仅用于/.test(item) && !unresolved.test(item));
  const derivedDirection = item => directionName.test(item) &&
    /未(?:直接|明确)?标(?:注|出)|没(?:有)?标(?:注|出)|(?:没有|未)给出|推得|推出|判断|因此|故|可知/.test(item) && !unresolved.test(item);
  args.source = {...args.source, uncertainties:uncertainty.filter(item => !scaleNotes.includes(item) &&
    !derivedDirection(item)),
    ...(!args.source.scaleNote && scaleNotes.length && {scaleNote:scaleNotes[0]})};
}


export function parallelFieldExplanation(parameters, events, statement, query) {
  const source = statement.normalize("NFKC");
  const asksField = /[求问](?:[\s(（)）1①:：.;；]|匀强|电场|的){0,28}场强/.test(source);
  const asksTime = /(?:从.{0,9}(?:点|边界)|由静止).{0,20}(?:运动到|到达|到|至).{0,15}(?:时间|用时)/.test(source);
  if (!asksField || !asksTime || !/匀强电场/.test(source) || !/匀强磁场/.test(source) ||
      !/静止释放/.test(source) || !/相切/.test(source) || /\([3-9]\)|[（(][3-9][）)]|[③④⑤]/.test(source) ||
      /比较|对比|假如|如果|变式|拓展|再求|反向|改成|改为/.test(query) ||
      parameters.vx !== 0 || parameters.vy !== 0 || parameters.ey !== 0 || parameters.ex * parameters.charge <= 0 ||
      !events.some(event => event.label === "与磁场远端边界相切")) return;
  const equal = /宽度均为\s*2\s*d\b/.test(source) && parameters.gap === 0;
  const direction = parameters.vertical
    ? (parameters.charge < 0 ? "竖直向上" : "竖直向下")
    : (parameters.charge < 0 ? "沿分区法线指向出发侧" : "沿分区法线指向磁场");
  const prefix = equal ? "设题目中电荷量的大小为 $|q|$。两场区的宽度均为 $2d$，相邻排列。"
    : "设电场宽度为 $w_E$，磁场宽度为 $w_B$，两场区间的无场段长度为 $L$。相邻时 $L=0$。";
  return [
    prefix,
    "## （1）电场强度",
    "粒子从静止出发，沿边界法线加速。进入磁场后，初速度垂直于边界，圆心落在入射边界上。轨迹恰好与远边界相切，因此轨道半径等于磁场宽度。",
    equal ? String.raw`$$r=2d,\qquad |q|vB=\frac{mv^2}{r},\qquad v=\frac{2|q|Bd}{m}.$$`
      : String.raw`$$r=w_B,\qquad v=\frac{|q|B w_B}{m}.$$`,
    "电场力做的功等于入磁场前获得的动能，因此",
    equal ? String.raw`$$|q|E(2d)=\frac12 mv^2,\qquad \boxed{E=\frac{|q|B^2d}{m}}.$$`
      : String.raw`$$|q|Ew_E=\frac12 mv^2,\qquad \boxed{E=\frac{|q|B^2w_B^2}{2mw_E}}.$$`,
    "电场方向为**" + direction + "**，电场力使粒子朝磁场加速。",
    "## （2）从释放到相切的时间",
    "电场内从静止做匀加速运动，平均速率为 $v/2$；磁场内从入射到相切转过四分之一圆。",
    equal ? String.raw`$$t_E=\frac{2d}{v/2}=\frac{2m}{|q|B},\quad t_B=\frac{\pi m}{2|q|B},\quad \boxed{t=\frac{(4+\pi)m}{2|q|B}}.$$`
      : String.raw`$$t_E=\frac{2w_E}{v},\quad t_L=\frac{L}{v},\quad t_B=\frac{\pi m}{2|q|B},\quad \boxed{t=\frac{2w_E+L}{v}+\frac{\pi m}{2|q|B}}.$$`,
    "在画布时间条点击“进入磁场区”和“与磁场远端边界相切”，再拖动粒子检查相切处的速度方向。上式保留原题符号，画布可用等比数值演示。",
  ].join("\n\n");
}

export function physicalQuestion(call, query, source) {
  if (call.server !== "physics" || call.name !== "physics_build") return;
  const args = call.arguments;
  const evidence = source ?? args.source;
  const text = [evidence?.originalText, evidence?.figure, ...(evidence?.known || []), query]
    .filter(Boolean).join(" ").normalize("NFKC");
  if (args.type === "field_stages") {
    const statement = [evidence?.originalText, evidence?.question, ...(evidence?.known || []), query].filter(Boolean).join(" ").normalize("NFKC");
    parallelFieldQuestion(args, statement);
  }
  if (args.type === "mechanics_track" && Array.isArray(args.rig?.bodies)) {
    const points = new Set([...text.matchAll(/质点\s*([A-Za-z][A-Za-z0-9_]*)/gu)].map((match)=>match[1].toLowerCase()));
    const allPoints = /(?:均|都|可|看成|视为|视作|作为|当作|按).{0,8}质点|忽略.{0,8}(?:物体尺寸|物体大小|滑块大小|小球大小)/.test(text);
    args.rig = { ...args.rig, bodies: args.rig.bodies.map((body)=> {
      if (!body || typeof body !== "object" || (!allPoints && !points.has(String(body.id).toLowerCase()) && !/质点/.test(body.label ?? ""))) return body;
      const { radius, ...point } = body;
      return point;
    }) };
  }
  if (args.type === "field_stages" && /梯形.{0,10}(?:匀强)?磁场|磁场.{0,10}(?:梯形|斜边)/.test(text) &&
      !/只看.{0,12}(?:直边|竖直边界)|改成.{0,8}(?:直边|矩形)/.test(query || "")) {
    args.source = { ...args.source, uncertainties: [
      "原题含斜边磁场，当前分区场求解器按平行竖直边界计算。应保留原题边界并用文字或静态示意说明，不能用这个画布模拟原题轨迹。",
    ] };
  }
  const clarification = /看不清|无法辨认|不确定是|辨认不了|遮挡|方向不明|缺少题干|需要确认.{0,8}(?:装置|连线|接点)/;
  const limits = {
    spring_vertical_track: /(?:恰好|恰能).{0,18}(?:最高点|到顶)|(?:弹力|支持力).{0,6}(?:为零|=\s*0)|(?:数值|半径|压缩量).{0,22}(?:未给|未提供|只有符号|临界过程示意)/,
    landing_momentum: /(?:OP|OM|ON).{0,32}(?:未给|没有给|未提供|实测)|(?:示意|无量纲)/,
    water_jet_scaled: /(?:符号|归一化|无量纲|尺度示意)/,
    spring_rebound_scaled: /(?:符号|归一化|无量纲|尺度示意)/,
    induction_same_landing: /(?:符号|归一化|无量纲|尺度示意)/,
  };
  const mentionsSpring = /弹簧/.test(text);
  const mentionsGroundBounce = /(?:地面|触地).{0,45}(?:碰撞|弹起|反弹)|碰撞后.{0,45}(?:反弹|弹起)/.test(text);
  const symbolic = /E\s*_?\s*\{?[pP]\}?/.test(text) &&
    /(?:最大高度|反弹高度)[^。；，]{0,15}(?:\$?\s*h\b)/.test(text);
  const changed = /假设|取值|代入|例如|示例|演示值|设定|改(?:成|为)|替换|变式/.test(query || "") ||
    /\d\s*(?:kg|J)\b/.test(text);
  if (source && mentionsSpring && mentionsGroundBounce && symbolic && !changed &&
      ["spring_launch", "spring_rebound", "spring_rebound_scaled"].includes(args.type)) {
    const direction = /(?:垂直于地面|竖直速度)[^。；]{0,130}/.exec(text)?.[0] || "";
    const ratio = /(?:\\frac\s*\{(\d+)\}\s*\{(\d+)\}|(\d+)\s*[⁄∕/]\s*(\d+))/.exec(direction);
    const restitution = ratio ? Number(ratio[1] || ratio[3])/Number(ratio[2] || ratio[4]) : undefined;
    if (Number.isFinite(restitution) && restitution > 0 && restitution <= 1) {
      args.type = "spring_rebound_scaled";
      args.parameters = { restitution };
      // The original time is symbolic. Keep a request for the default phase unless explicit units were confirmed.
      if (!/t\s*\/\s*T|无量纲时刻/.test(query || "")) delete args.time;
    }
  }
  if (args.type === "spring_vertical_track" &&
      /恰(?:好能够?|能).{0,15}(?:最高点|到顶)/.test(text) &&
      !/外侧|穿在|环形套管|细管|刚性杆/.test(text)) {
    const p = args.parameters || {};
    if (p.energyRatio === undefined && p.critical === undefined) args.parameters = { ...p, critical: 1 };
  }

  if (args.type === "landing_momentum" &&
      /平均落点|落点.{0,18}(?:动量|碰撞)/.test(text) && !changed &&
      !/\d(?:\.\d+)?\s*(?:cm|mm|kg|克|米|m)\b/i.test(text)) {
    const { landingGroup } = args.parameters || {};
    if (!args.points?.length) args.parameters = landingGroup === undefined ? {} : { landingGroup };
  }
  if (args.type === "water_jet" && /(?:均为符号|都是符号|只有字母|没有具体数值)/.test(text) && !changed) {
    args.type = "water_jet_scaled";
    args.parameters = { direction: args.parameters?.direction === -1 ? -1 : 1 };
  }
  if (["water_jet", "water_jet_scaled"].includes(args.type)) {
    const drawing = source?.originalText || source?.figure || query || "";
    const left = /(?:水柱|出水|喷水|喷口|落点|管口)[^。；，]{0,22}(?:向左|朝左|左下|在左侧)/.test(drawing);
    const right = /(?:水柱|出水|喷水|喷口|落点|管口)[^。；，]{0,22}(?:向右|朝右|右下|在右侧)/.test(drawing);
    if (left !== right) args.parameters = { ...args.parameters, direction: left ? -1 : 1 };
  }
  const rule = limits[args.type];
  if (rule && Array.isArray(args.source?.uncertainties)) {
    args.source = { ...args.source, uncertainties: args.source.uncertainties.filter((item) =>
      typeof item !== "string" || clarification.test(item) || !rule.test(item)),
    };
  }
}
