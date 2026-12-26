// These checks read replayed Cartesian geometry, not the equations, tests,
// comments or expected values supplied by either model. A passing sample is
// evidence for one constraint only. Unsupported premises leave checked at 0.
import {
  hasSupports,
  inspectExtents,
  extendBackground,
  inspectReach,
  displacementClaims,
  centreClaims,
} from "./scene-invariant-extent.mjs";
import { forceLinks, checkLinks } from "./stage-vectors.mjs";
import { rateChecks } from "./scene-invariant-rates.mjs";
import { attachedMarker, rotationChecks } from "./scene-invariant-rotation.mjs";
import { sourceRelations, inSI } from "./scene-invariant-relations.mjs";
import { onGrid, stageCompiler } from "../labs/stage-model.mjs";

const sub = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const dot = (p, q) => p.x * q.x + p.y * q.y;
const det = (p, q) => p.x * q.y - p.y * q.x;
const norm = ({ x, y }) => Math.hypot(x, y);
const unit = (p) => ({ x: p.x / norm(p), y: p.y / norm(p) });
const round = (v) => Number(v.toPrecision(7));
const rotate = (p, a) => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
const small = (n, scale) => Math.abs(n) <= scale * 1e-5;
const length = (o) => norm(sub(...o.nodes));

// The no-slip condition cannot be inferred from tangency. Require an
// explicit assumption from the user, never from the generated explanation.
export function assumesRolling(q) {
  const text = q.normalize("NFKC").toLowerCase();
  const assertion =
    /纯滚动|(?:无|没有|不发生)(?:滑动(?!摩擦)|滑移|打滑)|不打滑|rolling without slipping|no[- ]slip|pure rolling/g;
  if (
    !assertion.test(text) ||
    /(?:是否|能否|判断|不是|并非|不一定|对比|比较|切换|失去|不再|可能|若不|能不能|假如不).{0,8}(?:纯滚动|滑动|滑移|打滑)|slip ratio|(?:not|without|versus|vs)\s+(?:pure rolling|no[- ]slip)|(?:pure rolling|no[- ]slip)\s*(?:or|versus|vs|\?)/.test(
      text,
    )
  )
    return false;
  return !/滑滚|滑移|滑动摩擦|有滑动|打滑|滑动与|与滑动|slipping/.test(text.replace(assertion, ""));
}

function states(model, base) {
  const c = model.driver;
  // Non-dyadic samples help catch paths whose endpoints and quarter points
  // coincide. Use only reachable positions for a discrete control.
  const ticks = new Set([c.value, c.min, c.max]);
  for (const f of [0.125, 0.213, 0.25, 0.375, 0.5, 0.619, 0.75, 0.875])
    ticks.add(onGrid(c, c.min + f * (c.max - c.min)));
  return [...ticks]
    .sort((a, b) => a - b)
    .map((at) => {
      const set = { ...base, [c.key]: at };
      const { objects, points, vars } = model.probeState(set);
      return {
        set,
        points,
        vars,
        visible: new Set(objects.flatMap((o) => o.refs)),
        objects: new Map(objects.map((o) => [o.index, o])),
      };
    });
}

// An authored rod is sometimes used to draw a deformable connection.
// In mixed systems require positive identification before assuming rigidity.
export function rigidMember(o, question = "") {
  if (o?.type !== "rod") return false;
  const flexible =
    /弹簧|弹力绳|弹性|伸长|缩短|拉伸|形变|膨胀|热胀|伸缩杆|长度可调|改变杆长|(?<!不)可伸缩|telescop|spring|expansion/i;
  if (
    flexible.test(o.label) ||
    flexible.test(question) ||
    /投影|缩放|变形|示意|比例尺|三维|压缩|变长|放大图|调节杆长|是否|判断|能否/.test(question)
  )
    return false;
  // Constant length is a physical premise, never implied by the glyph or
  // by the presence of a timer (e.g. thermal or compliant deformation).
  return /定长(?:连|直|刚)?[杆棒]|刚性(?:连|直)?[杆棒]|刚[杆棒]|[杆棒]长(?:度)?(?:固定|不变|恒定)|不可伸缩|长(?:度为|为)?\s*\d+(?:\.\d+)?\s*(?:cm|mm|m|米|毫米|厘米)\s*的?(?:直|连)?[杆棒]|rigid (?:rod|bar|link)/i.test(
    question,
  );
}

function rigid(rows, record, question) {
  for (const [i, o] of rows[0].objects) {
    if (!rigidMember(o, question)) continue;
    const initial = length(o);
    for (const row of rows.slice(1)) {
      const link = row.objects.get(i);
      if (!link) continue;
      const actual = length(link);
      const jitter = 32 * Number.EPSILON * Math.max(...o.nodes.map(norm), ...link.nodes.map(norm));
      if (Math.max(initial, actual) * 1e-5 <= jitter) continue;
      record(
        "rigid",
        row.set,
        small(actual - initial, Math.max(initial, actual))
          ? undefined
          : `objects[${i}] 的杆 ${o.refs.join("—")} 在运动中从 ${round(initial)} 变为 ${round(actual)}。请由两端距离恒定解出运动点。可变距离用 line。`,
      );
    }
  }
}

// Reconstruct the actual boundary of a filled object. An internal edge
// cannot act as the contact plane. Reject re-entrant corners, bow ties and
// zero-width faces. For a block, use the same world-space centre as painting.
function boundary(o) {
  if (o.type !== "block") return o.nodes;
  const [c] = o.nodes;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const q = rotate({ x: (o.w * u) / 2, y: (o.h * v) / 2 }, o.angle ?? 0);
    return { x: c.x + q.x, y: c.y + q.y };
  });
}
function winding(nodes) {
  if (nodes.length === 2) return 0;
  let direction;
  for (let i = 0; i < nodes.length; i++) {
    const j = (i + 1) % nodes.length,
      edge = sub(nodes[j], nodes[i]);
    for (let k = 0; k < nodes.length; k++) {
      if (k === i || k === j) continue;
      const v = sub(nodes[k], nodes[i]),
        side = det(edge, v);
      if (Math.abs(side) <= 1e-10 * norm(edge) * norm(v)) return;
      direction ??= Math.sign(side);
      if (Math.sign(side) !== direction) return;
    }
  }
  return direction;
}

// A finite face, with endpoints either fixed or translating together. Its
// normal points toward the cylinder, regardless of polygon winding.
function contact(disk, vertices, edge, winding) {
  const a = vertices[edge],
    b = vertices[(edge + 1) % vertices.length];
  const span = sub(b, a),
    [c] = disk.nodes;
  if (!norm(span) || !disk.r) return;
  const u = unit(span),
    d = sub(c, a),
    station = dot(d, u),
    h = det(u, d);
  if (station < -1e-6 * disk.r || station > norm(span) + 1e-6 * disk.r || Math.sign(h) === winding) return;
  return { tangent: h > 0 ? u : { x: -u.x, y: -u.y }, d, gap: Math.abs(h) - disk.r };
}

// Match physical surfaces, never a lone substring such as 带 in 带动.
// A shortened name is useful only with a single tangent face, one speed
// in the entire question and an explicit subject from the same family.
const surfaceFamilies = [
  { short: /^(?:带|带面|皮带|传动带|输送带|传送带)$/, noun: /传送带|传动带|输送带|同步带|皮带|平带|带面/ },
  { short: /^(?:板|板面|平板)$/, noun: /平板|木板|钢板|导板|滑板|板面/ },
  { short: /^(?:轨|导轨|轨道)$/, noun: /轨道|导轨|滑轨/ },
  { short: /^(?:绳|绳子)$/, noun: /绳子|细绳|绳索|钢丝绳/ },
];

