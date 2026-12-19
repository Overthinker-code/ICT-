import { stageCompiler } from "../labs/stage-model.mjs";
import { fail } from "./experiment-rules.mjs";

// Only infer a connection for an isolated schematic whose topology, observed
// motion and scalar laws agree. The title, point IDs and order carry no physics.
// A drawing is not a source of replacement force, mass or distance readings.
const near = (x, y) => Number.isFinite(x) && Number.isFinite(y) &&
  Math.abs(x - y) <= 1e-9 + 1e-8 * Math.max(Math.abs(x), Math.abs(y));
const clean = s => String(s || "").normalize("NFKC").trim();
const compact = s => clean(s).replace(/\s/g, "");
const num = x => Number(x.toPrecision(13));
const need = (ok, message) => { if (!ok) fail("rigging", message); };
const only = a => a.length === 1 ? a[0] : undefined;
const ofType = (objects, type) => objects.filter(o => o.type === type);
const cord = o => o.type === "rope" ||
  (o.type === "line" && /^(?:左|右|左侧|右侧)?(?:轻绳|细绳|绳子?|拉绳|绳段|悬绳)$/.test(compact(o.label)));
const totalReaction = input => measures(input, /^(?:总|合|弹簧总|弹簧的总|弹簧)?(?:弹力|支持力|回复力)(?:大小)?$/, "N");
const measures = (input, name, unit) => only(input.readings.filter(
  r => name.test(compact(r.label)) && compact(r.unit) === unit,
));
const metres = new Map([["m", 1], ["cm", 0.01], ["mm", 0.001], ["米", 1], ["厘米", .01], ["毫米", .001]]);
const axial = (a, b) => near(a.x, b.x);
const fixed = (a, b) => axial(a, b) && near(a.y, b.y);
const point = (input, id) => input.points.find(p => p.id === id);
const format = x => String(num(x));
const direction = label => {
  const d = compact(label);
  if (/力|速度|速率|动量|位移|摩擦|初始|原来|假设/.test(d)) return;
  const up = /向上|上升|上行|↑/.test(d), down = /向下|下落|下降|下行|↓/.test(d);
  return up !== down ? (up ? 1 : -1) : undefined;
};
function mass(label) {
  const m = only([...clean(label).matchAll(/(?<![\d./+\-−])(\d+(?:\.\d+)?)\s*(kg|g|千克|克)(?![a-z/])/giu)]);
  if (m) return +m[1] * (/^(?:g|克)$/i.test(m[2]) ? .001 : 1);
}
function stiffness(label, unit) {
  const match = /(?:^|[^A-Za-z])k(?:_?\d+)?\s*[=＝:：]\s*(\d+(?:\.\d+)?)(?![.\d])(?:\s*(?:N|牛顿)\s*\/\s*([A-Za-z]+|毫米|厘米|米))?/i.exec(clean(label));
  if (!match) return;
  return +match[1] * (match[2] ? metres.get(unit) / metres.get(match[2]) : 1);
}

