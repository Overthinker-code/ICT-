import { isDeepStrictEqual } from "node:util";
import { suspension, hang, checkSuspension, suspensionLaw } from "./rigging-suspension.mjs";
import { near, clean, compact, num, need, only, ofType, cord, totalReaction, metres, axial, fixed, point, format, mass, builder, prescribed } from "./rigging-shared.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";


// Only infer a connection for an isolated schematic whose topology, observed
// motion and scalar laws agree. The title, point IDs and order carry no physics.
// A drawing is not a source of replacement force, mass or distance readings.
function stiffness(label, unit) {
  const match = /(?:^|[^A-Za-z])k(?:_?\d+)?\s*[=＝:：]\s*(\d+(?:\.\d+)?)(?![.\d])(?:\s*(?:N|牛顿)\s*\/\s*([A-Za-z]+|毫米|厘米|米))?/i.exec(clean(label));
  if (!match) return;
  return +match[1] * (match[2] ? metres.get(unit) / metres.get(match[2]) : 1);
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

// A thick board can be drawn using its centre line or its underside as the
// support plane. Infer that offset from *each spring's own force law*. An
// unloaded tip must not follow the board through the gap.
function independentFeet(input,frames,c) {
  const first=frames[0],board=only(ofType(first.objects,"block"));
  const springs=ofType(first.objects,"spring");
  const arrow=only(ofType(first.objects,"arrow")),reaction=totalReaction(input);
  if(!board||board.angle||board.w<=2*board.h||!arrow||!reaction||c.unit!==input.unit||
    !springs.length||first.objects.length!==springs.length+2||
    compact(arrow.label)!==compact(reaction.label)||arrow.refs[0]!==board.refs[0])return;
  const hub=board.refs[0],p=board.nodes[0],w=board.w,h=board.h;
  const a={x:num(p.x-w/2),y:num(p.y-h/2)},b={x:num(p.x+w/2),y:a.y};
  const forces=input.readings.filter(r=>r!==reaction&&compact(r.unit)==="N");
  if(forces.length!==springs.length)return;
  const parts=[];
  for(const spring of springs){
    const [base,top]=[...spring.refs].sort((u,v)=>first.points[u].y-first.points[v].y);
    const B=first.points[base],P=first.points[top],k=stiffness(spring.label,c.unit);
    if(!(k>0)||B.y>=a.y-c.max||B.y>=P.y||P.x<=a.x||P.x>=b.x||!axial(B,P)||
      parts.some(q=>near(q.P.x,P.x)||!near(q.B.y,B.y)))return;
    const side=P.x<p.x?"左":P.x>p.x?"右":"";
    const matches=label=>!/^[左右]/.test(compact(label))||compact(label).startsWith(side||"!");
    if(!matches(spring.label))return;
    const possible=[];
    for(const row of forces){
      if(!matches(row.label))continue;
      const last=frames.at(-1).measurements[row.key];
      const gap=num(c.max-last/k);
      if(!(last>0)||gap<0&&!near(gap,0)||gap>=c.max)continue;
      const datum=P.y+gap;
      if(!near(datum,a.y)&&!near(datum,p.y))continue;
      if(frames.every(f=>near(f.measurements[row.key],k*Math.max(0,f.vars[c.key]-gap))))
        possible.push({row,gap:Math.max(0,gap),datum});
    }
    const hit=only(possible);
    if(!hit||parts.some(part=>!near(part.datum,hit.datum)))return;
    forces.splice(forces.indexOf(hit.row),1);
    parts.push({index:spring.index,base,top,B,P,k,gap:hit.gap,key:hit.row.key,datum:hit.datum});
  }
  if(new Set([hub,arrow.refs[1],...parts.flatMap(q=>[q.base,q.top])]).size!==input.points.length)return;
  const shared={hub,p,w,h,floor:first.objects.length,feet:[parts[0].B],independent:true};
  const plan={kind:"compression",c,parts,reaction,plate:board.index,arrow:arrow.index,a,b,
    peak:frames.at(-1).measurements[reaction.key],shared};
  if(plan.peak>0&&frames.every(f=>compressionLaw(plan,f)))return plan;
}

function compressionLaw({ c, a, b, parts, plate, arrow, reaction, shared }, f) {
  const d = f.vars[c.key], y = a.y - d;
  if (shared) {
    const rect = f.objects[plate];
    if(shared.independent){
      if(!axial(...f.objects[arrow].nodes)||
        parts.some(part=>{
          const top=f.points[part.top],travel=part.P.y-top.y;
          const compression=Math.max(0,d-part.gap);
          return !fixed(part.B,f.points[part.base]) || !axial(top,part.P) ||
            !(near(travel,d)||near(travel,compression)) ||
            !near(f.measurements[part.key],part.k*compression);
        }))return false;
      return !rect.angle && near(rect.w,shared.w)&&near(rect.h,shared.h)&&axial(rect.nodes[0],shared.p)&&
        near(rect.nodes[0].y-shared.h/2,y)&&
        near(f.measurements[reaction.key],parts.reduce((sum,part)=>sum+f.measurements[part.key],0));
    }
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
      input.objects.some(o => o.show != null || (o.readout && !(hasRope && o.type==="block"))) ||
      input.readings.some(r => r.distance) ||
      input.points.some(p => p.x == null || p.y == null || p.dragY || (hasRope && p.drag)) ||
      /\b[A-Za-z]\w*_[xy]\b/.test(JSON.stringify([input.readings, input.points, input.objects, input.checks]))) return;
  const model = stageCompiler(input);
  const frames = Array.from({ length: 9 }, (_, i) => model.frame({ [c.key]: c.max * i / 8 }));
  const plan = hasRope ? suspension(input, frames, c) :
    compression(input, frames, c) ?? sharedPlate(input, frames, c) ?? independentFeet(input,frames,c);
  if (plan) return { ...plan, model };
}

function support(input, plan, question, mounted) {
  const { a, b, peak, plate, parts, arrow, reaction, c, shared } = plan;
  const add = builder(input), rod = input.objects[plate];
  if (shared) {
    need(!prescribed(input, question, /原长|自由长度|自然长|坐标/),
      "题设指定了弹簧长度或位置，不能从压板中心推定端点。请按实际尺寸分别连接固定端和自由端。");
    if(!shared.independent)input.objects.push({ type: "arrow", label: reaction.label, tone: "rose", to: add({ x: a.x, y: a.y }) });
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
      spring.from = base ?? add(B);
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
  if (mounted) {
    need(!lower && !shared, "检查垫块、底座和压板之间的可用行程。");
    input.objects.push({ type: "track", from: add({ x: a.x, y: 0 }), to: add({ x: b.x, y: 0 }), tone: "ink" });
    for (const { B } of parts) if (B.y > 0) {
      input.objects.push({ type: "block", at: add({ x: B.x, y: B.y / 2 }),
        w: num(c.max * 0.88), h: B.y, label: "垫高 " + format(B.y) + " " + c.unit, tone: "ink" });
    }
  } else if (parts.every(p => near(p.B.y, parts[0].B.y))) {
    const y = parts[0].B.y - lower;
    const floor = { type: "track", from: add({ x: a.x, y }), to: add({ x: b.x, y }), tone: "ink" };
    if (shared && !shared.independent) Object.assign(input.objects[shared.floor], floor);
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
    if(plan.turn>0 && plan.turn<c.max){
      if(!list.length){
        insert(0,"开始计时","先看轻物体的速度，再看两块的加速度方向。");
        insert(c.max,"计时结束","把当前高度与初始虚线对照。");
      }
      insert(plan.turn,"速度为零","此刻速度为零，加速度方向保持不变，随后轻物体向上运动。");
      insert(2*plan.turn,"回到起点","位移为零，速度与开始时大小相等、方向相反。");
      return list.sort((a,b)=>a.set?.[c.key]-b.set?.[c.key]);
    }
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
    const forces=[...clean(question).matchAll(/(?<![\d./+\-−])(\d+(?:\.\d+)?)\s*(?:N|牛顿)(?!\s*(?:\/|每|·|\w))/g)];
    // A force per increment ("每压 1 cm 多 2 N") describes a rate.
    // Do not turn either of the individual rates into a target stop.
    const target=only(forces.filter(m=>{
      const phrase=m.input.slice(0,m.index).split(/[，。？！,;；]/).at(-1);
      return !/每|劲度|刚度|增量/.test(phrase)&&
        (forces.length===1||/总弹力|合力|支持力|外力|下压力|为|是|达到|等于/.test(phrase));
    }));
    const F = Number(target?.[1]);
    const d = depthFor(plan, F);
    if (d !== undefined) insert(d, F + " N", "读出总弹力达到该值时的压板位移。");
  }
  if (!stops?.length || stops.every((s, i) => !i || s.set?.[c.key] >= stops[i - 1].set?.[c.key]))
    list.sort((a, b) => a.set?.[c.key] - b.set?.[c.key]);
  return list.length ? list : undefined;
}

// Neutral data for the plot, the exercise coach and the text model. The
// editable draft remains separate and is checked again after any edit.
function relationships(plan, mounted) {
  const {c}=plan;
  if(plan.kind==="pulley") {
    const [l,r]=plan.branches;
    return {system:"fixedPulley",time:c.key,leftKg:l.kg,rightKg:r.kg,
      heavy:l.kg>r.kg?"left":"right",heavyDownAcceleration:plan.a,
      heavyDownInitialSpeed:plan.v0,tensionN:plan.T,
      turnAtSeconds:plan.turn>0 && plan.turn<=c.max?plan.turn:null,
      returnAtSeconds:plan.turn>0 && 2*plan.turn<=c.max?2*plan.turn:null,
      unit:plan.distance.unit,dropKey:plan.distance.key,
      heavyDownSign:plan.polarity,arrow:plan.v0?"acceleration":"motion"};
  }
  return {system:"springSupport",displacement:c.key,unit:c.unit,totalKey:plan.reaction.key,
    supports:plan.parts.map(p=>({x:p.B.x,k:p.k,gap:p.gap,...(mounted&&{baseRise:p.B.y})})).sort((a,b)=>a.x-b.x)};
}

export function prepareRigging(input, stops, previous, question = "", springBed = false) {
  if (!input.objects.some(o => o.type === "spring" || cord(o))) return;
  const source = structuredClone(input), plan = identify(source);
  if (!plan) return;
  const mounted = springBed && plan.kind === "compression" && plan.parts.some(p => p.B.y > 0);
  const generated = (plan.kind === "pulley" ? hang : support)(input, plan, question, mounted);
  input.rigging = { kind: plan.kind, source, ...generated, law:relationships(plan, mounted) };
  return keyFrames(plan, stops, previous, question);
}

// Audit the rendered nodes, including the actual shape endpoints. Rebuilding
// expected coordinates from the generated expressions would miss stale links.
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
      input.readings.some(row => /加速度|位移.*为正/.test(row.label)) &&
      (wheel.type === "wheel" || /滑轮/.test(wheel.label))) {
    need(false, "两段绳穿过轮心。请连接左右轮缘的竖直切线与对应重物上表面，逐侧核对质量、升降、张力、加速度及等长位移。");
  }
  // A pair of vertical strings ending at the axle height is only valid
  // when each upper endpoint touches the corresponding rim. Do not infer
  // a correction if the two force balances above were inconclusive.
  if(wheel && /定滑轮/.test(wheel.label) && ropes.length===2 && blocks.length===2&&
    input.readings.some(r=>/张力|拉力/.test(r.label)&&compact(r.unit)==="N") &&
    blocks.every(b=>mass(b.label)>0)){
    const start=stageCompiler(input).frame({[input.controls[0].key]:input.controls[0].min});
    const wheelFrame=start.objects.find(o=>o.type===wheel.type);
    const origin=wheelFrame.nodes[0];
    const spans=start.objects.filter(cord);
    if(spans.every(s=>axial(...s.nodes)&&s.nodes.some(p=>near(p.y,origin.y))))
      need(spans.every(s=>near(Math.abs(s.nodes[0].x-origin.x),wheelFrame.r)),
        "定滑轮两侧的直绳与轮缘脱开。核对轮半径、切点位置与位移方向。");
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
  const mounted = meta?.spec?.springBed && plan.kind === "compression" && plan.parts.some(p => p.B.y > 0);
  if(meta?.law)need(isDeepStrictEqual(meta.law,relationships(plan,mounted)), "装置读数的说明与重新计算的装配不一致。");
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
      if (mounted) {
        const floor = only(ofType(shot.objects, "track")), shims = ofType(shot.objects, "block");
        need(floor?.nodes.every(p => near(p.y, 0)) && near(floor.nodes[0].x, plan.a.x) &&
          near(floor.nodes[1].x, plan.b.x) && shims.length === plan.parts.filter(p => p.B.y > 0).length,
          "垫块下端和未抬高的弹簧须由原有底面支撑。");
        for (const { B, base } of plan.parts) {
          need(fixed(shot.points[base], B), "弹簧底端必须保持在对应的支座上。");
          if (!(B.y > 0)) continue;
          const shim = only(shims.filter(o => axial(o.nodes[0], B)));
          need(shim && !shim.angle && near(shim.h, B.y) && near(shim.nodes[0].y, B.y / 2) &&
            near(shim.w, plan.c.max * 0.88) && compact(shim.label) === "垫高" + format(B.y) + plan.c.unit,
            "垫块必须从原底面延伸到弹簧底端，标注须和高度一致。");
        }
      }
    },
  };
}
