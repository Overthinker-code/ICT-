import {
  near,
  compact,
  num,
  need,
  only,
  ofType,
  cord,
  measures,
  metres,
  axial,
  fixed,
  point,
  format,
  direction,
  mass,
  builder,
  prescribed,
} from "./rigging-shared.mjs";
// Explicitly signed readings are different from a positive drop distance.
// Keep the reference body and the declared positive direction together.
function signedComponent(input, quantity, unit) {
  const matches = [];
  for (const row of input.readings) {
    if (compact(row.unit) !== unit) continue;
    const label = compact(row.label);
    const m =
      /^(左|右)(?:端|侧)?(?:物体|物块|盘|轻块|重块|小块|重物|块)?(?:相对(?:初始位置|出发点|起点|初始|原位))?(?:的)?(位移|速度)\(?(?:以)?(?:竖直)?向?(上|下)(?:方向)?为正\)?$/.exec(
        label,
      );
    if (m && m[2] === quantity)
      matches.push({ ...row, side: m[1] === "左" ? -1 : 1, axis: m[3] === "上" ? 1 : -1 });
  }
  return only(matches);
}

function anchorFor(rope, id, hub, position, origin) {
  if (!rope.refs.includes(id)) return;
  if (rope.refs.includes(hub)) return { rope };
  const j = rope.refs.indexOf(id) === 0 ? 1 : 0;
  const p = rope.nodes[j];
  if (axial(p, position) && near(p.y, origin.y)) return { rope, anchor: rope.refs[j] };
}

