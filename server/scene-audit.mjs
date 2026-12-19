import { frameAt, guideEnvelope } from "../labs/workshop.mjs";
import { anchorFits, jointResiduals } from "../labs/joints.mjs";
import { verifyParallel } from "./workshop-parallel.mjs";
import { verifyRope } from "./workshop-rope.mjs";
import { relationModel, relationResiduals } from "./workshop-relations.mjs";
import { checkTravel, turnRequest } from "./workshop-travel.mjs";
import { certifyClearance } from "./workshop-clearance.mjs";
import { assemblyIssue } from "./workshop-assembly.mjs";
import {
  gapOf,
  isSolid,
  isVisible,
  overlapOf,
  rigidShapes,
  rotationVisible,
  silhouette,
  visibleChange,
} from "../labs/scene-audit.mjs";

const shapes = new Set(
  "pipe block ball vessel piston valve wheel fan rod spring lamp surface wall cloud leaf cell drop heat wave boat car person lens balloon gauge screen arrow box membrane air bottle hand arc grains funnel root stem seed soil".split(
    " ",
  ),
);
const linkKinds = new Set(["rod", "wire", "pipe", "flow", "ray", "spring", "dash", "force"]);
const index = (n, count) => Number.isInteger(n) && n >= 0 && n < count;
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const local = (p) => point(p) && p.every((n) => Math.abs(n) <= 1);
const rigidDecoration = /指针|标记|标志|刻度|螺帽|销钉|接头|轴心|轮心|轴承|铰点|触点|徽标/;
const layerIntent = /前景|背景|遮挡|投影|前后叠放|叠在一起|同轴|沿视线|从侧面重叠|剖面重叠/;
const durableContact = /始终|一直|持续|保持|全程/;
const absentContact =
  /不再|未(?:曾|能)?|尚|无接触|没有|不接触|不(?:会|与|跟|同|应|必|一定|直接).{0,12}(?:触|碰|贴)|悬在|上方|下方|附近|将要|即将|未必|若|如果|之前|接触前|避免|分离|脱离|松脱|远离|离开|可能|能否|是否|之后/;
const touches = /紧贴|贴合|贴住|贴着|贴在|贴靠|抵住|顶住|压住|接触|相撞|撞到|正碰|碰到|落在.+[上面]/;
const explanations = {
  "uncertain-clearance": [
    "在相邻两步之间，无法确认两个实体全程满足贴合或避让要求。",
    "核对接触边、运动方向和间隙，必要时补上能确定转动路径的中间位置。",
  ],
  "invalid-conditions": [
    "场景缺少已声明的运动条件或约束。",
    "重新生成完整装配，保留导轨、铰点、运动范围及所有联动关系。",
  ],
  "rope-gap": [
    "两侧绳段、固定轮或轮缘弧长不满足定长绳约束。",
    "两载荷须沿轮缘切线等距反向运动，轮缘弧长应与绳端位移相等。",
  ],
  "parallel-gap": [
    "平行机构的支点或承载件两端未同时闭合。",
    "固定两个上支点，保持两杆等长、同向转动并接住承载件两端。",
  ],
  "transfer-gap": [
    "活塞位置、阀门开闭或容积变化与液体转移过程不符。",
    "核对每个行程内的阀门方向、活塞底面和三处液体的总体积。",
  ],
  "suspension-gap": [
    "悬绳偏离了吊臂末端，或没有保持竖直。",
    "固定吊臂一端，把竖直定长绳的两端分别接到吊臂和重物。",
  ],
  "invalid-relation": [
    "联动的端点、输入量、几何条件或传动顺序无效。",
    "核对轮缘、轴心、齿条和量值类型。每个从动量只允许一个上游输入。",
  ],
  "relation-gap": [
    "从动量不满足已声明的比例、方向或接触位置。",
    "只调整独立输入，让从动件按首帧的相对关系运动，并检查有效行程。",
  ],
  "idle-relation": [
    "联动输入在演示中没有变化。",
    "为输入量提供不同的关键位置，检查输入与从动件的对应关系。",
  ],
  "idle-drive": [
    "连杆装配的输入、连接杆和从动件全程静止。",
    "给驱动件添加真实的运动，或把它接入上游传动。不能只移动无关物件。",
  ],
  "wrong-direction": [
    "明确写出的运动方向与实际轨迹相反。",
    "按画面坐标核对这一步中的实际位移。向下为正，转角顺时针为正。",
  ],
  "reading-mismatch": [
    "说明中写出的角度或百分数与复算值不符。",
    "区分相对起点和相邻两步的变化量，也可以省去手填的读数。",
  ],
  "stored-pose": [
    "保存的姿态与实际装配约束不一致。",
    "保留原有长度和支点，重新求出从动件的每个关键位置。",
  ],
  "invalid-scene": [
    "场景结构、索引或几何数据不完整。",
    "核对 actors、frames 的数量和顺序。每个物件在每帧须有一组有限的六项姿态。",
  ],
  "invalid-joint": [
    "约束引用不合法、出现循环或多个约束争用一个子件。",
    "核对每个约束的父件、子件和局部锚点。先固定支座，再连接被驱动的部件。",
  ],
  infeasible: [
    "该进度的约束没有可用的几何解。",
    "让驱动锚点在整个行程内都能到达导轨。调整支座位置、杆长或行程终点。",
  ],
  "joint-gap": ["铰接点在运动中分开。", "用同一对局部锚点建立 pin。保留支座位置，让子件随角度求出中心。"],
  "rail-gap": [
    "滑块偏离导轨轴线或超出有效行程。",
    "核对导轨宽度、方向及两端位置，使整段运动的滑块中心位于导轨内。",
  ],
  "bar-gap": [
    "定长连接杆的端点没有同时接到驱动件和滑块。",
    "核对驱动锚点与滑块端点，按真实杆长布置两者，并保持同一装配分支。",
  ],
  "nonfinite-frame": [
    "播放到此处出现无效姿态。",
    "检查相邻两步的角度、尺寸和约束可行性，确保中间姿态可以求解。",
  ],
  "out-of-frame": [
    "可见部件越出了 100 × 60 的画面。",
    "为整个转动或平移轨迹留出余量，整体移近画面中心或等比缩小装置。",
  ],
  "route-outside": ["连线的中间折点越出画面。", "把 via 折点移回画布并复核线路两端。"],
  "rigid-resize": [
    "刚性部件在运动中改变了自身尺寸。",
    "保留首帧的宽高，用中心位置和转角表达运动。需要伸长的部件应声明为弹性或伸缩构件。",
  ],
  "stretching-link": [
    "刚性连杆的一段在播放时改变长度。",
    "保持连接点间的距离。铰接运动应表示两个锚点，表示信号或作用方向时请选对应的连接类型。",
  ],
  "missing-contact": [
    "讲解或机构约束规定的接触处存在可见间隙。",
    "沿接触面的法向调整位置，让两个真实边缘在接触阶段相接，并复核前后阶段。",
  ],
  "rim-penetration": ["制动片越过轮圈表面。", "沿法向移出制动片，使夹紧终点的边缘刚好接触轮圈。"],
  penetration: [
    "需接触或分开的实体在同一位置深度相交。",
    "调整运动路径或接触阶段，保持相切或分开的间距。实际分层的部件应明确支承或套接关系。",
  ],
  "hidden-part": [
    "两个独立实体在整个演示里几乎完全重合，难以分别识别。",
    "将独立物件分开。若它们实际同轴或套接，应明确其装配关系、轮廓或剖面。",
  ],
  "possible-overlap": [
    "两个独立物件的投影在局部阶段高度重合。",
    "核对这是否是有意的遮挡。需要同时辨认时，可调整视角或图层。",
  ],
  "no-motion": [
    "没有测到可见的运动、形变、状态变化或分步传递。",
    "至少改变一个实际起作用的坐标、角度或物理量。静态传递演示应依次选中真实流路上的部件。",
  ],
  "claimed-motion": [
    "本阶段描述该物件运动，但其可见姿态保持不动。",
    "把这一步的 move 绑定到所描述的物件，并改变能被看见的属性。",
  ],
};
const fixedNumber = (n) => Number(n.toFixed(2));
const validPose = (p) =>
  Array.isArray(p) &&
  p.length === 6 &&
  p.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) &&
  p[2] > 0 &&
  p[3] > 0 && Math.abs(p[4]) <= 2880 &&
  p[5] >= -1e-7 && p[5] <= 100 + 1e-7;