function velocities(q, metres) {
  const clauses = q
    .normalize("NFKC")
    .replace(/\s/g, "")
    .split(/[,。;!?]|\.(?!\d)/);
  const result = [];
  for (const clause of clauses) {
    const dirs = [...clause.matchAll(/(?:向|沿|朝|往|顺着)([左右上下])|(?<![向沿朝往着])([左右上下])移/g)];
    const readings = [
      ...clause.matchAll(
        /(?<![\d.\-−π/+*])(\d+(?:\.\d+)?)(km\/h|cm\/s|mm\/s|m\/s|(?:厘米|毫米|米)(?:\/秒|每秒)?|cm|mm|m)(?![\w/²])/g,
      ),
    ];
    const speeds = readings.filter((m) => /\/|每秒/.test(m[2]) || clause.slice(0, m.index).includes("每秒"));
    for (const m of speeds) {
      const [, n, unit] = m;
      const scale = inSI(unit.replace("每秒", "/秒").replace("毫米/秒", "mm/s"), "m/s") ?? inSI(unit, "m");
      const v = (Number(n) * scale) / metres;
      const entry = { clause };
      result.push(entry);
      if (
        dirs.length !== 1 ||
        speeds.length !== 1 ||
        !(v > 0 && Number.isFinite(v)) ||
        /起初|初速|一开始|如果|假如|改为|设为|变为|约|最大|最小|是否|并非|不是|可能|未知|多少|或是|还是|速度差|相对速度|吗|能否|或向/.test(
          clause,
        )
      )
        continue;
      const [x, y] = { 左: [-v, 0], 右: [v, 0], 上: [0, v], 下: [0, -v] }[dirs[0][1] ?? dirs[0][2]];
      entry.velocity = { x, y };
    }
  }
  return result;
}

function matchesSurface(clause, subject) {
  if (!subject || !clause.includes(subject)) return false;
  // An object can *sit on* a support and be the one moving at the
  // supplied speed. The support must be the subject of the motion.
  const context = clause.replace(subject, "");
  return !/圆盘|小车|人|圆柱|物体|轮|滚|球|点|块|轴|刻线|重物|小船|带动|滑板|平板|皮带|传送带|输送带|导轨/.test(
    context,
  );
}

// A geometrically stationary segment can carry moving material. Quantity
// and direction come from the user, never the caption or planner output.
function sourceMotion(verified, q, faces) {
  const d = verified.controls.find((c) => c.key === verified.driver);
  const seconds = inSI(d?.unit, "s"),
    metres = inSI(verified.stage.unit, "m");
  if (
    !seconds ||
    !metres ||
    verified.controls.length !== 1 ||
    /加速|减速|反向|变速|切换|相对于|相对地|顺时针为正|向左为正|向下为正|投影|缩放|比例尺|三维|往复|来回|速度随|改变带速|变向|分段/.test(
      q,
    ) ||
    /周期|时长|常数|间隔|延迟|频率|持续时间/.test(d.label)
  )
    return;
  const rows = velocities(q, metres);
  const unique =
    faces.length === 1 && rows.length === 1 && !/双带|两条|两个|两块|上带|下带|另一|同时|分别/.test(q);
  const claims = new Map();
  for (const { j } of faces) {
    const face = verified.stage.objects[j];
    const name = face.label?.trim().replace(/\s*[←→↑↓]?\s*[-+]?\d+(?:\.\d+)?\s*(?:m\/s|米每秒)[←→↑↓]?$/,"").trim() || (face.type === "band" ? "带" : "");
    const family = surfaceFamilies.find((f) => f.short.test(name));
    const label = name.replace(/(?:的?表面|面|上沿|下沿)$/, "");
    const matches = rows.filter(({ velocity, clause }) => {
      if (!velocity) return false;
      if (family) return unique && matchesSurface(clause, clause.match(family.noun)?.[0]);
      return label.length >= 2 && !/[0-9]/.test(label) && matchesSurface(clause, label);
    });
    if (matches.length === 1) claims.set(matches[0], claims.has(matches[0]) ? null : j);
  }
  const binding = new Map();
  for (const [row, j] of claims) if (j !== null) binding.set(j, row.velocity);
  return binding.size ? { seconds, key: d.key, binding } : undefined;
}

function isContactBoundary(o) {
  return ["area","block","band","line","track","rack"].includes(o.type) ||
    (o.type==="rod" && surfaceFamilies.some(f=>f.noun.test(o.label) || f.short.test(o.label?.replace(/^[上下左右]/,""))));
}

// Tangency determines distance but not the side of contact. The tangent
// basis is oriented so that (-ty, tx) points from the support into the disk.
// Obtain the sign independently from an asserted position, never from an
// answer, a measured spin, or a label generated by the constructor.
function normalConstraint(question) {
  const direction = {上:[0,1],下:[0,-1],左:[-1,0],右:[1,0]};
  const axes = new Set();
  const disk="(?:圆[柱盘轮筒]|球体|滚[轮子筒]|车轮|轮子|轮心|圆心|球心|球|轮)";
  const face="(?:带面|皮带|传送带|输送带|导轨|轨道|平面|地面|板面|地板|木板|传动带|绳子|墙壁|墙面|齿条)";
  for (const part of question.split(/[，。；,;\n]/)) {
    if (/是否|能否|如果|假如|不在|比较|改到|改为|可能|不是|假设改|还是|哪[一边侧]|[?？]/.test(part)) continue;
    const quote=part.match(new RegExp(disk+"(?:的)?(?:中心|圆心|轴心)?(?:固定|放置|放|保持|始终)?(?:在|位于|处于)(?:水平|竖直|一条|一块|平直|平)?"+face+"(?:的)?(?:正)?([上下左右])(?:面|方|侧)"));
    if (quote) axes.add(quote[1]);
  }
  return axes.size===1 ? direction[[...axes][0]] : undefined;
}
function contactFace(rows, i, j, notes, clearances) {
  const disks = rows.map((s) => s.objects.get(i)),
    rails = rows.map((s) => s.objects.get(j));
  if (disks.some((d) => !d) || rails.some((r) => !r)) return;
  const r = disks[0].r;
  if (!r || disks.some((o) => !small(o.r - r, r))) return;
  const shapes = rails.map(boundary),
    ref = shapes[0],
    inside = winding(ref);
  if (inside === undefined) return;
  const rail = rails[0];
  const typed =
    ["track", "rack", "area", "block", "band"].includes(rail.type) ||
    (rail.type === "line" && /带|轨|板|支撑|齿条/.test(rail.label));
  // Every vertex must undergo the same translation, not merely the two
  // endpoints of an apparently flat edge. Do not treat scaling as sliding.
  const shifts = shapes.map((vs) => sub(vs[0], ref[0]));
  for (const [k, vs] of shapes.entries()) {
    if (!typed && !small(norm(shifts[k]), r)) return;
    if (vs.some((p, m) => !small(norm(sub(sub(p, ref[m]), shifts[k])), r))) return;
  }
  for (let edge = 0; edge < (inside ? ref.length : 1); edge++) {
    const path = disks.map((o, k) => contact(o, shapes[k], edge, inside));
    if (path.some((p) => !p)) continue;
    const { tangent, d } = path[0];
    if (path.some((p) => !small(norm(sub(p.tangent, tangent)), 1))) continue;
    const travel = path.map((p) => dot(sub(p.d, d), tangent));
    const stationary = travel.every((s) => small(s, r));
    const gap = path.find((p) => !small(p.gap, r))?.gap;
    if (gap != null) {
      if (typed && Math.abs(gap) < r * 0.5) {
        const clearance =
          (gap < 0 ? "轮缘进入支撑内部 " : "轮缘与支撑间有空隙 ") + round(Math.abs(gap)) + "（画布单位）。";
        notes.add("objects[" + i + "] 与 objects[" + j + "]。" + clearance);
        if (inside && Math.abs(gap) >= 0.02 * r && path.every((p) => small(p.gap - gap, r))) {
          clearances?.push({ i, j, tangent, gap, r });
        }
      }
      continue;
    }
    return {
      i,
      j,
      typed,
      tangent,
      disks,
      travel,
      stationary,
      shifts,
      movingSurface: rail.type === "band" || /皮带|输送带|传送带|传动带|带面|^[上下]?带$/.test(rail.label),
      boundary: ref,
      priority: typed ? 2 : rail.type === "line" ? 1 : 0,
    };
  }
}

