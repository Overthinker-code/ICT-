import { z } from "zod";
import { channelValue, motionProgram, railCoordinates } from "../labs/joints.mjs";
import { isSolid, rotationVisible } from "../labs/scene-audit.mjs";

const channel = z.enum(["angle", "travel", "amount", "x", "y", "width", "height"]);
const fields = {
  input: channel,
  output: channel,
  gain: z.number().finite().min(-10000).max(10000).refine((v) => Math.abs(v) >= 1e-7),
};
const named = z.string().trim().min(1).max(16);
const indexed = z.number().int().nonnegative().max(8);
function schema(ref, permitContacts) {
  const pair = { from: ref, to: ref };
  const types = ["mesh", "shaft", "rack"];
  if (permitContacts) types.push("contact", "separate");
  return z.discriminatedUnion("kind", [
    z.strictObject({ ...pair, kind: z.enum(types) }),
    z.strictObject({ ...pair, kind: z.literal("belt"), crossed: z.boolean().optional() }),
    z.strictObject({ ...pair, kind: z.literal("affine"), ...fields }),
  ]);
}
export const relationsSchema = z.array(schema(named, true)).max(12);
const saved = z.array(schema(indexed, false)).max(12);
const observable = new Set(["vessel","gauge","valve","lamp","wave","heat","arrow","cell","membrane"]);
const deformable = new Set(["spring","balloon","cell","air","cloud","drop","heat","wave","membrane","grains","root","stem","leaf"]);
const rad = Math.PI / 180;
const epsilon = 1e-7;
function invalid(message) { throw new RangeError(message); }
const inRange = (value, min, max) => Number.isFinite(value) && value >= min - epsilon && value <= max + epsilon;

export const relationHints = {
  shared:'顶层可加 "relations" 数组（最多12项）。from、to 都用物件原名。初值按首帧，move 只写主动量。同一输入可分支，禁止环和重复驱动同一量。',
  wheels:'轮系必须声明联动，例 {"kind":"mesh","from":"甲轮","to":"乙轮"}。定轴 wheel 宽高相等。外啮合 mesh 两轮外切、反向按半径比转。同轴 shaft 同心同向同角。带传动 belt 两轮分开，交叉带另加 "crossed":true。',
  rack:'齿轮齿条用 {"kind":"rack","from":"主动件","to":"从动件"}。一端是定轴圆轮，一端是沿固定导轨 slide 的长条 rod。齿条长边沿导轨，至轮心距离为半径，全程覆盖切点。',
  affine:'比例联动用 {"kind":"affine","from":"滑块","input":"travel","to":"表盘","output":"amount","gain":2}。输出改变量等于输入改变量乘 gain。可用 angle 顺时针度、travel 沿导轨有向距离、amount 百分量、x、y 和可形变物件的 width、height。长度按图纸单位，只表达已知比例。',
  contact:'全程贴面用 {"kind":"contact","from":"滑块","to":"支承面"}，全程不穿透用 separate。物件选 block、piston、wall、surface、rod、ball、seed、wheel 或 screen。斜面上方块与斜面同角度，中心到斜面中线的垂距为两厚度之和的一半。碰撞时单列接触一步再换向。',
};
const preserve = /\d|[°=<>≤≥%]|[一二三四五六七八九十百千万半两](?:米|毫米|厘米|度|倍|分之)|尺寸|比例|给定|题设|原图|图中|如图|照片|附件|上图|按图|原样|标注|不要改|保持原|不可改|已知|上次|先前|之前|刚才|沿用|偏离|间隙|距离|卡住|干涉|能否|是否|原有|测量|given|length|ratio|measured/i;