function suspension(input, frames, c) {
  const start = frames[0];
  const wheel = only(start.objects.filter(o => o.type === "wheel" || o.type === "circle"));
  const ropes = start.objects.filter(cord), blocks = ofType(start.objects, "block");
  const arrows = ofType(start.objects, "arrow");
  if (!wheel || blocks.length !== 2 || ropes.length !== 2 || ![0, 2].includes(arrows.length) ||
      start.objects.length !== 5 + arrows.length || !["s", "秒"].includes(c.unit)) return;
  const distance = measures(input, /^(?:(?:下落|上升|下降|移动|运动|两侧|共同|重物|重盘|两盘)){0,2}(?:距离|路程|位移(?:大小|量)?|高度)$/, input.unit);
  if (!distance || !near(start.measurements[distance.key], 0)) return;
  const origin = wheel.nodes[0], hub = wheel.refs[0], { r } = wheel;
  const branches = [];
  for (const body of blocks) {
    const id = body.refs[0], p = body.nodes[0];
    const rope = only(ropes.filter(o => o.refs.includes(id) && o.refs.includes(hub)));
    const arrow = only(arrows.filter(o => o.refs[0] === id));
    const kg = mass(body.label), dir = direction(arrow?.label);
    const side = Math.sign(p.x - origin.x);
    if (!side || !rope || !(kg > 0) || (arrows.length && (!dir || !axial(p, arrow.nodes[1]))) ||
        body.angle || p.y > origin.y + 1e-9) return;
    const arrowMass = mass(arrow?.label);
    need(!arrowMass || near(arrowMass, kg), "运动箭头标注的质量与连接的物体不符，请同步更新质量和箭头。");
    branches.push({ id, p, kg, side, dir, w: body.w, h: body.h, tip: arrow?.refs[1],
      body: body.index, rope: rope.index, arrow: arrow?.index });
  }
  branches.sort((a, b) => a.side - b.side);
  const [left, right] = branches;
  if (left.side === right.side || (arrows.length && left.dir === right.dir) || near(left.kg, right.kg) ||
      new Set([hub, left.id, right.id, ...arrows.map(o => o.refs[1])]).size !== 3 + arrows.length ||
      !near(left.p.x + right.p.x, 2 * origin.x) ||
      !near(left.p.y, right.p.y) || input.points.length !== 3 + arrows.length) return;
  const accel = only(input.readings.filter(r => /^(?:系统|两侧|两盘)?加速度(?:大小)?$/.test(compact(r.label)) &&
    /^m\/s\^?2$/.test(compact(r.unit))));
  const tension = measures(input, /^(?:(?:绳中|绳|轻绳|绳子)的?)?(?:拉力|张力)$/, "N");
  const speed = measures(input, /^(?:速度(?:大小)?|速率)$/, "m/s");
  const heavy = left.kg > right.kg ? left : right;
  const light = heavy === left ? right : left;
  // The two tension balances give 2a = T(1/m_light - 1/m_heavy).
  // Do not assume an unprovided value of g or reverse an externally driven rig.
  if (!accel || !tension || !(start.measurements[accel.key] > 0)) return;
  const a = start.measurements[accel.key], T = start.measurements[tension.key];
  const factor = metres.get(input.unit);
  if (!near(a * 2, T * (1 / light.kg - 1 / heavy.kg))) return;
  if (!arrows.length) {
    // Without a stated arrow, infer a direction only after *both* tension
    // balances and the complete free-release displacement law are verified.
    for (const [index, branch] of branches.entries()) {
      branch.dir = branch === heavy ? -1 : 1;
      branch.arrow = start.objects.length + index;
    }
  }
  for (const row of input.readings) {
    const match = /^(左|右)(?:盘|重物|侧|块|物体)?(下降|上升|下落|向上|向下)(?:量|位移|距离|高度)$/.exec(compact(row.label));
    if (!match) continue;
    const branch = match[1] === "左" ? left : right;
    need(direction(match[2]) === branch.dir && metres.has(row.unit), "左右两侧的升降读数应与受力方向一致，并标明长度单位。");
    (branch.readings ??= []).push({ key: row.key, factor: metres.get(row.unit) });
  }
  const travel = frames.at(-1).measurements[distance.key];
  if (!(travel > 0)) return;
  const plan = { kind: "pulley", c, wheel: wheel.index, origin, r, branches, distance, accel, tension, speed,
    a, T, factor, travel };
  if (!frames.every(frame => suspensionLaw(plan, frame))) return;
  need(heavy.dir === -1, "标作运动方向的箭头与两物体质量、张力和加速度不一致，请核对两侧标注。");
  return plan;
}

function suspensionLaw({ c, wheel, origin, r, branches, distance, accel, tension, speed, a, T, factor }, f) {
  const t = f.vars[c.key], s = f.measurements[distance.key], w = f.objects[wheel];
  if (!fixed(origin, w.nodes[0]) || !near(w.r, r) ||
      !near(f.measurements[accel.key], a) || !near(f.measurements[tension.key], T) ||
      !near(s * factor, a * t * t / 2) || (speed && !near(f.measurements[speed.key], a * t))) return false;
  if (!near(branches.reduce((sum, b) => sum + (f.points[b.id].y - b.p.y), 0), 0)) return false;
  return branches.every(b => {
    const pos = f.points[b.id], tip = f.points[b.tip], body = f.objects[b.body];
    return axial(pos, b.p) && (!b.tip || axial(pos, tip)) && near(body.w, b.w) && near(body.h, b.h) &&
      (b.readings ?? []).every(q => near(f.measurements[q.key] * q.factor, s * factor)) &&
      !body.angle && near(Math.abs(pos.y - b.p.y), s);
  });
}

function compression(input, frames, c) {
  const start = frames[0], end = frames.at(-1);
  const plate = only(start.objects.filter(o => ["rod", "line", "track"].includes(o.type)));
  const arrow = only(ofType(start.objects, "arrow"));
  const springs = ofType(start.objects, "spring");
  if (!plate || !arrow || !springs.length || start.objects.length !== springs.length + 2 ||
      !plate.refs.includes(arrow.refs[0]) || c.unit !== input.unit) return;
  const reaction = totalReaction(input);
  if (!reaction || compact(arrow.label) !== compact(reaction.label) ||
      !near(start.measurements[reaction.key], 0) || !(end.measurements[reaction.key] > 0)) return;
  const [a, b] = [...plate.nodes].sort((u, v) => u.x - v.x);
  if (!near(a.y, b.y) || near(a.x, b.x)) return;
  const parts = [];
  for (const spring of springs) {
    const [base, top] = [...spring.refs].sort((u, v) => start.points[u].y - start.points[v].y);
    const B = start.points[base], P = start.points[top];
    if (!axial(B, P) || B.x < a.x || B.x > b.x || B.y >= a.y ||
        parts.some(s => near(s.B.x, B.x)) || !fixed(B, end.points[base])) return;
    const stroke = P.y - end.points[top].y;
    // A unilateral follower rests until contact and then follows the full
    // stroke. A spring never compressed in the range has an unknown gap.
    if (!(stroke > 0) || stroke > c.max + 1e-9) return;
    const gap = num(Math.max(0, c.max - stroke));
    // A misplaced free end must be the mirror image of the inferred gap,
    // not any nearby spring with coincidentally similar travel.
    if (!near(Math.abs(P.y - a.y), gap) || a.y - gap <= B.y) return;
    const k = stiffness(spring.label, c.unit);
    if (!(k > 0)) return;
    parts.push({ index: spring.index, base, top, B, P, k, gap });
  }
  if (new Set([...plate.refs, arrow.refs[1], ...parts.flatMap(p => [p.top, p.base])]).size !==
      parts.length * 2 + 3 || input.points.length !== parts.length * 2 + 3) return;
  const plan = { kind: "compression", c, parts, reaction, plate: plate.index, arrow: arrow.index,
    a, b, peak: end.measurements[reaction.key] };
  if (frames.every(frame => compressionLaw(plan, frame))) return plan;
}

