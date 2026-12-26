import { checkHeap } from "./heap-audit.mjs";
import { checkMerge } from "./merge-audit.mjs";
// Keep independent reference checks separate from the rendering solvers.
// Rules identify what was checked; a skipped model is never a verified result.
import { binaryCheck, telescopeCheck, roofCheck } from "./observatory-checks.mjs";
import { sectionProof } from "./section-proof.mjs";
import { checkStatisticsFrame } from "./statistics-audit.mjs";
import { checkDiscreteFrame } from "./discrete-audit.mjs";
import { checkAffineFrame } from "./affine-audit.mjs";
import { checkTraceFrame } from "./trace-audit.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { auditPlot } from "./constructed-audit.mjs";
import { extraKinds, extraCheck } from "./extra-verification.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { auditWorkshop } from "./scene-audit.mjs";

import { result, finite, same, fail, positive, absent } from "./experiment-rules.mjs";
import { opticalBench, division, transformer } from "./experiment-subjects.mjs";

const VERSION = "reference-1";
function light(p, m, kind) {
  if (p.panel === 2 || (kind === "photoelectric" && p.panel == null)) {
    const { work, frequency, reverse = 0, brightness = 100 } = p;
    if (!positive(work) || ![frequency, reverse, brightness].every((v) => finite(v) && v >= 0))
      fail("photoelectric", "请核对频率、逸出功及电压。");
    // Back-substitute the reported energy in joules and check the intercept.
    const h = 6.62607015e-34,
      e = 1.602176634e-19;
    same("光子能量", m.photon, (frequency * 1e14 * h) / e);
    same("截止频率", m.threshold, (work * e) / h);
    const budget = (h * frequency * 1e14) / e - work;
    if (budget < -1e-12) {
      absent("最大初动能", m.energy);
      absent("遏止电压", m.stopping);
    } else {
      same("最大初动能", m.energy, Math.max(0, budget));
      same("遏止电压", m.stopping, Math.max(0, budget));
    }
    same("电子收集状态", m.collected, Number(budget - reverse > 1e-12 && brightness > 0));
    return result("光电管 · 忽略接触电势", "光子能量与逸出功", "反向电压与收集条件");
  }
  const { wavelength, separation, distance, probe = 0, marked = 0, blocked = 0 } = p;
  const width = p.slitWidth ?? 0;
  if (
    ![wavelength, separation, distance].every(positive) ||
    !finite(probe) ||
    ![0, 1].includes(marked) ||
    ![0, 1, 2].includes(blocked) ||
    (marked && blocked) ||
    !finite(width) ||
    width < 0 ||
    width >= separation
  )
    fail("slits", "检查波长、缝宽和开缝状态，不能同时遮缝和标记路径。");
  const scale = (wavelength * distance) / 1000; // mm²
  const effective = width || (blocked ? separation / 4 : 0);
  const beta = (Math.PI * effective * probe) / scale;
  const attenuation = beta ? (Math.sin(beta) / beta) ** 2 : 1;
  // Sum intensities and the mutual coherence term, not the renderer’s cos² law.
  const phase = (2 * Math.PI * separation * probe) / scale;
  const level = blocked ? 0.25 : marked ? 0.5 : (1 + Math.cos(phase)) / 2;
  same("探针相对光强", m.intensity, attenuation * level, 1e-3);
  if (marked || blocked) absent("干涉条纹间距", m.spacing);
  else same("条纹间距", m.spacing, scale / separation);
  if (effective) same("第一暗纹位置", m.firstZero, scale / effective);
  else absent("单缝衍射第一暗纹", m.firstZero);
  if (m.peak != null) same("中央光强", m.peak, blocked ? 0.25 : marked ? 0.5 : 1);
  return result(
    "双缝 · 远场近轴模型，未标记双缝的中央光强为 1",
    "路径状态与干涉项",
    "探针相对光强",
    ...(effective ? ["衍射包络"] : []),
  );
}

const inertia = { ring: 1, disk: 0.5, sphere: 0.4 };
function rolling(p, m, input) {
  const { slopeAngle, slopeLength: L, accelG: g, raceProgress, wheelRadius: R } = p;
  const { bodies, staticFriction } = input;
  if (
    ![L, g, R].every(positive) ||
    !positive(slopeAngle) ||
    slopeAngle >= 90 ||
    !finite(raceProgress) ||
    raceProgress < 0 ||
    raceProgress > 100 ||
    !Array.isArray(bodies) ||
    bodies.length < 2 ||
    bodies.length > 3 ||
    bodies.some((id) => !Object.hasOwn(inertia, id)) ||
    new Set(bodies).size !== bodies.length ||
    (staticFriction != null && (!finite(staticFriction) || staticFriction < 0))
  )
    fail("rolling", "请核对坡角、初态与参与比较的物体。");
  const angle = (slopeAngle * Math.PI) / 180;
  const ratios = bodies.map((id) => inertia[id]);
  const k = Math.max(...ratios);
  const threshold = Math.tan(angle) / (1 + 1 / k);
  same("最低静摩擦因数", m.minFriction, threshold);
  const smooth = input.smooth && p.smooth !== 0;
  if (!smooth && staticFriction != null && threshold > staticFriction + 1e-12) {
    absent("纯滚动计时", m.raceTime);
    absent("到达时差", m.arrivalGap);
    absent("沿坡位移差", m.distanceGap);
    return result("静摩擦不足，滑动规律未指定", "纯滚动适用条件");
  }
  const potential = g * L * Math.sin(angle);
  const times = ratios.map((r) => {
    // mgh → translational + rotational kinetic energy, mean speed = v_end/2.
    const speed = Math.sqrt((2 * potential) / (1 + (smooth ? 0 : r)));
    return (2 * L) / speed;
  });
  const last = Math.max(...times);
  const t = (last * raceProgress) / 100;
  same("同一时刻", m.raceTime, t);
  same("首尾用时差", m.arrivalGap, last - Math.min(...times));
  if (m.bodies || m.distanceGap != null) {
    const distances = times.map((time) => L * Math.min(1, t / time) ** 2);
    same("沿坡位移差", m.distanceGap, Math.max(...distances) - Math.min(...distances), L);
  }
  if (m.bodies) {
    if (m.bodies.length !== times.length) fail("rolling", "赛道数量不符。");
    times.forEach((time, i) => {
      const b = m.bodies[i],
        extent = Math.min(1, t / time);
      const distance = L * extent ** 2;
      if (b.id !== bodies[i]) fail("rolling", "物体与读数错位。");
      same("沿坡位移", b.distance, distance);
      same("角位移", b.rotation, smooth ? 0 : distance / R);
      same("质心速度", b.speed, ((2 * L) / time) * extent);
      same("总机械能", b.potential + b.spin + b.translation, potential);
      same("平动动能", b.translation, b.speed ** 2 / 2);
      same("转动动能", b.spin, smooth ? 0 : ratios[i] * b.translation);
      same("自转角速度", b.omega, smooth ? 0 : b.speed / R);
      same("到达时间", b.arrival, time);
      same("接触点速度", b.contactSpeed, smooth ? b.speed : 0);
    });
  }
  return result(
    smooth ? "完全光滑 · 静止释放" : "纯滚动 · 静止释放",
    "摩擦条件",
    "能量与到达时差",
    ...(m.bodies ? ["位移和角位移"] : []),
  );
}