export function suspension(input, frames, c) {
  const start = frames[0];
  const wheel = only(start.objects.filter((o) => o.type === "wheel" || o.type === "circle"));
  const ropes = start.objects.filter(cord),
    blocks = ofType(start.objects, "block");
  const arrows = ofType(start.objects, "arrow");
  if (
    !wheel ||
    blocks.length !== 2 ||
    ropes.length !== 2 ||
    ![0, 2].includes(arrows.length) ||
    start.objects.length !== 5 + arrows.length ||
    !["s", "秒"].includes(c.unit)
  )
    return;
  const distance =
    signedComponent(input, "位移", input.unit) ??
    measures(
      input,
      /^(?:已)?(?:(?:下落|上升|下降|移动|运动|两侧|共同|重物|重盘|两盘)){0,2}(?:距离|路程|位移(?:大小|量)?|高度)$/,
      input.unit,
    );
  if (!distance || !near(start.measurements[distance.key], 0)) return;
  const origin = wheel.nodes[0],
    hub = wheel.refs[0],
    { r } = wheel;
  const branches = [];
  for (const body of blocks) {
    const id = body.refs[0],
      p = body.nodes[0];
    const link = only(ropes.map((o) => anchorFor(o, id, hub, p, origin)).filter(Boolean));
    const rope = link?.rope;
    const arrow = only(arrows.filter((o) => o.refs[0] === id));
    const kg = mass(body.label),
      dir = direction(arrow?.label);
    const side = Math.sign(p.x - origin.x);
    if (
      !side ||
      !rope ||
      !(kg > 0) ||
      (arrows.length && (!dir || !axial(p, arrow.nodes[1]))) ||
      body.angle ||
      p.y > origin.y + 1e-9
    )
      return;
    const arrowMass = mass(arrow?.label);
    need(!arrowMass || near(arrowMass, kg), "运动箭头标注的质量与连接的物体不符，请同步更新质量和箭头。");
    branches.push({
      id,
      p,
      anchor: link.anchor,
      kg,
      side,
      dir,
      w: body.w,
      h: body.h,
      tip: arrow?.refs[1],
      body: body.index,
      rope: rope.index,
      arrow: arrow?.index,
    });
  }
  branches.sort((a, b) => a.side - b.side);
  const [left, right] = branches;
  const anchors = branches.map((b) => b.anchor).filter(Boolean);
  if (
    anchors.length === 1 ||
    new Set(anchors).size !== anchors.length ||
    anchors.some((id) => [hub, left.id, right.id, ...arrows.map((o) => o.refs[1])].includes(id))
  )
    return;
  if (
    left.side === right.side ||
    (arrows.length && left.dir === right.dir) ||
    near(left.kg, right.kg) ||
    new Set([hub, left.id, right.id, ...arrows.map((o) => o.refs[1])]).size !== 3 + arrows.length ||
    !near(left.p.x + right.p.x, 2 * origin.x) ||
    !near(left.p.y, right.p.y) ||
    input.points.length !== 3 + arrows.length + anchors.length
  )
    return;
  const accel = only(
    input.readings.filter(
      (r) =>
        /^(?:系统|两侧|两盘)?加速度(?:大小)?$/.test(compact(r.label)) && /^m\/s\^?2$/.test(compact(r.unit)),
    ),
  );
  const tension = measures(input, /^(?:(?:绳中|绳|轻绳|绳子)的?)?(?:拉力|张力)$/, "N");
  const speed = distance.side
    ? signedComponent(input, "速度", "m/s")
    : measures(input, /^(?:速度(?:大小)?|速率)$/, "m/s");
  const heavy = left.kg > right.kg ? left : right;
  const light = heavy === left ? right : left;
  // The two tension balances give 2a = T(1/m_light - 1/m_heavy).
  // Do not assume an unprovided value of g or reverse an externally driven rig.
  if (!tension || (!accel && !distance.side)) return;
  const T = start.measurements[tension.key];
  const a = accel ? start.measurements[accel.key] : (T * (1 / light.kg - 1 / heavy.kg)) / 2;
  if (!(a > 0)) return;
  const factor = metres.get(input.unit);
  if (!near(a * 2, T * (1 / light.kg - 1 / heavy.kg))) return;
  if (
    distance.side &&
    (arrows.length || !speed || speed.side !== distance.side || speed.axis !== distance.axis)
  )
    return;
  const polarity = distance.side ? distance.axis * (distance.side === heavy.side ? -1 : 1) : 1;
  // The signed speed of the heavy body is positive downwards. A negative
  // value means it rises first. Acceleration always points down for it.
  const signed = distance.side ? polarity * start.measurements[speed.key] : 0;
  // A body at rest has no direction. Reversing the reference branch can
  // produce -0, which JSON stores as 0. Keep every nonzero sign and the
  // strict law check intact when verifying a reloaded experiment.
  const v0 = signed === 0 ? 0 : signed;
  if (!arrows.length) {
    // Without a stated arrow, infer a direction only after *both* tension
    // balances and the complete free-release displacement law are verified.
    for (const [index, branch] of branches.entries()) {
      branch.dir = branch === heavy ? -1 : 1;
      branch.arrow = start.objects.length + index;
    }
  }
  for (const row of input.readings) {
    const match = /^(左|右)(?:盘|重物|侧|块|物体)?(下降|上升|下落|向上|向下)(?:量|位移|距离|高度)$/.exec(
      compact(row.label),
    );
    if (!match) continue;
    const branch = match[1] === "左" ? left : right;
    need(
      direction(match[2]) === branch.dir && metres.has(row.unit),
      "左右两侧的升降读数应与受力方向一致，并标明长度单位。",
    );
    (branch.readings ??= []).push({ key: row.key, factor: metres.get(row.unit) });
  }
  const turn = -v0 / a;
  const travel = Math.max(
    Math.abs(frames.at(-1).measurements[distance.key]),
    turn > 0 && turn < c.max ? (v0 * v0) / (2 * a * factor) : 0,
  );
  if (!(travel > 0)) return;
  const plan = {
    kind: "pulley",
    c,
    wheel: wheel.index,
    origin,
    r,
    branches,
    distance,
    accel,
    tension,
    speed,
    a,
    T,
    factor,
    travel,
    polarity,
    v0,
    turn,
  };
  if (!frames.every((frame) => suspensionLaw(plan, frame))) return;
  need(heavy.dir === -1, "标作运动方向的箭头与两物体质量、张力和加速度不一致，请核对两侧标注。");
  return plan;
}