// Some drafts connect every free end to the *centre* of a translating
// block. Resolve this shorthand only with an independent fixed baseline,
// unloaded contact heights and a force law for every individual spring.
function sharedPlate(input, frames, c) {
  const start = frames[0], center = only(ofType(start.objects, "block"));
  const floor = only(start.objects.filter(o => ["line", "track"].includes(o.type)));
  const springs = ofType(start.objects, "spring"), reaction = totalReaction(input);
  if (!center || !floor || !reaction || springs.length < 2 || c.unit !== input.unit ||
      center.angle || center.w <= 2 * center.h || start.objects.length !== springs.length + 2 ||
      !near(floor.nodes[0].y, floor.nodes[1].y) ||
      !/^(?:地面|底座|基座|固定端|固定面|台面|底板|地板)$/.test(compact(floor.label))) return;
  const hub = center.refs[0], p = center.nodes[0], y = num(p.y - center.h / 2);
  const a = { x: num(p.x - center.w / 2), y }, b = { x: num(p.x + center.w / 2), y };
  const bottom = floor.nodes[0].y;
  if (bottom >= y - c.max || prescribed(input, "", /原长|自由长度|自然长|坐标/)) return;
  const forces = input.readings.filter(r => r !== reaction && compact(r.unit) === "N");
  if (forces.length !== springs.length) return;
  const parts = [];
  for (const spring of springs) {
    if (!spring.refs.includes(hub)) return;
    const top = spring.refs.find(id => id !== hub), P = start.points[top];
    const k = stiffness(spring.label, c.unit);
    if (!P || !(k > 0) || P.x <= a.x || P.x >= b.x || parts.some(part => near(part.P.x, P.x))) return;
    const gap = num(p.y - P.y);
    if (gap < 0 || gap >= c.max) return;
    const side = P.x < p.x ? "左" : P.x > p.x ? "右" : "";
    const hasSide = label => !/^[左右]/.test(compact(label)) || (!!side && compact(label).startsWith(side));
    const j = forces.findIndex(row => hasSide(row.label) &&
      frames.every(f => near(f.measurements[row.key], k * Math.max(0, f.vars[c.key] - gap))));
    if (j < 0 || !hasSide(spring.label)) return;
    const key = forces.splice(j, 1)[0].key;
    parts.push({ index: spring.index, top, B: { x: P.x, y: bottom }, P, key, k, gap });
  }
  if (!parts.some(part => !part.gap) || !parts.some(part => part.P.x < p.x) ||
      !parts.some(part => part.P.x > p.x) ||
      new Set([hub, ...parts.map(part => part.top), ...floor.refs]).size !== input.points.length) return;
  const shared = { hub, floor: floor.index, feet: floor.nodes, h: center.h, w: center.w, p };
  const plan = { kind: "compression", c, parts, reaction, plate: center.index, arrow: start.objects.length,
    a, b, peak: frames.at(-1).measurements[reaction.key], shared };
  if (plan.peak > 0 && frames.every(f => compressionLaw(plan, f))) return plan;
}

function compressionLaw({ c, a, b, parts, plate, arrow, reaction, shared }, f) {
  const d = f.vars[c.key], y = a.y - d;
  if (shared) {
    const rect = f.objects[plate];
    return !rect.angle && near(rect.w, shared.w) && near(rect.h, shared.h) &&
      axial(rect.nodes[0], shared.p) && near(rect.nodes[0].y - shared.h / 2, y) &&
      shared.feet.every((foot, i) => fixed(foot, f.objects[shared.floor].nodes[i])) &&
      parts.every(part => fixed(f.points[part.top], part.P) &&
        near(f.measurements[part.key], part.k * Math.max(0, d - part.gap))) &&
      near(f.measurements[reaction.key], parts.reduce((sum, part) => sum + f.measurements[part.key], 0));
  }
  const [left, right] = [...f.objects[plate].nodes].sort((u, v) => u.x - v.x);
  if (!axial(left, a) || !axial(right, b) || !near(left.y, y) || !near(right.y, y) ||
      !axial(...f.objects[arrow].nodes)) return false;
  let F = 0;
  for (const { base, top, B, P, k, gap } of parts) {
    const delta = Math.max(0, d - gap);
    if (!fixed(f.points[base], B) || !axial(f.points[top], B) || !near(P.y - f.points[top].y, delta)) return false;
    F += k * delta;
  }
  return near(f.measurements[reaction.key], F);
}