// Orthogonally project onto the coordinate plane with largest projected area.
// Intersect the projected rectangle with the two half-planes of the dropped axis.
// Independent of the edge-intersection / 3D triangulation used by boxSection.
function sectionCheck(p, m, kind, section) {
  const slice = kind === "slice";
  let dims = [p.width, p.depth, p.height],
    normal = [p.nx, p.ny, p.nz],
    offset = p.offset;
  if (slice) {
    if (![p.azimuth, p.tilt, p.position].every(finite) || p.tilt < 0 || p.tilt > 90)
      fail("plane", "核对截平面的倾角、方位和位置。");
    dims = p.side === undefined ? [p.length, p.width, p.height] : [p.side, p.side, p.side];
    const a = (p.azimuth * Math.PI) / 180,
      b = (p.tilt * Math.PI) / 180;
    normal = [Math.cos(a) * Math.sin(b), Math.sin(a) * Math.sin(b), Math.cos(b)].map((v) =>
      Math.abs(v) < 1e-14 ? 0 : v,
    );
    const spans = normal.map((c, i) => c * dims[i]);
    const start = spans.reduce((s, v) => s + Math.min(0, v), 0);
    const range = spans.reduce((s, v) => s + Math.max(0, v), 0) - start;
    offset = start + range * (p.position / 100);
    // A position obtained by clicking a corner's tick may lose a few bits
    // in the round trip through percent. Recover just that support value.
    for (let mask = 0; mask < 8; mask++) {
      const d = spans.reduce((s, v, i) => s + ((mask & (1 << i)) ? v : 0), 0);
      if (Math.abs(100 * (d - start) / range - p.position) <= 16 * Number.EPSILON * Math.abs(p.position)) {
        offset = d;
        break;
      }
    }
  }
  if (!dims.every(positive) || !normal.every(finite) || !finite(offset) || !normal.some(v => v !== 0))
    fail("plane", "核对箱体尺寸与截平面系数。");
  const z = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  const x = (z + 1) % 3,
    y = (z + 2) % 3;
  // Use signed plane residuals in the equation's own units. Form them
  // before dividing by the dominant component so near-corner distances
  // survive subtraction even for a tiny or non-unit normal.
  const residual = ([u, v], w) => {
    const point = [];
    point[x] = u; point[y] = v; point[z] = w;
    const terms = point.map((q, i) => q * normal[i]);
    const value = offset - (terms[0] + terms[1] + terms[2]);
    const budget = Math.abs(offset) + terms.reduce((s, n) => s + Math.abs(n), 0);
    return Math.abs(value) <= 8 * Number.EPSILON * budget ? 0 : value;
  };
  let poly = [
    [0, 0],
    [dims[x], 0],
    [dims[x], dims[y]],
    [0, dims[y]],
  ];
  for (const boundary of [0, dims[z]]) {
    const signed = point => {
      // A point produced by the first clip already has exact dropped
      // coordinate zero, even if its projected coordinates were rounded.
      if (point.length === 3) return Math.abs(normal[z]) * dims[z];
      return (boundary ? -1 : 1) * Math.sign(normal[z]) * residual(point, boundary);
    };
    const next = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length],
        da = signed(a),
        db = signed(b);
      if (da >= 0) next.push(da === 0 ? [a[0], a[1], boundary] : a);
      if ((da > 0 && db < 0) || (db > 0 && da < 0)) {
        const nearer = Math.abs(da) < Math.abs(db);
        const t = nearer ? da / (da - db) : db / (db - da);
        const from = nearer ? a : b, to = nearer ? b : a;
        next.push([from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1]), boundary]);
      }
    });
    poly = next;
  }
  const vertices = poly.map((uv) => {
    const pt = [];
    pt[x] = uv[0];
    pt[y] = uv[1];
    pt[z] = uv[2] ?? residual(uv, 0) / normal[z];
    return pt;
  });
  if (m.vertices !== poly.length) fail("vertices", "截面顶点数与投影边界不符。");
  if (section !== undefined) {
    const uncertainty = (point, i) => {
      const budget = point.reduce((s, q, j) => s + Math.abs(q * normal[j]), Math.abs(offset));
      const interior = normal[i] && point[i] !== 0 && point[i] !== dims[i];
      const propagated = interior ? 4 * Number.EPSILON * budget / Math.abs(normal[i]) : 0;
      return 64 * Number.EPSILON * dims[i] + Math.min(1e-4 * dims[i], propagated);
    };
    const match = (a, b) =>
      Array.isArray(a) && a.length === 3 && [0,1,2].every(i => finite(a[i]) &&
        Math.abs(a[i] - b[i]) <= 2e-8 * Math.abs(b[i]) + uncertainty(b, i));
    if (
      !Array.isArray(section) ||
      section.length !== poly.length ||
      (poly.length &&
        !vertices.some((_, start) =>
          [1, -1].some((delta) =>
            Array.from(section).every((pt, i) =>
              match(pt, vertices[(start + vertices.length + i * delta) % vertices.length]),
            ),
          ),
        ))
    )
      fail("section-order", "顶点未沿截面边界顺序排列，或坐标不在平面与箱体棱的交点上。");
  }
  let twiceArea = 0,
    perimeter = 0;
  poly.forEach(([u, v], i) => {
    const j = (i + 1) % poly.length,
      [s, t] = poly[j];
    twiceArea += (u - poly[0][0]) * (t - poly[0][1]) - (v - poly[0][1]) * (s - poly[0][0]);
    perimeter += Math.hypot(...vertices[i].map((q, k) => q - vertices[j][k]));
  });
  const area = Math.abs(twiceArea) * Math.hypot(normal[x] / normal[z], normal[y] / normal[z], 1) / 2;
  // A fixed absolute tolerance would accept zero for tiny nonzero areas.
  // Subtracting nearly equal world coordinates costs up to their ulp.
  const error = 64 * Number.EPSILON * Math.max(0, ...vertices.flat().map(Math.abs));
  function metric(name, value, expected, uncertainty) {
    const tolerance = 2e-8 * expected + Math.min(uncertainty, .001 * expected);
    if (!finite(value) || !finite(expected) || value < 0 || Math.abs(value - expected) > tolerance)
      fail(name, "请核对" + name + "对应的题设、单位和读数。");
  }
  metric("截面积", slice ? m.area : m.sectionArea, area, error * perimeter);
  if (slice && poly.length > 2) metric("周长", m.perimeter, perimeter, error);
  if (slice && poly.length < 3) absent("退化截面周长", m.perimeter);
  const report = result(
    "长方体与平面相交",
    "投影裁剪与顶点数",
    "投影面积换算",
    ...(section ? ["顶点坐标与顺序"] : []),
  );
  if (kind === "solid_section") report.polygon = sectionProof(dims, normal, section ?? vertices);
  return report;
}