export function suspensionLaw(
  { c, wheel, origin, r, branches, distance, accel, tension, speed, a, T, factor, polarity, v0 },
  f,
) {
  const t = f.vars[c.key],
    s = f.measurements[distance.key],
    w = f.objects[wheel];
  if (
    !fixed(origin, w.nodes[0]) ||
    !near(w.r, r) ||
    (accel && !near(f.measurements[accel.key], a)) ||
    !near(f.measurements[tension.key], T) ||
    !near(s * factor * polarity, v0 * t + (a * t * t) / 2) ||
    (speed && !near(f.measurements[speed.key] * polarity, v0 + a * t))
  )
    return false;
  if (
    !near(
      branches.reduce((sum, b) => sum + (f.points[b.id].y - b.p.y), 0),
      0,
    )
  )
    return false;
  return branches.every((b) => {
    const pos = f.points[b.id],
      tip = f.points[b.tip],
      body = f.objects[b.body];
    if (b.anchor && !fixed(f.points[b.anchor], { x: b.p.x, y: origin.y })) return false;
    return (
      axial(pos, b.p) &&
      (!b.tip || axial(pos, tip)) &&
      near(body.w, b.w) &&
      near(body.h, b.h) &&
      (b.readings ?? []).every((q) => near(f.measurements[q.key] * q.factor, s * factor)) &&
      !body.angle &&
      near(Math.abs(pos.y - b.p.y), Math.abs(s))
    );
  });
}

export function hang(input, plan, question) {
  const { r, origin, branches, travel, wheel } = plan,
    add = builder(input);
  const h = Math.max(...branches.map((b) => b.h));
  const release = num(Math.min(branches[0].p.y, origin.y - travel - h / 2 - Math.max(r * 1.5, h * 0.7)));
  const shift = !near(release, branches[0].p.y) || !near(origin.x - branches[0].p.x, r);
  const squeeze = (branches[0].w + branches[1].w) / 2 >= 2 * r;
  need(
    !(
      (shift || squeeze) &&
      prescribed(
        input,
        question,
        /绳长|绳子.{0,4}长为|相距|间距|盘宽|盘高|宽度|边长|初始高度|距地|离地|坐标|悬挂高度/,
      )
    ),
    "题设给出几何尺寸，请显式连接轮缘切点与重物顶端，保留题给长度并检查全程间隙。",
  );
  const wheelObj = input.objects[wheel];
  wheelObj.type = "wheel";
  const markers = [];
  for (const b of branches) {
    if (!b.tip)
      input.objects.push({
        type: "arrow",
        label: plan.v0 ? (b.dir > 0 ? "加速度向上" : "加速度向下") : b.dir > 0 ? "上升" : "下降",
        tone: input.objects[b.body].tone,
        to: add({ x: b.p.x, y: b.p.y }),
      });
    const body = input.objects[b.body],
      rope = input.objects[b.rope],
      arrow = input.objects[b.arrow];
    const p = point(input, b.id),
      tip = point(input, arrow.to);
    rope.type = "rope";
    const x = num(origin.x + b.side * r);
    if (squeeze) body.w = num(Math.min(1.68 * r, b.w));
    // Keep the mass, drop law, wheel radius, and bottom-to-top extent of
    // each block. Only the unspecified illustration clearance may change.
    p.x = x;
    const t = plan.c.key;
    const distance =
      "((" + format(plan.v0) + ")*" + t + "+" + format(plan.a / 2) + "*" + t + "^2)/" + format(plan.factor);
    p.y = release + (b.dir > 0 ? "+" : "-") + distance;
    if (b.anchor) Object.assign(point(input, b.anchor), { x, y: origin.y });
    rope.from = b.anchor ?? add({ x, y: origin.y });
    rope.to = add({ x, y: b.id + "_y+" + format(b.h / 2) });
    const ax = num(x + b.side * (Math.min(b.w, 2 * r) / 2 + 0.62 * r));
    const half = num(Math.max(0.86 * r, 0.45 * b.h) * b.dir);
    arrow.from = add({ x: ax, y: b.id + "_y-(" + half + ")" });
    tip.x = ax;
    tip.y = b.id + "_y+(" + half + ")";
    input.points.splice(input.points.indexOf(tip), 1);
    input.points.push(tip);
    markers.push(add({ x: ax + b.side * 0.55 * r, y: release }));
  }
  wheelObj.angle ??= "(" + branches[1].id + "_y-(" + release + "))/" + r;
  input.objects.push({
    type: "guide",
    from: markers[0],
    to: markers[1],
    tone: "mist",
    label: plan.v0 ? "计时起点" : "释放位置",
  });
  return { wheel };
}