function identify(input) {
  if (input.controls?.length !== 1 || !metres.has(input.unit) || !input.objects?.length) return;
  const c = input.controls[0], hasRope = input.objects.filter(cord).length === 2;
  if ((!hasRope && !ofType(input.objects, "spring").length) || c.min !== 0 || c.discrete ||
      input.objects.some(o => o.show != null || o.readout) ||
      input.readings.some(r => r.distance) ||
      input.points.some(p => p.x == null || p.y == null || p.dragY || (hasRope && p.drag)) ||
      /\b[A-Za-z]\w*_[xy]\b/.test(JSON.stringify([input.readings, input.points, input.objects, input.checks]))) return;
  const model = stageCompiler(input);
  const frames = Array.from({ length: 9 }, (_, i) => model.frame({ [c.key]: c.max * i / 8 }));
  const plan = hasRope ? suspension(input, frames, c) :
    compression(input, frames, c) ?? sharedPlate(input, frames, c);
  if (plan) return { ...plan, model };
}

// Generated nodes are separate from the editable graph. A local revision
// starts with the source, never with generated rim, hook or drag nodes.
function builder(input) {
  const used = new Set([...input.values, ...input.controls, ...input.readings, ...input.points].map(i => i.key || i.id));
  let next = 0;
  return body => {
    let id;
    do { id = "rig" + ++next; } while ([id, id + "_x", id + "_y"].some(k => used.has(k)));
    input.points.push({ id, ...body });
    return id;
  };
}

// A constraint such as “绳长不变” does not set a numerical length. Conversely
// an absolute height or labelled rest length is not illustration clearance.
function prescribed(input, question, fields) {
  const texts = [question, ...input.objects.map(o => o.label), ...input.readings.map(r => r.label)];
  const numeric = /(?:\d|\.\d|[一二三四五六七八九十两半]+(?:毫|厘)?米)/;
  return texts.some(text => clean(text).split(/[。?!？！；，,]/).some(part => {
    const match = fields.exec(part);
    return match && numeric.test(part.slice(match.index + match[0].length, match.index + match[0].length + 12));
  }));
}

function hang(input, plan, question) {
  const { r, origin, branches, travel, wheel } = plan, add = builder(input);
  const h = Math.max(...branches.map(b => b.h));
  const release = num(Math.min(branches[0].p.y, origin.y - travel - h / 2 - Math.max(r * 1.5, h * .7)));
  const shift = !near(release, branches[0].p.y) || !near(origin.x - branches[0].p.x, r);
  const squeeze = (branches[0].w + branches[1].w) / 2 >= 2 * r;
  need(!((shift || squeeze) && prescribed(input, question,
    /绳长|绳子.{0,4}长为|相距|间距|盘宽|盘高|宽度|边长|初始高度|距地|离地|坐标|悬挂高度/)),
    "题设给出几何尺寸，请显式连接轮缘切点与重物顶端，保留题给长度并检查全程间隙。");
  const wheelObj = input.objects[wheel];
  wheelObj.type = "wheel";
  const markers = [];
  for (const b of branches) {
    if (!b.tip) input.objects.push({
      type: "arrow", label: b.dir > 0 ? "上升" : "下降", tone: input.objects[b.body].tone,
      to: add({ x: b.p.x, y: b.p.y }),
    });
    const body = input.objects[b.body], rope = input.objects[b.rope], arrow = input.objects[b.arrow];
    const p = point(input, b.id), tip = point(input, arrow.to);
    rope.type = "rope";
    const x = num(origin.x + b.side * r);
    if (squeeze) body.w = num(Math.min(1.68 * r, b.w));
    // Keep the mass, drop law, wheel radius, and bottom-to-top extent of
    // each block. Only the unspecified illustration clearance may change.
    p.x = x;
    p.y = release + (b.dir > 0 ? "+" : "-") + "abs((" + p.y + ")-(" + b.p.y + "))";
    rope.from = add({ x, y: origin.y });
    rope.to = add({ x, y: b.id + "_y+" + format(b.h / 2) });
    const ax = num(x + b.side * (Math.min(b.w, 2 * r) / 2 + .62 * r));
    const half = num(Math.max(.86 * r, .45 * b.h) * b.dir);
    arrow.from = add({ x: ax, y: b.id + "_y-(" + half + ")" });
    tip.x = ax;
    tip.y = b.id + "_y+(" + half + ")";
    input.points.splice(input.points.indexOf(tip), 1);
    input.points.push(tip);
    markers.push(add({ x: ax + b.side * .55 * r, y: release }));
  }
  wheelObj.angle ??= "(" + branches[1].id + "_y-(" + release + "))/" + r;
  input.objects.push({ type: "guide", from: markers[0], to: markers[1], tone: "mist", label: "释放位置" });
  return { wheel };
}

