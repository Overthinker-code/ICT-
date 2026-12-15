// Reference checks for the hosted agent. No browser or drawing solver imports.
import { absent, fail, finite, result, same } from "./experiment-rules.mjs";

export const extraKinds = [
  "rainbow",
  "lunar",
  "referenceFrames",
  "leaf",
  "dissection",
  "eclipses",
  "freeSurface",
];
const radians = Math.PI / 180;
function within(value, low, high, name) {
  if (!finite(value) || value < low || value > high) fail(name, "请核对" + name + "的范围。");
}
function binary(v, name) {
  if (v !== 0 && v !== 1) fail(name, "请核对" + name + "的选择。");
}
function rounded(name, actual, expected, places, tolerance = 0) {
  // Some labels round an already rounded model value. Respect both
  // resolutions at a half-unit boundary, but never accept extra precision.
  const scale = 10 ** places;
  if (
    !finite(actual) ||
    Math.abs(actual - expected) > 0.5 / scale + tolerance + 1e-9 ||
    Math.abs(Math.round(actual * scale) - actual * scale) > 1e-7
  )
    fail(name, "请核对" + name + "的显示值与精度。");
}

function eclipse(p, m) {
  within(p.elongation, 0, 360, "月球黄经差");
  within(p.inclination, 0, 15, "轨道倾角");
  within(p.node, 0, 360, "交点方向");
  // Intersect the orbital plane with the longitude plane, then normalise
  // the direction vector. The shadow miss is twice the area of the
  // Sun-Earth-Moon triangle divided by the source-to-occluder distance.
  const d = 384400,
    D = 149597870.7;
  const theta = p.elongation * radians,
    inc = p.inclination * radians;
  const horizontal = Math.cos(inc);
  const vertical = Math.sin(inc) * Math.sin(theta - p.node * radians);
  const norm = Math.hypot(horizontal, vertical);
  const x = (d * horizontal * Math.cos(theta)) / norm;
  const cross = (d * Math.hypot(horizontal * Math.sin(theta), vertical)) / norm;
  const solar = x >= 0,
    length = solar ? Math.hypot(D - x, cross) : D;
  const offset = (D * cross) / length;
  rounded("月球黄纬", m.latitude, Math.atan2(vertical, horizontal) / radians, 3, 5e-7);
  rounded("偏离影轴", m.separation, offset, 0);
  rounded("几何亮面占比", m.illuminated, 50 * (1 - x / d), 1, 5e-4);
  // Signed distances to tangent lines, tested at the receiver centre.
  const source = solar ? 1737.4 : 6371,
    target = solar ? 6371 : 1737.4;
  const along = solar ? (x * (D - x) - cross * cross) / length : -x;
  const outer = Math.asin((695700 + source) / length),
    inner = Math.asin((695700 - source) / length);
  const outside = offset * Math.cos(outer) - along * Math.sin(outer) - source;
  const shadow = offset * Math.cos(inner) + along * Math.sin(inner) - source;
  const expected =
    along <= 0 || outside >= target
      ? null
      : solar
        ? "日食"
        : shadow <= -target
          ? "月全食"
          : shadow < target
            ? "月偏食"
            : "半影月食";
  if (m.event !== expected) fail("食相", "影锥与接收天体的交叠状态不符。");
  return result(
    "日月食 · 固定平均距离的圆轨道示意，不作实况预报",
    "轨道倾角与月球黄纬",
    "影轴距离与食相",
    "未扣除遮挡的几何亮面",
  );
}

