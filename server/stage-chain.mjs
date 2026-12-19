// Inverse kinematics for an open pair of rigid links. Keep the requested
// point and the feasible endpoint separate. Never stretch a rigid link.
import { fail, same } from "./experiment-rules.mjs";
import { railMotion } from "../labs/stage-chain.mjs";

function finite(v) {
  return Number.isFinite(v) && Math.abs(v) <= 1e6;
}
function pair(raw, what) {
  if (!Array.isArray(raw) || raw.length !== 2 || !finite(raw[0]) || !finite(raw[1]))
    fail("chain", what + " 需要两个有限数值。");
  return [raw[0], raw[1]];
}
const short = (v) => Number(v.toPrecision(6));
const fmt = (v) => (Math.abs(v) < 1e-11 ? 0 : short(v));
function position({ lengths: [a, b], origin: [x, y] }, [u, v], tolerance = 1e-10 * (a + b)) {
  const r = Math.hypot(u - x, v - y);
  const gap = Math.max(0, Math.abs(a - b) - r, r - a - b);
  return {
    gap,
    r,
    singular: a === b ? r <= tolerance : r === 0,
    possible: gap <= tolerance && (r !== 0 || a === b),
    double: r > Math.abs(a - b) + tolerance && r < a + b - tolerance,
  };
}
function parseChain(raw, unit) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail("chain", "请给出两段杆长、基点和目标或导轨。");
  const allowed = ["lengths", "origin", "targets", "branch", "rail", "names", "unit"];
  if (Object.keys(raw).some((k) => !allowed.includes(k)))
    fail(
      "chain",
      "定长链只接受 lengths、origin、targets、rail、names 和 branch。直线导轨请给 rail 的起点与终点。",
    );
  if (raw.branch !== undefined && raw.branch !== 0 && raw.branch !== 1)
    fail("chain", "装配分支 branch 应为 0 或 1。");
  const lengths = pair(raw.lengths, "杆长"),
    [a, b] = lengths;
  if (Math.min(a, b) < 1e-4) fail("chain", "两段长度必须为正且使用统一尺度。");
  const origin = pair(raw.origin ?? [0, 0], "基点");
  const names = raw.names;
  if (
    names !== undefined &&
    (!Array.isArray(names) ||
      names.length !== 3 ||
      new Set(names).size !== 3 ||
      !Array.from(names).every((s) => typeof s === "string" && /^[\p{L}\p{N}_′']{1,7}$/u.test(s)))
  )
    fail("chain", "names 依次为固定点、两杆铰点、滑块的三个不同短点名。");
  const chain = { lengths, origin, unit, ...(names ? { names: [...names] } : {}) };
  let rail;
  if (raw.rail !== undefined) {
    if (!Array.isArray(raw.rail) || raw.rail.length !== 2)
      fail("chain", "导轨 rail 须给出起点、终点两个坐标。");
    chain.rail = [pair(raw.rail[0], "导轨起点"), pair(raw.rail[1], "导轨终点")];
    rail = railMotion(chain);
  }
  const supplied = raw.targets === undefined ? chain.rail : raw.targets;
  if (!Array.isArray(supplied) || supplied.length < 1 || supplied.length > 5)
    fail("chain", "请给出一至五个目标点。");
  chain.targets = Array.from(supplied, (t, i) => {
    const target = pair(t, "目标点");
    if (rail) {
      const [u, v] = rail.at(rail.project(target));
      if (Math.hypot(u - target[0], v - target[1]) > rail.tolerance)
        fail("chain", "第 " + (i + 1) + " 个目标不在导轨线段上，请核对给出的端点与目标坐标。");
    }
    return target;
  });
  return { chain, rail };
}

function railStops(chain, rail, branch) {
  const { targets, unit, names } = chain;
  const slider = names?.[2] ?? "滑块",
    joint = names?.[1] ?? "铰点";
  const positions = [];
  const add = (t) => {
    t = rail.clamp(t);
    if (positions.length < 5 && positions.every((x) => Math.abs(t - x) > rail.tolerance)) positions.push(t);
  };
  for (const target of targets) add(rail.project(target));
  add(0);
  add(rail.length);
  if (rail.open.length && !positions.some(rail.double)) {
    const [a, b] = rail.open[0];
    add((a + b) / 2);
  }
  for (const d of rail.critical) add(d);
  if (!rail.critical.length) add(rail.length / 2);
  // Keep the authored initial target first, then follow the rail direction.
  const ordered = [positions[0], ...positions.slice(1).sort((a, b) => a - b)];
  const stops = [];
  let compared = false;
  for (const t of ordered) {
    const target = rail.at(t),
      value = rail.control(t);
    const { gap, possible, double, singular } = position(chain, target, rail.tolerance);
    const compare = double && !compared && positions.length < 5;
    const status = !possible ? "不可达" : singular ? "无穷多解" : double ? "两支" : "共线";
    const note = !possible
      ? slider + " 在导轨上，但两杆无法接上。杆端到它的最小距离为 " + fmt(gap) + unit + "。"
      : singular
        ? "两端重合且两杆等长，" + joint + " 可在圆周上任取一点。"
        : double
          ? "保持 " + slider + " 位置不变，切换分支，比较实线与虚线上的" + joint + "。"
          : "两杆共线，两种装配在这里合为一种。";
    for (const side of compare ? [branch, 1 - branch] : [branch]) {
      const axis = rail.axis == null ? "s" : rail.axis === 0 ? "x" : "y";
      const title = axis + "=" + fmt(value) + " · " + (compare ? "分支 " + (side ? 1 : 2) : status);
      const set = { [rail.key]: value, ...(rail.open.length ? { branch: side } : {}) };
      stops.push({ title, set, note });
    }
    if (compare) compared = true;
  }
  return stops;
}

function railCoordinates({ rail: [a, b] }, motion, branch) {
  const { axis, key, u, v, length, tolerance } = motion;
  const coordinates = [];
  for (const [i, name] of ["gx", "gy"].entries()) {
    if (i === axis) continue;
    // Store the exact two endpoints even if the interpolation has round-off.
    const expr =
      axis === null
        ? "select(" + key + ">=" + length + "," + b[i] + "," + a[i] + "+(" + [u, v][i] + ")*" + key + ")"
        : a[i];
    coordinates.push({ key: name, expr });
  }
  if (!motion.open.length) coordinates.push({ key: "branch", expr: branch });
  coordinates.push({ key: "epsRail", expr: tolerance });
  return coordinates;
}

// Decompose each link into the components along and perpendicular to the
// requested radius. The factored height stays accurate near both tangencies.
function railAssembly({ u, v, throughPivot }) {
  // When equal links fold back at the pivot, the directed radius reverses.
  // Follow the same physical elbow through the crossing, keeping it on one
  // side of the rail. Either limiting pose is just one of infinitely many.
  const side = throughPivot
    ? "select(singular>0,1,select(dx*(" + u + ")+dy*(" + v + "),1,-1))*(2*branch-1)"
    : "select(bipose>0,2*branch-1,1)";
  return [
    { key: "inner", expr: "abs(lenA-lenB)" },
    { key: "outer", expr: "lenA+lenB" },
    { key: "reach", expr: "select(radial<=inner+epsRail,inner,select(radial>=outer-epsRail,outer,radial))" },
    { key: "gap", expr: "abs(radial-reach)" },
    { key: "singular", expr: "select(inner>0,step(-radial),step(epsRail-radial))" },
    { key: "reachable", expr: "select(singular>0,step(-inner),step(epsRail-gap))" },
    { key: "bipose", expr: "(1-step(inner-reach))*(1-step(reach-outer))" },
    { key: "miss", expr: "(1-reachable)*gap" },
    { key: "safeR", expr: "reach+step(-reach)" },
    {
      key: "along",
      expr: "select(reach<=inner,select(inner>0,select(lenA-lenB,lenA,-lenA),0),select(reach>=outer,lenA,(reach+(lenA-lenB)/safeR*outer)/2))",
    },
    {
      key: "across",
      expr: "(outer-reach)/outer*((outer+reach)/outer)*((reach-inner)/safeR)*((reach+inner)/safeR)",
    },
    { key: "rise", expr: "select(reach>0,outer/2*sqrt(max(0,across)),lenA)" },
    { key: "ux", expr: "select(singular>0," + u + ",dx/(radial+singular))" },
    { key: "uy", expr: "select(singular>0," + v + ",dy/(radial+singular))" },
    { key: "turn", expr: side },
    { key: "bend", expr: "turn*(atan2(rise,along)+atan2(rise,reach-along))" },
    { key: "jx", expr: "along*ux+turn*rise*uy" },
    { key: "jy", expr: "along*uy-turn*rise*ux" },
    { key: "aim", expr: "atan2(jy,jx)" },
  ];
}

export function compileChain(raw, unit = "") {
  const { chain, rail } = parseChain(raw, unit);
  const {
    lengths: [a, b],
    origin: [x, y],
    targets,
    names,
  } = chain;
  const [u, v] = targets[0];
  const extent = Math.max(a + b, ...targets.flatMap(([tx, ty]) => [Math.abs(tx - x), Math.abs(ty - y)]));
  const branch = raw.branch ?? 1,
    slider = names?.[2] ?? "滑块";
  const controls = rail
    ? [
        {
          key: rail.key,
          label: rail.axis === null ? "沿轨位移" : slider + (rail.axis === 0 ? " 横坐标" : " 纵坐标"),
          min: rail.min,
          max: rail.max,
          value: rail.control(rail.project(targets[0])),
          unit,
        },
      ]
    : [
        { key: "gx", label: "目标横坐标", min: x - extent, max: x + extent, value: u, unit },
        { key: "gy", label: "目标纵坐标", min: y - extent, max: y + extent, value: v, unit },
      ];
  if (!rail || rail.open.length)
    controls.push({
      key: "branch",
      label: "装配方向",
      min: 0,
      max: 1,
      step: 1,
      discrete: true,
      value: branch,
    });
  const values = [
    ...(rail ? railCoordinates(chain, rail, branch) : []),
    { key: "lenA", expr: a },
    { key: "lenB", expr: b },
    { key: "dx", expr: "gx-(" + x + ")" },
    { key: "dy", expr: "gy-(" + y + ")" },
    { key: "radial", expr: "hypot(dx,dy)" },
    ...(rail
      ? railAssembly(rail)
      : [
          { key: "reach", expr: "clamp(radial,abs(lenA-lenB),lenA+lenB)" },
          { key: "phi", expr: "atan2(dy,dx)" },
          { key: "cosine", expr: "clamp((reach^2-lenA^2-lenB^2)/(2*lenA*lenB),-1,1)" },
          { key: "bend", expr: "(2*branch-1)*acos(cosine)" },
          { key: "aim", expr: "phi-atan2(lenB*sin(bend),lenA+lenB*cos(bend))" },
          { key: "miss", expr: "abs(radial-reach)" },
        ]),
  ];
  const points = [
    { id: "O", x, y },
    ...(rail ? chain.rail.map(([x, y], i) => ({ id: i ? "V" : "U", x, y })) : []),
    { id: "T", x: "gx", y: "gy", ...(rail ? { drag: rail.key } : { drag: "gx", dragY: "gy" }) },
    ...(rail
      ? [
          { id: "J", x: "O_x+jx", y: "O_y+jy" },
          { id: "P", x: "select(reachable>0,gx,O_x+reach*ux)", y: "select(reachable>0,gy,O_y+reach*uy)" },
          { id: "K", x: "O_x+along*ux-turn*rise*uy", y: "O_y+along*uy+turn*rise*ux" },
        ]
      : [
          { id: "J", center: "O", radius: "lenA", angle: "aim" },
          { id: "P", center: "J", radius: "lenB", angle: "aim+bend" },
          { id: "K", center: "O", radius: "lenA", angle: "2*phi-aim" },
        ]),
  ];
  const alternate = rail ? { show: "bipose" } : {};
  const outside = rail ? "1-reachable" : "miss-0.00000001";
  const objects = [
    ...(rail ? [{ type: "track", from: "U", to: "V", tone: "mist" }] : []),
    { type: "guide", from: "O", to: "T", tone: "mist" },
    { type: "guide", from: "O", to: "K", tone: "blue", ...alternate },
    { type: "guide", from: "K", to: "P", tone: "blue", ...alternate },
    { type: "rod", from: "O", to: "J", label: fmt(a) + unit, tone: "blue" },
    { type: "rod", from: "J", to: "P", label: fmt(b) + unit, tone: "jade" },
    { type: "pin", at: "O", label: names?.[0] ?? "基点", tone: "ink" },
    { type: "point", at: "J", label: names?.[1] ?? (rail ? "铰点" : "转轴"), tone: "blue" },
    ...(rail
      ? [{ type: "point", at: "K", label: names ? names[1] + "′" : "另一支", tone: "mist", ...alternate }]
      : []),
    { type: "point", at: "P", label: "末端", tone: "jade", show: outside },
    { type: "arrow", from: "P", to: "T", tone: "rose", show: outside },
    { type: "point", at: "T", label: rail ? slider : (names?.[2] ?? "目标"), tone: rail ? "jade" : "rose" },
  ];
  const readings = [
    {
      key: "span",
      label: rail ? "支点间距" : "目标距离",
      unit,
      expr: rail ? "select(singular>0,0,radial)" : "radial",
    },
    { key: "baseAngle", label: "首段方位角", unit: "°", expr: "atan2(sin(aim),cos(aim))*180/pi" },
    { key: "jointAngle", label: "相对转角", unit: "°", expr: "bend*180/pi" },
    { key: "residual", label: "末端偏差", unit, expr: "miss" },
  ];
  if (rail) {
    const joint = names?.[1] ?? "铰点";
    readings.splice(
      1,
      0,
      { key: "elbowX", label: joint + " 横坐标", unit, expr: "select(abs(J_x)<=epsRail,0,J_x)" },
      { key: "elbowY", label: joint + " 纵坐标", unit, expr: "select(abs(J_y)<=epsRail,0,J_y)" },
    );
    return {
      chain,
      unit,
      driver: rail.key,
      controls,
      points,
      objects,
      values,
      readings,
      stops: railStops(chain, rail, branch),
    };
  }
  const stops = [];
  for (const [i, target] of targets.entries()) {
    const [gx, gy] = target;
    const { gap, possible, double, singular } = position(chain, target);
    const choices =
      double && targets.length + stops.length - i < 5
        ? [controls[2].value, 1 - controls[2].value]
        : [controls[2].value];
    for (const branch of choices) {
      const condition = !possible
        ? "目标不可达，离最近可达点还差 " + fmt(gap) + unit + "。"
        : singular
          ? "两段等长且目标在基点，折回后可绕基点任意转动。"
          : double
            ? "实线和虚线是同一目标的两种装配，切换方向可对照。"
            : "两段共线，两个装配分支重合。";
      const title =
        "(" +
        fmt(gx) +
        ", " +
        fmt(gy) +
        ")" +
        (!possible ? " · 越界" : double ? " · " + (branch ? "A" : "B") : "");
      stops.push({ title, set: { gx, gy, branch }, note: condition });
    }
  }
  return { chain, unit, driver: "gx", controls, points, objects, values, readings, stops };
}

// Use signed perpendicular distance and a bounded scalar projection here;
// do not reuse the authored coordinate formulas or trust the pose flags.
function verifyRailFrame(protocol, shot, input) {
  const {
    rail: [[x0, y0], [x1, y1]],
    origin: [x, y],
    lengths: [a, b],
  } = protocol;
  const {
    points: { O, J, K, P, T, U, V },
    vars,
    measurements: m,
    objects,
  } = shot;
  const dx = x1 - x0,
    dy = y1 - y0,
    length = Math.hypot(dx, dy);
  if (!(length > 0) || ![U, V, K].every(Boolean)) fail("chain", "导轨端点或对照铰点缺失。");
  const scale = Math.max(
    length,
    a + b,
    Math.abs(x),
    Math.abs(y),
    Math.abs(x0),
    Math.abs(y0),
    Math.abs(x1),
    Math.abs(y1),
  );
  const eps = 32 * Number.EPSILON * scale;
  function station(px, py) {
    const s = ((px - x0) * dx + (py - y0) * dy) / length;
    const off = ((px - x0) * dy - (py - y0) * dx) / length;
    if (!(Math.abs(off) <= eps && s >= -eps && s <= length + eps))
      fail("chain", "滑块中心或目标点脱离指定的导轨线段。");
    return s;
  }
  const s = station(T.x, T.y);
  const key = !dy ? "gx" : !dx ? "gy" : "travel";
  if (input) {
    const point = input.points.find((p) => p.id === "T");
    const driver = input.controls.find((c) => c.key === key);
    const [lo, hi] = !dy ? [x0, x1] : !dx ? [y0, y1] : [0, length];
    if (
      input.driver !== key ||
      !driver ||
      driver.discrete ||
      point?.drag !== key ||
      point.dragY ||
      input.controls.some((c) => c.key !== key && c.key !== "branch") ||
      Math.abs(driver.min - Math.min(lo, hi)) > eps ||
      Math.abs(driver.max - Math.max(lo, hi)) > eps
    )
      fail("chain", "滑块只能沿指定导轨一维拖动，请核对控制量和行程。");
    for (const [index, [tx, ty]] of protocol.targets.entries()) {
      const arc = station(tx, ty);
      const initial = !dy ? tx : !dx ? ty : arc;
      if (index === 0 && Math.abs(driver.value - initial) > eps)
        fail("chain", "默认滑块位置应与第一个目标一致。");
    }
  }
  if (Math.hypot(U.x - x0, U.y - y0) > eps || Math.hypot(V.x - x1, V.y - y1) > eps)
    fail("chain", "导轨端点与给定线段不符。");
  if (
    Math.hypot(O.x - x, O.y - y) > eps ||
    Math.hypot(T.x - vars.gx, T.y - vars.gy) > eps ||
    (key === "travel" && Math.abs(vars.travel - s) > eps)
  )
    fail("chain", "实际支点或沿轨位移与控件不符。");
  const { gap, possible, double, singular, r } = position(protocol, [T.x, T.y], eps);
  same("导轨可达性", vars.reachable, Number(possible));
  same("装配分支数", vars.bipose, Number(double));
  same("重合支点", vars.singular, Number(singular));
  if (
    input &&
    double &&
    !input.controls.some(
      (c) => c.key === "branch" && c.discrete && c.min === 0 && c.max === 1 && c.step === 1,
    )
  )
    fail("chain", "双解位置需要可切换的装配分支。");
  if (!(Math.abs(m.elbowX - J.x) <= eps && Math.abs(m.elbowY - J.y) <= eps))
    fail("chain", "铰点坐标读数与实际连接点不符。");
  same("镜像第一段", Math.hypot(K.x - O.x, K.y - O.y), a);
  same("镜像第二段", Math.hypot(K.x - P.x, K.y - P.y), b);
  if (!singular) {
    const ux = (T.x - x) / r,
      uy = (T.y - y) / r,
      q = (J.x - x) * ux + (J.y - y) * uy;
    const reach = possible ? r : r > a + b ? r - gap : r + gap;
    same("最近可达点横坐标", P.x - x, reach * ux, a + b);
    same("最近可达点纵坐标", P.y - y, reach * uy, a + b);
    same("镜像对称轴 x", J.x + K.x - 2 * x, 2 * q * ux, a);
    same("镜像对称轴 y", J.y + K.y - 2 * y, 2 * q * uy, a);
  }
  if (!objects) fail("chain", "未提供滑块与定长杆的可见图形。");
  for (const { refs, nodes } of objects)
    for (const [i, id] of refs.entries()) {
      const p = shot.points[id],
        q = nodes[i];
      if (!p || !q || !(Math.hypot(p.x - q.x, p.y - q.y) <= eps))
        fail("chain", "图中杆件的端点与求解得到的连接点不符。");
    }
  const visible = (type, ...ids) => objects.some((o) => o.type === type && o.refs.join() === ids.join());
  if (
    !visible("track", "U", "V") ||
    !visible("point", "T") ||
    !visible("pin", "O") ||
    !visible("point", "J") ||
    !visible("rod", "O", "J") ||
    !visible("rod", "J", "P")
  )
    fail("chain", "导轨、滑块与定长杆应在图中同时出现。");
  if (
    visible("point", "K") !== double ||
    visible("guide", "O", "K") !== double ||
    visible("guide", "K", "P") !== double
  )
    fail("chain", "仅有两种装配时才显示镜像分支。");
  if (visible("arrow", "P", "T") === possible || visible("point", "P") === possible)
    fail("chain", "目标不可达时需分开显示实际杆端与滑块，并标明缺口。");
  const projection = ((x - x0) * dx + (y - y0) * dy) / length;
  const lineDistance = Math.abs((x - x0) * dy - (y - y0) * dx) / length;
  const crosses = a === b && lineDistance <= eps && projection >= -eps && projection <= length + eps;
  return crosses && s < projection ? -1 : 1;
}

export function verifyChainFrame(protocol, shot, input) {
  if (!protocol) return;
  const {
    origin: [x, y],
    lengths: [a, b],
  } = protocol;
  const { O, J, P, T } = shot.points;
  const orientation = protocol.rail ? verifyRailFrame(protocol, shot, input) : 1;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const { gap, r } = position(protocol, [shot.vars.gx, shot.vars.gy]);
  same("基点 x", O.x, x);
  same("基点 y", O.y, y);
  same("目标 x", T.x, shot.vars.gx);
  same("目标 y", T.y, shot.vars.gy);
  same("第一段", distance(O, J), a, a);
  same("第二段", distance(J, P), b, b);
  same("最近可达点", distance(P, T), gap, a + b);
  same("末端偏差", shot.measurements.residual, gap, a + b);
  same("目标距离", shot.measurements.span, r, a + b);
  const cross = (J.x - O.x) * (P.y - J.y) - (J.y - O.y) * (P.x - J.x);
  const dot = (J.x - O.x) * (P.x - J.x) + (J.y - O.y) * (P.y - J.y);
  if (![0, 1].includes(shot.vars.branch) || cross * orientation * (2 * shot.vars.branch - 1) < -1e-8 * a * b)
    fail("chain", "实际转轴位于错误的装配分支。");
  const { baseAngle, jointAngle } = shot.measurements;
  if (Math.abs(baseAngle) > 180 + 1e-8 || Math.abs(jointAngle) > 180 + 1e-8)
    fail("chain", "方位与折转的读数须取主值。");
  same("方位余弦", Math.cos((baseAngle * Math.PI) / 180), (J.x - O.x) / a, 1);
  same("方位正弦", Math.sin((baseAngle * Math.PI) / 180), (J.y - O.y) / a, 1);
  same("转角余弦", Math.cos((shot.measurements.jointAngle * Math.PI) / 180), dot / (a * b), 1);
  same("转角正弦", Math.sin((shot.measurements.jointAngle * Math.PI) / 180), cross / (a * b), 1);
}