function support(input, plan, question) {
  const { a, b, peak, plate, parts, arrow, reaction, c, shared } = plan;
  const add = builder(input), rod = input.objects[plate];
  if (shared) {
    need(!prescribed(input, question, /原长|自由长度|自然长|坐标/),
      "题设指定了弹簧长度或位置，不能从压板中心推定端点。请按实际尺寸分别连接固定端和自由端。");
    input.objects.push({ type: "arrow", label: reaction.label, tone: "rose", to: add({ x: a.x, y: a.y }) });
  }
  const vector = input.objects[arrow];
  const width = b.x - a.x;
  const minLength = a.y - c.max - Math.max(...parts.map(p => p.B.y));
  const lower = minLength <= 1e-9 ? num(Math.min(width / 4, .5 * c.max) - minLength) : 0;
  need(!lower || !prescribed(input, question, /原长|自由长度|自然长|板.{0,7}(?:离地|距地|高度|坐标)|底座高度/),
    "请保留弹簧原长和压板高度，检查最大行程下的可用空间。");
  for (const { index, base, top, B, gap } of parts) {
    const p = point(input, top);
    if (shared) {
      const spring = input.objects[index];
      spring.from = add(B);
      spring.to = top;
    } else point(input, base).y = num(B.y - lower);
    p.y = "min(" + format(a.y - gap) + "," + format(a.y) + "-" + c.key + ")";
    delete p.drag;
  }
  // Locate the resultant from the first moment of all active springs.
  // At zero force there is no line of action and the vector disappears.
  const ref = Math.min(...parts.map(p => p.B.x));
  const F = input.values.some(v => v.key === reaction.expr) ? reaction.expr :
    "(" + parts.map(p => format(p.k) + "*max(0," + c.key + "-" + p.gap + ")").join("+") + ")";
  const moment = parts.filter(p => p.B.x !== ref)
    .map(p => format((p.B.x - ref) * p.k) + "*max(0," + c.key + "-" + p.gap + ")").join("+");
  const x = moment ? ref + "+(" + moment + ")/select(" + F + ">0," + F + ",1)" : ref;
  const tip = point(input, vector.to);
  vector.from = add({ x, y: format(a.y + (shared?.h ?? 0)) + "-" + c.key });
  tip.y = vector.from + "_y+" + F + "*" + format(.47 * width / peak);
  tip.x = vector.from + "_x";
  input.points.splice(input.points.indexOf(tip), 1);
  input.points.push(tip);
  // A free spring end can be stationary for part of the stroke. Give the
  // moving plate one continuous handle rather than dragging those free ends.
  for (const p of input.points) delete p.drag;
  const handle = shared?.hub ?? add({ between: [rod.from, rod.to], drag: c.key });
  if (shared) point(input, handle).drag = c.key;
  if (parts.every(p => near(p.B.y, parts[0].B.y))) {
    const y = parts[0].B.y - lower;
    const floor = { type: "track", from: add({ x: a.x, y }), to: add({ x: b.x, y }), tone: "ink" };
    if (shared) Object.assign(input.objects[shared.floor], floor);
    else input.objects.push(floor);
  }
  return { handle };
}

// In each interval between contacts the measured force is K*d - offset.
// This inverse is unique for every positive attainable force. Never move a
// stop on the strength of an arbitrary number in a caption or a note.
function depthFor(plan, force) {
  if (!(force > 0) || force > plan.peak && !near(force, plan.peak)) return;
  const order = [...plan.parts].sort((a, b) => a.gap - b.gap);
  let K = 0, offset = 0;
  for (const [i, part] of order.entries()) {
    K += part.k;
    offset += part.k * part.gap;
    const end = order[i + 1]?.gap ?? plan.c.max;
    const x = (force + offset) / K;
    if (x > end && !near(x, end)) continue;
    const d = Math.min(end, num(x));
    const frame = plan.model.frame({ [plan.c.key]: d });
    if (compressionLaw(plan, frame) && near(frame.measurements[plan.reaction.key], force)) return d;
  }
}

function forceTitle(stop) {
  const title = compact(stop.title);
  if (!/总|合/.test(title) && /(?:左|右|第.[支根个])(?:边|侧)?弹?簧/.test(compact(stop.note))) return;
  const m = /^(?:(?:弹簧的?)?(?:总弹力|合弹力|总支持力|总回复力)|维持(?:平衡|静止)?|平衡力|F(?:总)?)?(?:为|达到|等于|=|:)?(\d+(?:\.\d+)?)(?:N|牛顿)$/.exec(title);
  if (m) return Number(m[1]);
}