function frames(p, m, { mode }) {
  within(p.progress, 0, 100, "运动进度");
  if (mode === "lift") {
    const { personMass: mass, liftAccel: accel, upward, gravity = 9.8 } = p;
    within(mass, 25, 120, "质量");
    within(gravity, 9, 10, "重力加速度");
    within(accel, 0.5, 5, "加速度大小");
    binary(upward, "电梯方向");
    const sign = upward ? 1 : -1,
      duration = p.progress * 0.06;
    const phase = p.progress < 25 ? 1 : p.progress < 75 ? 0 : p.progress < 100 ? -1 : 0;
    same("向上加速度", m.acceleration, sign * phase * accel);
    same("支持力", m.support, mass * (gravity + sign * phase * accel));
    // Integrate the two constant-acceleration pulses instead of using
    // the renderer's piecewise position polynomial.
    const first = Math.min(1.5, duration),
      last = Math.max(0, duration - 4.5);
    same("竖直速度", m.speedY, sign * accel * (first - last), 1);
    same("电梯位移", m.travel, sign * accel * (first * (duration - first / 2) - (last * last) / 2), 1);
    return result("电梯 · 向上为正，六秒示意行程", "支持力与加速度", "分段速度与位移");
  }
  if (mode === "wheel") {
    const { wheelRadius: R, markRadius: r } = p;
    within(R, 0.2, 3, "轮半径");
    within(r, 0, 1, "标记半径比");
    const theta = (p.progress * Math.PI) / 50;
    const height = 1 - r + 2 * r * Math.sin(theta / 2) ** 2;
    same("车轮转角", m.angleTurn, p.progress * 3.6);
    same("标记横坐标", m.pointX, R * theta - r * R * Math.sin(theta), 1);
    same("标记离地高度", m.pointY, R * height, 1);
    // Instantaneous centre is the contact point. Speed ratio equals the
    // distance to it divided by the radius.
    same("标记速率比", m.speedRatio, Math.sqrt((1 - r) ** 2 + 4 * r * Math.sin(theta / 2) ** 2), 1);
    return result("摆线 · 水平面纯滚动", "轮心平移与标记轨迹", "瞬时转动中心与速率比");
  }
  if (mode !== "disk") fail("参考系", "未知的参考系模型。");
  within(p.angularRate, -2, 2, "盘面角速度");
  const seconds = p.progress * 0.03,
    phi = p.angularRate * seconds;
  same("经过时间", m.seconds, seconds);
  same("圆盘转角", m.rotation, phi / radians);
  same("盘面系纵坐标", m.rotatingY, seconds * Math.cos(phi + Math.PI / 2), 1);
  return result("转盘 · 地面系匀速直线运动", "时间与角位移", "旋转坐标轴投影");
}

function oddLayers({ n, placed }, m) {
  if (!Number.isInteger(n) || n < 1 || n > 24 || !Number.isInteger(placed) || placed < 0 || placed > n)
    fail("拼图进度", "请核对目标边长和已拼层数。");
  if (!Array.isArray(m.layers) || m.layers.length !== placed) fail("图层", "层数与拼图进度不一致。");
  const occupied = new Set();
  for (const [k, layer] of m.layers.entries()) {
    if (!Array.isArray(layer) || layer.length !== (k + 1) ** 2 - k * k)
      fail("图层", "新增方格数量与面积差不符。");
    for (const tile of layer) {
      if (
        !Array.isArray(tile) ||
        tile.length !== 2 ||
        !tile.every(Number.isInteger) ||
        Math.min(...tile) < 0 ||
        Math.max(...tile) !== k ||
        occupied.has(tile.join(","))
      )
        fail("方格", "有重复、错层或越界的方格。");
      occupied.add(tile.join(","));
    }
  }
  same("已拼边长", m.side, placed);
  same("累计格数", m.tiles, occupied.size);
  same("最近一层格数", m.layer, m.layers.at(-1)?.length ?? 0);
  return result("连续奇数拼方阵", "各层新增面积", "方格唯一性与覆盖范围");
}