// Only snap a free, otherwise unconnected wheel to an explicitly declared
// contact. Never resize a pitch circle, move a support or invent topology.
function snapMesh(edge, all, actors, frames, links, question) {
  const { from, to } = edge;
  if (!question || preserve.test(question.normalize("NFKC")) || edge.kind !== "mesh" ||
      all.some((r) => r !== edge && (r.from === to || r.to === to)) ||
      links.some((l) => l.from === to + 1 || l.to === to + 1)) return;
  const first = frames[0].poses;
  if ([from,to].some((i) => {
    const a = actors[i];
    return a.shape !== "wheel" || a.pin || a.bar || a.slide || a.rope ||
      !frames.every(({ poses }) => [0,1,2,3].every((k) => poses[i][k] === first[i][k]));
  })) return;
  const name = actors[to].label;
  if (actors.some((a) => a.pin?.[0] === name || a.slide === name || a.bar?.includes(name) || a.rope?.includes(name))) return;
  const a = first[from], b = first[to], d = Math.hypot(b[0]-a[0], b[1]-a[1]);
  const delta = (a[2]+b[2])/2-d;
  if (d <= epsilon || Math.abs(delta) <= epsilon || Math.abs(delta) > Math.min(0.65, a[2]*.04, b[2]*.04)) return;
  const at = [0,1].map((k) => b[k] + (b[k]-a[k])*delta/d);
  for (const f of frames) f.poses[to] = [...at, ...f.poses[to].slice(2)];
  return { field:"mesh", label:name, from:b.slice(0,2), to:at };
}

export function prepareRelations(declarations, actors, frames, links, question) {
  const ids = new Map(actors.map((a,i) => [a.label,i]));
  const all = declarations.map((edge, i) => {
    const from = ids.get(edge.from), to = ids.get(edge.to);
    if (from == null || to == null || from === to)
      invalid("relations 第 " + (i+1) + " 项需要引用两个不同的物件原名。");
    return { ...edge, from, to };
  });
  const constraints = [], relations = [], changes = [];
  requireTransmission(question,actors,all);
  for (const edge of all) {
    if (edge.kind === "separate" || edge.kind === "contact") {
      if (![edge.from,edge.to].every((i) => isSolid(actors[i])))
        invalid("贴合或避让需要两个能确定实体轮廓的物件。");
      if (constraints.some((r) => [r.from,r.to].includes(edge.from) && [r.from,r.to].includes(edge.to)))
        invalid("同一对实体请只声明一次接触或避让关系。");
      constraints.push(edge);
    } else {
      const adjusted = snapMesh(edge, all, actors, frames, links, question);
      if (adjusted) changes.push(adjusted);
      relations.push(edge);
    }
  }
  return { relations, constraints, changes };
}

// An explicit request for a physical coupling cannot be fulfilled by two
// unrelated animations, even when their endpoint angles happen to match.
// Only assert a law when the requested coupling itself is unambiguous.
function requireTransmission(question,actors,all) {
  const q=String(question??"").normalize("NFKC");
  const has=kind=>all.some(r=>r.kind===kind);
  for(const clause of q.split(/[，,。；;！？!?\n]/)){
    if(/无需|不需|不带|不含|不要|不再|没有|未能|不能|脱开|分离|是否|能否|无法|(?<!不|无)打滑|内啮合|不啮合|without|slip/i.test(clause))continue;
    const rack=/齿条|rack\b/i.test(clause);
    if(rack&&/齿轮|啮合|推动|带动|传动|pinion/i.test(clause)&&!has("rack"))
      invalid("齿条与齿轮的联动尚未声明。请在 relations 用 rack 连接定轴轮与带 slide 的齿条。");
    if(!rack&&/啮合|齿轮组|齿轮传动|(?:两|双|一对|多级|[2-9])个?齿轮.{0,6}(?:传动|带动)|meshing gears|gear train/i.test(clause)&&!has("mesh"))
      invalid("外啮合必须在 relations 中用 mesh 连接两个外切圆轮，不能只手填转角。");
    if(/皮带传动|传动带|带传动|皮带.{0,12}(?:连接|带动|传递|带轮)|belt drive|crossed belt/i.test(clause)){
      if(!has("belt"))invalid("带传动必须用 relations 中的 belt 表示公切线及两轮的无滑移关系。");
      if(/(?<!不|未|非)交叉|(?<!un)crossed/i.test(clause)&&!all.some(r=>r.kind==="belt"&&r.crossed))
        invalid("交叉带两轮反向转动，需在 belt 关系中写 crossed 为 true。");
      if(/(?:不|未|非)交叉|开式|uncrossed|open belt/i.test(clause)&&!all.some(r=>r.kind==="belt"&&!r.crossed))
        invalid("开式带两轮同向转动，请把 belt 的 crossed 设为 false。");
    }
    if(/同轴/.test(clause)&&/轮|传动/.test(clause)&&actors.filter(a=>a.shape==="wheel").length>=2&&!has("shaft"))
      invalid("两个轮同轴传动应在 relations 中用 shaft 连接同心的定轴轮。");
  }
}