function pressureStop(plan, stop) {
  const { c, parts, reaction } = plan, raw = stop.set?.[c.key];
  if ((typeof raw !== "number" && !(typeof raw === "string" && raw.trim())) ||
      (stop.note != null && typeof stop.note !== "string")) return stop;
  const x = Number(raw);
  if (!(x >= c.min && x <= c.max) || Object.keys(stop.set ?? {}).length !== 1) return stop;
  const target = forceTitle(stop);
  if (target > 0) {
    const d = depthFor(plan, target);
    need(d !== undefined, "预设「" + stop.title + "」在行程内无法由各簧压缩量求出，请核对目标、刚度和最大行程。");
    if (near(d, x)) return stop;
    return { ...stop, set: { [c.key]: d },
      note: "下压 " + d + " " + c.unit + "，" + reaction.label + "为 " + target + " N。" };
  }
  if (compact(stop.title).includes("接触") && parts.some(part => near(part.gap, x))) {
    const force = num(plan.model.frame({ [c.key]: x }).measurements[reaction.key]);
    return { ...stop, note: "刚接触的弹簧尚未压缩，继续下压才会提供弹力。此时" +
      reaction.label + "为 " + force + " N。" };
  }
  return stop;
}

function verifyPressureStops(plan, stops) {
  for (const stop of stops ?? []) {
    const d = stop.set?.[plan.c.key];
    const frame = plan.model.frame({ [plan.c.key]: d });
    const actual = frame.measurements[plan.reaction.key];
    const total = plan.parts || /总弹力|合弹力|总支持力|总回复力/.test(compact(stop.title));
    const target = total ? forceTitle(stop) : undefined;
    const note = compact(stop.note);
    const stated = /^下压(\d+(?:\.\d+)?)(cm|mm|m|厘米|毫米|米)(?:时|,)(?:弹簧的?)?(?:总弹力|合弹力|总支持力|总回复力)/.exec(note);
    const claims = [...note.matchAll(/(?:^|[,;。]|^下压\d+(?:\.\d+)?(?:cm|mm|m|厘米|毫米|米)时)(?:此时)?(?:弹簧的?)?(?:总弹力|合弹力|总支持力|总回复力)(?:恰好?|正好)?(?:为|是|达到|等于|=|:)(\d+(?:\.\d+)?)(?:N|牛顿)(?=[,;。]|$)/g)];
    need((!stated || near(d * metres.get(plan.c.unit), +stated[1] * metres.get(stated[2]))) &&
      (target === undefined || near(actual, target)) && claims.every(m => near(actual, +m[1])),
      "预设「" + stop.title + "」的合力标注不符。当前下压量为 " + d + plan.c.unit +
      "，按各簧压缩量复算得 " + num(actual) + " N，请调整预设或说明。");
  }
}

function keyFrames(plan, stops, previous, question) {
  const { c, kind } = plan;
  let list = Array.isArray(stops) ? [...stops] : [];
  const insert = (x, title, note) => {
    if (x < 0 || x > c.max || list.length >= 5 || list.some(s => near(s.set?.[c.key], x))) return;
    list.push({ title, set: { [c.key]: x }, note });
  };
  if (kind === "pulley") {
    // On a mass edit the original time remains meaningful. Do not retain the
    // previous side's explanation, masses or derived measurements.
    if (!previous?.input || list.some(s => s.set?.[c.key] > 0 && s.set[c.key] < c.max)) return;
    if ((previous.input.rigging ?? identify(previous.input))?.kind !== "pulley") return;
    const old = previous.input.controls.find(control => control.key === c.key);
    if (old?.unit !== c.unit) return;
    for (const stop of previous.input.stops ?? []) {
      const x = stop.set[c.key];
      if (Number.isFinite(x)) insert(x, x + " " + c.unit, "比较两侧相对释放位置的变化。");
    }
  } else {
    list = list.map(stop => pressureStop(plan, stop));
    if (!list.length) {
      insert(0, "起始位置", "拖动压板中部的圆环，观察各弹簧何时开始受压。");
      insert(c.max, "最大行程", "比较各弹簧的压缩量与合力。");
    }
    for (const { gap } of plan.parts) if (gap > 0)
      insert(gap, "接触 " + gap + " " + c.unit, "刚接触的弹簧压缩量为零，继续下压后才开始提供弹力。");
    const target = only([...clean(question).matchAll(/(?<![\d./+\-−])(\d+(?:\.\d+)?)\s*(?:N|牛顿)(?!\s*(?:\/|每|·|\w))/g)]);
    const F = Number(target?.[1]);
    const d = depthFor(plan, F);
    if (d !== undefined) insert(d, F + " N", "读出总弹力达到该值时的压板位移。");
  }
  if (!stops?.length || stops.every((s, i) => !i || s.set?.[c.key] >= stops[i - 1].set?.[c.key]))
    list.sort((a, b) => a.set?.[c.key] - b.set?.[c.key]);
  return list.length ? list : undefined;
}