// Strict interior overlap of convex triangles. Common edges are allowed.
function intersects(a, b) {
  for (const polygon of [a, b]) {
    for (const [i, [x, y]] of polygon.entries()) {
      const [u, v] = polygon[(i + 1) % 3];
      const project = ([r, s]) => (v - y) * r - (u - x) * s;
      const A = a.map(project),
        B = b.map(project);
      if (Math.max(...A) <= Math.min(...B) + 1e-9 || Math.max(...B) <= Math.min(...A) + 1e-9) return false;
    }
  }
  return true;
}
function dissection(p, m, { mode }) {
  if (mode === "odd") return oddLayers(p, m);
  if (mode !== "pythagoras") fail("拼图", "未知的拼图模式。");
  const { a, b, p0, p2, p3 } = p,
    side = a + b;
  within(a, 0.1, 50, "直角边 a");
  within(b, 0.1, 50, "直角边 b");
  const moves = [p0, 0, p2, p3];
  for (const move of moves) within(move, 0, 1, "拼图平移进度");
  if (!Array.isArray(m.polygons) || m.polygons.length !== 4) fail("三角形", "需要四块三角形。");
  const starts = [
    [0, a * p0],
    [side, 0],
    [side - b * p2, side],
    [a * p3, side - b * p3],
  ];
  let area = 0;
  for (const [i, points] of m.polygons.entries()) {
    if (
      !Array.isArray(points) ||
      points.length !== 3 ||
      points.some(
        (point) =>
          !Array.isArray(point) ||
          point.length !== 2 ||
          point.some((x) => !finite(x) || x < -1e-9 || x > side + 1e-9),
      )
    )
      fail("边界", "拼图片越出正方形。");
    const [[x, y], [u, v], [r, s]] = points;
    same("拼块横坐标", x, starts[i][0], 1);
    same("拼块纵坐标", y, starts[i][1], 1);
    same("拼块第一条直角边", Math.hypot(u - x, v - y), a);
    same("拼块第二条直角边", Math.hypot(r - x, s - y), b);
    same("斜边长度", Math.hypot(r - u, s - v), Math.hypot(a, b));
    area += ((u - x) * (s - y) - (v - y) * (r - x)) / 2;
  }
  same("四块有向面积", area, 2 * a * b);
  same("外框面积", m.frameArea, a * a + b * b + area);
  same("三角形总面积", m.triangleArea, area);
  const complete = p0 === p2 && p2 === p3 && (p0 === 0 || p0 === 1);
  if (complete) {
    if (m.polygons.some((poly, i) => m.polygons.slice(i + 1).some((other) => intersects(poly, other))))
      fail("重叠", "完整拼法中的三角形不应互相覆盖。");
    same("完整留白", m.remaining, side * side - area);
  } else absent("平移中的留白", m.remaining);
  return result(
    "勾股拼图 · 平移中允许暂时重叠",
    "四块全等与外框边界",
    complete ? "拼合后无重叠与剩余面积" : "移动进度与留白显示条件",
  );
}