// Only filled solids have an unambiguous material boundary. A guide, belt
// centreline, stylised outline, or the thickness of a drawn stroke does not
// establish a gap. Require an explicitly moving, named support and one
// visible rolling body throughout the sweep. If there is another tangent
// on the same side, it may be the real contact layer; defer in that case.
function checkClearances(verified, q, rows, faces, gaps, record) {
  if (
    !gaps.length ||
    gaps.length > 2 ||
    !/轮|滚筒|滚子|圆柱|圆盘|圆球|圆环/.test(q) ||
    /间隙|缝隙|腾空|脱离|离开|相隔|分离|间距可调|装配|示意|放大|侧边|投影|可能|何时|张力|柔性|形变|压缩|齿轮/.test(
      q,
    )
  )
    return;
  const { objects } = verified.stage;
  const disk = objects[gaps[0].i];
  if (
    !["circle", "wheel", "ball"].includes(disk.type) ||
    !/轮|滚筒|滚子|圆柱|圆盘|圆球|圆环/.test(disk.label)
  )
    return;
  const candidates = [...gaps, ...faces];
  if (
    candidates.length > 2 ||
    candidates.some(({ j }) => {
      const label = objects[j].label;
      return !/(?:带|板|轨)(?:面|表面|道)?$/.test(label) || /标记|轮廓|外框|刻线|示意|中心|边缘/.test(label);
    })
  )
    return;
  if (
    candidates.length === 2 &&
    (!/都|均|两处|双面|两侧|二者/.test(q) ||
      dot(candidates[0].tangent, candidates[1].tangent) > -0.99999 ||
      objects[candidates[0].j].label === objects[candidates[1].j].label)
  )
    return;
  const motion = sourceMotion(verified, q, candidates);
  if (
    !motion ||
    candidates.some(({ j, tangent }) => {
      const velocity = motion.binding.get(j);
      return !velocity || !small(det(tangent, velocity), norm(velocity));
    })
  )
    return;
  const evidence = gaps.map(
    ({ j, gap, r }) =>
      `「${objects[j].label}」objects[${j}] 距轮心 ${round(r + gap)}，${gap > 0 ? "间隙" : "穿入"} ${round(Math.abs(gap))}`,
  );
  record(
    "contactGap",
    rows[0].set,
    `「${disk.label}」半径 ${round(gaps[0].r)}，${evidence.join("；")}（画布单位）。全程应相切。把受力面放在距轮心一个半径处，保留厚度与材料速度。`,
  );
}

// A fixed outline can depict a conveyor with moving material. Only count
// ticks lying on that support throughout the whole sweep. An arrow, a
// floating caption or a marker on the disk is not evidence of belt motion.
function movingTick(rows, { boundary, tangent, disks, shifts }, dt, velocity) {
  const r = disks[0].r;
  const axis = (p) => dot(sub(p, boundary[0]), tangent);
  const normal = (p) => det(sub(p, boundary[0]), tangent);
  const bounds = (measure) => [Math.min(...boundary.map(measure)), Math.max(...boundary.map(measure))];
  const [lo, hi] = bounds(axis),
    [a, b] = bounds(normal);
  const near = (p) =>
    axis(p) >= lo - r * 0.02 &&
    axis(p) <= hi + r * 0.02 &&
    normal(p) >= a - r * 0.02 &&
    normal(p) <= b + r * 0.02;
  for (const o of rows[0].objects.values()) {
    const crossbar =
      o.type === "line" && o.nodes.every(near) && small(dot(sub(...o.nodes), tangent), r) && length(o) > 0;
    if (
      !crossbar &&
      (!["line", "point", "pin"].includes(o.type) || !/刻线|带上标记|带面标记|带标|划线/.test(o.label))
    )
      continue;
    const samples = rows.map((row) => row.objects.get(o.index));
    // A material tick can leave the viewport at one end and re-enter
    // at the other. Accept such a wrap only for a short transverse stroke
    // inside a finite rectangular support. Require actual sampled motion.
    if (!samples.some((s) => s && !small(norm(sub(s.nodes[0], o.nodes[0])), r))) continue;
    const period = hi - lo;
    const wrapTick =
      crossbar &&
      period > 0 &&
      dt.some((t, k) => k > 0 && Math.abs((t - dt[k - 1]) * velocity) < period * 0.45) &&
      samples.every((s, k) => s && s.nodes.every((p) => near(sub(p, shifts[k])))) &&
      length(o) <= b - a + r * 0.04;
    if (
      samples.every(
        (s, k) =>
          s?.nodes.some((p) => near(sub(p, shifts[k]))) &&
          s.nodes.every((p, i) => {
            const delta = sub(p, o.nodes[i]);
            const gap = dot(delta, tangent) - dt[k] * velocity;
            const residual = wrapTick ? gap - Math.round(gap / period) * period : gap;
            return small(det(delta, tangent), r) && small(residual, r);
          }),
      )
    )
      return true;
  }
  return false;
}

function contactPath(rows, face, notes, motion) {
  const { i, j, typed, tangent, disks, travel, stationary, shifts } = face;
  const r = disks[0].r;
  const v = motion?.binding.get(j);
  const still = shifts.every((p) => small(norm(p), r));
  if (v) {
    if (!small(det(v, tangent), norm(v))) return;
    // Integrate in the instantaneous tangent basis with the positive normal
    // directed into the disk. This also handles a moving wheel centre.
    const dt = rows.map((row) => (row.set[motion.key] - rows[0].set[motion.key]) * motion.seconds);
    const center = disks.map((o) => sub(o.nodes[0], disks[0].nodes[0]));
    const displacement = center.map((p, k) => dot(p, tangent) - dt[k] * dot(v, tangent));
    if (
      shifts.some((p, k) => !small(dot(p, tangent) - dt[k] * dot(v, tangent), r)) &&
      !movingTick(rows, face, dt, dot(v, tangent))
    )
      notes.add("支撑边界未表达材料速度，请用刻线显示题设的材料运动。");
    return {
      ...face,
      turns: displacement.map((s) => -s / r),
      travel: displacement,
      priority: 3,
      dt,
      center,
      v,
    };
  }
  // A conveyor's envelope may remain fixed even while it carries a
  // translating wheel. Never silently substitute zero material velocity.
  if (still && face.movingSurface && !stationary) return;
  if (stationary) {
    if (typed) notes.add("objects[" + i + "] 与 objects[" + j + "]。轮心相对支撑未发生切向位移。");
    return;
  }
  // Without a velocity premise use measurable relative translation.
  return { ...face, turns: travel.map((s) => -s / r) };
}

