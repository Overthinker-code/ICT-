// These checks read replayed Cartesian geometry, not the equations, tests,
// comments or expected values supplied by either model. A passing sample is
// evidence for one constraint only. Unsupported premises leave checked at 0.
import { rateChecks } from "./scene-invariant-rates.mjs";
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
    const name = face.label?.trim() || (face.type === "band" ? "带" : "");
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

function contactFace(rows, i, j, notes) {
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

// A fixed outline can depict a conveyor with moving material. Only count
// ticks lying on that support throughout the whole sweep. An arrow, a
// floating caption or a marker on the disk is not evidence of belt motion.
function movingTick(rows, { boundary, tangent, disks }, dt, velocity) {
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
    if (!["line", "point", "pin"].includes(o.type) || !/刻线|带上标记|带面标记|带标|划线/.test(o.label))
      continue;
    const samples = rows.map((row) => row.objects.get(o.index));
    if (
      samples.every(
        (s, k) =>
          s?.nodes.some(near) &&
          s.nodes.every((p, i) => {
            const delta = sub(p, o.nodes[i]);
            return small(det(delta, tangent), r) && small(dot(delta, tangent) - dt[k] * velocity, r);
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
    if (still && !movingTick(rows, face, dt, dot(v, tangent)))
      notes.add("支撑边界静止，请用刻线显示题设的材料运动。");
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
        references.add(proof);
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
      references.add(proof);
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
  const marks = new Set();
  for (const o of rows[0].objects.values()) {
    if (o.type === "trail") marks.add(o.refs[0]);
    if (["line", "rod"].includes(o.type) && o.refs.includes(centerId))
      marks.add(o.refs.find((id) => id !== centerId));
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
    if (
      vectors.some((v) => !v || !small(norm(v) - r, r)) ||
      vectors.every((v) => small(norm(sub(v, vectors[0])), r))
    )
      continue;
    for (let k = 1; k < rows.length; k++) {
      const expected = rotate(vectors[0], turns[k]),
        actual = vectors[k];
      record(
        "noSlipMark",
        rows[k].set,
        small(norm(sub(actual, expected)), r)
          ? undefined
          : proof +
              `无滑动要求接触点相对轨道速度为零。由 objects[${i}] 轮心相对轨道的位移解得有向转角 ${round(turns[k])} rad（逆时针为正），` +
              `轮缘点 ${id} 相对轮心应为 (${round(expected.x)},${round(expected.y)})，实测 (${round(actual.x)},${round(actual.y)})。` +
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
      sum: /^(?:合速度|对地速度|实际速度|实际航线|实际航迹|实际运动方向)/,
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
function balance(forces, row, record) {
  const loads = [];
  let sum = { x: 0, y: 0 },
    magnitude = 0;
  for (const { i, key, scale } of forces) {
    const line = row.objects.get(i),
      f = row.vars[key] * scale;
    if (!line || !Number.isFinite(f) || f < 0) return;
    const d = sub(line.nodes[1], line.nodes[0]);
    if (!norm(d)) return;
    const u = unit(d);
    loads.push({ key, u, f });
    sum.x += f * u.x;
    sum.y += f * u.y;
    magnitude += f;
  }
  if (!(magnitude > 0)) return;
  if (norm(sum) <= 0.002 * magnitude) return record("forceBalance", row.set);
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
    "按箭头方向和力的读数复算，合力是 (" +
      round(sum.x) +
      "," +
      round(sum.y) +
      ") N，违背平衡条件。" +
      solution,
  );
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
    ["track", "rack", "line", "guide", "area", "block", "band"].includes(o.type) ? [i] : [],
  );
  const roll = wheels.length && assumesRolling(question);
  const notes = new Set(),
    references = new Set();
  if (roll)
    result.unchecked =
      "无滑动条件尚未独立核实。请画出相切且不穿入的支撑面，在同一参考系表示支撑与轮心的相对运动、附着在轮上的标记和真实转向。";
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
    const checkSource = sourceRelations(verified, question);
    const forces = forceSet(verified, question);
    const rates = rateChecks(verified, question);
    const vectors = vectorSet(objects, question);

    if (!roll && !bars && !checkSource && !forces && !rates && !vectors) return result;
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
      if (bars) rigid(rows, record, question);
      if (forces) for (const row of rows) balance(forces, row, record);
      if (vectors) for (const row of rows) vectorDirection(vectors, row, record);
      if (roll) {
        // Count only sustained, finite contacts: a dot drawn as a small
        // ball or a decorative circle is not another active wheel.
        const contacts = wheels
          .map((i) => ({ i, faces: rails.map((j) => contactFace(rows, i, j, notes)).filter(Boolean) }))
          .filter((entry) => entry.faces.length);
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
    if (!result.failed && references.size === 1 && (counts.noSlip || counts.noSlipMark))
      result.reference = [...references][0];
    if (counts.noSlip || counts.noSlipMark) {
      if (notes.has("支撑边界静止，请用刻线显示题设的材料运动。"))
        result.unchecked = "已核对转向，支撑边界静止，请核实是否用刻线显示题设的材料运动。";
      else delete result.unchecked;
    } else if (notes.size === 1) result.unchecked = [...notes][0] + result.unchecked;
  } catch {
    // A later failed probe never erases an earlier counterexample.
    if (result.failed) return { ...result, evidence: counts };
    return { checked: 0, failed: 0, unchecked: "无法完整回放作图约束，不能据此判定模型正确。" };
  }
  return result;
}