function validInput(input) {
  const { actors, frames, links } = input ?? {};
  if (
    !Array.isArray(actors) ||
    actors.length < 2 ||
    actors.length > 9 ||
    !Array.isArray(frames) ||
    frames.length < 2 ||
    frames.length > 6 ||
    !Array.isArray(links) ||
    links.length > 12
  )
    return false;
  if (
    !actors.every(
      (a, i) =>
        a &&
        shapes.has(a.shape) &&
        typeof a.label === "string" &&
        a.label.length > 0 &&
        a.label.length <= 32 &&
        [a.contact, a.rim, a.inlet].every(
          (target) => target === undefined || (index(target, actors.length) && target !== i),
        ) &&
        (!a.masonry || a.shape === "arc"),
    )
  )
    return false;
  if (new Set(actors.map((a) => a.label)).size !== actors.length) return false;
  if (
    !frames.every(
      (f) =>
        f &&
        Array.isArray(f.poses) &&
        f.poses.length === actors.length &&
        f.poses.every(validPose) &&
        (f.label === undefined || (typeof f.label === "string" && f.label.length <= 80)) &&
        (f.text === undefined || (typeof f.text === "string" && f.text.length <= 500)) &&
        (f.focus === undefined || index(f.focus, actors.length)),
    )
  )
    return false;
  return links.every(
    (l) =>
      l &&
      Number.isInteger(l.from) && Number.isInteger(l.to) &&
      index(l.from - 1, actors.length) &&
      index(l.to - 1, actors.length) &&
      l.from !== l.to &&
      linkKinds.has(l.kind) &&
      (l.via === undefined || (Array.isArray(l.via) && l.via.length <= 5 && l.via.every(point))),
  );
}
function validJoints(joints, actors, frames) {
  const count=actors.length;
  if (!Array.isArray(joints) || joints.length > count * 2) return false;
  const needs = Array.from({ length: count }, () => []),
    children = new Set();
  for (const j of joints) {
    if (
      !j ||
      !index(j.base, count) ||
      !index(j.part, count) ||
      j.base === j.part ||
      children.has(j.part) ||
      ![undefined, "pin", "slide", "rocker", "bar"].includes(j.kind) ||
      !local(j.on) ||
      !local(j.at)
    )
      return false;
    children.add(j.part);
    needs[j.part].push(j.base);
    if (j.kind === "bar") {
      const targetGeometry = j.targetAt === undefined ? index(j.rail, count) : local(j.targetAt);
      if (!index(j.target, count) || j.target === j.part || !targetGeometry || ![1, -1].includes(j.sign))
        return false;
      needs[j.part].push(j.target);
    }
    if (j.kind === "rocker" || (j.kind === "slide" && (j.driver !== undefined || j.rod !== undefined))) {
      if (!index(j.driver, count) || !index(j.rod, count) || !local(j.driveAt) || ![1, -1].includes(j.sign))
        return false;
      needs[j.part].push(j.driver);
    }
  }
  const done = new Set(),
    visiting = new Set();
  function visit(i) {
    if (done.has(i)) return true;
    if (visiting.has(i)) return false;
    visiting.add(i);
    if (needs[i].some((j) => !visit(j))) return false;
    visiting.delete(i);
    done.add(i);
    return true;
  }
  if (!needs.every((_, i) => visit(i))) return false;
  const byPart = new Map(joints.map((j)=>[j.part,j]));
  const fixed=(id,keys)=>frames.every((f)=>keys.every((k)=>Math.abs(f.poses[id][k]-frames[0].poses[id][k])<1e-8));
  const equal=(a,b)=>a?.[0]===b?.[0]&&a?.[1]===b?.[1];
  const seen=new Set();
  for (const j of joints) {
    if (needs[j.part].some((n)=>byPart.has(n)&&!seen.has(n))) return false;
    seen.add(j.part);
    for(const [id,xy] of [[j.base,j.on],[j.part,j.at]])
      if(frames.some(f=>!anchorFits(actors[id],f.poses[id],xy)))return false;
    const [,,w,h]=frames[0].poses[j.part],rail=frames[0].poses[j.base];
    if (j.kind==="slide" && (byPart.has(j.base)||!fixed(j.base,[0,1,2,3,4])||!fixed(j.part,[2,3,4])||
        !["surface","rod","wall","pipe"].includes(actors[j.base].shape)||rail[2]<=rail[3]||
        !equal(j.on,[0,0])||!equal(j.at,[0,0]))) return false;
    if (j.kind==="rocker" && (byPart.has(j.base)||!fixed(j.base,[0,1,2,3,4])||!fixed(j.part,[2,3])||
        !Number.isFinite(j.reference)||typeof j.wind!=="boolean"||actors[j.part].shape!=="rod"||
        !(w>h?Math.abs(j.at[0])===1&&j.at[1]===0:h>w&&Math.abs(j.at[1])===1&&j.at[0]===0))) return false;
    if(j.kind==="bar"){
      const t=byPart.get(j.target);
      if(actors[j.part].shape!=="rod"||w<=h||!t||t.rod!==j.part||t.driver!==j.base||t.sign!==j.sign||!equal(t.driveAt,j.on)||
        !equal(j.at,[-1,0])||!fixed(j.part,[2,3]))return false;
      if(t.kind==="slide"?(j.rail!==t.base||j.targetAt!==undefined):
        t.kind!=="rocker"||!equal(j.targetAt,[-t.at[0],-t.at[1]]))return false;
    }else if(j.rod!==undefined) {
      const link=byPart.get(j.rod);
      if(link?.kind!=="bar"||link.target!==j.part)return false;
    }
  }
  return true;
}
const linkKey = (i, j) => (i < j ? i + "," + j : j + "," + i);
function familyPairs(joints, count) {
  const roots = Array.from({ length: count }, (_, i) => i);
  function root(i) {
    while (roots[i] !== i) i = roots[i];
    return i;
  }
  for (const j of joints) {
    roots[root(j.part)] = root(j.base);
    if (j.kind === "bar") roots[root(j.target)] = root(j.part);
  }
  return (i, j) => root(i) === root(j);
}

