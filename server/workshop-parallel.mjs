import { anchor, interpolate } from "../labs/joints.mjs";
import { frameAt } from "../labs/workshop.mjs";

const rad = Math.PI / 180,
  eps = 1e-6;
const rodShapes = new Set(["rod", "pipe", "surface", "wall"]);
const seatShapes = new Set(["block", "rod", "surface", "wall", "box", "pipe"]);
const bearingName =
  /梁|固定|支座|基座|底座|机架|顶架|支架|天花板|吊顶|框架|立柱|地杆|地件|铰座|机身|支点|轴座|base|ground|frame|support|ceiling|pivot/i;
const seatName = /板|横杆|横梁|托盘|平台|载台|连架|底杆|承载件|耦合杆|连架杆|连杆|seat|board|platform|coupler/i;
const canonicalQuery = (q) => (typeof q === "string" ? q.normalize("NFKC").replace(/\s+/g, " ").trim() : "");
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const validLocal = (p) =>
  Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1 + eps);
const almost = (a, b) => Math.abs(a - b) < eps;
const nearestAngle = (a, reference) => a + 360 * Math.round((reference - a) / 360);
const error = (reason) => ({ error: "平行悬挂装配。" + reason });

function requested(q) {
  if (
    /不(?:要求|必|需要|再|会|须|能|是|始终|完全)?平行|非平行|交叉四杆|反平行|not (?:always )?parallel|anti-?parallelogram/i.test(
      q,
    )
  )
    return false;
  if (/(?:是否|能否|会不会|能不能)(?:全程|总是|始终|一定|保持|相互|互相|继续|两两){0,3}平行/u.test(q))
    return false;
  if (/平行四边形/u.test(q) && /四杆|连杆|机构|摇杆|杆件|闭链|悬挂|铰链/u.test(q)) return true;
  if (/parallelogram.{0,16}(?:four.bar|linkage)|(?:four.bar|linkage).{0,16}parallelogram/i.test(q)) return true;
  if (/互不相连|各自独立|分别(?:悬挂|吊着|挂着)(?:一个|不同)|各(?:挂|吊)(?:着)?一个|separate loads/i.test(q))
    return false;
  if (
    !/板|平台|吊篮|秋千|托盘|载台|横档|横梁|两侧|两端|底杆|同一|共同|seat|platform|board|plate|coupler|both ends/i.test(
      q,
    )
  )
    return false;
  return /平行(?:四边形(?:式|的)?(?:连杆|四杆|机构|悬架)|的?(?:(?:两|双)(?:根|条)?|等长)?(?:吊绳|绳子|绳索|绳|吊杆|悬杆|摆杆|连杆|侧杆|吊索|悬挂|吊挂))|(?:双|两)(?:根|条)?(?:吊绳|绳子|绳索|吊索|绳|吊杆|悬杆|摆杆|连杆|侧杆).{0,12}(?:保持|始终|互相|相互)?平行|(?:four.bar|linkage).{0,12}parallelogram|parallelogram.{0,12}(?:four.bar|linkage)|parallel.{0,15}(?:ropes|hangers|rods|suspension|links)/i.test(
    q,
  );
}
const literal = (q) =>
  /\d|[°=<>≤≥%]|[零一两二三四五六七八九十百千半]+(?:毫米|厘米|英寸|米|度|倍|分之)|如图|图中|按图|照片|附件|原图|给定|已知|原尺寸|不要改|不能改|不可改|标出尺寸|比例尺|比值|等于|与(?:梁|木板|平台|支点间距).{0,5}(?:等长|一样长|相等)|比.{0,5}[长短宽窄]|求出|求解|计算|不等长|一长一短|长度不同|松弛|伸缩|真实测量|according to|measured|given|ratio|unequal|centimet/i.test(
    q.replace(/2(?=\s*(?:根|条|侧|个(?:支点|铰点)|条摆臂))|4(?=\s*(?:连?杆机构|边形))/g, ""),
  );
