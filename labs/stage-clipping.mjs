// Convex clipping in local unit-square coordinates. A near-horizontal line
// and a vertical line use exactly the same signed-distance calculation.
const eps = 64 * Number.EPSILON;
const same = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= eps;
const within = (n) => Number.isFinite(n) && Math.abs(n) <= 1e9;

function cut(ring, [a, b, c], [x, y, w, h]) {
  if (!ring.length) return ring;
  const ax = a * w,
    by = b * h,
    offset = c - a * x - b * y;
  const tol = eps * (Math.abs(c) + Math.abs(a * x) + Math.abs(b * y) + Math.abs(ax) + Math.abs(by));
  function distance(p) {
    const d = ax * p.x + by * p.y - offset;
    return Math.abs(d) <= tol ? 0 : d;
  }
  const result = [];
  function push(p) {
    if (!result.length || !same(result.at(-1), p)) result.push(p);
  }
  let previous = ring.at(-1),
    d = distance(previous);
  for (const p of ring) {
    const next = distance(p);
    if ((d < 0 && next > 0) || (d > 0 && next < 0)) {
      const t = d / (d - next);
      push({ x: previous.x + (p.x - previous.x) * t, y: previous.y + (p.y - previous.y) * t });
    }
    if (next <= 0) push(p);
    previous = p;
    d = next;
  }
  if (result.length > 1 && same(result[0], result.at(-1))) result.pop();
  return result;
}

export function compileClip(item, compile) {
  const raw = item.halfplanes;
  if (
    !Array.isArray(raw) ||
    !raw.length ||
    raw.length > 8 ||
    !raw.every((row) => Array.isArray(row) && row.length === 3)
  )
    throw Error("裁剪须给出 1–8 个 [a,b,c]，各保留 ax+by≤c 的区域。");
  const fields = [item.x, item.y, item.w, item.h, ...raw.flat()].map((expr) => compile(expr));
  let previous, path;
  return (vars) => {
    const signature = fields.map((run) => run(vars));
    if (previous && signature.every((v, i) => Object.is(v, previous[i]))) return path;
    const box = signature.slice(0, 4),
      [x, y, w, h] = box;
    if (!box.every(within) || !within(x + w) || !within(y + h) || !(x + w > x) || !(y + h > y))
      throw Error("裁剪矩形须有有限坐标和可分辨的正宽高。");
    let ring = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const planes = [];
    for (let i = 4; i < signature.length; i += 3) {
      const coeff = signature.slice(i, i + 3);
      if (
        !coeff.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e12) ||
        !(Math.hypot(coeff[0], coeff[1]) > 0)
      )
        throw Error("裁剪系数必须有限，法向量 (a,b) 不得为零。");
      // Scale all three coefficients together, retaining orientation.
      const scale = Math.max(...coeff.map(Math.abs));
      const plane = coeff.map((v) => v / scale);
      planes.push(Object.freeze(plane));
      ring = cut(ring, plane, box);
    }
    const nodes = ring.map((p) => Object.freeze({ x: x + p.x * w, y: y + p.y * h }));
    let twice = 0;
    for (let i = 2; i < nodes.length; i++) {
      const a = nodes[0],
        b = nodes[i - 1],
        c = nodes[i];
      twice += (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    }
    if (nodes.length >= 3 && !(twice > 0)) throw Error("裁剪区域过小，请调整单位或平移坐标原点。");
    path = Object.freeze({
      nodes: Object.freeze(nodes),
      area: twice / 2,
      box: Object.freeze(box),
      planes: Object.freeze(planes),
    });
    previous = signature;
    return path;
  };
}
