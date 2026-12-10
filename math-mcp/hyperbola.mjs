/** Centre-relative coordinates. a is the horizontal semiaxis, b the vertical one for either orientation. */
export function hyperbola(p) {
  const { a, b, ox = 0, oy = 0, px, py, angle = 0, verticalAxis = 0 } = p;
  const x = px - ox,
    y = py - oy;
  const s = verticalAxis ? -1 : 1,
    U = s / (a * a),
    V = -s / (b * b);
  const C = U * x * x + V * y * y - 1;
  function intersect(dx, dy) {
    const ax = U * dx * dx,
      ay = V * dy * dy,
      A = ax + ay;
    const bx = U * x * dx,
      by = V * y * dy,
      B = bx + by;
    const absA = Math.abs(ax) + Math.abs(ay);
    const isZero = (value, mag) =>
      Math.abs(value) <= 64 * Number.EPSILON * Math.max(mag, Number.MIN_VALUE);
    let mode,
      times = [];
    if (isZero(A, absA)) {
      if (isZero(B, Math.abs(bx) + Math.abs(by))) mode = "asymptote";
      else {
        mode = "linear";
        times = [-C / (2 * B)];
      }
    } else {
      const Δ = B * B - A * C;
      const scale = Math.abs(B * B) + Math.abs(A * C);
      if (isZero(Δ, scale)) {
        mode = "tangent";
        times = [-B / A];
      } else if (Δ < 0) mode = "outside";
      else {
        mode = "secant";
        const q = -B - (B < 0 ? -1 : 1) * Math.sqrt(Δ);
        times = [q / A, C / q].sort((m, n) => m - n);
      }
    }
    return { mode, points: times.map((t) => [px + t * dx, py + t * dy]) };
  }
  const values = [];
  // A non-vertical tangent must solve this discriminant polynomial in k.
  // Parallel-to-asymptote directions must also be tested, because A may vanish.
  const a2 = V * V * y * y - V * C,
    b2 = 2 * U * V * x * y,
    c2 = U * U * x * x - U * C;
  const limit = Math.max(
    Math.abs(a2),
    Math.abs(b2),
    Math.abs(c2),
    Number.MIN_VALUE,
  );
  const eps = 64 * Number.EPSILON * limit;
  if (Math.abs(a2) <= eps) {
    if (Math.abs(b2) > eps) values.push(-c2 / b2);
  } else {
    const det = b2 * b2 - 4 * a2 * c2;
    const e = 64 * Number.EPSILON * (b2 * b2 + Math.abs(4 * a2 * c2));
    if (det >= -e) {
      const d = Math.sqrt(Math.max(0, det)),
        q = -0.5 * (b2 + (b2 < 0 ? -d : d));
      if (q === 0) values.push(-b2 / (2 * a2));
      else values.push(q / a2, c2 / q);
    }
  }
  values.push(b / a, -b / a);
  const singleSlopes = values
    .filter(Number.isFinite)
    .sort((m, n) => m - n)
    .filter(
      (k, i, arr) =>
        !i || Math.abs(k - arr[i - 1]) > 2e-9 * Math.max(1, Math.abs(k)),
    )
    .map((k) => ({ slope: k, ...intersect(1, k) }))
    .filter((v) => v.points.length === 1);
  const chosen =
    angle === 90
      ? intersect(0, 1)
      : angle === 0 || angle === 180
        ? intersect(1, 0)
        : intersect(
            Math.cos((angle * Math.PI) / 180),
            Math.sin((angle * Math.PI) / 180),
          );
  const verticalCount = intersect(0, 1).points.length;
  const vertical = verticalCount === 1;
  const names = {
    linear: "一个交点，直线平行于渐近线，联立后为一次方程",
    tangent: "一个交点，二次方程有重根",
    secant: "两个实交点",
    outside: "无实交点",
    asymptote: "直线为渐近线，无交点",
  };
  const short = (n) => Number(n.toFixed(6));
  return {
    selected: chosen,
    singleSlopes,
    vertical,
    measurements: {
      intersectionCount: chosen.points.length,
      singleSlopeCount: singleSlopes.length,
      verticalSingle: vertical ? 1 : 0,
      ...(chosen.points.length === 1
        ? { hitX: chosen.points[0][0], hitY: chosen.points[0][1] }
        : {}),
    },
    summary:
      "当前方向：" +
      names[chosen.mode] +
      "。只有一个交点的有限斜率为 " +
      (singleSlopes
        .map(
          (v) =>
            short(v.slope) + (v.mode === "linear" ? "（平行于渐近线，联立降为一次，并非相切）" : "（相切，二次方程有重根）"),
        )
        .join("、") || "无") +
      "。竖直线另查：" +
      "有 " + verticalCount + " 个交点，" + (vertical ? "符合唯一交点。" : "不满足唯一交点。"),
  };
}