export function checkSuspension(plan, initial, shot, current) {
  const { wheel, r, origin, branches, distance, factor, c, accel, tension, speed } = plan;
  const disk = current.get(wheel),
    t = shot.vars[c.key],
    s = shot.measurements[distance.key];
  need(
    disk?.type === "wheel" && fixed(disk.nodes[0], origin) && near(disk.r, r),
    "绳必须绕过固定轮缘，不能斜穿轮心。请重新装配绳段和切点。",
  );
  const a = accel ? shot.measurements[accel.key] : plan.a,
    T = shot.measurements[tension.key];
  const drop = plan.polarity * s;
  need(
    near(drop * factor, plan.v0 * t + (a * t * t) / 2) &&
      near(a, plan.a) &&
      near(T, plan.T) &&
      (!speed || near(shot.measurements[speed.key] * plan.polarity, plan.v0 + a * t)),
    "下落量、加速度、张力与释放后的时间不符。",
  );
  let ropeLength = Math.PI * r,
    oldLength = Math.PI * r;
  const [left, right] = branches.map((b) => {
    const body = current.get(b.body),
      cord = current.get(b.rope),
      marker = current.get(b.arrow);
    need(
      body?.type === "block" &&
        body.refs[0] === b.id &&
        near(mass(body.label), b.kg) &&
        near(body.h, b.h) &&
        !body.angle &&
        cord?.type === "rope" &&
        marker?.type === "arrow",
      "请核对物体、质量与左右绳段的连接关系。",
    );
    const p = body.nodes[0],
      delta = p.y - initial.points[b.id].y;
    const [rim, hook] = cord.nodes;
    need(
      near(rim.x, origin.x + b.side * r) &&
        near(rim.y, origin.y) &&
        axial(rim, hook) &&
        axial(hook, p) &&
        near(hook.y, p.y + body.h / 2) &&
        rim.y > hook.y,
      "绳段须与轮缘相切并连接重物上表面，不能穿过轮心或重物。",
    );
    const [tail, tip] = marker.nodes;
    need(
      near(delta, b.dir * drop) &&
        axial(tail, tip) &&
        (tip.y - tail.y) * b.dir > 0 &&
        near((tail.y + tip.y) / 2, p.y) &&
        (tip.x - p.x) * b.side > body.w / 2 &&
        (plan.v0
          ? marker.label === (b.dir > 0 ? "加速度向上" : "加速度向下")
          : direction(marker.label) === b.dir),
      "重物相对释放位置的实际运动、侧向箭头与下落量不一致。",
    );
    ropeLength += rim.y - hook.y;
    oldLength += origin.y - initial.points[b.id].y - b.h / 2;
    return body;
  });
  need(
    left.nodes[0].x + left.w / 2 < right.nodes[0].x - right.w / 2 &&
      near(initial.points[branches[0].id].y, initial.points[branches[1].id].y),
    "两侧重物的释放位置不一致或发生碰撞。",
  );
  need(near(ropeLength, oldLength), "两侧直绳与轮缘弧长之和必须保持不变。");
  need(
    near(
      r * (disk.angle - initial.objects.find((o) => o.index === wheel).angle),
      right.nodes[0].y - initial.points[branches[1].id].y,
    ),
    "轮缘弧长和方向与右侧绳段位移不符。",
  );
}