// Only assert contact when both endpoints are specifically named, or when the
// assembly declares it. A pipe, arrow, line crossing or common focus is not a contact.
export function assertedContacts(text, actors) {
  const contacts = [];
  for (const phrase of String(text ?? "").split(/[，,。；;！？!?\n]/)) {
    if (!touches.test(phrase) || absentContact.test(phrase)) continue;
    const named = actors.flatMap((a, i) => (phrase.includes(a.label) && isSolid(a) ? [i] : []));
    if (named.length === 2) contacts.push({ ids: named, continuous: durableContact.test(phrase) });
  }
  return contacts;
}

const travelContact = /相撞|碰撞|撞击|不得穿透|不能穿透|不重叠|不得重叠|不可穿过|不能穿过|撞到|碰到|抵住|顶住|不许穿过|避免穿透|不得相交/;

// Keep only structured, bounded obligations. The user's text is not
// needed to recheck a saved demonstration or to recover its geometry.
export function workshopConditions(input,question,declared=[],turn) {
  const {actors,frames}=input;
  const pairs=[];
  const contacts=assertedContacts(question,actors);
  for(const {ids:[from,to],continuous} of contacts)if(continuous){
    const ids=[from,to];
    const joined=frames[0].joints?.some(j=>ids.includes(j.part)&&(ids.includes(j.base)||ids.includes(j.target)));
    pairs.push({kind:"contact",from,to,...(!joined&&{strict:true})});
  }
  const solids=actors.flatMap((a,i)=>isSolid(a)&&!rigidDecoration.test(a.label)?[i]:[]);
  for(const clause of String(question??"").split(/[，,。；;！？!?\n]/)){
    const kind=travelContact.test(clause)?"separate":layerIntent.test(clause)?"layer":null;
    if(!kind)continue;
    const named=solids.length===2?solids:solids.filter(i=>clause.includes(actors[i].label));
    if(named.length===2)pairs.push({kind,from:named[0],to:named[1]});
  }
  for(const r of declared)pairs.push({...r,strict:true});
  const distinct=new Map(pairs.map(r=>[r.kind+"-"+linkKey(r.from,r.to),r]));
  return {version:1,joints:frames[0].joints?.length??0,relations:frames[0].relations?.length??0,
    rope:!!input.rope,parallel:!!input.parallel,pairCount:distinct.size,pairs:[...distinct.values()],...(turn&&{turn})};
}
function validConditions(input) {
  const c=input.conditions, n=input.actors.length;
  if(![undefined,"transfer","hanging"].includes(input.assembly))return false;
  if(c===undefined)return true; // Older scenes did not record obligations.
  return c?.version===1 && c.joints===(input.frames[0].joints?.length??0) &&
    (c.assembly===undefined||c.assembly===input.assembly) &&
    c.relations===(input.frames[0].relations?.length??0) &&
    c.rope===!!input.rope && c.parallel===!!input.parallel &&
    Array.isArray(c.pairs) && c.pairs.length<=108 &&
    (c.pairCount===undefined||c.pairCount===c.pairs.length)&&
    c.pairs.every(r=>r&&["contact","separate","layer"].includes(r.kind)&&(r.strict===undefined||r.strict===true)&&index(r.from,n)&&
      index(r.to,n)&&r.from!==r.to&&isSolid(input.actors[r.from])&&isSolid(input.actors[r.to])) &&
    (c.turn===undefined || (index(c.turn?.driver,n)&&typeof c.turn.show==="boolean"&&
      [undefined,-1,1].includes(c.turn.direction)));
}