// Independent quadrature: compare fourth- and fifth-order Gauss rules on
// both signs separately. No Simpson panels or zero-crossing list are reused.
function lobes(f, start, end) {
  let budget = 12000;
  function integrate(a, b, depth) {
    if ((budget -= 13) < 0) return null;
    const mid = (a + b) / 2,
      radius = (b - a) / 2;
    const at = (t) => {
      const value = f(mid + t * radius);
      if (!finite(value)) fail("domain", "积分区间内存在无法取值的位置。");
      return value;
    };
    const center = at(0);
    // Interior rules alone can agree while missing a short opposite-sign
    // sliver at a panel edge. Include a Gauss-Lobatto estimate as well.
    const pair = (x) => [at(-x), at(x)];
    const low = [...pair(0.3399810435848563), ...pair(0.8611363115940526)];
    const high = [...pair(0.5384693101056831), ...pair(0.906179845938664)];
    const edge = [f(a), f(b), ...pair(Math.sqrt(3 / 7))];
    const sum = (values, w1, w2, sign) =>
      values.reduce((s, x, i) => s + Math.max(0, sign * x) * (i < 2 ? w1 : w2), 0);
    const q4 = (sign) => sum(low, 0.6521451548625461, 0.3478548451374538, sign) * radius;
    const q5 = (sign) =>
      (sum(high, 0.4786286704993665, 0.2369268850561891, sign) + (Math.max(0, sign * center) * 128) / 225) *
      radius;
    const lobatto = (sign) =>
      (sum(edge, 0.1, 49 / 90, sign) + (Math.max(0, sign * center) * 32) / 45) * radius;
    const est = [q5(1), q5(-1)];
    if (
      depth >= 2 &&
      est.every((value, i) => {
        const sign = i ? -1 : 1;
        return Math.max(Math.abs(value - q4(sign)), Math.abs(value - lobatto(sign))) <= 1e-10 * (0.1 + value);
      })
    )
      return est;
    if (depth > 28) return null;
    const left = integrate(a, mid, depth + 1),
      right = left && integrate(mid, b, depth + 1);
    return right && [left[0] + right[0], left[1] + right[1]];
  }
  return start === end ? [0, 0] : integrate(start, end, 0);
}

function calculus(p, m, input, regions) {
  const { mode = "relationship", expression } = input;
  if (!["integral", "relationship"].includes(mode)) return result("仅支持定积分与黎曼和的复核");
  const { a, b, n = 8, sample = 1 } = p;
  if (![a, b].every(finite) || !Number.isInteger(n) || n < 1 || n > 200 || ![0, 1, 2].includes(sample))
    fail("interval", "请核对区间、矩形数量和取样位置。");
  const fn = scalarCompiler({})(expression, true),
    f = (x) => fn({}, x);
  const start = Math.min(a, b),
    end = Math.max(a, b);
  const width = (end - start) / n;
  let estimate = 0,
    size = 0;
  for (let i = 0; i < n && width; i++) {
    const raw = f(start + i * width + (sample * width) / 2);
    const y = Math.abs(raw) <= 1e9 ? raw : NaN;
    estimate += (y * (b - a)) / n;
    size += Math.abs(y * width);
  }
  if (finite(estimate)) same("黎曼和", m.riemann, estimate, size);
  else absent("黎曼和", m.riemann);
  if (m.integral == null) return result("该区间积分未确认，矩形和不能当作积分");
  if (!finite(m.integral) || ![f(start), f(end)].every(finite)) fail("domain", "请核对积分端点和定义域。");
  const parts = lobes(f, start, end);
  if (!parts) return result("数值复核未收敛，请检查间断点与振荡频率");
  const [pos, neg] = parts;
  const area = pos + neg,
    net = Math.sign(b - a) * (pos - neg);
  same("有向积分", m.integral, net, area + 0.01);
  if (finite(estimate)) same("绝对误差", m.error, Math.abs(estimate - net), area + size + 0.01);
  if (m.positive == null && m.negative == null && m.geometricArea == null)
    return result("该区间正负面积未确认，请检查是否存在间断点");
  same("轴上面积", m.positive, pos, area + 0.01);
  same("轴下面积", m.negative, neg, area + 0.01);
  if (mode === "integral") {
    same("几何总面积", m.geometricArea, area, area + 0.01);
    same("总面积与净面积之差", m.areaGap, area - net, area + 0.01);
  }
  if (regions?.length) {
    if (!Array.isArray(regions) || regions.length > 8) fail("regions", "积分分区格式错误。");
    let left = start;
    for (const { from, to, area: signed } of regions) {
      same("分区左端点", from, left);
      if (!finite(to) || to <= from || to > end) fail("region-boundary", "面积分区不能重叠或越出积分区间。");
      const sub = regions.length === 1 ? parts : lobes(f, from, to);
      if (!sub) return result("分区面积复核未收敛");
      same("分区有向面积", signed, sub[0] - sub[1], area + 0.01);
      same("分区符号", Math.abs(signed), sub[0] + sub[1], area + 0.01);
      left = to;
    }
    same("分区终点", left, end);
  }
  return result(
    "定积分 · 有限区间数值复核",
    "矩形取样与方向",
    "独立高斯求积",
    "正负面积分解",
    ...(regions?.length ? ["分区边界与符号"] : []),
  );
}