function rolling(rows, i, faces, record, notes, verified, question, references) {
  const motion = verified && sourceMotion(verified, question, faces);
  const candidates = faces.map((face) => contactPath(rows, face, notes, motion)).filter(Boolean);
  if (!candidates.length) return;
  // A dimension or construction line may be tangent to the other side.
  // Prefer physical supports and abstain if they imply opposing spins.
  const priority = Math.max(...candidates.map((v) => v.priority));
  const paths = candidates.filter((v) => v.priority === priority);
  const { disks, turns, travel, j, dt, center, tangent, v } = paths[0];
  let proof = "";
  function reference(V, omega) {
    const radius = disks[0].r;
    const centerVelocity = [V * tangent.x || 0, V * tangent.y || 0];
    const supports = paths.map(({ tangent, v }) => ({
      tangent: [tangent.x || 0, tangent.y || 0],
      velocity: [v.x, v.y],
    }));
    const contact = { omega, radius, centerVelocity, supports };
    references.set(
      proof,
      center.every(
        (p, k) =>
          small(p.x - centerVelocity[0] * dt[k], radius) && small(p.y - centerVelocity[1] * dt[k], radius),
      ) && [omega, radius, ...centerVelocity].every(Number.isFinite)
        ? contact
        : null,
    );
  }
  if (v) {
    proof = "题设给出的支撑速度为 (" + round(v.x) + "," + round(v.y) + ")（画布单位/秒）。";
    if (paths.length === 1 && dt.at(-1) > 0) {
      // A stationary centre is not required, but speed must be constant
      // across all observations before a single velocity can be quoted.
      const V = dot(center.at(-1), tangent) / dt.at(-1);
      const w = (dot(v, tangent) - V) / disks[0].r;
      if (center.every((p, k) => small(dot(p, tangent) - V * dt[k], disks[0].r))) {
        proof +=
          "取接触面切向 (" +
          round(tangent.x) +
          "," +
          round(tangent.y) +
          ")，轮心切向速度 " +
          round(V) +
          "（画布单位/秒）。接触点同速要求 ω=(支撑切向速度−轮心切向速度)/半径，得角速度 " +
          round(w) +
          " rad/s（" +
          (w > 0 ? "逆时针" : w < 0 ? "顺时针" : "无转动") +
          "）。";
        reference(V, w);
      }
    }
    const other = paths[1];
    if (paths.length === 2 && small(dot(tangent, other.tangent) + 1, 1)) {
      // For opposite contacts solve u1 = V + rω, u2 = V − rω in
      // the first tangent's basis. This detects incorrect centre motion
      // even when the model independently gets the angular sign right.
      const V = dot(v, tangent) / 2 + dot(other.v, tangent) / 2;
      const w = dot(sub(v, other.v), tangent) / (2 * disks[0].r);
      proof =
        "两接触面的速度均值给出轮心速度 (" +
        round(V * tangent.x) +
        "," +
        round(V * tangent.y) +
        ")（画布单位/秒），速度差除直径给出逆时针为正的角速度 " +
        round(w) +
        " rad/s（" +
        (w > 0 ? "逆时针" : w < 0 ? "顺时针" : "无转动") +
        "）。";
      reference(V, w);
      for (let k = 1; k < rows.length; k++)
        record(
          "contactPair",
          rows[k].set,
          small(dot(center[k], tangent) - V * dt[k], disks[0].r)
            ? undefined
            : proof + "实测轮心切向位移不符，请修正圆心轨迹。",
        );
    }
  }
  if (paths.some((p) => p.turns.some((a, k) => !small(a - turns[k], 1)))) return;
  const disk = disks[0],
    r = disk.r;
  if (["gear", "wheel"].includes(disk.type) && Number.isFinite(disk.angle))
    for (let k = 1; k < rows.length; k++) {
      const observed = disks[k].angle - disk.angle;
      const error = wrap(observed - turns[k]);
      record(
        "noSlip",
        rows[k].set,
        small(error, 1)
          ? undefined
          : proof +
              `objects[${i}] 与 objects[${j}] 的接触处在滑动。相对轨道的切向位移为 ${round(travel[k])}，` +
              `无滑动要求轮子相对起点转过 ${round(turns[k])} rad（逆时针为正），图中转了 ${round(observed)} rad。请用相对位移与半径解出有向转角。`,
      );
    }
  // A point that always identifies the current place of contact is not a
  // material point. A rotating, constant-radius spoke or trail is testable.
  const centerId = disk.refs[0];
  const marks = new Set(), attached = new Set();
  for (const o of rows[0].objects.values()) {
    if (o.type === "trail") marks.add(o.refs[0]);
    if (["line", "rod", "arrow"].includes(o.type) && o.refs.includes(centerId)) {
      const tip = o.refs.find((id) => id !== centerId);
      const rigid = tip && attachedMarker(question, o) && rows.every(row => row.objects.has(o.index));
      if (rigid) attached.add(tip);
      if (rigid || o.type !== "arrow") marks.add(tip);
    }
  }
  // Some renderers draw a single coloured dot with no radius line.
  // Require a material-mark label or an explicit polar attachment, a
  // persistent position on this rim and no competing unconnected mark.
  const dots = new Set();
  for (const o of rows[0].objects.values()) {
    if (!["point", "pin", "ball"].includes(o.type) || /接触|相切|切点|交点|投影|瞬心|指针|参照/.test(o.label))
      continue;
    const id = o.refs[0];
    if (id === centerId || marks.has(id)) continue;
    const attached = verified?.stage.points?.some((p) => p.id === id && p.center === centerId);
    if (!attached && !/标记|标志点|记号|贴纸|贴片|笔尖|轮缘点|圆周点|[黑红蓝黄绿白]点|marker/i.test(o.label))
      continue;
    if (
      rows.every(
        (row, k) => row.objects.has(o.index) && small(norm(sub(row.points[id], disks[k].nodes[0])) - r, r),
      )
    )
      dots.add(id);
  }
  if (dots.size === 1) marks.add([...dots][0]);
  for (const id of marks) {
    const vectors = rows.map((row, k) =>
      row.visible.has(id) ? sub(row.points[id], disks[k].nodes[0]) : undefined,
    );
    // Contact imposes a rotation about the centre. The contact radius
    // determines that rotation, but a material point keeps its own offset.
    const fixed = attached.has(id);
    const distance = fixed && vectors[0] ? norm(vectors[0]) : r;
    if (
      distance <= r * 1e-7 ||
      vectors.some((v) => !v || !small(norm(v) - distance, distance)) ||
      (!fixed && vectors.every((v) => small(norm(sub(v, vectors[0])), r)))
    )
      continue;
    for (let k = 1; k < rows.length; k++) {
      const expected = rotate(vectors[0], turns[k]),
        actual = vectors[k];
      record(
        "noSlipMark",
        rows[k].set,
        small(norm(sub(actual, expected)), distance)
          ? undefined
          : proof +
              `无滑动要求接触点相对轨道速度为零。由 objects[${i}] 轮心相对轨道的位移解得有向转角 ${round(turns[k])} rad（逆时针为正），` +
              `${fixed ? "固连点" : "轮缘点"} ${id} 相对轮心应为 (${round(expected.x)},${round(expected.y)})，实测 (${round(actual.x)},${round(actual.y)})。` +
              "按起始半径向量旋转，再加轮心平移，同时更新轨迹与读数。",
      );
    }
  }
}

// Direction-only test: a positive sum must lie inside the cone spanned
// by its two summands. Their rendered lengths may use different scales,
// e.g. an observed displacement and two velocities, so do not add pixels.
// Require exactly three related arrows sharing an origin, not just three
// lines or an unrelated axis. A difference vector is not a resultant.
function vectorSet(objects, q) {
  if (/三维|投影|透视|向量差|矢量差|作差|减去|比较|弯曲|转弯|曲线|加速度|加速|变速|回程|往返|转向/.test(q))
    return;
  const arrows = objects.flatMap((o, i) => (o.type === "arrow" ? [{ ...o, i }] : []));
  if (arrows.length !== 3 || new Set(arrows.map((o) => o.from)).size !== 1) return;
  const cases = [
    { q: /力的合成|合力|二力合成|两个力|两力/, sum: /^(?:合力|总力|净力)/, part: /力|^F[12AB]/i },
    { q: /向量|矢量/, sum: /^(?:合向量|向量和|合矢量|矢量和)/, part: /向量|矢量|^[a-zA-Z]$/ },
    {
      q: /速度合成|合速度|相对.{0,4}速|相对于.{0,5}运动/,
      sum: /^(?:合速度|对地速度|实际速度|实际航线|实际航迹|实际运动方向|合成(?:速度|矢量|向量|$)|航线$|航迹$)/,
      part: /速度|相对(?!位置|距离|位移)|风向|风速|气流|水流|流速|船头|机头|航向|^v[12AB]/i,
    },
  ];
  for (const rule of cases) {
    if (!rule.q.test(q)) continue;
    const targets = arrows.filter((o) => rule.sum.test(o.label));
    if (targets.length !== 1) continue;
    const parts = arrows.filter((o) => o !== targets[0]);
    if (!parts.every((o) => rule.part.test(o.label) && !/分解|大小|标尺|坐标轴/.test(o.label))) continue;
    return [...parts, ...targets].map((o) => o.i);
  }
}

function vectorDirection(indices, row, record) {
  const vectors = [];
  for (const i of indices) {
    const o = row.objects.get(i);
    if (!o) return;
    const d = sub(o.nodes[1], o.nodes[0]);
    if (norm(d) <= 1e-10 * Math.max(...o.nodes.map(norm))) return;
    vectors.push(unit(d));
  }
  const [a, b, c] = vectors,
    sine = det(a, b);
  if (Math.abs(sine) < 1e-6) return;
  const ok = det(a, c) * Math.sign(sine) >= -1e-4 && det(c, b) * Math.sign(sine) >= -1e-4;
  record(
    "vectorCone",
    row.set,
    ok
      ? undefined
      : "合成箭头 objects[" +
          indices[2] +
          "] 的方向不在同起点分矢量 objects[" +
          indices[0] +
          "] 与 objects[" +
          indices[1] +
          "] 的正向夹角内。" +
          "请在同一坐标系中逐轴相加，确保合矢量和分矢量的横纵坐标正方向、符号与读数一致。",
  );
}