function constant(frames, id, fields) {
  return frames.every((f) => fields.every((k) => Math.abs(f.poses[id][k]-frames[0].poses[id][k]) < epsilon));
}

export function rackGeometry(poses, wheel, rack, base) {
  const rotor = poses[wheel], member = poses[rack], rail = poses[base];
  const angle = (member[4]-rail[4])*rad;
  const parallel = Math.abs(Math.sin(angle)) < epsilon;
  if (!parallel && Math.abs(Math.cos(angle)) > epsilon) invalid("齿条的长边要与导轨方向平行。");
  const length = member[parallel ? 2 : 3], thickness = member[parallel ? 3 : 2];
  const [contact, offset] = railCoordinates(rail, rotor);
  if (length <= thickness || Math.abs(Math.abs(offset)-(rotor[2]+thickness)/2) > 0.0016)
    invalid("齿条与轮缘须相切。轮心到导轨轴线的距离应等于轮半径加齿条半厚。");
  return { contact, offset, length, thickness };
}

// Validate the authored graph and also the version reopened from a saved
// scene. These checks do not rely on earlier audit results or frame samples.
export function relationModel(actors, frames, rope) {
  const model = frames[0], { poses, relations, joints = [], unitScale = 1 } = model;
  if (relations === undefined) return;
  if (!saved.safeParse(relations).success || !inRange(unitScale, .4, 1.31))
    invalid("relations 结构或图纸缩放系数无效。");
  const byPart = new Map(joints.map((j) => [j.part,j]));
  const rails = new Set(joints.filter((j) => j.kind === "slide").map((j) => j.base));
  const supports=new Set(joints.filter(j=>j.kind==="rocker").map(j=>j.base));
  const cranks=new Set();
  for(const j of joints)if(j.kind==="rocker"){
    const mount=byPart.get(j.driver);
    if(mount)supports.add(mount.base);
    if(!mount||!mount.kind||mount.kind==="pin")cranks.add(j.driver);
  }
  const locked = new Set(), destinations = new Set(), racks = [];
  const wheel = (id) => {
    const mount=byPart.get(id);
    if (actors[id].shape !== "wheel" || Math.abs(poses[id][2]-poses[id][3]) > epsilon ||
        !constant(frames,id,mount?[2,3]:[0,1,2,3]) ||
        mount && ((mount.kind&&mount.kind!=="pin") || mount.at.some(v=>v!==0) ||
        byPart.has(mount.base) || !constant(frames,mount.base,[0,1,2,3,4]) ||
        relations.some(r=>r.to===mount.base)))
      invalid("轮缘或同轴联动需要固定中心的圆形 wheel，宽高相同，不能平移或改变半径。");
    locked.add(id);
  };
  for (const [index,edge] of relations.entries()) {
    const { kind, from, to } = edge;
    if (!actors[from] || !actors[to] || from === to) invalid("联动端点索引无效。");
    if (kind === "affine") {
      if(edge.input==="travel"&&byPart.get(from)?.kind!=="slide"||
          edge.output==="travel"&&byPart.get(to)?.kind!=="slide")
        invalid("travel 只适用于已经声明 slide 的物件。");
      continue;
    }
    if (kind === "rack") {
      const forward = byPart.get(to)?.kind === "slide";
      const driver = forward ? from : to, rack = forward ? to : from;
      const guide = byPart.get(rack);
      if (guide?.kind !== "slide" || !["rod","block","piston"].includes(actors[rack].shape))
        invalid("rack 两端要分别是定轴轮和带 slide 的长条齿条。");
      wheel(driver);
      const shape = rackGeometry(poses, driver, rack, guide.base);
      racks.push({ index, wheel:driver, rack, base:guide.base, ...shape });
      continue;
    }
    wheel(from);
    wheel(to);
    const a = poses[from], b = poses[to], d = Math.hypot(a[0]-b[0],a[1]-b[1]);
    const sum = (a[2]+b[2])/2;
    if (kind === "mesh" && Math.abs(d-sum)>0.0016)
      invalid("mesh 外啮合需要两节圆外切，中心距应等于半径之和。");
    if (kind === "shaft" && d > epsilon) invalid("shaft 同轴轮的中心必须重合。");
    if (kind === "shaft" && Math.abs(a[2]-b[2]) < epsilon) invalid("两个同轴轮完全重合，需给出可分别辨认的轮廓。");
    if (kind === "belt" && d <= sum + epsilon) invalid("belt 的两只带轮需要分开，中心距应大于半径之和。");
  }
  const program = motionProgram(model);
  const obligations = [];
  for (const item of program) {
    for (const term of item.inputs) {
      const { from,to,input,output,start,end,gain } = term;
      if (![start,end,gain].every(Number.isFinite)) invalid("联动初值或倍率不是有限数值。");
      const writing = to + ":" + output;
      if (destinations.has(writing)) invalid("同一从动量只能有一个输入。");
      destinations.add(writing);
      for (const [id, field] of [[from,input], [to,output]]) {
        const actor = actors[id];
        if (field === "travel" && byPart.get(id)?.kind !== "slide")
          invalid("travel 只适用于已经声明 slide 的物件。");
        if (field === "amount" && !observable.has(actor.shape))
          invalid("amount 必须对应可观察的液面、开度、表针或强度。");
        if (field === "angle" && !rotationVisible(actor, poses[id]))
          invalid("圆形物件没有可辨认的转角，请用带标记的 wheel。");
      }
      const joint = byPart.get(to);
      if (rails.has(to) || supports.has(to) || (locked.has(to)||cranks.has(to)) && output !== "angle" ||
          rope && [rope.left,rope.right,rope.wheel].includes(to) ||
          (output === "width" || output === "height") && !deformable.has(actors[to].shape) ||
          (output === "x" || output === "y") && joint ||
          output === "angle" && joint?.kind && joint.kind !== "pin" ||
          output === "travel" && joint?.rod !== undefined)
        invalid("从动量已被装配约束决定或属于固定尺寸，不能重复驱动。");
      obligations.push(term);
    }
  }
  return { program, racks, obligations, unitScale };
}