// A pair carried by the same rigid motion has the same intersection area.
// Compare the second pose in the first body's local frame before clipping.
function pairOverlap(pair, a, b, poseA, poseB) {
  const x = a.bounds,
    y = b.bounds;
  if (x.r < y.l || y.r < x.l || x.b < y.t || y.b < x.t) return 0;
  const angle = (poseA[4] * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const dx = poseB[0] - poseA[0],
    dy = poseB[1] - poseA[1];
  const relation = [
    dx * cos + dy * sin,
    dy * cos - dx * sin,
    poseB[4] - poseA[4],
    poseA[2],
    poseA[3],
    poseB[2],
    poseB[3],
  ];
  if (pair.relation && relation.every((n, i) => Math.abs(n - pair.relation[i]) < 1e-9)) return pair.overlap;
  pair.relation = relation;
  pair.overlap = overlapOf(a, b);
  return pair.overlap;
}

// A name inside “滑块沿导轨向右移动” is a reference object, not a second
// moving body. Only an explicitly named subject at the start of a clause can
// produce a blocking mismatch. Omitted subjects and ambiguous prose are fine.
const stageLead =
  /^(?:(?:与此同时|在这一阶段|接下来|此刻|此时|这时|随后|然后|接着|最后|于是|同时|而|现在|首先)[：:\s]*)+/u;
const adverb = /^(?:(?:开始|逐渐|正在|缓缓|缓慢|迅速|继续|同时|随之|一起|匀速|慢慢|轻轻|分别|不断|先|再)\s*)+/u;
const direction =
  /^(?:(?:朝|向|往)(?:斜?[上下左右]{1,2}|水平|竖直)(?:方|侧)?|顺时针|逆时针|来回|往复|上下|左右|水平|竖直)/u;
const motion =
  /^(?:旋转|转动|摆动|移动|平移|滑动|滑行|上升|下降|升高|降低|抬升|抬起|落下|缩回|伸出|回缩|转过|滑入|滑出|滑向|上移|下移|左移|右移|上行|下行|摆向|偏转|滑|移|摆|转)/u;
const route = /^(?:相对于|相对|围绕|沿着|顺着|绕着|贴着|靠着|借助|通过|跟着|沿|绕|从|在|随|被|由|以)/u;
const landmarkSuffix =
  /^(?:的)?(?:固定铰点|中心轴|中心|轴线|轴心|轨面|内壁|外壁|表面|顶端|末端|铰点|边缘|内部|外部|(?:内|中|上|旁|处)(?![升降移行滑转]))/u;
const genericLandmark =
  /^(?:固定铰点|固定转轴|驱动轴|转轴|中心轴|支点|铰点|轴心|导轨|轨道|槽壁|套筒|管壁|活塞腔|圆心|末端|绳索)/u;
function describesMotion(text, labels) {
  let tail = text.trim().replace(adverb, "");
  if (/趋势|意图|可能|假设|是否|能否|不再|尚未|并未|保持静止|固定不动|实际上静止|停止|被阻止/u.test(tail))
    return false;
  const prep = tail.match(route);
  if (prep) {
    tail = tail.slice(prep[0].length);
    const landmark = labels.find((name) => tail.startsWith(name)) ?? tail.match(genericLandmark)?.[0];
    if (!landmark) return false;
    tail = tail.slice(landmark.length).replace(landmarkSuffix, "").replace(adverb, "");
    if (prep[0] === "以") tail = tail.replace(/^为(?:参照|参考|基准|支点|转轴|中心)/u, "").replace(adverb, "");
    if (
      (prep[0] === "被" || prep[0] === "由") &&
      /^(?:拉起|拉动|抬起|推移|推向|带动)(?!时|后|前|的|则)/u.test(tail)
    )
      return true;
  }
  tail = tail.replace(direction, "").replace(adverb, "");
  const verb = tail.match(motion);
  if (!verb) return false;
  return !/^(?:时|后|前|的|则|会|能否|是否|方向|速度|距离|幅度|轨迹)/u.test(tail.slice(verb[0].length));
}
function motionSubject(frame, actors) {
  const labels = actors.map((a) => a.label).sort((a, b) => b.length - a.length);
  const subjects = new Set();
  const clauses = [frame.label, frame.text]
    .filter(Boolean)
    .join("。")
    .split(/[。，、；,;:：！？!？?\n]/u);
  for (const clause of clauses) {
    const phrase = clause.trim().replace(stageLead, "");
    const name = labels.find((label) => phrase.startsWith(label));
    if (name && describesMotion(phrase.slice(name.length), labels))
      subjects.add(actors.findIndex((a) => a.label === name));
  }
  return subjects;
}

// Interpret only a literal, single-action claim whose subject is explicit.
// A return stroke, a possible outcome or a comparison is not a displacement.
function checkClaims(frame,actors,initial,previous,current,report) {
  const names=actors.map(({label},id)=>({label,id})).sort((a,b)=>b.label.length-a.label.length);
  for(const clause of String(frame.text??"").split(/[。，；,;:：！？!？?\n]/u)) {
    const text=clause.trim().replace(stageLead,"");
    if(/可能|假设|是否|能否|如果|若|然后|再|往复|先|后|回到|方向|速度|趋势|不再|并未|保持不动|时|过程中/.test(text.replaceAll("时针","")))continue;
    const actor=names.find(a=>text.startsWith(a.label));
    if(!actor)continue;
    const i=actor.id,tail=text.slice(actor.label.length).replace(adverb,"");
    const ref=/^(?:相对|相比|从)(?:起点|初始位置|初始姿态)/.test(tail)?initial:previous;
    const action=tail.replace(/^(?:相对|相比|从)(?:起点|初始位置|初始姿态)/,"");
    const angle=action.match(/^(顺时针|逆时针)(?:旋转|转动|转过|偏转|转)?\s*(?:(\d+(?:\.\d+)?)\s*(?:°|度))?$/);
    const move=action.match(/^(?:向|往)([上下左右])(?:平移|移|移动|滑动|滑行|运动)$/);
    const rate=action.match(/^(?:的)?(?:读数|量值|示数|开度|液位|水位|刻度)(?:为|是|达到|升至|降至|变为)\s*(\d+(?:\.\d+)?)\s*[%％]$/);
    if(angle||move){
      const axis=angle?4:/[左右]/.test(move[1])?0:1;
      const sign=angle?angle[1]==="顺时针"?1:-1:/[右下]/.test(move[1])?1:-1;
      const change=sign*(current[i][axis]-ref[i][axis]);
      if(change<-.001)report("wrong-direction",i);
      if(angle?.[2]&&Math.abs(change-Number(angle[2]))>.051)report("reading-mismatch",i);
    }
    if(rate&&["vessel","gauge","valve"].includes(actors[i].shape)&&Math.abs(current[i][5]-Number(rate[1]))>.051)
      report("reading-mismatch",i);
  }
}

// A small moving part may cross a thin barrier entirely between samples.
// For rigid translation the projection on each edge normal moves linearly.
// Intersect those time intervals, then check the actual overlap at the
// midpoint. Rotation, visibility changes and linked motion use frameAt below.
function overlapTime(a, b, dx, dy) {
  if (!dx && !dy) return;
  if (a.circle && b.circle) {
    const x = b.circle.x - a.circle.x, y = b.circle.y - a.circle.y;
    return (x * dx + y * dy) / (dx * dx + dy * dy);
  }
  let start = 0, end = 1;
  for (const points of [a.polygon, b.polygon]) {
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i], [u, v] = points[(i + 1) % points.length];
      const project = ([px, py]) => px * (v - y) - py * (u - x);
      const pa = a.polygon.map(project), pb = b.polygon.map(project);
      const lo = Math.min(...pb) - Math.max(...pa);
      const hi = Math.max(...pb) - Math.min(...pa);
      const rate = project([dx, dy]);
      if (Math.abs(rate) < 1e-12) {
        if (lo >= 0 || hi <= 0) return;
        continue;
      }
      start = Math.max(start, (rate > 0 ? lo : hi) / rate);
      end = Math.min(end, (rate > 0 ? hi : lo) / rate);
      if (start >= end) return;
    }
  }
  return (start + end) / 2;
}

