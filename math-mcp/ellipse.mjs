import { conicHit } from "../conic-hit.mjs";
const num = (x) => String(Number(x.toFixed(5)));
function realRoots(a, b, c) {
  const scale = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (!scale) return null;
  a /= scale;
  b /= scale;
  c /= scale;
  if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? [] : [-c / b];
  const delta = b * b - 4 * a * c;
  if (delta < -1e-12) return [];
  if (Math.abs(delta) <= 1e-12) return [-b / (2 * a)];
  const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(delta));
  return [q / a, c / q];
}
function lineMeasures(p, angle) {
  const { a, b, ox = 0, oy = 0 } = p,
    t = (angle * Math.PI) / 180;
  const form = [
    [-1, 0, 0],
    [0, 1 / (a * a), 0],
    [0, 0, 1 / (b * b)],
  ];
  const points = [0, 1].map((k) =>
    conicHit(form, p.p - ox, p.q - oy, Math.cos(t), Math.sin(t), k).map(
      (v, i) => v + (i ? oy : ox),
    ),
  );
  const [u, v] = points;
  const measurements = {
    eccentricity: Math.sqrt(
      Math.max(0, 1 - (Math.min(a, b) / Math.max(a, b)) ** 2),
    ),
  };
  if (!Number.isFinite(u[0]))
    return {
      points: [],
      measurements: { ...measurements, intersectionCount: 0 },
    };
  const chordLength = Math.hypot(v[0] - u[0], v[1] - u[1]);
  Object.assign(measurements, {
    intersectionCount: chordLength < 1e-8 * Math.max(a, b) ? 1 : 2,
    chordLength,
    midX: (u[0] + v[0]) / 2,
    midY: (u[1] + v[1]) / 2,
  });
  if (p.anchorX !== undefined)
    measurements.triangleArea =
      Math.abs(
        (u[0] - p.anchorX) * (v[1] - p.anchorY) -
          (v[0] - p.anchorX) * (u[1] - p.anchorY),
      ) / 2;
  return { points, measurements };
}
export function ellipse(p, inputs = {}) {
  if ((p.anchorX === undefined) !== (p.anchorY === undefined))
    throw Error("请补齐三角形固定顶点的两个坐标。");
  const m = lineMeasures(p, p.angle);
  const measures = m.measurements;
  const lines =
    measures.intersectionCount === 0
      ? "直线与椭圆无实交点"
      : measures.intersectionCount === 1
        ? "直线与椭圆相切"
        : "弦长 ≈ " +
          num(measures.chordLength) +
          "，中点 M = (" +
          num(measures.midX) +
          ", " +
          num(measures.midY) +
          ")";
  let summary = lines + "，离心率 ≈ " + num(measures.eccentricity) + "。";
  if (measures.triangleArea !== undefined)
    summary += " 三角形面积 ≈ " + num(measures.triangleArea) + "。";
  let slopes,
    vertical,
    allSecants = false;
  const area = inputs.targetArea;
  if (area !== undefined) {
    if (!Number.isFinite(area) || area < 0 || p.anchorX === undefined)
      throw Error("反求割线时，请给出非负目标面积和固定顶点坐标。");
    const A = 1 / (p.a * p.a),
      B = 1 / (p.b * p.b),
      px = p.p - p.ox,
      py = p.q - p.oy;
    if (Math.abs(px * px * A + py * py * B - 1) > 1e-8)
      throw Error(
        "当前面积反求以 P 在椭圆上为条件。请核对 P、半轴与中心，或只请求给定方向的正向测量。",
      );
    const X = p.anchorX - p.p,
      Y = p.anchorY - p.q,
      candidates = [];
    for (const sign of [1, -1]) {
      const roots = realRoots(
        B * py * X - sign * area * B,
        A * px * X - B * py * Y,
        -A * px * Y - sign * area * A,
      );
      if (roots === null) allSecants = true;
      else candidates.push(...roots);
    }
    const valid = (angle) => {
      const r = lineMeasures(p, angle).measurements;
      return (
        r.intersectionCount === 2 &&
        Math.abs(r.triangleArea - area) < 1e-7 * Math.max(1, area)
      );
    };
    slopes = candidates
      .filter(
        (k) => Number.isFinite(k) && valid((Math.atan(k) * 180) / Math.PI),
      )
      .sort((a, b) => a - b)
      .filter(
        (x, i, arr) =>
          !i || Math.abs(x - arr[i - 1]) > 1e-8 * Math.max(1, Math.abs(x)),
      );
    vertical = valid(90);
    summary +=
      " 面积条件" +
      (allSecants
        ? "对所有非切割线成立。"
        : "的有限斜率为 " +
          (slopes.map(num).join("、") || "无") +
          "，竖直割线" +
          (vertical ? "满足。" : "不满足。"));
  }
  return {
    measurements: measures,
    endpoints: m.points,
    slopes,
    vertical,
    allSecants,
    summary,
  };
}