export function prepareRigging(input, stops, previous, question = "") {
  if (!input.objects.some(o => o.type === "spring" || cord(o))) return;
  const source = structuredClone(input), plan = identify(source);
  if (!plan) return;
  const generated = (plan.kind === "pulley" ? hang : support)(input, plan, question);
  input.rigging = { kind: plan.kind, source, ...generated };
  return keyFrames(plan, stops, previous, question);
}

// Audit the rendered nodes, including the actual shape endpoints. Rebuilding
// expected coordinates from the generated expressions would miss stale links.
function checkSuspension(plan, initial, shot, current) {
  const { wheel, r, origin, branches, distance, factor, c, accel, tension, speed } = plan;
  const disk = current.get(wheel), t = shot.vars[c.key], s = shot.measurements[distance.key];
  need(disk?.type === "wheel" && fixed(disk.nodes[0], origin) && near(disk.r, r),
    "绳必须绕过固定轮缘，不能斜穿轮心。请重新装配绳段和切点。");
  const a = shot.measurements[accel.key], T = shot.measurements[tension.key];
  need(near(s * factor, a * t * t / 2) && near(a, plan.a) && near(T, plan.T) &&
    (!speed || near(shot.measurements[speed.key], a * t)), "下落量、加速度、张力与释放后的时间不符。");
  let ropeLength = Math.PI * r, oldLength = Math.PI * r;
  const [left, right] = branches.map(b => {
    const body = current.get(b.body), cord = current.get(b.rope), marker = current.get(b.arrow);
    need(body?.type === "block" && body.refs[0] === b.id && near(mass(body.label), b.kg) &&
      near(body.h, b.h) && !body.angle && cord?.type === "rope" && marker?.type === "arrow",
      "请核对物体、质量与左右绳段的连接关系。");
    const p = body.nodes[0], delta = p.y - initial.points[b.id].y;
    const [rim, hook] = cord.nodes;
    need(near(rim.x, origin.x + b.side * r) && near(rim.y, origin.y) && axial(rim, hook) &&
      axial(hook, p) && near(hook.y, p.y + body.h / 2) && rim.y > hook.y,
      "绳段须与轮缘相切并连接重物上表面，不能穿过轮心或重物。");
    const [tail, tip] = marker.nodes;
    need(near(delta, b.dir * s) && axial(tail, tip) && (tip.y - tail.y) * b.dir > 0 &&
      near((tail.y + tip.y) / 2, p.y) && (tip.x - p.x) * b.side > body.w / 2 &&
      direction(marker.label) === b.dir,
      "重物相对释放位置的实际运动、侧向箭头与下落量不一致。");
    ropeLength += rim.y - hook.y;
    oldLength += origin.y - initial.points[b.id].y - b.h / 2;
    return body;
  });
  need(left.nodes[0].x + left.w / 2 < right.nodes[0].x - right.w / 2 &&
    near(initial.points[branches[0].id].y, initial.points[branches[1].id].y),
    "两侧重物的释放位置不一致或发生碰撞。");
  need(near(ropeLength, oldLength), "两侧直绳与轮缘弧长之和必须保持不变。");
  need(near(r * (disk.angle - initial.objects.find(o => o.index === wheel).angle),
    right.nodes[0].y - initial.points[branches[1].id].y), "轮缘弧长和方向与右侧绳段位移不符。");
}

function checkCompression(plan, initial, shot, current) {
  const { plate, parts, arrow, reaction, c, a, b, shared } = plan;
  const board = current.get(plate), vector = current.get(arrow), d = shot.vars[c.key];
  const bottom = a.y - d;
  need(vector?.type === "arrow" && near(vector.nodes[0].y, bottom + (shared?.h ?? 0)),
    "合力箭头应当始终附着在承压面上。");
  if (shared) {
    const floor = current.get(shared.floor);
    need(board?.type === "block" && !board.angle && near(board.w, shared.w) && near(board.h, shared.h) &&
      axial(board.nodes[0], shared.p) && near(board.nodes[0].y - board.h / 2, bottom) &&
      floor?.type === "track" && floor.nodes.every(p => near(p.y, shared.feet[0].y)) &&
      near(floor.nodes[0].x, a.x) && near(floor.nodes[1].x, b.x),
      "压板应保持水平并竖直下移，弹簧下端应固定在底座上。");
  } else need(board && ["rod", "line", "track"].includes(board.type) &&
    board.nodes.every(p => near(p.y, a.y - d)) &&
    near(Math.min(...board.nodes.map(p => p.x)), a.x) && near(Math.max(...board.nodes.map(p => p.x)), b.x),
    "压板必须保持水平，竖直位移与下压量应相同。");
  let force = 0, moment = 0;
  for (const { index, base, top, key, k, gap, B } of parts) {
    const spring = current.get(index), anchor = shared ? spring?.refs.find(ref => ref !== top) : base;
    const foot = shot.points[anchor], cap = shot.points[top];
    need(foot && cap && spring?.type === "spring" && near(stiffness(spring.label, c.unit), k) &&
      spring.refs.includes(anchor) && spring.refs.includes(top) &&
      fixed(foot, shared ? B : initial.points[anchor]) && axial(foot, cap) && axial(foot, B) && cap.y > foot.y,
      "弹簧两端没有正确连接，或已越过固定端。请检查可用行程。");
    const clearance = bottom - cap.y, delta = initial.points[top].y - cap.y;
    need(near(clearance, Math.max(0, gap - d)) && near(delta, Math.max(0, d - gap)) &&
      (!key || near(shot.measurements[key], k * delta)),
      "弹簧自由端必须在板下，接触前留出间隙，接触后随板移动。");
    force += k * delta;
    moment += k * delta * (cap.x - a.x);
  }
  const [tail, tip] = vector.nodes, shown = tip.y - tail.y;
  need(near(force * (tail.x - a.x), moment), "总弹力的作用线与各弹簧对板端产生的合力矩不符。");
  need(near(force, shot.measurements[reaction.key]) && axial(tail, tip) &&
    (near(force, 0) ? near(shown, 0) : shown > 0),
    "由各弹簧实际压缩量算出的合力与读数或箭头方向不一致。总弹力应向上作用于压板。");
}

