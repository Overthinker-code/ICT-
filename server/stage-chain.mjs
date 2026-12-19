// Inverse kinematics for an open pair of rigid links. Keep the requested
// point and the feasible endpoint separate. Never stretch a rigid link.
import { fail, same } from "./experiment-rules.mjs";

function finite(v) {
  return Number.isFinite(v) && Math.abs(v) <= 1e6;
}
function pair(raw, what) {
  if (!Array.isArray(raw) || raw.length !== 2 || !raw.every(finite))
    fail("chain", what + " 需要两个有限数值。");
  return raw;
}
const short = (v) => Number(v.toPrecision(6));
const fmt = (v) => (Math.abs(v) < 1e-11 ? 0 : short(v));
function position({ lengths: [a, b], origin: [x, y] }, [u, v]) {
  const r = Math.hypot(u - x, v - y);
  const gap = Math.max(0, Math.abs(a - b) - r, r - a - b);
  const tolerance = 1e-10 * (a + b);
  return {
    gap,
    r,
    singular: r < tolerance,
    possible: gap < tolerance,
    double: r > Math.abs(a - b) + tolerance && r < a + b - tolerance,
  };
}
export function compileChain(raw, unit) {
  const lengths = pair(raw.lengths, "杆长"),
    [a, b] = lengths;
  if (Math.min(a, b) < 1e-4) fail("chain", "两段长度必须为正且使用统一尺度。");
  const origin = pair(raw.origin ?? [0, 0], "基点"),
    [x, y] = origin;
  if (!Array.isArray(raw.targets) || raw.targets.length < 1 || raw.targets.length > 5)
    fail("chain", "请给出一至五个目标点。");
  const targets = raw.targets.map((t) => pair(t, "目标点"));
  const chain = { lengths, origin, targets, unit };
  const [u, v] = targets[0];
  const extent = Math.max(a + b, ...targets.flatMap(([tx, ty]) => [Math.abs(tx - x), Math.abs(ty - y)]));
  const controls = [
    { key: "gx", label: "目标横坐标", min: x - extent, max: x + extent, value: u, unit },
    { key: "gy", label: "目标纵坐标", min: y - extent, max: y + extent, value: v, unit },
    {
      key: "branch",
      label: "装配方向",
      min: 0,
      max: 1,
      step: 1,
      discrete: true,
      value: raw.branch === 0 ? 0 : 1,
    },
  ];
  const values = [
    { key: "lenA", expr: a },
    { key: "lenB", expr: b },
    { key: "dx", expr: "gx-(" + x + ")" },
    { key: "dy", expr: "gy-(" + y + ")" },
    { key: "radial", expr: "hypot(dx,dy)" },
    { key: "reach", expr: "clamp(radial,abs(lenA-lenB),lenA+lenB)" },
    { key: "phi", expr: "atan2(dy,dx)" },
    { key: "cosine", expr: "clamp((reach^2-lenA^2-lenB^2)/(2*lenA*lenB),-1,1)" },
    { key: "bend", expr: "(2*branch-1)*acos(cosine)" },
    { key: "aim", expr: "phi-atan2(lenB*sin(bend),lenA+lenB*cos(bend))" },
    { key: "miss", expr: "abs(radial-reach)" },
  ];
  const points = [
    { id: "O", x, y },
    { id: "T", x: "gx", y: "gy", drag: "gx", dragY: "gy" },
    { id: "J", center: "O", radius: "lenA", angle: "aim" },
    { id: "P", center: "J", radius: "lenB", angle: "aim+bend" },
    { id: "K", center: "O", radius: "lenA", angle: "2*phi-aim" },
  ];
  const objects = [
    { type: "guide", from: "O", to: "T", tone: "mist" },
    { type: "guide", from: "O", to: "K", tone: "blue" },
    { type: "guide", from: "K", to: "P", tone: "blue" },
    { type: "rod", from: "O", to: "J", label: fmt(a) + unit, tone: "blue" },
    { type: "rod", from: "J", to: "P", label: fmt(b) + unit, tone: "jade" },
    { type: "pin", at: "O", label: "基点", tone: "ink" },
    { type: "point", at: "J", label: "转轴", tone: "blue" },
    { type: "point", at: "P", label: "末端", tone: "jade", show: "miss-0.00000001" },
    { type: "arrow", from: "P", to: "T", tone: "rose", show: "miss-0.00000001" },
    { type: "point", at: "T", label: "目标", tone: "rose" },
  ];
  const readings = [
    { key: "span", label: "目标距离", unit, expr: "radial" },
    { key: "baseAngle", label: "首段方位角", unit: "°", expr: "atan2(sin(aim),cos(aim))*180/pi" },
    { key: "jointAngle", label: "相对转角", unit: "°", expr: "bend*180/pi" },
    { key: "residual", label: "末端偏差", unit, expr: "miss" },
  ];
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

export function verifyChainFrame(protocol, shot) {
  if (!protocol) return;
  const {
    origin: [x, y],
    lengths: [a, b],
  } = protocol;
  const { O, J, P, T } = shot.points;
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
  if (cross * (2 * shot.vars.branch - 1) < -1e-8 * a * b) fail("chain", "实际转轴位于错误的装配分支。");
  same("转角余弦", Math.cos((shot.measurements.jointAngle * Math.PI) / 180), dot / (a * b), 1);
  same("转角正弦", Math.sin((shot.measurements.jointAngle * Math.PI) / 180), cross / (a * b), 1);
}