// Compare the entered target at a changed step before the solver can mask a
// contradiction. Explicitly repeated correct coordinates are harmless.
export function checkAuthoredTargets(model, steps, frames, raw) {
  if (!model) return;
  for (let i=1; i<frames.length; i++) {
    for (const { to,output,toRail } of model.obligations) {
      if (!steps[i].move.some(([n]) => n === to+1)) continue;
      const v = channelValue(raw[i],to,output,toRail);
      const solved = channelValue(frames[i].poses,to,output,toRail);
      if (Math.abs(v-solved)>0.0016)
        invalid("第 " + (i+1) + " 步物件 " + (to+1) + " 手填的 " + output + " 与联动不符，请只改输入量。");
    }
  }
}

// Independent residuals: compare signed arc length, not the solver's gain.
// For a rack, independently require that the contact is on the finite bar.
export function relationResiduals(frame, poses, model) {
  const initial = frame.poses, delta = (i,k) => poses[i][k]-initial[i][k];
  const travel = (id, base) => {
    const a = initial[base][4]*rad;
    return delta(id,0)*Math.cos(a)+delta(id,1)*Math.sin(a);
  };
  const terms = (id, field) => {
    if (field === "travel") return travel(id,frame.joints.find((j)=>j.part===id).base)/model.unitScale;
    const index = ["x","y","width","height","angle","amount"].indexOf(field);
    return delta(id,index)/(index<4?model.unitScale:1);
  };
  return frame.relations.map((edge,index) => {
    const { from, to, kind } = edge;
    let error, change;
    if (kind === "affine") {
      change = terms(from,edge.input);
      error = Math.abs(terms(to,edge.output)-change*edge.gain);
    } else if (kind === "rack") {
      const { wheel,rack,base,contact,offset,length } = model.racks.find((r)=>r.index===index);
      const arc = rad*poses[wheel][2]*delta(wheel,4)/2;
      const displacement = travel(rack,base);
      const [q] = railCoordinates(poses[base],poses[rack]);
      change = from===wheel ? arc : displacement;
      error = Math.max(Math.abs(displacement-Math.sign(offset)*arc), Math.abs(contact-q)-length/2);
    } else {
      change = delta(from,4);
      if (kind === "shaft") error = Math.abs(change-delta(to,4));
      else {
        const sign = kind === "mesh" || edge.crossed ? -1 : 1;
        error = Math.abs(poses[from][2]*change-sign*poses[to][2]*delta(to,4))*rad/2;
      }
    }
    return { from,to,error,change };
  });
}