// A vector sum can be internally consistent even when the wrong side of
// the normal was used. Compare the projection of an explicitly steered
// vector on the visible, stationary reference. This is invariant under
// rotating or reflecting the view; no screen-east convention is assumed.
function deflection(verified, question) {
  const { objects } = verified.stage;
  const [c] = verified.controls;
  if (
    !c ||
    verified.controls.length !== 1 ||
    c.min !== 0 ||
    !/偏|航向|转角/.test(c.label) ||
    !/偏/.test(question) ||
    /若|如果|假如|能否|是否|相反吗|不偏|改为|改向|反转|往返|交替|比较|对比|透视|三维|投影|分解|变向/.test(
      question,
    )
  )
    return;
  const radians = inSI(c.unit, "rad");
  if (!radians || !(c.max * radians <= Math.PI / 2 + 1e-7)) return;
  const q = question.normalize("NFKC").replace(/\s/g, "");
  if (/不(?:要)?向|假定|并非|或(?:者)?向|先向|然后向|再向|能不能|正负|错误|相对速度的方向/.test(q)) return;
  const refs = objects.flatMap((o, i) =>
    o.type === "arrow" &&
    /^(?:风速|气流|水流|洋流|流速|参考速度|参考向量|基准向量|基准力)/.test(o.label) &&
    !/分量|分解|相对|反向/.test(o.label)
      ? [i]
      : [],
  );
  const driven = objects.flatMap((o, i) => {
    if (!["arrow", "line"].includes(o.type) || /分量|对地|合速度|实际|垂线|基准|初始|反向/.test(o.label))
      return [];
    const heading =
      /^(?:船头|机头|朝向|航向|偏转向量|偏转力|相对速度|空速|船相对水|相对气流|游泳方向|划行方向)/.test(
        o.label,
      ) ||
      (/^船速/.test(o.label) &&
        (/相对水/.test(o.label) || objects.some((a) => a.type === "arrow" && /^合速度/.test(a.label))));
    if (
      !heading ||
      (o.type === "line" &&
        !objects.some((a) => a.type === "point" && a.at === o.from && /出发|起点|原点/.test(a.label)))
    )
      return [];
    return [i];
  });
  if (refs.length !== 1 || driven.length !== 1) return;
  const medium = objects[refs[0]].label;
  const signs = new Set();
  if (/水流|流速|洋流/.test(medium)) {
    if (/向上游偏|偏向上游|向逆流方向偏/.test(q)) signs.add(-1);
    if (/向下游偏|偏向下游|向顺流方向偏/.test(q)) signs.add(1);
  }
  if (/风速|气流/.test(medium)) {
    if (/向逆风(?:方向)?偏|偏向逆风/.test(q)) signs.add(-1);
    if (/向顺风(?:方向)?偏|偏向顺风/.test(q)) signs.add(1);
  }
  if (/参考|基准/.test(medium)) {
    if (/向(?:参考|基准)(?:向量|速度|力)的?(?:反向|反方向)偏/.test(q)) signs.add(-1);
    if (/向(?:参考|基准)(?:向量|速度|力)的?(?:同向|正方向)偏/.test(q)) signs.add(1);
  }
  // The two bearings must be explicitly parallel or opposite.
  const source = [
    ...q.matchAll(
      /(水流?|洋流|风速?|气流|参考速度|参考向量|基准向量|基准力)(?:匀速|始终|沿)?向正?([东西南北左右上下])(?![东西南北游方])/g,
    ),
  ];
  const toward = [
    ...q.matchAll(/(?:向正?([东西南北左右上下])偏|偏向正?([东西南北左右上下]))(?![东西南北游])/g),
  ];
  if (source.length === 1 && toward.length === 1 && !/上游|下游/.test(q)) {
    const [, subject, a] = source[0],
      b = toward[0][1] ?? toward[0][2];
    if (!medium.startsWith(subject)) return;
    if (a === b) signs.add(1);
    if (["东西", "南北", "左右", "上下"].some((pair) => a !== b && pair.includes(a) && pair.includes(b)))
      signs.add(-1);
  }
  if (signs.size !== 1) return;
  const [expected] = signs;
  return (rows, record) => {
    function direction(row, index) {
      const o = row.objects.get(index);
      if (!o) return;
      const v = sub(o.nodes[1], o.nodes[0]);
      if (norm(v) > 1e-10 * Math.max(...o.nodes.map(norm))) return unit(v);
    }
    const axis = direction(rows[0], refs[0]),
      start = direction(rows[0], driven[0]);
    if (!axis || !start || Math.abs(dot(axis, start)) > 0.001) return;
    if (
      !rows.every((row) => {
        const dir = direction(row, refs[0]);
        return dir && dot(dir, axis) > 0.99999;
      })
    )
      return;
    for (const row of rows.slice(1)) {
      const v = direction(row, driven[0]);
      if (!v || row.set[c.key] * radians < 0.005) continue;
      const projection = dot(axis, v);
      record(
        "vectorBearing",
        row.set,
        expected * projection < 0.001
          ? `从垂直方向偏转后，「${objects[driven[0]].label}」沿「${medium}」的单位向量投影为 ${round(projection)}，按题设应为${expected > 0 ? "正" : "负"}。请核对偏向和分量符号，同步重算合成矢量、轨迹和读数。`
          : undefined,
      );
    }
  };
}

// A fixed straight surface supplies a reference for the directions of
// normal and friction forces. Verify gravity against the stated inclination
// only if the drawing preserves it. Magnitudes and arrow scales are free.
function forceAxes(objects, q, verified) {
  if (
    !/受力|重力|支持力|摩擦/.test(q) ||
    /分解|分量|弯曲|曲面|旋转|滚动|三维|透视|投影|反重力|失重|等效|多个斜面|非惯性/.test(q)
  )
    return;
  const angles = [...q.matchAll(/(?<![.\d])([0-9]+(?:\.\d+)?)\s*(?:°|度)/g)];
  if (angles.length !== 1 || !(+angles[0][1] > 0 && +angles[0][1] < 90)) return;
  const slope = (+angles[0][1] * Math.PI) / 180;
  const edges = objects.flatMap((o, i) =>
    ["line", "track", "guide"].includes(o.type) && /斜[面坡]|坡道|倾斜|导轨|轨道|接触面/.test(o.label)
      ? [i]
      : [],
  );
  if (edges.length !== 1) return;
  const rules = [
    {
      label: /^重力(?:$|\s|[Gg]|[mM]g)/,
      direction: "竖直向下",
      valid: (d) => d.y < 0 && Math.abs(d.x) < 0.02,
    },
    {
      label: /^(?:法向力|支持力|支撑力)/,
      direction: "垂直接触面",
      valid: (d, a) => Math.abs(dot(d, a)) < 0.02,
    },
    { label: /^(?:滑动|静|动)?摩擦力/, direction: "平行接触面", valid: (d, a) => Math.abs(det(d, a)) < 0.02 },
  ];
  const forces = objects.flatMap((o, i) => {
    if (o.type !== "arrow" || /分量|等效|投影|反向|合力/.test(o.label)) return [];
    const rule = rules.find((rule) => rule.label.test(o.label));
    return rule ? [{ i, rule, from: o.from }] : [];
  });
  if (
    forces.length < 2 ||
    new Set(forces.map((f) => f.from)).size !== 1 ||
    new Set(forces.map((f) => f.rule)).size !== forces.length
  )
    return;
  return (rows, record) => {
    const edge = rows[0].objects.get(edges[0]);
    if (!edge || !length(edge)) return;
    const [a, b] = edge.nodes,
      axis = unit(sub(b, a));
    if (Math.abs(Math.asin(Math.abs(axis.y)) - slope) > 0.01) return;
    if (
      !rows.every((row) =>
        row.objects.get(edges[0])?.nodes.every((p, j) => small(norm(sub(p, edge.nodes[j])), length(edge))),
      )
    )
      return;
    // Sliding friction must do non-positive work in the support frame.
    // Infer displacement from the attachment point, not the caption or
    // speed readout. Skip endpoints, stops and reversals between samples.
    const driver = verified.controls.find(c=>c.key===verified.driver);
    const friction=forces.find(f=>f.rule===rules[2]);
    if (friction && inSI(driver?.unit,"s") && /滑行|滑动|[上下]滑|滑块|动摩擦/.test(q) &&
        !/皮带|传送|移动斜|参考系|摩擦力对|反作用|倒放|倒计时|方向是否|是否正确/.test(q)) {
      for(let k=1;k+1<rows.length;k++) {
        const f=rows[k].objects.get(friction.i);
        const left=rows[k-1].objects.get(friction.i),right=rows[k+1].objects.get(friction.i);
        if(!left||!right||!f||!length(f))continue;
        const origin=f.nodes[0];
        const prev=dot(sub(origin,left.nodes[0]),axis),next=dot(sub(right.nodes[0],origin),axis);
        if(prev*next<=0 || Math.min(Math.abs(prev),Math.abs(next))<1e-6*length(edge) ||
           Math.abs(det(sub(origin,a),axis))>0.1*length(edge))continue;
        const dir=dot(unit(sub(f.nodes[1],origin)),axis);
        record("slidingWork",rows[k].set,dir*Math.sign(next)>0.99 ?
          "objects["+friction.i+"] 摩擦箭头与作用点相对静止支撑面的滑动同向。由接触处相对速度确定方向，转折处单独处理。" : undefined);
      }
    }
    for (const row of rows) {
      for (const { i, rule } of forces) {
        const arrow = row.objects.get(i);
        if (!arrow || !length(arrow)) continue;
        const [origin, tip] = arrow.nodes,
          delta = sub(origin, a);
        if (
          dot(delta, axis) < -1e-6 ||
          dot(delta, axis) > length(edge) + 1e-6 ||
          Math.abs(det(delta, axis)) > length(edge) * 0.1
        )
          continue;
        const d = unit(sub(tip, origin));
        record(
          "contactAxis",
          row.set,
          rule.valid(d, axis)
            ? undefined
            : `objects[${i}]「${arrow.label}」方向为 (${round(d.x)}, ${round(d.y)})，应${rule.direction}。请分别检查重力、法线与切线，不要将法向分量当作总力。`,
        );
      }
    }
  };
}