// Refuse two unambiguous penetrations even if force/time data are too
// sparse to derive a unique replacement. Ordinary spokes, angled springs,
// pinned joints and other mechanisms keep their original topology.
function checkUnresolvedLinks(input) {
  if (input.controls.length !== 1 || input.objects.some(o => o.show != null)) return;
  const objects = input.objects, blocks = ofType(objects, "block"), ropes = objects.filter(cord);
  const wheel = only(objects.filter(o => o.type === "wheel" || o.type === "circle"));
  if (wheel && ropes.length === 2 && blocks.length === 2 &&
      blocks.every(block => mass(block.label) > 0 && ropes.some(rope =>
        [rope.from, rope.to].includes(wheel.at) && [rope.from, rope.to].includes(block.at))) &&
      input.readings.some(row => /张力|拉力/.test(row.label) && compact(row.unit) === "N") &&
      input.readings.some(row => /加速度/.test(row.label)) &&
      (wheel.type === "wheel" || /滑轮/.test(wheel.label))) {
    need(false, "两段绳穿过轮心。请连接左右轮缘的竖直切线与对应重物上表面，逐侧核对质量、升降、张力、加速度及等长位移。");
  }
  const c = input.controls[0], springs = ofType(objects, "spring");
  if (!springs.length || !metres.has(c.unit)) return;
  const reaction = totalReaction(input);
  if (!reaction) return;
  const model = stageCompiler(input);
  verifyPressureStops({ c, model, reaction }, input.stops);
  const block = only(blocks);
  if (!block || springs.length < 2 || !springs.every(o => [o.from, o.to].includes(block.at)) ||
      !objects.some(o => ["line","track"].includes(o.type) && o.from === o.to &&
        /地面|底座|固定端|地板/.test(o.label))) return;
  const first = model.frame({ [c.key]: c.min });
  const rect = only(ofType(first.objects, "block"));
  if (rect && !rect.angle && rect.w > 2 * rect.h && ofType(first.objects, "spring").some(spring =>
    spring.nodes.every(p => Math.abs(p.x - rect.nodes[0].x) <= rect.w / 2 &&
      Math.abs(p.y - rect.nodes[0].y) <= rect.h / 2)))
    need(false, "弹簧穿入板内且未连接固定端。请分别给出底座、各簧正上方的自由端和板下表面，按间隙、刚度和实际压缩量核对每支弹力。");
}

export function riggingVerifier(input) {
  const meta = input.rigging, plan = identify(meta?.source ?? input);
  if (meta) need(plan && plan.kind === meta.kind && plan.c.key === input.driver && input.controls.length === 1,
    "装置的原始连接关系或控制量不完整，请重新生成。");
  if (!plan) return checkUnresolvedLinks(input);
  const pulley = plan.kind === "pulley";
  if (!pulley) verifyPressureStops(plan, input.stops);
  if (meta && pulley) need(meta.wheel === plan.wheel, "请核对绕绳轮的索引。");
  const initial = stageCompiler(input).frame({ [plan.c.key]: 0 });
  const compatible = pulley ? suspensionLaw : compressionLaw;
  return {
    rule: pulley ? "绳长、切点与重物运动方向" : "压板行程、接触间隙与实际弹力",
    inspect(shot) {
      const raw = plan.model.frame({ [plan.c.key]: shot.vars[plan.c.key] });
      need(compatible(plan, raw), "原始运动关系在当前状态下发生改变，请按分段条件重新装配。");
      for (const [key, value] of Object.entries(raw.measurements))
        need(near(shot.measurements[key], value), "装配修正不能改变原有读数，请核对 " + key + "。");
      const current = new Map(shot.objects.map(o => [o.index, o]));
      (pulley ? checkSuspension : checkCompression)(plan, initial, shot, current);
    },
  };
}