function hangsBelow(headings) {
  const sin = (a) => Math.sin(a * rad);
  for (let i = 0; i < headings.length; i++) {
    const first = headings[Math.max(0, i - 1)],
      last = headings[i],
      lo = Math.min(first, last),
      hi = Math.max(first, last);
    if (sin(lo) < -eps || sin(hi) < -eps || Math.ceil((lo + 90) / 360) * 360 - 90 <= hi) return false;
  }
  return true;
}
function localPoint(p, w) {
  const a = p[4] * rad,
    dx = w[0] - p[0],
    dy = w[1] - p[1];
  return [
    (2 * (dx * Math.cos(a) + dy * Math.sin(a))) / p[2],
    (2 * (dy * Math.cos(a) - dx * Math.sin(a))) / p[3],
  ];
}
function midpointPin(actor, poses, n, index) {
  if (
    !rodShapes.has(actor.shape) ||
    actor.slide ||
    actor.bar ||
    !Array.isArray(actor.pin) ||
    actor.pin.length !== 5
  )
    return null;
  const base = index.get(actor.pin[0]);
  if (base === undefined || base === n) return null;
  const [, , w, h] = poses[n],
    axis = w >= h ? 0 : 1;
  if (Math.max(w, h) < 3 * Math.min(w, h)) return null;
  const at = actor.pin.slice(3),
    on = actor.pin.slice(1, 3);
  if (!validLocal(on) || !validLocal(at) || Math.abs(at[axis]) < 0.85 || Math.abs(at[1 - axis]) > 0.15)
    return null;
  const top = [0, 0];
  top[axis] = Math.sign(at[axis]);
  const end = top.map((v) => -v);
  return {
    id: n,
    base,
    on,
    at,
    top,
    end,
    axis,
    major: w >= h ? w : h,
    heading: Math.atan2(end[1], end[0]) / rad,
  };
}
const fixed = (frames, id) =>
  frames.every((f) => f.poses[id].slice(0, 5).every((x, k) => almost(x, frames[0].poses[id][k])));
const hasRod = (links, i, j) =>
  links.some(
    (l) => l.kind === "rod" && ((l.from === i + 1 && l.to === j + 1) || (l.from === j + 1 && l.to === i + 1)),
  );
function closureOf(arms, seat, points) {
  return { arms: arms.map(({ id, base, on, top, end }) => ({ id, base, on, top, end })), seat, points };
}
function validClosureShape(closure, count) {
  const index = (i) => Number.isInteger(i) && i >= 0 && i < count;
  return (
    index(closure?.seat) &&
    Array.isArray(closure.arms) && closure.arms.length === 2 &&
    closure.arms.every(
      (a) =>
        a &&
        index(a.id) &&
        index(a.base) &&
        a.id !== a.base &&
        a.id !== closure.seat &&
        a.base !== closure.seat &&
        [a.on, a.top, a.end].every(validLocal) &&
        (Math.abs(a.top[0])===1&&a.top[1]===0||Math.abs(a.top[1])===1&&a.top[0]===0) &&
        a.end.every((v,k)=>v===-a.top[k]),
    ) &&
    closure.arms[0].id !== closure.arms[1].id &&
    Array.isArray(closure.points) && closure.points.length === 2 &&
    closure.points.every(validLocal) && distance(...closure.points)>1e-5
  );
}

