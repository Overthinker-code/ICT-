export const vec = {
  add: (a, b) => a.map((v, i) => v + b[i]),
  sub: (a, b) => a.map((v, i) => v - b[i]),
  mul: (a, k) => a.map((v) => v * k),
  dot: (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm: (a) => Math.hypot(...a),
  unit(a) {
    const n = this.norm(a);
    if (!(n > Number.EPSILON * Number.EPSILON))
      throw Error("两个点重合或平面退化，请核对图上的点名和位置。");
    return this.mul(a, 1 / n);
  },
};
export const degree = 180 / Math.PI;
export const short = (x) =>
  Number.isFinite(x) ? String(Number(x.toFixed(5))) : "—";
export function rightPyramidSphere({ AB, AD, BC, PA }) {
  const points = { A: [0, 0, 0], B: [AB, 0, 0], C: [AB, BC, 0], D: [0, AD, 0], P: [0, 0, PA] };
  const baseDifference = AD * (AD - BC);
  const center = [(AB ** 2 - baseDifference) / (2 * AB), BC / 2, (PA ** 2 - baseDifference) / (2 * PA)];
  const radius = vec.norm(vec.sub(center, points.P));
  const baseRadius = vec.norm(vec.sub(center, [points.B[0], points.B[1], center[2]]));
  const ac = vec.unit(points.C);
  const po = vec.unit(vec.sub(points.P, center));
  const cosine = Math.min(1, Math.abs(vec.dot(ac, po)));
  const angle = Math.acos(cosine) * degree;
  const faces = [["A","B","C","D"],["P","A","B"],["P","B","C"],["P","C","D"],["P","D","A"]];
  return {
    points, faces, edges: uniqueEdges(faces),
    sphere: { center, radius, baseRadius, through: ["P","B","C","D"] },
    measurements: { planeAngle: 90, sphereHeight: center[2], sphereRadius: radius, lineCosine: cosine, lineAngle: angle },
    assumption: "P、B、C、D 共球。A 为棱锥底面顶点。球心的 z 坐标给出它相对底面的有向高度。异面角取两直线的锐角或直角。",
    steps: [
      "AB 同时垂直于 PA、AD，故 AB⊥平面 PAD。AB 又位于平面 PAB，两个平面垂直。",
      "OB² = OC²、OC² = OD²、OB² = OP²。相减消去球心坐标的二次项。球心的有向高度为 [PA² − AD(AD − BC)]/(2PA)。",
      "过 O 作 AC 的平行线，再与 OP 比较方向。直线夹角余弦取单位向量数量积的绝对值。",
    ],
    summary: "平面 PAB⊥PAD。球心 O≈(" + center.map(short).join(", ") + ")，半径 " + short(radius) +
      "。AC 与 PO 的夹角约 " + short(angle) + "°，余弦约 " + short(cosine) + "。",
  };
}
export function angleAtEdge(points, [a, b], [first, second]) {
  const edge = vec.unit(vec.sub(points[b], points[a]));
  const ray = (name) => {
    const v = vec.sub(points[name], points[a]);
    const perpendicular = vec.sub(v, vec.mul(edge, vec.dot(v, edge)));
    if (vec.norm(perpendicular) <= 1e-10 * vec.norm(v))
      throw Error("所选半平面的点位于共棱上，请选该面上另一个点。");
    return vec.unit(perpendicular);
  };
  const u = ray(first),
    v = ray(second);
  const sine = vec.norm(vec.cross(u, v));
  const cosine = Math.max(-1, Math.min(1, vec.dot(u, v)));
  return {
    rayA: u,
    rayD: v,
    angle: Math.atan2(sine, cosine) * degree,
    sine,
    cosine,
  };
}
function exactLength(AC, PA, numerator, denominator) {
  if (![AC, PA, numerator, denominator].every(Number.isSafeInteger))
    return null;
  const l = BigInt(AC),
    h = BigInt(PA),
    m = BigInt(numerator),
    n = BigInt(denominator);
  let a = l * l * h * h * m,
    b = h * h * m + (l * l + h * h) * (n - m);
  let x = a,
    y = b;
  while (y) [x, y] = [y, x % y];
  a /= x;
  b /= x;
  const square = (x) => {
    const root = BigInt(Math.round(Math.sqrt(Number(x))));
    return root * root === x ? String(root) : null;
  };
  const sa = square(a),
    sb = square(b);
  const exact =
    b === 1n
      ? sa || "√" + a
      : sa && sb
        ? sa + "/" + sb
        : "√(" + a + "/" + b + ")";
  return { AD: exact, ADsquared: b === 1n ? String(a) : a + "/" + b };
}
export function pyramid(type, p, inputs = {}) {
  const { AC, PA, AB, BC } = p;
  if (!(Math.abs(AB - BC) < AC && AC < AB + BC))
    throw Error(
      "请对照原图核对 AB、BC、AC 的长度及根号。当前三个长度不能组成非退化三角形。",
    );
  const bx = (AB * AB + AC * AC - BC * BC) / (2 * AC);
  const by = -Math.sqrt(Math.max(0, AB * AB - bx * bx));
  const points = { A: [0, 0, 0], B: [bx, by, 0], C: [AC, 0, 0], P: [0, 0, PA] };
  const parallel = type === "pyramid_parallel";
  let AD = p.AD,
    chosenScale = false,
    exact = null,
    target = p.sinTarget;
  if (inputs.sinSquared !== undefined) {
    const pair = inputs.sinSquared;
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every(Number.isSafeInteger) ||
      !(pair[0] > 0 && pair[0] < pair[1])
    )
      throw Error("请核对二面角正弦平方的分子和分母。");
    const value = Math.sqrt(pair[0] / pair[1]);
    if (target !== undefined && Math.abs(target - value) > 1e-8)
      throw Error("二面角的正弦和其平方不一致，请核对原式。");
    target = value;
    exact = exactLength(AC, PA, ...pair);
  }
  if (parallel) {
    chosenScale = AD === undefined;
    AD ??= AC * 0.7;
    if (bx <= 0)
      throw Error(
        "请确认底面 ABCD 的顶点顺序与 AD 方向，当前边长无法由本构造确定凸四边形。",
      );
    points.D = [(-by * AD) / AB, (bx * AD) / AB, 0];
  } else {
    if (target === undefined && AD === undefined)
      throw Error("请给出 A–CP–D 的正弦值，或给出 AD 以便正向测量该二面角。");
    if (target !== undefined) {
      const s = target,
        e2 = PA * PA + AC * AC;
      if (!(s > 0 && s < 1))
        throw Error("非退化底面要求该二面角的正弦在 0 与 1 之间。");
      const solved =
        (AC * PA * s) / Math.sqrt(PA * PA * s * s + e2 * (1 - s * s));
      if (
        AD !== undefined &&
        Math.abs(AD - solved) > 1e-7 * Math.max(1, solved)
      )
        throw Error("给定的 AD 与二面角正弦不一致，请确认哪一项是题设。");
      AD = solved;
    }
    if (!(AD > 0 && AD < AC))
      throw Error("AD⊥DC 时，直角三角形 ADC 需要 0 < AD < AC。");
    points.D = [(AD * AD) / AC, AD * Math.sqrt(1 - (AD / AC) ** 2), 0];
  }
  const boundary = ["A", "B", "C", "D"];
  for (let i = 0; i < boundary.length; i++) {
    const a = points[boundary[i]],
      b = points[boundary[(i + 1) % 4]],
      c = points[boundary[(i + 2) % 4]];
    if (vec.cross(vec.sub(b, a), vec.sub(c, b))[2] <= 0)
      throw Error(
        "当前参数不满足凸底面 A、B、C、D 的顶点次序，请核对图中的位置。",
      );
  }
  const faces = [
    ["A", "B", "C", "D"],
    ["P", "A", "B"],
    ["P", "B", "C"],
    ["P", "C", "D"],
    ["P", "D", "A"],
  ];
  const edges = [
    ["A", "B"],
    ["B", "C"],
    ["C", "D"],
    ["D", "A"],
    ["P", "A"],
    ["P", "B"],
    ["P", "C"],
    ["P", "D"],
  ];
  if (parallel) {
    const n = vec.unit(
      vec.cross(vec.sub(points.C, points.B), vec.sub(points.P, points.B)),
    );
    const projected = vec.dot(vec.unit(points.D), n);
    const sinLinePlane = Math.min(1, Math.abs(projected));
    const outside = Math.abs(vec.dot(vec.sub(points.A, points.B), n));
    const isParallel = sinLinePlane < 1e-9 && outside > 1e-9;
    const right =
      Math.abs(AC * AC - AB * AB - BC * BC) < 1e-9 * Math.max(1, AC * AC);
    return {
      kind: "solid",
      points,
      faces,
      edges,
      common: ["A", "D"],
      witness: ["B", "C"],
      parallel: true,
      measurements: {
        AD,
        linePlaneAngle: degree * Math.asin(sinLinePlane),
        parallel: isParallel ? 1 : 0,
      },
      conclusion: isParallel
        ? "AD ∥ 平面 PBC"
        : "在当前边长下，AD 与平面 PBC 不平行",
      steps: [
        "PA 垂直底面，PB 在底面的正投影为 AB。由 AD⊥PB 得 AD⊥AB。",
        right
          ? "AB² + BC² = AC²，故 AB⊥BC。同在底面，AD∥BC。"
          : "当前边长不满足 AB² + BC² = AC²，不能断定 AB⊥BC。",
        isParallel
          ? "BC 在平面 PBC 内，A 在该面外，故 AD 平行于平面 PBC。"
          : "在平面 PBC 的法线方向，AD 的分量不为零。",
      ],
      assumption: chosenScale
        ? "AD 的长度由题目留作自由量，此处只给出示意位置。"
        : "AD 垂直 PB；D 与 B 分居 AC 两侧。",
    };
  }
  const measured = angleAtEdge(points, ["C", "P"], ["A", "D"]);
  return {
    kind: "solid",
    points,
    faces,
    edges,
    common: ["C", "P"],
    witness: ["A", "D"],
    rays: [measured.rayA, measured.rayD],
    measurements: {
      AD,
      ADsquared: AD * AD,
      dihedral: measured.angle,
      sine: measured.sine,
    },
    exact,
    conclusion:
      (exact ? "AD = " + exact.AD : "AD ≈ " + short(AD)) +
      "，A–CP–D ≈ " +
      short(measured.angle) +
      "°",
    steps: [
      "PA 垂直底面，AD⊥DC，因此 D 在以 AC 为直径的圆上。",
      "选取共棱 CP，在垂直 CP 的同一个截面内，沿着分别含 A、D 的半平面取两条射线。",
      "若 s=sin∠A–CP–D，则 AD² = AC²·PA²·s² / [PA²·s² + (AC²+PA²)(1−s²)]。",
    ],
    assumption: "凸底面顶点按 A、B、C、D 顺序连接。第二问只采用 AD⊥DC。",
  };
}
export function boxSection({ width, depth, height, nx, ny, nz, offset }) {
  if (![width,depth,height].every(x => Number.isFinite(x) && x > 0) || !Number.isFinite(offset))
    throw Error("请核对长方体的三条棱长及截平面的常数项。");
  const labels = ["A", "B", "C", "D", "A′", "B′", "C′", "D′"];
  const xyz = [
    [0, 0, 0],
    [width, 0, 0],
    [width, depth, 0],
    [0, depth, 0],
  ];
  const points = Object.fromEntries(
    [...xyz, ...xyz.map(([x, y]) => [x, y, height])].map((v, i) => [
      labels[i],
      v,
    ]),
  );
  const faces = [
    ["A", "B", "C", "D"],
    ["A′", "B′", "C′", "D′"],
    ["A", "B", "B′", "A′"],
    ["B", "C", "C′", "B′"],
    ["C", "D", "D′", "C′"],
    ["D", "A", "A′", "D′"],
  ];
  const edges = uniqueEdges(faces);
  const n = [nx, ny, nz], magnitude = Math.max(...n.map(Math.abs));
  if (!(magnitude > 0 && Number.isFinite(magnitude)))
    throw Error("截平面的法向量不能为零，请核对平面系数。");
  // Preserve the original polar basis for saved sections. A rescale can
  // flip the ±π tie and rotate every archived vertex name by one position.
  const direction = v => vec.norm(v) > Number.EPSILON ** 2
    ? vec.unit(v)
    : vec.unit(v.map(x => x / Math.max(...v.map(Math.abs))));
  const normal = direction(n), targets = [];
  // Each corner has a single sign. Bound round-off in n·x−d in the
  // equation's units: a long edge parallel to the plane contributes nothing.
  // Crossings in the interiors of different edges are distinct by construction.
  const signed = new Map(Object.entries(points).map(([name, point]) => {
    const value = vec.dot(point, n) - offset;
    const budget = point.reduce((sum, x, i) => sum + Math.abs(n[i] * x), Math.abs(offset));
    return [name, Math.abs(value) <= 8 * Number.EPSILON * budget ? 0 : value];
  }));
  const corners = new Set();
  function addCorner(name) {
    if (!corners.has(name)) targets.push(points[name]);
    corners.add(name);
  }
  for (const [a, b] of edges) {
    const p = signed.get(a), q = signed.get(b);
    if (!p) addCorner(a);
    if (!q) addCorner(b);
    if (p && q && (p < 0) !== (q < 0)) {
      // Interpolate from the nearer endpoint to retain tiny sections.
      const near = Math.abs(p) < Math.abs(q);
      const u = points[near ? a : b], v = points[near ? b : a];
      targets.push(vec.add(u, vec.mul(vec.sub(v, u), near ? p / (p - q) : q / (q - p))));
    }
  }
  let area = 0;
  if (targets.length >= 3) {
    const center = vec.mul(
      targets.reduce((s, x) => vec.add(s, x), [0, 0, 0]),
      1 / targets.length,
    );
    const u = direction(vec.sub(targets[0], center)),
      v = vec.cross(normal, u);
    const arg = (point) =>
      Math.atan2(
        vec.dot(vec.sub(point, center), v),
        vec.dot(vec.sub(point, center), u),
      );
    targets.sort((a, b) => arg(a) - arg(b));
    for (let i = 0; i < targets.length; i++)
      area +=
        vec.norm(
          vec.cross(
            vec.sub(targets[i], center),
            vec.sub(targets[(i + 1) % targets.length], center),
          ),
        ) / 2;
  }
  return {
    kind: "solid",
    points,
    faces,
    edges,
    section: targets,
    measurements: { vertices: targets.length, sectionArea: area },
    conclusion:
      targets.length > 2
        ? "截面有 " + targets.length + " 个顶点，面积 ≈ " +
          (area > 0 && area < .001 ? Number(area.toPrecision(6)) : short(area))
        : ["截平面与长方体相离", "截平面经过一个顶点", "交集为线段"][
            targets.length
          ],
    steps: [
      "以棱的两个端点代入平面方程，检查符号。",
      "若一条棱跨越截平面，就在线段内插值求交点，共顶点只计算一次。",
      "将交点投影到截平面后按极角排序，用三角剖分求面积。",
    ],
    assumption: "长方体各棱平行于坐标轴，截平面方程为 nₓx+nᵧy+n𝓏z=d。",
  };
}
export function uniqueEdges(faces) {
  const map = new Map();
  for (const face of faces)
    for (let i = 0; i < face.length; i++) {
      const start = face[i],
        end = face[(i + 1) % face.length],
        key = JSON.stringify([start, end].sort());
      map.set(key, [start, end]);
    }
  return [...map.values()];
}
export function rectangularPyramid(p, input) {
  const { width: w, depth: d } = p;
  const { lateralEdges } = input;
  const ordered = !Array.isArray(lateralEdges);
  const lengths = ordered
    ? ["PA", "PB", "PC", "PD"].map((key) => lateralEdges?.[key])
    : lateralEdges;
  if (lengths.length !== 4 || lengths.some((v) => !Number.isFinite(v) || v <= 0 || v > 1000))
    throw Error("请确认 PA、PB、PC、PD 的长度，或给出原题只给长度时的四条侧棱数组。");
  if (ordered && (typeof lateralEdges !== "object" || Object.keys(lateralEdges).length !== 4))
    throw Error("四个有名侧棱必须对应 PA、PB、PC、PD。");
  const arrangements = (remaining) => remaining.length > 1
    ? remaining.flatMap((x, i) => remaining.indexOf(x) === i
      ? arrangements(remaining.filter((_, j) => i !== j)).map((tail) => [x, ...tail]) : [])
    : [remaining];
  const candidates = (ordered ? [lengths] : arrangements(lengths)).flatMap((edges) => {
    const [a, b, c, e] = edges.map((v) => v * v);
    const epsilon = 1e-8 * Math.max(a, b, c, e, w * w, d * d);
    if (Math.abs(a + c - b - e) > epsilon) return [];
    const x = (w * w + a - b) / (2 * w);
    const y = (d * d + a - e) / (2 * d);
    const h2 = a - x * x - y * y;
    return h2 > epsilon ? [{ x, y, h2, edges, epsilon }] : [];
  });
  if (!candidates.length) throw Error("侧棱与底面的长度构不成有正高度的四棱锥，请核对题图和根号。");
  const [{ x, y, h2, edges, epsilon }] = candidates;
  if (candidates.some((v) => Math.abs(v.h2 - h2) > epsilon))
    throw Error("这些侧棱按不同顺序会得到不同的高，请确认各侧棱对应顶点。");
  const height = Math.sqrt(h2);
  const points = { A: [0, 0, 0], B: [w, 0, 0], C: [w, d, 0], D: [0, d, 0], P: [x, y, height] };
  const faces = [["A", "D", "C", "B"], ["A", "B", "P"], ["B", "C", "P"], ["C", "D", "P"], ["D", "A", "P"]];
  return {
    kind: "solid", points, faces, edges: uniqueEdges(faces), projection: [x, y, 0], lateralEdges: edges,
    measurements: { footX: x, footY: y, heightSquared: h2, height },
    conclusion: "四棱锥的高 ≈ " + short(height),
    steps: [
      "在空间图中核对四条侧棱。它们与从顶点引出的高、底面内的投影一起构成直角三角形。",
      "用相邻侧棱的长度平方作差，消去共同的高，求出垂足 H 在底面上的位置。",
      "在直角三角形 PHA 中用 PH² = PA² − AH² 求高。橙色线段为 PH。",
    ],
    assumption: ordered ? "底面为矩形，四个侧棱长度以命名顺序构造。" :
      "底面为矩形，原题未指定长度与顶点的对应关系，空间图展示一种满足题设的排列。",
  };
}
function checkedSolid({ points, faces }) {
  if (!points || typeof points !== "object" || Array.isArray(points))
    throw Error("请给出命名顶点与三维坐标。");
  const entries = Object.entries(points),
    validLabel = (n) => typeof n === "string" && /^[\p{L}\d′']{1,12}$/u.test(n);
  if (
    entries.length < 4 ||
    entries.length > 40 ||
    entries.some(
      ([n, coord]) =>
        !validLabel(n) ||
        !Array.isArray(coord) ||
        coord.length !== 3 ||
        coord.some((x) => !Number.isFinite(x) || Math.abs(x) > 10000),
    )
  )
    throw Error("每个顶点需要一个点名和三个有限坐标，最多 40 点。");
  const validFace = (f) =>
    Array.isArray(f) &&
    f.length >= 3 &&
    f.length <= 14 &&
    new Set(f).size === f.length &&
    f.every((k) => Object.hasOwn(points, k));
  if (
    !Array.isArray(faces) ||
    !faces.length ||
    faces.length > 60 ||
    !faces.every(validFace)
  )
    throw Error("请按周界依次给出每个面的顶点名。");
  for (const face of faces) {
    const base = points[face[0]],
      normal = vec.unit(
        vec.cross(
          vec.sub(points[face[1]], base),
          vec.sub(points[face[2]], base),
        ),
      );
    if (
      face
        .slice(3)
        .some(
          (k) =>
            Math.abs(vec.dot(normal, vec.sub(points[k], base))) >
            1e-7 *
              Math.max(
                1,
                ...face.map((j) => vec.norm(vec.sub(points[j], base))),
              ),
        )
    )
      throw Error("面 " + face.join("") + " 的顶点未共面，请核对点的归属。");
  }
  return { points, faces, edges: uniqueEdges(faces) };
}
export function solidProjection(input) {
  const solid = checkedSolid(input);
  const { point, plane } = input;
  const { points } = solid;
  if (typeof point !== "string" || !Array.isArray(plane) || plane.length !== 3 ||
      new Set([point, ...plane]).size !== 4 || ![point, ...plane].every((name) => typeof name === "string" && Object.hasOwn(points, name)))
    throw Error("请给出顶点、以及目标平面上三个不同的点。");
  const [a, b, c] = plane.map((name) => points[name]);
  const n = vec.cross(vec.sub(b, a), vec.sub(c, a));
  const area = vec.norm(n) / 2;
  const normal = vec.unit(n);
  const signed = vec.dot(vec.sub(points[point], a), normal);
  const projection = vec.sub(points[point], vec.mul(normal, signed));
  const distance = Math.abs(signed), volume = distance * area / 3;
  return {
    ...solid, kind: "solid", projection, heightPoint: point, plane,
    measurements: { distance, baseArea: area, volume },
    conclusion: "点到平面的距离 ≈ " + short(distance) + "。以所选三角形为底的棱锥体积 ≈ " + short(volume),
    steps: [
      "蓝绿色三角形由 " + plane.join("、") + " 三点确定，先观察它所在的平面。",
      "过点 " + point + " 作平面法线，垂足记为 H。橙色线段的长度为点到平面的距离。",
      "用三角形面积乘以高，再除以 3，即得这四个点围成的三棱锥体积。",
    ],
    assumption: "输入点的坐标单位一致。垂足可落在底面三角形的延长平面内。",
  };
}
export function solidDihedral(input) {
  const solid = checkedSolid(input);
  const { points } = solid;
  const { common, witness } = input;
  if (
    !Array.isArray(common) ||
    !Array.isArray(witness) ||
    common.length !== 2 ||
    witness.length !== 2 ||
    new Set([...common, ...witness]).size !== 4 ||
    ![...common, ...witness].every((k) => Object.hasOwn(points, k))
  )
    throw Error("请指定两点共棱和两个半平面上各一个点。");
  const m = angleAtEdge(points, common, witness);
  return {
    kind: "solid", ...solid,
    common,
    witness,
    rays: [m.rayA, m.rayD],
    measurements: { dihedral: m.angle, sine: m.sine, cosine: m.cosine },
    conclusion:
      witness[0] +
      "–" +
      common.join("") +
      "–" +
      witness[1] +
      " ≈ " +
      short(m.angle) +
      "°",
    steps: [
      "检查共棱和两个半平面各自的点。",
      "从两侧的向量中分别减去沿共棱的投影。",
      "两条投影射线的夹角为所选二面角，范围是 0° 到 180°。",
    ],
    assumption: "输入面以循环顶点顺序定义；方向由指定的两个半平面决定。",
  };
}