// Reconstruct output B and its velocity from the displayed readings.
// A rigid coupler AB has (B-A)·(vB-vA)=0, including at a reversal.
function linkage({ radius: r, rod: L, rpm, angle }, m, { mechanism, ground: d, arm: b }) {
  const slider = mechanism === "slider",
    rad = Math.PI / 180;
  if (
    ![r, L, rpm].every(positive) ||
    L <= r ||
    !finite(angle) ||
    (!slider &&
      (mechanism !== "rocker" || !positive(d) || !positive(b) || d - r <= Math.abs(L - b) || d + r >= L + b))
  )
    fail("assembly", "杆长无法保证整周转动。");
  const x = r * Math.cos(angle * rad),
    y = r * Math.sin(angle * rad),
    w = (rpm * Math.PI) / 30;
  const u = slider ? m.position : d + b * Math.cos(m.rockAngle * rad);
  const v = slider ? 0 : b * Math.sin(m.rockAngle * rad);
  const vx = slider ? m.speed : -v * m.swingSpeed * rad;
  const vy = slider ? 0 : (u - d) * m.swingSpeed * rad;
  same("杆长", Math.hypot(u - x, v - y), L);
  same("连杆水平投影", L * Math.cos(m.rodAngle * rad), u - x, L);
  same("连杆竖直投影", L * Math.sin(m.rodAngle * rad), v - y, L);
  same("连杆长度变化率", (u - x) * (vx + y * w) + (v - y) * (vy - x * w), 0, L * w * r);
  same("周期", m.period * rpm, 60);
  if (slider) {
    if (u <= x) fail("assembly", "滑块应在曲柄销右侧。");
    same("行程", m.stroke, 2 * r);
    same("往返路程", m.travel, 4 * r);
  } else {
    if ((d - x) * (v - y) + y * (u - x) <= 0) fail("assembly", "摇杆跳到了另一装配分支。");
    const axis = (reach) => Math.acos((reach ** 2 - b * b - d * d) / (2 * d * b));
    same("总摆角", m.span * rad, axis(L - r) - axis(L + r));
    same("往返弧长", m.travel, 2 * b * m.span * rad);
  }
  return result(
    slider ? "曲柄滑块 · 同轴导轨" : "曲柄摇杆 · 同一装配分支",
    "杆长与装配分支",
    "相对速度垂直于连杆",
    "周期与往返路程",
  );
}

function sorting({ algorithm, values, descending }, m) {
  if (
    !["bubble", "insertion", "selection"].includes(algorithm) ||
    !Array.isArray(values) ||
    values.length < 2 ||
    values.length > 10 ||
    !values.every(finite)
  )
    fail("sort", "请核对排序方法及数组。");
  const { frames } = m;
  if (!Array.isArray(frames)) return result("当前读数不含完整排序过程");
  if (frames.at(-1)?.phase !== "done" || frames.length > 256) fail("sort", "排序步骤不完整。");
  let comparisons = 0,
    shifts = 0,
    swaps = 0;
  for (const [step, frame] of frames.entries()) {
    const ids = frame.order.filter((x) => x !== null);
    if (frame.held !== null) ids.push(frame.held);
    if (
      frame.order.length !== values.length ||
      ids.length !== values.length ||
      new Set(ids).size !== values.length ||
      ids.some((x) => !Number.isInteger(x) || x < 0 || x >= values.length)
    )
      fail("permutation", "第 " + (step + 1) + " 步出现重复或丢失的元素。");
    if (frame.phase === "compare") comparisons++;
    if (frame.phase === "shift") shifts++;
    if (frame.phase === "swap") swaps++;
    if (comparisons !== frame.comparisons || shifts !== frame.shifts || swaps !== frame.swaps)
      fail("count", "操作次数与播放步骤不一致。");
  }
  const final = frames.at(-1).order;
  const target = [...values].sort((a, b) => (descending ? b - a : a - b));
  if (final.some((id, i) => id === null || values[id] !== target[i] || m.result[i] !== target[i]))
    fail("order", "最终顺序与要求不符。");
  const changed = final.some((id, i) => i > 0 && id < final[i - 1] && values[id] === values[final[i - 1]]);
  if (changed !== m.changedTies || (changed && algorithm !== "selection"))
    fail("stability", "相同数值的先后次序与稳定性说明不符。");
  return result("排序 · " + frames.length + " 步", "元素守恒", "比较与移动计数", "最终顺序与稳定性");
}