// Predict short-lived intersections in a moving reference frame. For two
// translates this is exact. For an arc we sweep one short chord at a time,
// then use the original joint solver and real silhouettes to verify the
// candidate. No decision is made on the approximate chord itself.
function contactTimes(pairs, actors, from, to) {
  const times = [];
  const rotation = (i) => to[i][4] - from[i][4];
  const leverage = (i) => Math.abs(rotation(i)) * Math.max(from[i][2], from[i][3]);
  for (const pair of pairs) {
    if (!pair.solidContact || pair.peak) continue;
    const {i, j} = pair;
    if (!isVisible(actors[i], from[i]) || !isVisible(actors[j], from[j])) continue;
    // Keep the longer rotating body fixed, e.g. a long lever sweeping a stop.
    const [a,b] = leverage(i) >= leverage(j) ? [i,j] : [j,i];
    const turn = -rotation(a) * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn);
    const x = to[b][0] - to[a][0], y = to[b][1] - to[a][1];
    const dx = from[b][0] - from[a][0] - (x*c - y*s);
    const dy = from[b][1] - from[a][1] - (x*s + y*c);
    if (Math.abs(dx) + Math.abs(dy) < 1e-10) continue;
    const A = silhouette(actors[a], from[a]), B = silhouette(actors[b], from[b]);
    if (A.bounds.r + Math.max(0,dx) < B.bounds.l || A.bounds.l + Math.min(0,dx) > B.bounds.r ||
        A.bounds.b + Math.max(0,dy) < B.bounds.t || A.bounds.t + Math.min(0,dy) > B.bounds.b) continue;
    const u = overlapTime(A, B, dx, dy);
    if (u > 1e-8 && u < 1 - 1e-8) times.push(u);
  }
  return times;
}

function subdivisions(a, b, actors, drivers) {
  let spacing = 12;
  for (const [i, pose] of a.entries()) {
    const next = b[i],
      travel = Math.hypot(next[0] - pose[0], next[1] - pose[1]);
    const scale = Math.max(1, Math.min(pose[2], pose[3], next[2], next[3]));
    const rotation =
      drivers.has(i) || rotationVisible(actors[i], pose) || rotationVisible(actors[i], next)
        ? Math.abs(next[4] - pose[4])
        : 0;
    spacing = Math.max(spacing, Math.ceil(rotation / 5), Math.ceil((travel / scale) * 3));
  }
  return Math.min(240, spacing);
}

// Minimum translation to escape a planar support. A deep indentation in
// a large wheel may cover only a few percent of its area.
function contactDepth(a,b) {
  let depth=Infinity;
  for (const poly of [a.polygon,b.polygon]) {
    for (const [i,[x,y]] of poly.entries()) {
      const [u,v]=poly[(i+1)%poly.length],length=Math.hypot(u-x,v-y);
      if (length<1e-10) continue;
      const project=([px,py])=>((v-y)*px-(u-x)*py)/length;
      const p=a.polygon.map(project),q=b.polygon.map(project);
      depth=Math.min(depth,Math.max(...p)-Math.min(...q),Math.max(...q)-Math.min(...p));
    }
  }
  return depth;
}