// A complete set of in-plane balanced forces can be audited independently
// of arrow length. Bind only a declared number of arrows with distinct,
// visible force readouts. Never infer an omitted load or assume all arrows
// are proportional. For nonparallel forces, solve for the best-conditioned
// pair from the other vectors to give a useful local counterexample.
function forceSet(verified, question) {
  if (/力偶|分量|分解|判断|能否|是否|不平衡|何时|偏离|失去|三维|投影/.test(question)) return;
  const count = /([23456789二两三四五六七八九])(?:个|种|道)?力(?:始终|保持|处于)?(?:平衡|的?合力为零)/.exec(
    question,
  );
  if (!count) return;
  const n = Number(count[1]) || "零一二三四五六七八九".indexOf(count[1].replace("两", "二"));
  const arrows = verified.stage.objects.flatMap((o, i) => (o.type === "arrow" ? [i] : []));
  if (arrows.length !== n) return;
  const fields = [...verified.stage.readings, ...verified.controls];
  const bound = arrows.map((i) => {
    const key = verified.stage.objects[i].readout;
    const field = fields.find((f) => key && f.key === key);
    const scale = field && inSI(field.unit, "N");
    if (scale) return { i, key, scale };
  });
  if (bound.every(Boolean) && new Set(bound.map((s) => s.key)).size === n) return bound;
}
// In a free-body diagram the only omitted load may be explicitly supplied
// in the question. Recover that load from the source, never from a model
// estimate or the apparent scale of a decorative vector.
function supportedWeight(verified, q) {
  if (!/静止|静力|平衡|缓慢|准静态|匀速/.test(q) ||
      /是否平衡|不平衡|失去平衡|能否平衡|弹簧|加速|摩擦|转动|浮力|阻力|外力|推力|磁场|电场|摆动|滑轮|变为|改为|变重|变轻|三维|投影|分量|分解|向下为正|坐标系/.test(q)) return;
  const weights = [...q.normalize("NFKC").matchAll(/(\d+(?:\.\d+)?)\s*(kN|mN|N|牛顿?)(?![A-Za-z/·])/g)];
  if(weights.length!==1 || !/(?:重力?|重量|重为|重力为|重量为|载荷|荷重|负荷|载重)(?:为|是|约|大小为)?\s*$/.test(weights[0].input.slice(0,weights[0].index))) return;
  const [,amount,u]=weights[0];
  const load=Number(amount)*(u==="牛"?1:inSI(u,"N"));
  if(!Number.isFinite(load)||load<=0)return;
  const {objects,readings}=verified.stage;
  const forces=[];
  let origin;
  for(const [i,o] of objects.entries()){
    if(o.type!=="arrow")continue;
    if (!o.from || (origin && origin!==o.from)) return;
    origin=o.from;
    const field=readings.find(r=>r.key===(o.readout || o.label));
    const scale=field && inSI(field.unit,"N");
    const role=field?.label??"";
    if(!scale || !/张力|拉力|支撑力|支持力|绳力|反力|tension|reaction/i.test(role) ||
       /分量|分力|合力|差|比|水平|竖直分|最大|最小|变化|上限/.test(role))return;
    forces.push({i,key:field.key,scale});
  }
  if(forces.length<2 || new Set(forces.map(f=>f.key)).size!==forces.length)return;
  return {forces,load};
}
function balance(forces, row, record, measure, load = 0) {
  const loads = [];
  let sum = { x: 0, y: -load },
    magnitude = load;
  for (const { i, key, scale } of forces) {
    const line = row.objects.get(i),
      f = row.vars[key] * scale;
    if (!line || !Number.isFinite(f) || f < 0) return;
    const d = sub(line.nodes[1], line.nodes[0]);
    if (!norm(d)) return;
    const u = unit(d);
    loads.push({ key, u, f, at: line.nodes[0] });
    sum.x += f * u.x;
    sum.y += f * u.y;
    magnitude += f;
  }
  if (!(magnitude > 0)) return;
  if (norm(sum) <= 0.002 * magnitude) {
    record("forceBalance", row.set);
    if (!measure) return;
    const origin = loads[0].at;
    let torque = 0,
      span = 0;
    for (const { at, u, f } of loads) {
      const arm = sub(at, origin);
      span = Math.max(span, norm(arm));
      torque += det(arm, u) * f;
    }
    if (span > 1e-8 * Math.max(...loads.map((l) => norm(l.at))))
      record(
        "momentBalance",
        row.set,
        Math.abs(torque) > 0.005 * magnitude * span
          ? `合力接近零，但以第一支力箭头的起点取矩，合力矩为 ${round(torque * measure)} N·m。用各力的实际作用线核对方向与力臂。`
          : undefined,
      );
    return;
  }
  let best = 0.1,
    solution = "";
  for (const [i, a] of loads.entries())
    for (const b of loads.slice(i + 1)) {
      const denominator = det(a.u, b.u);
      if (Math.abs(denominator) <= best) continue;
      best = Math.abs(denominator);
      const fa = a.f - det(sum, b.u) / denominator,
        fb = b.f - det(a.u, sum) / denominator;
      solution = `保持其余力和各方向不变，解得 ${a.key}=${round(fa)} N，${b.key}=${round(fb)} N。负值表示与箭头反向。`;
    }
  record(
    "forceBalance",
    row.set,
    (load ? "计入题设给出的向下重力 " + round(load) + " N。" : "") +
    "按箭头方向和力的读数复算，合力是 (" +
      round(sum.x) +
      "," +
      round(sum.y) +
      ") N，违背平衡条件。" +
      solution,
  );
}

// A zero resultant alone does not imply static equilibrium. Exclude
// decomposed views, extra applied couples and nonmetric drawings.
function staticScale(stage, q) {
  if (
    !/杆|棒|板|架|梁|刚体|平台|支点|支座/.test(q) ||
    /力偶|弯矩|扭矩|外加.{0,3}矩|固定端|固支|嵌固|转动惯量|加速|冲击|振动|摆动|旋转|转速|自由落体|摩擦|弹簧|三维|投影|透视|比例尺|不按比例|分解|分量|变形|力多边形|首尾相接|受力示意/.test(
      q,
    )
  )
    return;
  return inSI(stage.unit, "m");
}