// Check conservation and constitutive equations, using the reported state
// directly. The time-dependent rules apply to every returned event as well
// as the initial frame (which can be before t=0).
const physicsChecks = {
  projectile({ height, vx, vy, g = 9.8 }, m) {
    const t = m.t;
    if (!positive(g) || height < 0 || !finite(t) || t < 0 || m.y < 0 || m.speed < 0)
      fail("flight", "请核对时间和高度。");
    same("水平位移", m.x, vx * t);
    same("竖直速度增量", m.vy - vy, -g * t, Math.abs(vy));
    same("平均速度与高度", m.y, height + ((vy + m.vy) * t) / 2, height + Math.abs(vy * t));
    same("速率", m.speed, Math.hypot(vx, m.vy));
    same("机械能", m.speed ** 2 + 2 * g * m.y, vx ** 2 + vy ** 2 + 2 * g * height);
    return result("抛体 · 匀强重力，无阻力", "速度与位移", "机械能守恒");
  },
  magnetic({ mass, charge, field, speed }, m) {
    if (!positive(mass) || speed < 0 || !finite(m.t) || m.t < 0) fail("orbit", "请核对质量、速率和时间。");
    const omega = (charge * field) / mass;
    same("磁场不做功", m.speed, speed);
    same("速度模长", Math.hypot(m.vx, m.vy), speed);
    if (omega === 0) {
      absent("圆轨道半径", m.radius);
      same("无偏转位移", m.x, speed * m.t);
      same("横向偏移", m.y, 0);
      same("前进速度", m.vx, speed);
    } else {
      same("圆轨道半径", Math.abs(omega) * m.radius, speed);
      same("速度方向", m.vx, speed * Math.cos(omega * m.t), speed);
      same("偏转方向", m.vy, -speed * Math.sin(omega * m.t), speed);
      same("切向速度与横坐标", m.vy, -omega * m.x, speed);
      same("切向速度与纵坐标", m.vx - speed, omega * m.y, speed);
    }
    return result("匀强磁场 · 非相对论模型", "速率守恒", "轨道与偏转方向");
  },
  spring_oscillator({ mass, stiffness: k, vertical = 0, displacement, velocity = 0, g = 9.8 }, m) {
    if (
      !positive(mass) ||
      !positive(k) ||
      !positive(g) ||
      ![0, 1].includes(vertical) ||
      !finite(m.t) ||
      m.t < 0 ||
      m.amplitude < 0 ||
      !positive(m.period)
    )
      fail("spring", "请核对振子参数和时刻。");
    const energy = (k * displacement ** 2 + mass * velocity ** 2) / 2;
    const weight = vertical * mass * g;
    const w = (2 * Math.PI) / m.period;
    same("周期", mass * w * w, k);
    same("平衡位置", m.equilibrium * k, weight);
    same("伸长量", m.extension, m.x + m.equilibrium, m.amplitude);
    same("弹力", m.elasticForce, -k * m.extension);
    same("回复力", m.net, weight + m.elasticForce, weight);
    same("加速度", m.a * mass, m.net);
    same("动能", m.kinetic, (mass * m.v ** 2) / 2);
    same("弹性势能", m.elastic, (k * m.extension ** 2) / 2);
    same("重力势能", m.gravitational, -weight * m.extension);
    same("有效势能", m.effective, (k * m.x ** 2) / 2);
    same("初态能量", m.energy, energy);
    same("振幅", (k * m.amplitude ** 2) / 2, energy);
    same("振动能量", m.kinetic + m.effective, energy);
    const phase = w * m.t;
    same("初位移", m.x * Math.cos(phase) - (m.v * Math.sin(phase)) / w, displacement, m.amplitude);
    same("初速度", m.v * Math.cos(phase) + w * m.x * Math.sin(phase), velocity, w * m.amplitude);
    return result("弹簧振子 · 无阻尼", "平衡与回复力", "振幅与能量", "由当前相位反推初态");
  },
  coupled_spring_collision({ massRatio: r = 1 / 11, stiffness: k = 3 }, m) {
    if (!positive(r) || !positive(k) || !finite(m.t) || m.gap < -1e-7)
      fail("collision", "请核对碰撞时刻、间距和质量比。");
    same("两物体间距", m.gap, m.a - m.b);
    same("弹簧长度", m.length, Math.hypot(1, m.a - m.side));
    same("单根弹簧势能", m.elastic, (k * (m.length - 1) ** 2) / 2);
    same("水平动量", r * (m.va + 1.2 * m.vs) + m.vb, 1);
    same("质心位移", r * (m.a + 1.2 * m.side) + m.b, m.t);
    same("碰撞前后总能量", m.energy, 0.5 / r);
    same("动能与双弹簧势能", 0.5 * (m.va ** 2 + 1.2 * m.vs ** 2 + m.vb ** 2 / r) + 2 * m.elastic, m.energy);
    return result("双弹簧耦合 · 首次弹性碰撞及再碰前", "水平动量与质心", "弹簧几何约束", "系统能量");
  },
  refraction({ angle, n1, n2 }, m) {
    const sin = (x) => Math.sin((x * Math.PI) / 180);
    const valid = (x) => finite(x) && x >= 0 && x <= 90;
    if (!positive(n1) || !positive(n2) || !valid(angle)) fail("optics", "请核对折射率和入射角。");
    same("反射角", m.reflection, angle);
    if (n1 > n2) {
      if (!valid(m.critical)) fail("critical", "缺少临界角。");
      same("临界角", n1 * sin(m.critical), n2);
    } else absent("临界角", m.critical);
    if (n1 * sin(angle) > n2 * (1 + 1e-12)) absent("折射角", m.refraction);
    else {
      if (!valid(m.refraction)) fail("refracted", "未给出有效的折射角。");
      same("折射定律", n2 * sin(m.refraction), n1 * sin(angle));
    }
    return result("折射 · 平直界面", "反射与折射定律", "临界角和全反射条件");
  },
  wave({ frequency: f, wavelength: l, amplitude: a, x }, m) {
    if (!positive(l) || !positive(f) || a < 0 || !finite(m.t) || m.t < 0)
      fail("wave", "请核对波长、频率和时刻。");
    const w = 2 * Math.PI * f;
    same("波速", m.waveSpeed, l * f);
    same("振动相轨迹", Math.hypot(m.displacement, m.particleVelocity / w), a);
    const delay = m.t - x / m.waveSpeed;
    same("位移相位", m.displacement, -a * Math.sin(w * delay), a);
    same("质点速度", m.particleVelocity, -a * w * Math.cos(w * delay), a * w);
    return result("简谐行波 · 沿正向传播", "波速与振动速度", "传播时延与相位");
  },
  gas({ pressure, volume, ratio, gamma }, m) {
    if (
      ![pressure, volume, ratio, m.volume].every(positive) ||
      !(gamma > 1) ||
      !finite(m.t) ||
      m.t < 0 ||
      m.t > 1
    )
      fail("gas", "请核对理想气体初态和过程参数。");
    same("体积进度", m.volume / volume, 1 - m.t + ratio * m.t);
    same("等温状态量", m.isothermal * m.volume, pressure * volume);
    same("绝热状态量", m.adiabatic * (m.volume / volume) ** gamma, pressure);
    return result("定量理想气体 · 准静态过程", "等温、绝热状态量", "体积变化");
  },
  circuit({ voltage, sourceResistance = 0, r1, r2, ammeter = 0, voltmeter, closed = 1 }, m) {
    if (
      !positive(r1) ||
      !positive(r2) ||
      ![0, 1].includes(closed) ||
      voltage < 0 ||
      sourceResistance < 0 ||
      ammeter < 0
    )
      fail("circuit", "请核对电阻、开关和电源参数。");
    same("第一支路电压", m.i1 * (r1 + ammeter), m.terminal);
    same("第二支路电压", m.i2 * r2, m.terminal);
    if (voltmeter !== undefined) same("电压表支路", m.meter * voltmeter, m.terminal);
    else absent("电压表支路电流", m.meter);
    same("节点电流守恒", m.i1 + m.i2 + (m.meter ?? 0), m.total);
    same("回路电压", m.terminal + m.total * sourceResistance, closed * voltage);
    return result("双支路并联 · 含内阻与仪表负载", "节点电流守恒", "支路与回路电压");
  },
};