// Integrate the clipped linear surface from the high wall. The two
// unknowns (spill threshold, equilibrium high end) are determined by
// area conservation rather than the renderer’s analytic case split.
function tank(p, m) {
  const { tankWidth: L, tankHeight: H, gravity: g, tankAccel: a, liquidFill: fill, slosh, progress } = p;
  within(L, 6, 300, "槽长");
  within(H, 6, 240, "槽高");
  within(g, 9, 10, "重力加速度");
  within(a, -30, 30, "水平加速度");
  within(fill, 10, 90, "初始水量");
  within(progress, 0, 100, "晃动进度");
  binary(slosh, "晃动模式");
  const h = (H * fill) / 100,
    area = L * h,
    slope = Math.abs(a) / g;
  const crossSection = (high, gradient) => {
    const wet = gradient === 0 ? L : Math.min(L, high / gradient);
    return wet * (high - (gradient * wet) / 2);
  };
  const boundary = (max, below) => {
    let low = 0,
      high = max;
    for (let i = 0; i < 60; i++) {
      const mid = (low + high) / 2;
      if (below(mid)) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  };
  const threshold = boundary((10 * H) / L, (s) => crossSection(H, s) > area);
  same("满沿临界加速度", m.spillAt, g * threshold);
  const remaining = Math.min(area, crossSection(H, slope));
  same("稳态溢出比例", m.overflow, 100 * (1 - remaining / area), 1);
  const period = Math.sqrt((4 * Math.PI * L * 0.01) / (g * Math.tanh((Math.PI * h) / L)));
  same("小幅晃动周期", m.period, period);
  const dynamic = slosh === 1 && (Math.abs(a) * L) / g <= 0.8 * Math.min(h, H - h) && slope <= 0.22;
  if (dynamic) {
    const time = (period * progress) / 25;
    same("晃动时间", m.elapsed, time);
    // Independent cosine-with-phase representation of the damped step.
    let shift = 0;
    const damping = 0.09,
      phase = Math.asin(damping),
      beta = Math.cos(phase);
    for (let n = 1; n <= 15; n += 2) {
      const wave = (n * Math.PI * 100) / L;
      const angle = time * Math.sqrt(g * wave * Math.tanh((wave * h) / 100));
      const response = 1 - (Math.exp(-angle * damping) * Math.cos(angle * beta - phase)) / beta;
      shift += ((4 * a * L) / g / (n * Math.PI) ** 2) * response;
    }
    same("晃动左壁深度", m.leftDepth, h + shift, 1);
    same("晃动右壁深度", m.rightDepth, h - shift, 1);
    same("晃动液面高度差", m.depthGap, 2 * Math.abs(shift), 1);
  } else {
    absent("非线性范围外的晃动时间", m.elapsed);
    const high = boundary(H, (z) => crossSection(z, slope) < remaining),
      low = Math.max(0, high - slope * L);
    same("左壁深度", m.leftDepth, a < 0 ? low : high, 1);
    same("右壁深度", m.rightDepth, a < 0 ? high : low, 1);
    same("两壁水深差", m.depthGap, high - low, 1);
  }
  return result(
    "开口矩形槽 · 各次稳态试验从原水量开始",
    "湿底面积与溢出临界",
    "两壁水深及高度差",
    dynamic ? "八个奇数模态与时间" : "小幅晃动周期",
  );
}

export function extraCheck(kind, p, m, input = {}) {
  if (kind === "freeSurface") return tank(p, m);
  switch (kind) {
    case "referenceFrames":
      return frames(p, m, input);
    case "dissection":
      return dissection(p, m, input);
    case "eclipses":
      return eclipse(p, m);
    case "lunar": {
      within(p.elongation, 0, 360, "月相进度");
      same("月球受光比例", m.lit, 50);
      rounded("可见亮面比例", m.visibleLight, 100 * Math.sin((p.elongation * radians) / 2) ** 2, 2);
      return result("月相 · 忽略食现象与日地距离变化", "受光半球", "月面可见投影");
    }
    case "rainbow": {
      within(p.altitude, 0, 90, "太阳高度");
      binary(p.droplets, "水滴状态");
      same("反太阳点高度", m.anti, -p.altitude);
      if (p.droplets) {
        if (![m.red, m.violet].every(finite)) fail("虹顶", "有水滴时应显示两道色缘的几何高度。");
        same("外缘角半径", m.red - m.anti, 42);
        same("红紫色缘间距", m.red - m.violet, 2);
      } else {
        absent("无水滴时的红色边缘", m.red);
        absent("无水滴时的紫色边缘", m.violet);
      }
      return result("主虹 · 平地观测，采用近似角半径", "反太阳点", "水滴条件与色缘几何高度");
    }
    case "leaf": {
      within(p.light, 0, 100, "相对光照");
      binary(p.graph, "显示模式");
      within(m.gross, 0, 30 / 7, "总光合速率");
      same("饱和响应", m.gross * 40, (6 - m.gross) * p.light);
      same("恒定呼吸速率", m.respiration, 2);
      same("净交换速率", m.net, m.gross - m.respiration, 1);
      if (Math.sign(m.net) !== Math.sign(p.light - 20)) fail("补偿点", "请检查补偿点两侧净交换方向。");
      return result("绿叶 · 相对值示意，呼吸速率恒定", "光合饱和响应", "净交换与光补偿点");
    }
    default:
      return null;
  }
}