// The two upper bearings are fixed. Both equal-length arms must sweep the
// same signed angle, including between authored keyframes. The lower bar
// then translates by the same vector and its ends stay on both arm tips.
export function verifyParallel(frames, closure) {
  if (!closure) return null;
  const count = frames?.[0]?.poses?.length;
  if (
    !Array.isArray(frames) ||
    frames.length < 2 ||
    !validClosureShape(closure, count) ||
    !frames.every(
      (f) =>
        f.poses?.length === count &&
        f.poses.every((p) => Array.isArray(p) && p.length === 6 && p.every(Number.isFinite)),
    )
  )
    return error("缺少两个明确支点或承载件端点。");
  const { arms, seat, points } = closure,
    initial = frames[0].poses;
  const fail = (step=1,progress=(step-1)*100/(frames.length-1)) =>
    ({...error(
      "两侧在摆动中没有同时接住承载件。固定上端支点，用等长吊件共同转动，让承载件两端与各自的下端铰点重合。",
    ),step,progress,ids:[arms[0].id,arms[1].id,seat]});
  // Equality of endpoint angles certifies the whole interval only when
  // neither bearing nor arm can be changed by a nonlinear upstream input.
  const fixedIds=new Set([seat,...arms.flatMap(a=>[a.id,a.base])]);
  const joint=id=>frames[0].joints?.find(j=>j.part===id);
  if(frames[0].relations?.some(r=>fixedIds.has(r.to))||
      arms.some(a=>joint(a.base)||joint(a.id)?.base!==a.base||
        ![undefined,"pin"].includes(joint(a.id)?.kind))||
      !arms.some(a=>a.id===joint(seat)?.base)||![undefined,"pin"].includes(joint(seat)?.kind))
    return fail();
  for (const [i,f] of frames.entries()) {
    if (!arms.every((a) => fixed([frames[0], f], a.base))) return fail(i+1);
    const [a, b] = arms.map((x) => f.poses[x.id][4] - initial[x.id][4]);
    if (!almost(a, b) || !almost(f.poses[seat][4], initial[seat][4])) return fail(i+1);
    for (const id of [...arms.map((a) => a.id), seat])
      if (![2, 3].every((k) => almost(f.poses[id][k], initial[id][k]))) return fail(i+1);
  }
  for (let i = 0; i < frames.length - 1; i++) {
    const turn = Math.abs(frames[i + 1].poses[arms[0].id][4] - frames[i].poses[arms[0].id][4]);
    const count = Math.max(3, Math.min(180, Math.ceil(turn / 5)));
    for (let k = 0; k <= count; k++) {
      const p = frameAt(frames, ((i + k / count) * 100) / (frames.length - 1)).poses;
      const directions = [];
      for (const [j, arm] of arms.entries()) {
        const top = anchor(p[arm.id], ...arm.top),
          end = anchor(p[arm.id], ...arm.end);
        if (
          distance(top, anchor(p[arm.base], ...arm.on)) > 0.015 ||
          distance(end, anchor(p[seat], ...points[j])) > 0.015
        )
          return fail(i+(k?2:1),(i+k/count)*100/(frames.length-1));
        directions.push([end[0] - top[0], end[1] - top[1]]);
      }
      if (distance(...directions) > 0.015) return fail(i+(k?2:1),(i+k/count)*100/(frames.length-1));
    }
  }
  return null;
}
function originalClosure(actors, frames, arms, seat) {
  const rawPin = actors[seat].pin;
  const parent = Array.isArray(rawPin) ? arms.find((a) => actors[a.id].label === rawPin[0]) : null;
  const joints = arms.map((a) => ({ base: a.base, part: a.id, on: a.on, at: a.at }));
  if (parent) joints.push({ base: parent.id, part: seat, on: rawPin.slice(1, 3), at: rawPin.slice(3) });
  const f = frames.map((frame, i) => (i ? frame : { ...frame, joints }));
  const poses = interpolate(f[0].poses, f[0].poses, 0, joints);
  const points = arms.map((a) => localPoint(poses[seat], anchor(poses[a.id], ...a.end)));
  const axis = poses[seat][2] >= poses[seat][3] ? 0 : 1;
  if (!points.every(validLocal) || points[0][axis] * points[1][axis] >= -0.04) return null;
  const closure = closureOf(arms, seat, points);
  return verifyParallel(f, closure) ? null : closure;
}