export const hasPhysicsCheck = (kind) => Object.hasOwn(physicsChecks, kind);

function verifyModel(kind, p, m, input, section, signedRegions) {
  if (extraKinds.includes(kind)) return extraCheck(kind, p, m, input);
  if (Object.hasOwn(physicsChecks, kind)) return physicsChecks[kind](p, m);
  switch (kind) {
    case "lamps": {
      const { supply: U, ohmsA: r, ohmsB: s, removedA: x, removedB: y, parallel } = p;
      if (
        !(U >= 1 && U <= 12 && r >= 2 && r <= 100 && s >= 2 && s <= 100) ||
        ![x, y, parallel].every((v) => v === 0 || v === 1)
      )
        fail("circuit", "请核对电源、电阻和接线。");
      const I = parallel ? U * ((1 - x) / r + (1 - y) / s) : ((1 - x) * (1 - y) * U) / (r + s);
      same("回路电流", m.totalCurrent, I);
      same("电源输出功率", m.powerA + m.powerB, U * I);
      same("A 功率", m.powerA, parallel ? ((1 - x) * U * U) / r : I * I * r);
      same("B 功率", m.powerB, parallel ? ((1 - y) * U * U) / s : I * I * s);
      return result("串并联电路", "断路与接线", "欧姆定律", "功率守恒");
    }
    case "progression": {
      const n = p.periodIndex,
        { start, limit, mode, rate, delta } = input;
      if (
        !Number.isInteger(n) ||
        !Number.isInteger(limit) ||
        limit > 32 ||
        n < 1 ||
        n > limit ||
        !finite(start)
      )
        fail("sequence", "项数或起点无效。");
      if (mode === "interest") {
        if (!positive(start) || !positive(rate) || rate > 0.3) fail("rate", "请检查本金和年利率。");
        same("复利本息", m.accrued, start * (1 + rate) ** n);
        same("单利本息", m.simple, start * (1 + n * rate));
        same("利息差额", m.extra, m.accrued - m.simple, start);
        return result("固定年利率", "逐年计息", "本息差额");
      }
      if (mode !== "arithmetic" || !finite(delta)) fail("step", "请检查公差。");
      same("末项", m.term, start + delta * (n - 1));
      same("首尾配对", 2 * m.sum, n * (start + m.term), n * Math.abs(start));
      return result("等差数列", "相邻项差值", "配对求和");
    }
    case "constructed_plot":
      return auditPlot(p, m, input);
    case "ellipse_foci": {
      const { rx, ry, angle } = p;
      const a = Math.max(rx, ry),
        b = Math.min(rx, ry);
      if (
        ![rx, ry, angle].every(finite) ||
        b < 0.1 ||
        a > 100 ||
        angle < 0 ||
        angle > 360 ||
        !finite(m.c) ||
        m.c < 0
      )
        fail("ellipse", "请检查半轴、参数角和半焦距。");
      same("焦距关系", m.c ** 2, a * a - b * b, a * a);
      // Unlike the drawing solver's point-to-point lengths, use the projection identity.
      const t = (angle * Math.PI) / 180;
      const offset = Math.sqrt((a - b) * (a + b)) * (rx >= ry ? Math.cos(t) : Math.sin(t));
      same("第一条焦半径", m.r1, a + offset, a);
      same("第二条焦半径", m.r2, a - offset, a);
      same("焦半径之和", m.sum, m.r1 + m.r2);
      same("长轴长", m.twiceA, 2 * a);
      same("椭圆定义", m.sum, m.twiceA);
      return result("椭圆焦点", "半焦距", "两条焦半径的投影关系", "距离和不变量");
    }
    case "vector_complex": {
      const { ux, uy, vx, vy, angle } = p,
        { rotatedX: x, rotatedY: y } = m;
      if (
        ![ux, uy, vx, vy].every((v) => finite(v) && Math.abs(v) <= 30) ||
        !finite(angle) ||
        Math.abs(angle) > 720 ||
        ![x, y].every(finite)
      )
        fail("rotation", "请核对向量坐标和转角。");
      const t = (angle * Math.PI) / 180,
        c = Math.cos(t),
        s = Math.sin(t),
        u = Math.hypot(ux, uy),
        v = Math.hypot(vx, vy);
      same("逆旋转横坐标", x * c + y * s, ux, u);
      same("逆旋转纵坐标", y * c - x * s, uy, u);
      same("原向量模长", m.norm, u);
      same("旋转保长", Math.hypot(x, y), u);
      same("点积", m.dot, x * vx + y * vy, u * v);
      if (v) same("有向投影", m.projection, x * (vx / v) + y * (vy / v), u);
      else absent("有向投影", m.projection);
      if (u && v) {
        if (!finite(m.between) || m.between < 0 || m.between > 180)
          fail("angle", "夹角应在 0° 至 180° 之间。");
        const r = (m.between * Math.PI) / 180;
        same("夹角余弦", u * v * Math.cos(r), m.dot, u * v);
        same("夹角正弦", u * v * Math.sin(r), Math.abs(x * vy - y * vx), u * v);
      } else absent("夹角", m.between);
      if (u) {
        if (!finite(m.argument) || m.argument <= -180 || m.argument > 180)
          fail("argument", "请核对辐角主值范围。");
        const r = (m.argument * Math.PI) / 180;
        same("辐角横分量", u * Math.cos(r), x, u);
        same("辐角纵分量", u * Math.sin(r), y, u);
      } else absent("辐角", m.argument);
      return result("向量与复数旋转", "逆旋转", "长度不变量", "投影与夹角", "辐角主值");
    }
    case "routeMotion": {
      const u = p.travelPercent / 100;
      if (!(u >= 0 && u <= 1)) fail("progress", "进度超出行程。");
      let segments;
      if (input.legs) {
        if (
          !Array.isArray(input.legs) ||
          input.legs.length < 2 ||
          input.legs.length > 6 ||
          !input.legs.every(finite)
        )
          fail("legs", "请核对各段行程。");
        const count = input.legs.length * u,
          i = Math.floor(count);
        segments = input.legs.slice(0, i);
        if (i < input.legs.length) segments.push(input.legs[i] * (count - i));
      } else {
        const { speed: v, acceleration: a, duration: T, stop } = input;
        if (!positive(T) || !finite(v) || !finite(a) || a === 0 || (stop && !(v > 0 && a < 0)))
          fail("route", "请核对初速度、时长与加速度。");
        const t = T * u,
          v1 = stop ? Math.max(0, v + a * t) : v + a * t;
        same("时刻", m.time, t);
        same("速度", m.velocity, v1, Math.abs(v));
        // Independently sum signed areas under the velocity graph.
        const first = -v / a;
        segments = first > 0 && first < t ? [(first * v) / 2, ((t - first) * v1) / 2] : [((v + v1) * t) / 2];
      }
      const length = segments.reduce((s, d) => s + Math.abs(d), 0);
      same("路程", m.distance, length);
      same(
        "位移",
        m.displacement,
        segments.reduce((s, d) => s + d, 0),
        length,
      );
      return result("一维分段运动", "逐段路程", "有向位移", input.legs ? "方向与起点" : "速度图面积");
    }
    case "trianglePair": {
      const { triBase: b, triHeight: h, apexRatio: r, joining: j } = p;
      if (!(b >= 1 && b <= 20 && h >= 1 && h <= 20 && r >= -40 && r <= 140 && j >= 0 && j <= 100))
        fail("triangle", "请核对底、高与顶点位置。");
      const x = (b * r) / 100;
      same("三角形面积", 2 * m.area, (b - x) * h + x * h);
      same("两块拼合", m.pairArea, 2 * m.area);
      return result("等底等高的三角形", "平移顶点面积不变", "拼合面积");
    }
    case "fourierSquare": {
      const { termCount: n, squareAmplitude: A, phasePi: x } = p;
      if (!(Number.isInteger(n) && n > 0 && n <= 51 && A >= 0.1 && A <= 5 && Math.abs(x) <= 1.2))
        fail("harmonics", "请核对谐波数、幅值和相位。");
      // Generate odd sines by recurrence, independently of the direct renderer.
      const reference = (t) => {
        const k = 2 * Math.cos(2 * Math.PI * t);
        let u = Math.sin(Math.PI * t),
          prev = -u,
          total = 0;
        for (let i = 1; i < 2 * n; i += 2) {
          total += u / i;
          [prev, u] = [u, k * u - prev];
        }
        return (total * 4) / Math.PI;
      };
      same("最高频次", m.harmonic, 2 * n - 1);
      same("局部和", m.partial, A * reference(x), A);
      same("首个峰值过冲", m.overshoot, 50 * (reference(1 / (2 * n)) - 1));
      return result("对称方波 · 奇次谐波", "频次", "递推求和", "峰值过冲");
    }
    case "ceiling": {
      if (![input.supply, input.demand, input.intercept].every(positive) || !finite(p.cap) || p.cap < 0)
        fail("market", "请检查限价和供需斜率。");
      const offset=input.offset ?? 0;
      if (!finite(offset) || !positive(m.equilibrium) || m.equilibrium*input.supply+offset <= 0)
        fail("market", "供需交点必须对应正价格和正数量。");
      same("供需交点", m.equilibrium * (input.supply + input.demand)+offset, input.intercept);
      same("成交价", m.price, Math.min(p.cap, m.equilibrium));
      same("供给量", m.supply, Math.max(0, m.price * input.supply+offset));
      same("需求量", m.demand + input.demand * m.price, input.intercept);
      same("短缺量", m.shortage, m.demand - m.supply, input.intercept);
      return result("线性供需 · 价格上限", "限价约束", "交点与短缺量");
    }
    case "curveArea": {
      const { upper, lower, left, right } = input;
      if (
        ![upper, lower].every((c) => c?.length === 3 && c.every(finite)) ||
        !(left < right) ||
        ![p.sweep, p.probePercent].every((v) => finite(v) && v >= 0 && v <= 100)
      )
        fail("curves", "请核对曲线和交点范围。");
      // Independent Simpson quadrature is exact for a difference of quadratics.
      const [a, b, c] = upper.map((v, i) => v - lower[i]);
      const gap = (x) => (a * x + b) * x + c;
      const scale = Math.max(Math.abs(a * left ** 2), Math.abs(a * right ** 2), Math.abs(c));
      same("左交点", gap(left), 0, scale);
      same("右交点", gap(right), 0, scale);
      if (!(gap((left + right) / 2) > 0)) fail("order", "请确认两条曲线之间有正面积。");
      const at = (percent) => left + ((right - left) * percent) / 100;
      const area = (x) => ((x - left) * (gap(left) + 4 * gap((left + x) / 2) + gap(x))) / 6;
      same("总面积", m.area, area(right));
      same("涂色面积", m.painted, area(at(p.sweep)), m.area);
      same("探针位置", m.probeX, at(p.probePercent), right - left);
      same("纵向间距", m.gap, gap(m.probeX), scale);
      return result("二次及一次曲线 · 两交点之间", "交点与上下关系", "独立求积", "探针与涂色范围");
    }
    case "cartPendulum": {
      if (!(Math.abs(p.cartAccel) <= 20 && p.gravity >= 1 && p.gravity <= 20 && Math.abs(m.tilt) < 90))
        fail("pendulum", "仅适用于水平匀加速、相对静止的摆球。");
      const theta = (m.tilt * Math.PI) / 180;
      same("竖直平衡", m.effective * Math.cos(theta), p.gravity);
      same("水平平衡", m.effective * Math.sin(theta), -p.cartAccel);
      return result("水平加速车厢 · 平衡位置", "水平分量", "竖直分量");
    }
    case "photoelectric":
    case "double_slit":
      return light(p, m, kind);
    case "rollingRace":
      return rolling(p, m, input);
    case "binaryStar":
      return binaryCheck(p,m);
    case "telescope":
      return telescopeCheck(p,m);
    case "solarRoof":
      return roofCheck(p,m);
    case "linkage":
      return linkage(p, m, input);
    case "box_section":
    case "solid_section":
    case "slice":
      return sectionCheck(p, m, kind, section);
    case "calculus":
      return calculus(p, m, input, signedRegions);
    case "neutralization": {
      const v = p.addedVolume, volume=input.volume??25, c=input.concentration??.1;
      if (!Number.isInteger(volume)||volume<5||volume>100||!finite(c)||c<.001||c>.2||
          !finite(v) || v < 0 || v > volume*2 || typeof input.acid !== "boolean")
        fail("volume", "请核对滴加体积和酸碱顺序。");
      const surplus = (input.acid ? 1 : -1) * c * (v - volume);
      same("过量离子", m.excess, Math.abs(surplus));
      same("酸碱平衡", (10 ** -m.pH - 10 ** (m.pH - 14)) * (volume + v), surplus);
      return result("强酸强碱 · 25 ℃ 等浓度理想稀溶液", "电荷守恒", "水的离子积");
    }
    case "binary": {
      const {items,mode="any"}=input;
      if(!Array.isArray(items)||!items.length||items.length>24||
         items.some((x,i)=>!Number.isSafeInteger(x)||(i>0&&items[i-1]>x))||
         !Number.isSafeInteger(p.target)||Math.abs(p.target)>10000||
         !Number.isInteger(p.step)||p.step<0||!["first","last","any"].includes(mode))
        fail("binary","请核对查找范围和排序顺序。");
      // Half-open bounds are independent of the renderer’s inclusive bounds.
      let start=0, end=items.length, comparisons=0, found=false;
      while(start<end&&comparisons<p.step) {
        const center=start+Math.floor((end-start-1)/2), value=items[center];
        comparisons++;
        if(value===p.target && mode==="any"){found=true;break;}
        if(value<p.target||(mode==="last"&&value===p.target))start=center+1;
        else end=center;
      }
      if(p.step>comparisons){
        if(found||p.step!==comparisons+1)fail("step","查找已结束。");
        found=items.includes(p.target);
      }
      same("比较次数",m.comparisons,comparisons);
      same("保留的候选项数",m.candidates,found?1:end-start);
      return result("二分查找","有序前提","半开区间复核","空区间与重复值边界");
    }
    case "beat": {
      if(![p.f1,p.f2].every(v=>Number.isInteger(v)&&v>=1&&v<=2000)||![0,1].includes(p.detail))
        fail("beat","频率与视图超出可调范围。");
      const gap=Math.abs(p.f1-p.f2);
      same("单位时间内的强音数",m.frequency,gap);
      if(gap) same("两次强音间的相位差周期数",m.interval*gap,1);
      else absent("同频时的强音间隔",m.interval);
      return result("两列等幅正弦波","差频与包络周期","同频边界");
    }
    case "heapSort": return checkHeap(input,p,m);
    case "mergeSort": return checkMerge(input,p,m);
    case "sorting":
      return sorting(input, m);
    case "opticalBench":
      return opticalBench(p, m, input);
    case "division":
      return division(p, m, input);
    case "transformer":
      return transformer(p, m, input);
    case "statistics":
    case "sample_statistics":
      return checkStatisticsFrame(input,p,m,kind);
    case "discreteScene":return checkDiscreteFrame(input,p,m);
    case "affineScene":return checkAffineFrame(input,p,m);
    case "traceScene":return checkTraceFrame(input,p,m);
    case "dynamicScene":
      return checkStageFrame(input,p,m);
    case "workshop": {
      const { ok, issues, sampledFrames, checks = [] } = auditWorkshop(input);
      const scope = "机构运动 · " + sampledFrames + " 帧，仅复核几何关系";
      if (!ok) return { ...result(scope), ok: false, issues };
      return {
        ...result(
          scope,
          "插值与边界",
          "可见部件重叠",
          ...(input.frames[0].joints?.length ? ["运动副约束"] : []),
          ...checks,
        ),
        issues,
      };
    }
    default:
      return result("此场景暂无独立复核规则");
  }
}