// In a horizontal support diagram not every downward load has its own
// readout. Use only explicit source weights. The rearrangement inequality
// bounds the moment over every assignment of weights to visible load lines.
// This detects impossible support reactions without guessing a pairing.
function verticalMoments(verified, q, scale) {
  if (
    !scale ||
    !/支点|支座|支承|支撑/.test(q) ||
    !/水平|保持静止|静力平衡/.test(q) ||
    /能否平衡|是否平衡|不平衡|判断.{0,5}平衡|加上|再加|改为|若|假设|分布|拉力|浮力|绳|多个物体/.test(q) ||
    verified.controls.some((c) => !inSI(c.unit, "m"))
  )
    return;
  const { objects, readings } = verified.stage;
  const fields = readings.filter((f) => inSI(f.unit, "N"));
  const reactions = [],
    loads = [];
  for (const [i, o] of objects.entries()) {
    if (o.type !== "arrow") continue;
    const label = o.label ?? "";
    if (/支承|支持|支撑|支点|支座|反力/.test(label)) {
      const names = label.match(/[A-Za-z_]\w*/g) ?? [];
      const candidates = fields.filter((f) => (o.readout ? f.key === o.readout : names.includes(f.key)));
      if (candidates.length !== 1) return;
      const [f] = candidates;
      reactions.push({ i, key: f.key, factor: inSI(f.unit, "N") });
    } else if (/重力|重心|自重|载荷|荷载|负载|砝码|重物|向下.{0,3}力/.test(label)) {
      loads.push(i);
    } else return;
  }
  if (!loads.length || reactions.length < 2 || new Set(reactions.map((f) => f.key)).size !== reactions.length)
    return;
  const weights = [
    ...q.normalize("NFKC").matchAll(/(?<![.\d+\-−*/])([0-9]+(?:\.\d+)?)\s*(kN|mN|N|牛顿?)(?![A-Za-z/·])/g),
  ]
    .map(([, v, u]) => Number(v) * (u === "牛" ? 1 : inSI(u, "N")))
    .sort((a, b) => a - b);
  if (weights.length !== loads.length || !weights.every((w) => w > 0 && Number.isFinite(w))) return;
  const total = weights.reduce((a, b) => a + b, 0);
  return (row, record) => {
    let lineY;
    function anchor(i, direction) {
      const a = row.objects.get(i);
      if (!a) return;
      const [p, b] = a.nodes;
      if ((b.y - p.y) * direction <= 0 || !small(b.x - p.x, Math.abs(b.y - p.y))) return;
      lineY ??= p.y;
      if (Math.abs(p.y - lineY) > 1e-6) return;
      return p.x;
    }
    const down = loads.map((i) => anchor(i, -1)).sort((a, b) => a - b);
    const up = reactions
      .map(({ i, key, factor }) => ({ x: anchor(i, 1), key, f: row.vars[key] * factor }))
      .sort((a, b) => a.x - b.x);
    if (
      !down.every(Number.isFinite) ||
      !up.every((r) => Number.isFinite(r.x) && Number.isFinite(r.f) && r.f > 0)
    )
      return;
    const first = up[0],
      last = up.at(-1),
      span = last.x - first.x;
    if (!(span > 0) || Math.abs(up.reduce((s, r) => s + r.f, 0) - total) > total * 0.002) return;
    const arm = (x) => x - first.x;
    const max = down.reduce((s, x, i) => s + arm(x) * weights[i], 0);
    const min = down.reduce((s, x, i) => s + arm(x) * weights[weights.length - i - 1], 0);
    const actual = up.reduce((s, r) => s + arm(r.x) * r.f, 0);
    const tolerance = Math.max(span * total, Math.abs(min), Math.abs(max)) * 0.005;
    if (actual >= min - tolerance && actual <= max + tolerance) {
      // Inside an outer bound does not certify any specific assignment.
      if (max - min <= tolerance) record("momentBalance", row.set);
      return;
    }
    const hint =
      up.length === 2
        ? `按支点间距，${last.key} 应在 [${round(min / span)}, ${round(max / span)}] N 内。`
        : "";
    record(
      "momentBalance",
      row.set,
      `以最左支承箭头取矩，其余支承力矩为 ${round(actual * scale)} N·m，题给向下载荷所需区间为 [${round(min * scale)}, ${round(max * scale)}] N·m。${hint}请核对反力对应的支点和力臂。`,
    );
  };
}

export function inspectInvariants(verified, question = "") {
  const result = { checked: 0, failed: 0 };
  if (
    !Array.isArray(verified?.stage?.objects) ||
    !Array.isArray(verified.controls) ||
    !Array.isArray(verified.stage.readings) ||
    typeof question !== "string" ||
    [...verified.stage.objects, ...verified.controls, ...verified.stage.readings].some(
      (row) => !row || typeof row !== "object",
    )
  )
    return result;
  const objects = verified.stage.objects;
  const wheels = objects.flatMap((o, i) => (["wheel", "gear", "circle", "ball"].includes(o.type) ? [i] : []));
  const rails = objects.flatMap((o, i) =>
    isContactBoundary(o) || o.type === "guide" ? [i] : [],
  );
  const roll = wheels.length && assumesRolling(question);
  const normal = roll && wheels.length===1 && normalConstraint(question);
  const notes = new Set(),
    references = new Map();
  if (roll)
    result.unchecked =
      "无滑动条件尚未独立核实。请画出相切且不穿入的支撑面，在同一参考系表示支撑与轮心的相对运动、附着在轮上的标记和真实转向。";
  const links = forceLinks(verified.stage);
  const bars = objects.some((o) => rigidMember(o, question));

  const counts = {};
  function record(kind, set, reason) {
    result.checked++;
    counts[kind] = (counts[kind] ?? 0) + 1;
    if (reason) {
      result.failed++;
      result.issue ??= "独立约束复算 " + JSON.stringify(set) + "：" + reason;
    }
  }
  try {
    inspectReach(verified.controls, question, record);
    const subjects = displacementClaims(verified, question);
    const centres = centreClaims(verified, question);
    const supports = hasSupports(objects);
    const checkSource = sourceRelations(verified, question);
    const forces = forceSet(verified, question);
    const weighted = !forces && supportedWeight(verified, question);
    const scale = staticScale(verified.stage, question);
    const moments = !forces && verticalMoments(verified, question, scale);
    const rates = rateChecks(verified, question);
    const vectors = vectorSet(objects, question);
    const bearing = deflection(verified, question);
    const axes = forceAxes(objects, question, verified);
    const rotation = rotationChecks(verified, question);

    if (
      !roll &&
      !links.length &&
      !bars &&
      !supports &&
      !centres &&
      !subjects &&
      !checkSource &&
      !forces &&
      !weighted &&
      !moments &&
      !rates &&
      !bearing &&
      !axes &&
      !rotation &&
      !vectors
    ) {
      if (result.checked) result.evidence = counts;
      return result;
    }
    const model = stageCompiler({
      ...verified.stage,
      controls: verified.controls,
      driver: verified.driver,
    });
    const sweeps = [model.defaults];
    if (model.controls.length > 1) {
      sweeps.push(
        Object.fromEntries(model.controls.map((c) => [c.key, onGrid(c, c.min + (c.max - c.min) * 0.317)])),
      );
    }
    for (const base of sweeps) {
      const rows = states(model, base);
      checkLinks(links,rows,record);
      if (bars) rigid(rows, record, question);
      if (supports) inspectExtents(rows, question, record, undefined, verified.stage);
      subjects?.(rows, record);
      centres?.(rows, record);
      if (forces)
        for (const row of rows) balance(forces, row, record, /平衡/.test(question) ? scale : undefined);
      if (weighted) for (const row of rows) balance(weighted.forces, row, record, undefined, weighted.load);
      if (moments) for (const row of rows) moments(row, record);
      if (vectors) for (const row of rows) vectorDirection(vectors, row, record);
      bearing?.(rows, record);
      axes?.(rows, record);
      rotation?.(rows, record);
      if (roll) {
        // Count only sustained, finite contacts: a dot drawn as a small
        // ball or a decorative circle is not another active wheel.
        const clearances = [];
        const contacts = wheels
          .map((i) => ({
            i,
            faces: rails.map((j) => contactFace(rows, i, j, notes, clearances)).filter(Boolean),
          }))
          .filter((entry) => entry.faces.length);
        if (wheels.length === 1)
          checkClearances(verified, question, rows, contacts[0]?.faces ?? [], clearances, record);
        if (normal && contacts.length===1 && contacts[0].faces.length===1) {
          const [{tangent,j}]=contacts[0].faces;
          const projection=normal[1]*tangent.x-normal[0]*tangent.y;
          if (Math.abs(projection)>1e-7)
            record("contactSide",base,projection<0 ?
              "相切位置与题设相反。由支撑面 objects["+j+"] 指向圆心的法向应朝 ("+normal.join(",")+")。重新定位支撑和圆心，再按接触点速度复算旋转、标记和读数。" : undefined);
        }
        for (const { i, faces } of contacts)
          rolling(
            rows,
            i,
            faces,
            record,
            notes,
            contacts.length === 1 ? verified : undefined,
            question,
            references,
          );
      }
      checkSource?.(rows, record);
      rates?.(model, rows, record);
    }
    if (result.checked) result.evidence = counts;
    // A varying radius does not establish a single reference speed.
    if (!result.failed && references.size === 1 && (counts.noSlip || counts.noSlipMark)) {
      const [[proof, contact]] = references;
      result.reference = proof;
      if (contact) result.contact = contact;
    }
    if (counts.noSlip || counts.noSlipMark) {
      if (notes.has("支撑边界未表达材料速度，请用刻线显示题设的材料运动。"))
        result.unchecked = "已核对转向，请核实是否用刻线显示题设的材料运动。";
      else delete result.unchecked;
    } else if (notes.size === 1) result.unchecked = [...notes][0] + result.unchecked;
  } catch {
    // A later failed probe never erases an earlier counterexample.
    if (result.failed) return { ...result, evidence: counts };
    return { checked: 0, failed: 0, unchecked: "无法完整回放作图约束，不能据此判定模型正确。" };
  }
  return result;
}