export function prepareParallel(actors, frames, links, question = "") {
  const q = canonicalQuery(question);
  if (!requested(q)) return { links };
  if (/不等长|一长一短|长度不同|不一样长|unequal.lengths?/i.test(q))
    return error(
      "不同长度的刚性侧杆不能在固定的两个上支点与刚性平台之间全程同向摆动。请重新说明要比较的机构或条件。",
    );
  if (!Array.isArray(actors) || !Array.isArray(frames) || frames.length < 2 || !Array.isArray(links))
    return error("需要固定支座、两侧吊件和一个刚性承载件。");
  const size = actors.length;
  if (
    frames.some(
      (f) =>
        f.poses?.length !== size ||
        !f.poses.every(
          (p) => Array.isArray(p) && p.length === 6 && p.every(Number.isFinite) && p[2] > 0 && p[3] > 0,
        ),
    )
  )
    return error("请完整给出每一步里各物件的姿态。");
  const first = frames[0].poses,
    index = new Map(actors.map((a, i) => [a.label, i]));
  if (index.size !== actors.length) return error("各吊件、支座和平台需要能区分的名称。");
  const arms = actors.flatMap((a, i) => {
    const arm = midpointPin(a, first, i, index);
    if (!arm) return [];
    const base = actors[arm.base];
    return !base.pin && !base.slide && !base.bar && fixed(frames, arm.base) && bearingName.test(base.label)
      ? [arm]
      : [];
  });
  if (arms.length !== 2) return error("给两根吊件分别指定固定支座和清楚的端点铰接，避免在中段设置支点。");
  const pivot = (a) => anchor(first[a.base], ...a.on);
  arms.sort((a, b) => {
    const [x, y] = pivot(a),
      [u, v] = pivot(b);
    return Math.abs(x - u) > 0.1 ? x - u : y - v;
  });
  const supports = new Set(arms.flatMap((a) => [a.id, a.base]));
  const seats = actors.flatMap((a, id) => {
    if (supports.has(id) || !seatShapes.has(a.shape) || a.slide || a.bar) return [];
    const connected = arms.map(
      (h) => (Array.isArray(a.pin) && a.pin[0] === actors[h.id].label) || hasRod(links, h.id, id),
    );
    if (a.pin && !arms.some((h) => actors[h.id].label === a.pin[0])) return [];
    return connected.every(Boolean) || (connected.some(Boolean) && seatName.test(a.label)) ? [id] : [];
  });
  if (seats.length !== 1) return error("请明确标出同一个刚性平台，哪两个吊件末端分别连接它的两侧。");
  const seat = seats[0],
    hulls = new Set(arms.map((a) => a.id + 1));
  const redundant = (l) =>
    l.kind === "rod" && ((l.from === seat + 1 && hulls.has(l.to)) || (l.to === seat + 1 && hulls.has(l.from)));
  if (links.some((l) => redundant(l) && l.via?.length))
    return error("连接线还经过其他位置，无法确定它是否是一根独立构件。请给出真实的铰接端点。");
  const cleanLinks = links.filter((l) => !redundant(l));
  const headings = arms.map((a) => frames.map((f) => f.poses[a.id][4] + a.heading));
  const flexible = /绳|吊索|ropes?|cords?|cables?/i.test(q);
  if (flexible && headings.some((track) => !hangsBelow(track)))
    return error(
      "这个阶段会把柔性吊绳转到悬点上方。当前装配只验证悬点下方绷紧的摆动；过顶运动还需要张力条件。",
    );
  const existing = originalClosure(actors, frames, arms, seat);
  if (existing) return { links: cleanLinks, closure: existing };
  if (literal(q))
    return error("当前构图不能同时满足原题的尺寸、支点和两端闭合。请按原条件重新构图，保留其长度与角度。");
  if (
    actors.some(
      (a) =>
        Array.isArray(a.bar) &&
        [a.bar[0], a.bar[3]].some(
          (l) => [...hulls].some((n) => actors[n - 1].label === l) || l === actors[seat].label,
        ),
    )
  )
    return error("另一个驱动机构共享吊件或平台，不能独立改动。请重新明确联合约束。");
  const pivots = arms.map(pivot),
    span = distance(...pivots);
  if (span < 2 || span > 100) return error("两侧上端须位于两个不同的明确支点，并能容纳整个摆动。");
  if (
    arms.some((a) =>
      frames.some(
        (f) => !almost(f.poses[a.id][2], first[a.id][2]) || !almost(f.poses[a.id][3], first[a.id][3]),
      ),
    )
  )
    return error("悬杆自身长度或厚度发生变化，请区分伸缩件与定长悬杆。");
  const travel = headings.map((list) => Math.max(...list) - Math.min(...list));
  const driver = travel[0] >= travel[1] ? 0 : 1,
    follower = 1 - driver;
  const phase = 360 * Math.round((headings[follower][0] - headings[driver][0]) / 360);
  if (
    Math.abs(headings[follower][0] - headings[driver][0] - phase) > 3 ||
    travel[driver] < 0.01 ||
    (travel[follower] > 0.01 &&
      headings[follower].some((angle, i) => Math.abs(angle - headings[driver][i] - phase) > 3))
  )
    return error("两个吊件没有唯一的同向驱动。请给出同一摆动方向与角度过程，避免两侧反相或独立转动。");
  const length = arms[driver].major;
  if (Math.abs(arms[follower].major - length) > Math.max(0.25, length * 0.045))
    return error("两侧吊件长度相差过大，无法确认应保留哪一侧。请按原意给出等长吊件。");
  const deck = first[seat],
    axis = deck[2] >= deck[3] ? 0 : 1,
    extent = deck[axis + 2],
    thickness = deck[3 - axis];
  if (
    extent < 1.8 * thickness ||
    span > 1.8 * extent ||
    span < 0.35 * extent ||
    frames.some((f) => !almost(f.poses[seat][2], deck[2]) || !almost(f.poses[seat][3], deck[3]))
  )
    return error("平台跨度或形变与支点间距不符。请明确两端接点和刚性平台尺寸。");
  const width = /两端|端点|both ends/i.test(q) ? span : Math.max(extent, span);
  const line = Math.atan2(pivots[1][1] - pivots[0][1], pivots[1][0] - pivots[0][0]) / rad;
  const positive = nearestAngle(line - axis * 90, deck[4]),
    negative = nearestAngle(positive + 180, deck[4]);
  const direction = Math.abs(positive - deck[4]) <= Math.abs(negative - deck[4]) ? 1 : -1;
  const orientation = direction === 1 ? positive : negative;
  if (Math.abs(orientation - deck[4]) > 35)
    return error("平台的长边与两个固定支点明显错向，无法确定应接在哪一侧。");
  // Ropes end at the near face of the deck. Machined linkage bars use
  // through-pins on their centreline. Preserve any valid authored anchors above.
  const transverse = (orientation + (axis === 0 ? 90 : 0)) * rad;
  const projection = -Math.cos(headings[driver][0] * rad - transverse);
  const face = flexible && Math.abs(projection) > 0.35 ? Math.sign(projection) : 0;
  const points = arms.map((_, i) => {
    const pt = [0, 0];
    pt[axis] = (((i ? 1 : -1) * span) / width) * direction;
    pt[1 - axis] = face;
    return pt;
  });
  const closure = closureOf(arms, seat, points);
  const joints = arms.map((a) => ({ base: a.base, part: a.id, on: a.on, at: a.top }));
  joints.push({ base: arms[0].id, part: seat, on: arms[0].end, at: points[0] });
  const planned = frames.map((f, i) => {
    const poses = f.poses.map((p) => p.slice());
    for (const [j, arm] of arms.entries()) {
      const p = poses[arm.id];
      p[arm.axis + 2] = length;
      p[4] = headings[driver][i] + (j === driver ? 0 : phase) - arm.heading;
    }
    poses[seat][axis + 2] = width;
    poses[seat][4] = orientation;
    const solved = interpolate(poses, poses, 0, joints);
    return { ...f, poses: solved, ...(i === 0 && { joints }) };
  });
  const failure = verifyParallel(planned, closure);
  if (failure) return failure;
  for (const a of arms) actors[a.id].pin = [actors[a.base].label, ...a.on, ...a.top];
  actors[seat].pin = [actors[arms[0].id].label, ...arms[0].end, ...points[0]];
  for (const [i, f] of frames.entries()) f.poses = planned[i].poses;
  for (const id of [arms[0].id, arms[1].id, seat]) actors[id].at = planned[0].poses[id].slice();
  return { links: cleanLinks, closure, changes: [{ field: "parallel", label: actors[seat].label }] };
}