export function verifyExperiment({
  kind,
  parameters = {},
  measurements = {},
  input = {},
  section,
  signedRegions,
} = {}) {
  const base = { version: VERSION, ok: true, issues: [] };
  try {
    return { ...base, ...verifyModel(kind, parameters, measurements, input, section, signedRegions) };
  } catch (e) {
    return {
      ...base,
      ok: false,
      ...result("读数未通过复核"),
      issues: [{ code: e.rule || "invalid-input", message: e.rule ? e.message : "参数不完整或无法复核。" }],
    };
  }
}

// Tool data contains geometry that is not carried in measurement messages.
// Check it here, before the MCP result is reduced to scalar fields.
export function verifyToolExperiment(
  server,
  { scene, defaults, measurements, samples, section, signedRegions },
) {
  const kind = scene?.type;
  if (server === "math" && kind === "constructed_plot") {
    try {
      return {
        ok: true,
        version: VERSION,
        issues: [],
        ...auditPlot({ ...scene.parameters, ...defaults }, measurements ?? {}, scene.inputs, true),
      };
    } catch (e) {
      return {
        ok: false,
        version: VERSION,
        checked: false,
        issues: [{ code: e.rule || "plot", message: e.rule ? e.message : "请检查点、变量与表达式的定义。" }],
      };
    }
  }
  const math =
    server === "math" && ["solid_section", "calculus", "ellipse_foci", "vector_complex", "sample_statistics"].includes(kind);
  const optics = ["photoelectric", "double_slit"].includes(kind);
  if (!math && !(server === "physics" && (optics || Object.hasOwn(physicsChecks, kind)))) return;
  const parameters = { ...scene.parameters, ...defaults };
  const cases = [];
  if (measurements || math) cases.push({ parameters, measurements, section, signedRegions });
  if (!math && Array.isArray(samples)) {
    // The solver computes its named experiment, while the interactive
    // optical bench can open on a different tab of the same apparatus.
    const model = optics
      ? { ...scene.parameters, panel: kind === "photoelectric" ? 2 : 0 }
      : scene.parameters;
    for (const sample of samples.slice(0, 32)) cases.push({ parameters: model, measurements: sample });
  }
  if (!cases.length) cases.push({ parameters });
  const reports = cases.map((c) => verifyExperiment({ kind, input: scene.inputs, ...c }));
  const index = reports.findIndex((r) => !r.ok);
  return index < 0 ? { ...reports[0], samples: cases.length } : { ...reports[index], probe: index + 1 };
}