// The envelope of a conveyor can be stationary in the lab frame. Show
// translating material with short strokes. Only a unique measured contact,
// an explicit signed SI speed and a uniformly translating strip qualify.
function materialStripes(input, rows, question) {
  const wheels = [...rows[0].objects.values()].filter((o) => ["wheel", "circle", "gear"].includes(o.type));
  if (
    wheels.length !== 1 ||
    input.controls.length !== 1 ||
    input.controls[0].discrete ||
    /不用.{0,6}刻线|不要.{0,6}刻线|无需.{0,6}刻线/.test(question)
  )
    return;
  const faces = [...rows[0].objects.values()]
    .filter(isContactBoundary)
    .map((o) => contactFace(rows, wheels[0].index, o.index, new Set()))
    .filter(Boolean);
  if (!faces.length || faces.length > 2) return;
  const verified = { stage: input, controls: input.controls, driver: input.driver };
  const motion = sourceMotion(verified, question, faces);
  if (motion?.binding.size !== faces.length) return;
  const clock = input.controls[0];
  const dt = rows.map((s) => (s.set[clock.key] - rows[0].set[clock.key]) * motion.seconds);
  for (const face of faces) {
    const { boundary: vertices, j, disks, shifts, tangent } = face;
    const r = disks[0].r;
    const v = motion.binding.get(j);
    const speed = dot(v, tangent);
    if (
      !small(det(v, tangent), norm(v)) ||
      !shifts.every((p) => small(det(p, tangent), r)) ||
      movingTick(rows, face, dt, speed) ||
      ![2, 4].includes(vertices.length)
    )
      continue;
    const along = v.x ? "x" : "y",
      across = v.x ? "y" : "x";
    const xs = [...new Set(vertices.map((p) => p[along]))].sort((a, b) => a - b);
    const ys = [...new Set(vertices.map((p) => p[across]))].sort((a, b) => a - b);
    if (vertices.length === 2 && ys.length === 1) {
      const z = ys[0];
      ys[0] = z - 0.019 * r;
      ys[1] = z + 0.019 * r;
    }
    if (xs.length !== 2 || ys.length !== 2 || ys[1] - ys[0] > r || ys[1] - ys[0] < 0.015 * r) continue;
    if (
      input.objects.some(
        (o) => ["point", "line", "pin"].includes(o.type) && /刻线|带上标记|带面标记|带标|划线/.test(o.label),
      )
    )
      continue;
    const translation = shifts.at(-1)[along] / dt.at(-1);
    if (!Number.isFinite(translation) || !shifts.every((p, k) => small(p[along] - translation * dt[k], r)))
      continue;
    const length = xs[1] - xs[0],
      rate = (v[along] - translation) * motion.seconds,
      height = ys[1] - ys[0];
    const n = Math.min(6, Math.floor((44 - input.points.length) / 2), 64 - input.objects.length);
    if (n < 3 || Math.abs((rate * (clock.max - clock.min)) / length) > 40) continue;
    for (let i = 0; i < n; i++) {
      const key = "stroke" + j + "x" + i;
      const elapsed = `(${clock.key}-(${clock.min}))`;
      const origin = translation === 0 ? xs[0] : `${xs[0]}+${elapsed}*(${translation * motion.seconds})`;
      const expr = `${origin}+mod(${elapsed}*(${rate})+${(length * (i + 0.5)) / n},${length})`;
      for (const k of [0, 1])
        input.points.push({
          id: key + "p" + k,
          [along]: expr,
          [across]: ys[0] + height * (k ? 0.9 : 0.1),
        });
      input.objects.push({
        type: "line",
        from: key + "p0",
        to: key + "p1",
        tone: i === 0 ? "amber" : "ink",
        label: "",
      });
    }
  }
}

// Compile a private candidate and replay it before installing extra
// geometry. Never modify the user's editable source, controls, formulae or
// measuring anchors. Normal scene validation still runs on the result.
export function completeMotionGeometry(input, question = "", aliases = new Map()) {
  try {
    if (input.controls.length !== 1 || !input.objects.length || !input.points.length) return;
    const supports = hasSupports(input.objects),
      roll = assumesRolling(question);
    if (!supports && !roll) return;
    const model = stageCompiler(input);
    const rows = states(model, model.defaults);
    const copy = structuredClone(input);
    if (supports) extendBackground(copy, rows, question);
    const display = new Map();
    if (roll) {
      // Display-only motion may never stand in for a driven physical object.
      const witness = inspectInvariants(
        { stage: input, controls: input.controls, driver: input.driver },
        question,
      );
      if (witness.contact) {
        materialStripes(copy, rows, question);
        normalizeSpinReadout(copy, rows, question, display, witness.contact.omega);
      }
    }
    const changed = copy.readings.map((f, i) => input.readings[i].expr !== f.expr);
    if (input.points.length === copy.points.length && !changed.some(Boolean)) return;
    const replay = stageCompiler(copy);
    const updated = states(replay, replay.defaults);
    for (const [k, r] of rows.entries()) {
      for (const [n, f] of input.readings.entries()) {
        const expected = changed[n] ? -r.vars[f.key] : r.vars[f.key];
        if (expected !== updated[k].vars[copy.readings[n].key]) return;
      }
      if (
        input.points.some(
          (p) =>
            r.points[p.id]?.x !== updated[k].points[p.id]?.x ||
            r.points[p.id]?.y !== updated[k].points[p.id]?.y,
        )
      )
        return;
    }
    // Keep renderer-only additions out of subsequent authored edits.
    input.shapeSource ??= {
      points: input.points.length,
      checks: input.checks?.length ?? 0,
      objects: input.objects,
      readings: input.readings,
    };
    input.points = copy.points;
    input.objects = copy.objects;
    input.readings = copy.readings;
    for (const [old, name] of display) aliases.set(old, name);
  } catch {
    // A full scene, name collision, or unbound law cannot justify an edit.
    // Leave diagnostics to the normal compiler and invariant audit.
  }
}

// Infer a signed lab-frame angular rate from the support law and the actual
// path of the centre. A negative rate in the opposite convention is only
// normalized if all probes agree, including every displayed angular
// displacement. Never reinterpret a requested convention or an unsigned
// speed. The expression driving the drawing is kept intact.
function normalizeSpinReadout(input, rows, question, aliases, w) {
  if (
    input.controls[0].min !== 0 ||
    rows.length < 5 ||
    /为正|为负|正方向|正向|顺时针|逆时针|时钟|绝对值|角速度大小|转速大小|clockwise|\bccw\b|\bcw\b/i.test(
      question,
    ) ||
    input.readings.some((r) => /顺时针|逆时针|正方向|大小|绝对值|相位/.test(r.label))
  )
    return;
  const seconds = inSI(input.controls[0].unit, "s");
  if (!seconds || !(w > 1e-8)) return;
  const turns = rows.map((row) => row.set[input.driver] * seconds * w);
  const edits = [];
  for (const f of input.readings) {
    const rate = /^(?:当前|滚筒|轴|滚子|圆盘|轮子?|圆柱|刚体)?角速度$/.test(f.label);
    if (!rate && !/^(?:转过的角度|转角|转动角度|角位移|累计转角|旋转角度)$/.test(f.label)) continue;
    const scale = inSI(f.unit, rate ? "rad/s" : "rad");
    if (
      !scale ||
      f.expr == null ||
      f.rateOf ||
      input.events?.some((e) => e.key === f.key) ||
      input.readings.some((r) => r.rateOf === f.key) ||
      input.objects.some((o) => o.readout === f.key)
    )
      return;
    const actual = rows.map((row) => row.vars[f.key] * scale);
    const targets = rows.map((_, k) => (rate ? w : turns[k]));
    if (actual.every((n, k) => small(n - targets[k], 1))) continue;
    if (!actual.every((n, k) => small(n + targets[k], 1))) return;
    edits.push({ f, rate });
  }
  if (!edits.some((e) => e.rate)) return;
  for (const { f } of edits) {
    const old = f.key;
    if (f.expr === old) {
      f.key = old.slice(0, 23) + "_signed";
      aliases.set(old, f.key);
    }
    f.expr = "-(" + f.expr + ")";
    f.label += "（逆时针为正）";
  }
}