// Zero is a good brake contact, positive is open and negative penetrates the rim.
function rimGap(pad, wheel) {
  const angle = (pad[4] * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const dx = wheel[0] - pad[0],
    dy = wheel[1] - pad[1];
  const u = Math.abs(c * dx + s * dy) - pad[2] / 2,
    v = Math.abs(-s * dx + c * dy) - pad[3] / 2;
  return (
    Math.hypot(Math.max(0, u), Math.max(0, v)) + Math.min(Math.max(u, v), 0) - Math.min(wheel[2], wheel[3]) / 2
  );
}
const metricKind = {
  "out-of-frame": "越出边界",
  "rigid-resize": "尺寸变化",
  "stretching-link": "杆段长度变化",
  "missing-contact": "轮廓间隙",
  "rim-penetration": "穿入深度",
  "joint-gap": "锚点误差",
  "rail-gap": "轨道误差",
  "bar-gap": "端点误差",
};
function measurement(code, score) {
  if (!Number.isFinite(score) || score <= 0) return null;
  if (metricKind[code]) return { quantity: metricKind[code], value: fixedNumber(score), unit: "画布单位" };
  if (["penetration", "hidden-part", "possible-overlap"].includes(code))
    return { quantity: "较小物件被覆盖", value: fixedNumber(100 * score), unit: "%" };
  return null;
}

function feedback(issue) {
  const template = Object.hasOwn(explanations, issue?.code) ? explanations[issue.code] : null;
  if (!template) return "";
  const step = Number.isInteger(issue.step) && issue.step >= 1 && issue.step <= 6 ? issue.step : 1;
  const progress = Number.isFinite(issue.progress)
    ? fixedNumber(Math.max(0, Math.min(100, issue.progress)))
    : 0;
  const parts = Array.isArray(issue.actors)
    ? issue.actors.filter((n) => Number.isInteger(n) && n >= 1 && n <= 9).slice(0, 3)
    : [];
  const where =
    "第 " + step + " 步（总进度 " + progress + "%）" + (parts.length ? "物件 " + parts.join("、") : "");
  const sample = issue.details?.value;
  const measured =
    Number.isFinite(sample) &&
    sample > 0 &&
    sample <= 1e6 &&
    (metricKind[issue.code] || ["penetration", "hidden-part", "possible-overlap"].includes(issue.code));
  const proof = measured
    ? metricKind[issue.code]
      ? metricKind[issue.code] + " " + fixedNumber(sample) + " 个画布单位。"
      : "较小物件有 " + fixedNumber(Math.min(100, sample)) + "% 的面积被覆盖。"
    : "";
  return where + "。" + template[0] + proof + template[1];
}
export function workshopAuditFeedback(report) {
  if (!Array.isArray(report?.issues)) return "";
  return report.issues
    .filter((i) => i?.severity === "error")
    .slice(0, 3)
    .map(feedback)
    .filter(Boolean)
    .join("\n");
}

export function auditWorkshop(input, { question = "", clearance } = {}) {
  const found = new Map();
  const checks = new Set();
  let sampledFrames = 0;
  function add(code, ids = [], step = 1, progress = 0, score = 0, severity = "error") {
    const key = code + "|" + ids.join(",");
    const earlier = found.get(key);
    if (earlier && earlier.score >= score) return;
    const [message, suggestion] = explanations[code];
    const details = measurement(code, score);
    found.set(key, {
      score,
      value: {
        code,
        severity,
        step,
        progress: fixedNumber(progress),
        actors: ids.map((i) => i + 1),
        message,
        suggestion,
        ...(details && { details }),
      },
    });
  }
  function result() {
    const all = [...found.values()].map((f) => f.value);
    const errors = all.filter((i) => i.severity === "error"),
      warnings = all.filter((i) => i.severity === "warning");
    return { ok: !errors.length, issues: [...errors.slice(0, 8), ...warnings.slice(0, 3)], sampledFrames,
      checks: errors.length ? [] : [...checks] };
  }
  if (!validInput(input)) {
    add("invalid-scene");
    return result();
  }
  const { actors, frames, links } = input,
    N = actors.length,
    joints = frames[0].joints ?? [];
  if (!validJoints(joints, actors, frames)) {
    add("invalid-joint");
    return result();
  }
  if(!validConditions(input)){
    add("invalid-conditions");
    return result();
  }
  const declared=input.conditions?.pairs??workshopConditions(input,question).pairs;
  const declaredPairs=new Set(declared.map(r=>r.kind+"-"+linkKey(r.from,r.to)));
  let model;
  try {
    model=relationModel(actors,frames,input.rope);
  } catch {
    add("invalid-relation");
    return result();
  }
  try {
    const turn=input.conditions?.turn??turnRequest(question,actors,frames);
    checkTravel(frames,joints,turn,model);
    if(joints.some(j=>j.rod!==undefined))checks.add("全行程可达性");
    if(turn?.show)checks.add("整圈转角覆盖");
  } catch (error) {
    const target=joints.find(j=>j.driver!==undefined)??joints[0];
    const progress=Number.isFinite(error.progress)?error.progress:50;
    add("infeasible",target?[target.base,target.part]:[],Math.ceil(progress*(frames.length-1)/100)+1,progress);
    return result();
  }
  if(input.rope!==undefined){
    const failure=verifyRope(frames,input.rope,actors);
    if(!input.rope||failure){
      add("rope-gap",failure?.ids,failure?.step,failure?.progress);
      return result();
    }
    checks.add("绳长与轮缘无滑移");
  }
  if(input.parallel!==undefined){
    let failed;
    try {failed=!input.parallel||verifyParallel(frames,input.parallel);}
    catch {failed=true;}
    if(failed){add("parallel-gap",failed.ids,failed.step,failed.progress);return result();}
    checks.add("平行悬挂两端闭合");
  }
  if(input.assembly){
    const failure=assemblyIssue(input),pump=input.assembly==="transfer";
    if(failure){
      add(pump?"transfer-gap":"suspension-gap",failure.ids,failure.step,failure.progress);
      return result();
    }
    checks.add(pump?"液体容积与阀门行程":"悬绳定长与垂直方向");
  }
  const peakChanges=Array(frames[0].relations?.length??0).fill(0);
  function verifyRelations(poses,step,progress) {
    if(!model)return;
    const residuals=relationResiduals(frames[0],poses,model);
    for(const [i,r] of residuals.entries()){
      if(!Number.isFinite(r.error)||r.error>1e-7)add("relation-gap",[r.from,r.to],step,progress,r.error);
      peakChanges[i]=Math.max(peakChanges[i],Math.abs(r.change));
    }
  }
  if(model||input.conditions){
    for(const [i,f] of frames.entries()) {
      const progress=i*100/(frames.length-1);
      // frameAt solves dependent coordinates again. Check the stored
      // keyframes independently first, so a changed target cannot disappear.
      verifyRelations(f.poses,i+1,progress);
      for(const r of jointResiduals(f.poses,joints)) {
        if(!Number.isFinite(r.error)||r.error>1e-7)
          add("stored-pose",[r.base,r.part],i+1,progress,r.error);
      }
    }
  }
  if(model)checks.add("联动方向与量值");
  const guides = joints.filter(j=>j.kind==="slide");
  const drivers = new Set(joints.flatMap((j) => [j.base, j.driver].filter(Number.isInteger)));
  const sameFamily = familyPairs(joints, N),
    linked = new Set(links.map((l) => linkKey(l.from - 1, l.to - 1)));
  const solidPairs = [],
    allText = [
      typeof question === "string" ? question.slice(0, 1500) : "",
      ...frames.map((f) => String(f.label ?? "") + " " + String(f.text ?? "")),
    ].join(" ");
  const solidCount = actors.filter((a) => isSolid(a) && !rigidDecoration.test(a.label)).length;
  const clauses = allText.split(/[，,。；;！？!?\n]/);
  const pairContext = (i, j, pattern) =>
    clauses.some(
      (c) => pattern.test(c) && (solidCount === 2 || [i, j].every((k) => c.includes(actors[k].label))),
    );
  const attachedPairs = new Set(
    joints.flatMap((j) => [linkKey(j.base, j.part), ...(j.kind === "bar" ? [linkKey(j.part, j.target)] : [])]),
  );
  for(const r of frames[0].relations??[])if(r.kind==="shaft")linked.add(linkKey(r.from,r.to));
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++) {
      const key=linkKey(i,j);
      const explicit=declaredPairs.has("separate-"+key);
      const collision = explicit || pairContext(i, j, travelContact);
      // A pin sits in its bearing. Two OTHER parts in that mechanism can
      // collide, including two children of the very same stationary base.
      if (
        !isSolid(actors[i]) ||
        !isSolid(actors[j]) ||
        (sameFamily(i, j) && (!collision||attachedPairs.has(key)&&!explicit)) ||
        (linked.has(key) && !collision) ||
        (!explicit && (declaredPairs.has("layer-"+key)||pairContext(i, j, layerIntent))) ||
        actors[i].contact === j ||
        actors[j].contact === i ||
        rigidDecoration.test(actors[i].label) ||
        rigidDecoration.test(actors[j].label)
      )
        continue;
      solidPairs.push({
        i,
        j,
        covered: 0,
        total: 0,
        peak: null,
        strict: explicit,
        solidContact: (clearance && [i,j].includes(clearance.mover) && ![i,j].includes(clearance.base)) ||
          collision || pairContext(i, j, /并排|分开摆放/),
      });
    }
  const contactAt = frames.map((f) => assertedContacts(f.text, actors));
  const persistent = assertedContacts(
    typeof question === "string" ? question.slice(0, 1500) : "",
    actors,
  ).filter((c) => c.continuous);
  for(const {from,to,kind,strict} of declared)if(kind==="contact"&&(strict||!persistent.some(c=>linkKey(...c.ids)===linkKey(from,to))))
    persistent.push({ids:[from,to],continuous:true,strict});
  if(persistent.length)checks.add("持续贴合抽样");
  if(solidPairs.some(p=>p.solidContact))checks.add("实体干涉抽查");
  const conveyed = links.filter((l) => ["ray", "flow", "force"].includes(l.kind));
  const pathFocus = new Set(
    frames
      .filter((f) => conveyed.some((l) => l.from === f.focus + 1 || l.to === f.focus + 1))
      .map((f) => f.focus),
  );
  const validStatic =
    pathFocus.size > 1 || (actors.some((a) => a.masonry) && new Set(frames.map((f) => f.focus)).size > 1);
  const stretchable = actors.map((a) => /伸缩|可伸缩|伸缩段|伸缩节/.test(a.label));
  const brake = actors.some((a) => Number.isInteger(a.contact));
  const measuredLinks = links.filter(
    (l) => l.kind === "rod" && !stretchable[l.from - 1] && !stretchable[l.to - 1],
  );
  const linkLengths = new Map(),
    peakMotion = Array(N).fill(0);
  let initial = null,
    intervalStart;
  const issueForJoint = { pin: "joint-gap", rocker: "joint-gap", slide: "rail-gap", bar: "bar-gap" };
  for (const l of links) {
    if (l.via?.some(([x, y]) => x < -0.1 || x > 100.1 || y < -0.1 || y > 60.1))
      add("route-outside", [l.from - 1, l.to - 1]);
  }
  for (let segment = 0; segment < frames.length - 1; segment++) {
    const previous = frames[segment],
      next = frames[segment + 1],
      count = subdivisions(previous.poses, next.poses, actors, drivers);
    const stageMotion = Array(N).fill(0);
    const samples = new Set(Array.from({length:count+1}, (_,t)=>t/count));
    const sweep = solidPairs.some(p => p.solidContact);
    let lastPoses, ordinal=0;
    for (const u of samples) {
      const progress = ((segment + u) * 100) / (frames.length - 1);
      const step = segment + (u ? 2 : 1);
      let poses;
      try {
        poses = frameAt(frames, progress,input.assembly).poses;
      } catch {
        const target =
          joints.find((j) => ["slide", "rocker"].includes(j.kind) && j.driver !== undefined) ?? joints[0];
        add("infeasible", target ? [target.base, target.part] : [], step, progress);
        return result();
      }
      sampledFrames++;
      if (!Array.isArray(poses) || poses.length !== N || !poses.every(validPose)) {
        add("nonfinite-frame", [], step, progress);
        return result();
      }
      // Set iteration visits appended candidates after all uniform samples.
      // Never recursively subdivide supplemental samples.
      if (sweep && lastPoses && ordinal <= count) {
        for (const t of contactTimes(solidPairs, actors, lastPoses, poses))
          samples.add((ordinal-1+t)/count);
      }
      ordinal++;
      lastPoses = poses;
      if (!initial) initial = poses;
      if (u === 0) intervalStart = poses;
      verifyRelations(poses,step,progress);
      if(input.conditions&&(u===0||u===1)){
        const stored=frames[segment+u].poses;
        for(const [id,p] of poses.entries())if(p.some((v,k)=>Math.abs(v-stored[id][k])>1e-7))
          add("stored-pose",[id],step,progress);
      }
      if(u===1)checkClaims(next,actors,initial,intervalStart,poses,(code,id)=>add(code,[id],step,progress));
      if (joints.length) {
        let residuals;
        try {
          residuals = jointResiduals(poses, joints);
        } catch {
          add("infeasible", [], step, progress);
          return result();
        }
        for (const r of residuals) {
          if (!Number.isFinite(r.error) || r.error > 0.075)
            add(
              issueForJoint[r.kind] ?? "joint-gap",
              [r.base, r.part],
              step,
              progress,
              Number.isFinite(r.error) ? r.error : 1e5,
            );
        }
      }
      const bodies = actors.map((actor, i) => {
        if (!isVisible(actor, poses[i])) return null;
        const body = silhouette(actor, poses[i]),
          b = body.bounds;
        const outside = Math.max(-b.l, b.r - 100, -b.t, b.b - 60);
        if (outside > 0.4) add("out-of-frame", [i], step, progress, outside);
        return body;
      });
      // The drawn guide surrounds its carriage. Check its painted envelope
      // for clipping, but keep its centreline for mechanism contact tests.
      for (const j of guides) {
        const rail=poses[j.base].slice();
        rail[3]=guideEnvelope(rail,poses[j.part]).height;
        const b=silhouette({shape:"surface"},rail).bounds;
        const outside=Math.max(-b.l,b.r-100,-b.t,b.b-60);
        if(outside>.4)add("out-of-frame",[j.base],step,progress,outside);
      }
      for (let i = 0; i < N; i++) {
        peakMotion[i] = Math.max(peakMotion[i], visibleChange(actors[i], poses[i], initial[i]));
        stageMotion[i] = Math.max(stageMotion[i], visibleChange(actors[i], poses[i], intervalStart[i]));
        if (!rigidShapes.has(actors[i].shape) || stretchable[i]) continue;
        if (brake && /钳臂|夹臂|夹器.*臂|刹车臂/.test(actors[i].label)) continue;
        for (const axis of [2, 3]) {
          const diff = Math.abs(poses[i][axis] - initial[i][axis]);
          if (diff > Math.max(0.48, 0.08 * initial[i][axis])) add("rigid-resize", [i], step, progress, diff);
        }
      }
      for (const l of measuredLinks) {
        const ends = [poses[l.from - 1].slice(0, 2), ...(l.via ?? []), poses[l.to - 1].slice(0, 2)];
        const lengths = ends.slice(1).map(([x, y], i) => Math.hypot(x - ends[i][0], y - ends[i][1]));
        if (!linkLengths.has(l)) linkLengths.set(l, lengths);
        for (const [i, len] of lengths.entries()) {
          const first = linkLengths.get(l)[i],
            diff = Math.abs(first - len);
          if (diff > Math.max(0.55, 0.06 * first))
            add("stretching-link", [l.from - 1, l.to - 1], step, progress, diff);
        }
      }
      const contacts = [
        ...persistent,
        ...(u === 0
          ? contactAt[segment]
          : u === 1
            ? contactAt[segment + 1]
            : contactAt[segment + 1].filter(
                (c) => c.continuous && contactAt[segment].some((a) => linkKey(...a.ids) === linkKey(...c.ids)),
              )),
      ];
      for (let i = 0; i < N; i++) {
        const wheel = actors[i].contact;
        if (!index(wheel, N) || poses[i][5] < 99) continue;
        if (actors[wheel].shape === "wheel" && actors[i].shape === "block") {
          const signed = rimGap(poses[i], poses[wheel]);
          if (signed > 0.55) add("missing-contact", [i, wheel], step, progress, signed);
          else if (signed < -0.55) add("rim-penetration", [i, wheel], step, progress, -signed);
        } else contacts.push({ ids: [i, wheel] });
      }
      for (const { ids,strict } of contacts) {
        // A carriage straddles its rail and a pin sits inside its joint.
        // Their actual contact is already measured at the constrained anchor.
        if (!strict&&attachedPairs.has(linkKey(...ids))) continue;
        const [a, b] = ids.map((i) => bodies[i]);
        if (!a || !b) continue;
        const gap = gapOf(a, b);
        if (
          gap >
          (strict ? .002 : Math.max(
            0.55,
            0.045 * Math.min(poses[ids[0]][2], poses[ids[0]][3], poses[ids[1]][2], poses[ids[1]][3]),
          ))
        )
          add("missing-contact", ids, step, progress, gap);
        else if (gap < 1e-7) {
          const overlap = overlapOf(a, b);
          const support = ids.some(i=>["surface","wall"].includes(actors[i].shape));
          if (overlap > (strict?1e-5:0.18) || (support && overlap>1e-8 && contactDepth(a,b)>.55))
            add("penetration", ids, step, progress, overlap);
        }
      }
      for (const pair of solidPairs) {
        const { i, j } = pair,
          a = bodies[i],
          b = bodies[j];
        if (!a || !b) continue;
        if (!pair.solidContact && (Math.min(a.area, b.area) < 0.7 || Math.min(a.area, b.area) < 0.43 * Math.max(a.area, b.area)))
          continue;
        pair.total++;
        const overlap = pairOverlap(pair, a, b, poses[i], poses[j]);
        const threshold = pair.strict ? 1e-5 : pair.solidContact ? 0.18 : 0.84;
        if (overlap < threshold) continue;
        pair.covered++;
        if (!pair.peak || pair.peak.overlap < overlap) pair.peak = { overlap, progress, step };
      }
    }
    for (const id of motionSubject(next, actors)) {
      if (!validStatic && stageMotion[id] < 0.18)
        add("claimed-motion", [id], segment + 2, ((segment + 1) * 100) / (frames.length - 1));
    }
  }
  if (!validStatic && Math.max(...peakMotion) < 0.21) add("no-motion");
  if(!validStatic)for(const j of joints)if(j.rod!==undefined&&
      Math.max(peakMotion[j.part],peakMotion[j.driver],peakMotion[j.rod])<1e-7)
    add("idle-drive",[j.driver,j.rod,j.part]);
  for(const [i,value] of peakChanges.entries())if(!(value>1e-7)){
    const r=frames[0].relations[i];
    add("idle-relation",[r.from,r.to]);
  }
  for (const pair of solidPairs) {
    if (!pair.peak) continue;
    const { overlap, progress, step } = pair.peak,
      ids = [pair.i, pair.j];
    if (pair.solidContact) add("penetration", ids, step, progress, overlap);
    else if (pair.total && pair.covered / pair.total > 0.92 && overlap > 0.96)
      add("hidden-part", ids, step, progress, overlap);
    else add("possible-overlap", ids, step, progress, overlap, "warning");
  }
  const required=declared.filter(r=>r.kind==="separate"||r.kind==="contact"&&r.strict);
  if(clearance)for(const {i,j} of solidPairs)
    if([i,j].includes(clearance.mover)&&![i,j].includes(clearance.base))
      required.push({kind:"separate",from:i,to:j});
  if(required.length && ![...found.values()].some(f=>f.value.severity==="error")){
    const failure=certifyClearance(actors,frames,required);
    if(failure)add(failure.code,failure.ids,failure.step,failure.progress,failure.score);
    else checks.add("连续接触与避让");
  }
  return result();
}
