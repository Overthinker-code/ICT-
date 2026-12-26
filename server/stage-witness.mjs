import { fail, same } from "./experiment-rules.mjs";
import { rateUnitScale } from "./scene-invariant-rates.mjs";

// Independent of the construction solver. Read only the boundaries that the
// painter actually receives, including changes of radius and topology.
const offset = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const det = (a, b) => a.x * b.y - a.y * b.x;
const norm = (p) => Math.hypot(p.x, p.y);
function signedArea(v) {
  return v.reduce((sum, p, i) => sum + det(offset(p, v[0]), offset(v[(i + 1) % v.length], v[0])), 0) / 2;
}
function areaOf(o) {
  return o.type === "circle" ? Math.PI * o.r ** 2 : Math.abs(signedArea(o.nodes));
}

// Split every oriented edge at its circle crossings. Integrate triangles on
// interior pieces and signed sectors on exterior pieces (including wrap).
function circleEdges(circle, polygon) {
  const r = circle.r,
    v = polygon.nodes.map((p) => offset(p, circle.nodes[0]));
  let twice = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i],
      b = v[(i + 1) % v.length],
      d = offset(b, a);
    const square = d.x * d.x + d.y * d.y;
    const mid = -(a.x * d.x + a.y * d.y) / square;
    const half = Math.sqrt(Math.max(0, (r * r - det(a, d) ** 2 / square) / square));
    const cuts = [0, ...[mid - half, mid + half].filter((t) => t > 0 && t < 1), 1];
    const at = (t) => ({ x: a.x + t * d.x, y: a.y + t * d.y });
    for (let j = 1; j < cuts.length; j++) {
      const lo = cuts[j - 1],
        hi = cuts[j],
        p = at(lo),
        q = at(hi);
      twice += norm(at((lo + hi) / 2)) < r ? det(p, q) : r * r * Math.atan2(det(p, q), p.x * q.x + p.y * q.y);
    }
  }
  return Math.abs(twice) / 2;
}

// Intersection vertices consist of contained corners and edge crossings.
// Sort around an interior point rather than reusing the clipping algorithm.
function convexCorners(a, b) {
  const points = [];
  const edges = (v) => v.map((p, i) => [p, offset(v[(i + 1) % v.length], p)]);
  const left = edges(a),
    right = edges(b);
  const collect = (v, w, sides) => {
    const sign = Math.sign(signedArea(w));
    for (const p of v) if (sides.every(([q, e]) => sign * det(e, offset(p, q)) >= 0)) points.push(p);
  };
  collect(a, b, right);
  collect(b, a, left);
  for (const [p, u] of left)
    for (const [q, v] of right) {
      const den = det(u, v);
      if (!den) continue;
      const d = offset(q, p),
        t = det(d, v) / den,
        s = det(d, u) / den;
      if (t >= 0 && t <= 1 && s >= 0 && s <= 1) points.push({ x: p.x + t * u.x, y: p.y + t * u.y });
    }
  if (points.length < 3) return 0;
  const center = (k) => points.reduce((sum, p) => sum + (p[k] - points[0][k]), 0) / points.length;
  const x = center("x"),
    y = center("y"),
    o = points[0];
  const angle = (p) => Math.atan2(p.y - o.y - y, p.x - o.x - x);
  return Math.abs(signedArea(points.sort((p, q) => angle(p) - angle(q))));
}

function intersection(a, b) {
  if (!a || !b || ![a, b].every((o) => o.type === "circle" || o.nodes.length >= 3)) return 0;
  if (a.type !== "circle") return b.type === "circle" ? circleEdges(b, a) : convexCorners(a.nodes, b.nodes);
  if (b.type !== "circle") return circleEdges(a, b);
  const d = norm(offset(a.nodes[0], b.nodes[0])),
    R = Math.max(a.r, b.r),
    r = Math.min(a.r, b.r);
  if (d >= R + r) return 0;
  if (d <= Math.abs(R - r)) return Math.PI * Math.min(R, r) ** 2;
  // Measure the half chord on the smaller disk. Use the series in h/R
  // for thin caps so a wide disk never cancels the small disk's area.
  const x = d > R / 2 ? ((d - R) * (d + R) + r * r) / (2 * d) : (d - ((R - r) * (R + r)) / d) / 2;
  const h = Math.sqrt(Math.max(0, (r - x) * (r + x)));
  const z = Math.min(1, h / R),
    t = z * z;
  const cap = z < 0.01 ? z * t * (2 / 3 + t * (1 / 5 + (t * 3) / 28)) : Math.asin(z) - z * Math.sqrt(1 - t);
  return r * r * Math.atan2(h, x) - x * h + R * R * cap;
}

// Independently reconstruct the half-angle from the two chord lengths
// of the unit circle. Do not read the generated ray components or formula.
export function inspectAngles(readings, points, vars) {
  for (const field of readings) {
    const [a,b,c] = field.angle.map(id => points[id]);
    const direction = p => {
      const u = offset(p,b), length = norm(u);
      const scale = Math.max(Math.abs(b.x),Math.abs(b.y),Math.abs(p.x),Math.abs(p.y));
      if (!(length > 16 * Number.EPSILON * scale))
        fail("angle", "夹角 " + field.key + " 的端点与顶点重合或过近，无法确定方向。");
      return {x:u.x/length, y:u.y/length};
    };
    const u = direction(a), v = direction(c);
    const half = Math.atan2(norm(offset(u,v)),Math.hypot(u.x+v.x,u.y+v.y));
    if (!["°","rad"].includes(field.unit))
      fail("angle", "三点夹角单位只能是 ° 或 rad。");
    same("夹角 " + field.key, vars[field.key], half * (field.unit === "°" ? 360 / Math.PI : 2));
  }
}

export function inspectOverlaps(input, visible, vars) {
  const named = new Map(visible.map((o) => [input.objects[o.index].shape, o]));
  for (const r of input.readings) {
    if (!r.overlap) continue;
    for (const id of r.overlap) {
      const source = input.objects.find((o) => o.shape === id),
        actual = named.get(id);
      if (source?.type === "clip") continue; // May shrink to an edge, point or empty set.
      if (!actual || actual.type !== (source?.type === "contour" ? "area" : source?.type))
        fail("area", "交集边界必须与实际圆盘或多边形一致。");
    }
    const [a, b] = r.overlap.map((id) => named.get(id));
    const common = intersection(a, b);
    const unit = r.unit === "%" ? 100 : 1;
    const whole = named.get(r.fractionOf);
    const area = r.fractionOf == null ? 1 : whole && areaOf(whole);
    if (!(area > 0)) fail("area", "覆盖率的基准区域必须有正面积。");
    const scale = a && b ? Math.min(areaOf(a), areaOf(b)) : 0;
    same("可见交集 " + r.key, vars[r.key], (common / area) * unit, (scale / area) * unit);
  }
}

// Audit the polygon from edge trapezoids rather than using the renderer’s triangulation.
// A collapsed figure has zero area. A proper crossing does not define a simple region.
export function inspectAreas(readings, points, s, visible) {
  for (const r of readings) {
    if (!r.area || (r.boundaryOnly && !visible?.some(o => o.index === r.index))) continue;
    const vertices = r.area.map((k) => points[k]);
    const edge = (i) => vertices[(i + 1) % vertices.length];
    const orient = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const opposite = (x, y) => x * y < 0;
    let area = 0,
      scale = 0;
    for (const [i, a] of vertices.entries()) {
      const b = edge(i);
      const term = ((a.y - vertices[0].y + (b.y - vertices[0].y)) * (a.x - b.x)) / 2;
      area += term;
      scale += Math.abs(term);
      for (let j = i + 2; j < vertices.length; j++) {
        if (i === 0 && j === vertices.length - 1) continue;
        const c = vertices[j],
          d = edge(j);
        if (opposite(orient(a, b, c), orient(a, b, d)) && opposite(orient(c, d, a), orient(c, d, b)))
          fail("area", r.label + " 的边界交叉，请按周界顺序连接顶点。");
      }
    }
    if (r.boundaryOnly) continue;
    const expected = Math.abs(area);
    if (r.fractionOf) {
      const ring = r.whole.map(k => points[k]);
      let total = 0;
      for (const [i,a] of ring.entries()) {
        const b = ring[(i+1)%ring.length];
        total += ((a.y-ring[0].y + (b.y-ring[0].y)) * (a.x-b.x))/2;
      }
      if (!Number.isFinite(total) || !total || (r.unit && r.unit!=="%"))
        fail("area","整体面积或占比单位无效。");
      for (const [i,a] of ring.entries()) {
        const b = ring[(i+1)%ring.length];
        if (ring.some(p => p!==a && p!==b && orient(a,b,p)*Math.sign(total)<=0) ||
            vertices.some(p => orient(a,b,p)*Math.sign(total)<-64*Number.EPSILON*Math.abs(total)))
          fail("area","整体须凸且包含全部部分区域顶点。");
      }
      const ratio = expected/Math.abs(total), value = s[r.key]/(r.unit==="%" ? 100 : 1);
      if (!Number.isFinite(value) || !(ratio<=1+1e-12) || Math.abs(ratio-value)>2e-9)
        fail("area",r.label+" 与两区域实际面积之比不一致。");
      continue;
    }
    if (Math.abs(expected - s[r.key]) > 2e-8 * Math.max(expected, scale, Math.abs(s[r.key])) + 2e-12)
      fail(
        "area",
        r.label +
          " 与填色轮廓不一致。按顶点实测 " +
          Number(expected.toPrecision(7)) +
          "，读数 " +
          Number(s[r.key].toPrecision(7)) +
          "。请核对边界，并用 area:" +
          JSON.stringify(r.area) +
          " 代替手写公式。",
      );
  }
}

function rateFields(model) {
  const rates = model.readings.filter((r) => r.rateOf != null);
  if (!rates.length) return rates;
  if (model.driver.discrete) fail("rate", "离散步数不能直接作为求导变量。");
  const fields = new Map(model.readings.map((r) => [r.key, r]));
  return rates.map((r) => {
    const state = fields.get(r.rateOf);
    if (!state || r.rateOf === r.key)
      fail("rate", r.label + " 的 rateOf 应指向另一个实际读数。");
    const factor = rateUnitScale(state.unit, r.unit, model.driver.unit);
    if (factor === null)
      fail("rate", r.label + " 的单位 " + r.unit + " 与 " + state.unit + " 对 " + model.driver.unit + " 的变化率不相容。");
    return { ...r, factor: factor ?? 1 };
  });
}

// One set of three frames serves all rates. At a playback limit, use a
// second-order inward difference. Never evaluate outside the control range.
function compareRates(model, rates, state, x, current, counts) {
  const c = model.driver;
  // A wider stencil can mistake ordinary audio frequencies for kinks.
  // Keep it fine enough for short-period signals, without going below
  // the representable spacing around a translated time coordinate.
  const measured = current ?? model.frame({ ...state, [c.key]: x }).measurements;
  const span = c.max - c.min;
  let h = Math.max(span * 5e-7, 2 * Number.EPSILON * Math.abs(x));
  // A large offset can hide small displacements in the last bits. Widen
  // the shared stencil just enough to resolve the stated speed.
  for (const r of rates) {
    const speed = Math.abs(measured[r.key] / r.factor);
    if (speed)
      h = Math.max(h, Math.min(span * 1e-5, (1e5 * Number.EPSILON * Math.abs(measured[r.rateOf])) / speed));
  }
  const side = x - h < c.min ? 1 : x + h > c.max ? -1 : 0;
  const xs = [x + (side - 1) * h, x + side * h, x + (side + 1) * h];
  const [left, middle, right] = xs;
  if (!(c.min <= left && left < middle && middle < right && right <= c.max))
    fail("rate", "驱动量范围过小，无法复核变化率。");
  const frames = xs.map((u) => (u === x ? measured : model.frame({ ...state, [c.key]: u }).measurements));
  for (const r of rates) {
    const k = r.rateOf;
    const a = frames[0][k],
      b = frames[1][k],
      d = frames[2][k];
    const l = (b - a) / (middle - left),
      u = (d - b) / (right - middle);
    const expected =
      side === 0
        ? (d - a) / (right - left)
        : side > 0
          ? l + ((l - u) * (middle - left)) / (right - left)
          : u + ((u - l) * (right - middle)) / (right - left);
    const observed = measured[r.key] / r.factor;
    const scale = Math.max(Math.abs(l), Math.abs(u), Math.abs(observed));
    const roundoff = (8 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b), Math.abs(d))) / h;
    // Do not infer a derivative across a kink or a numerically unresolved step.
    if (scale !== 0 && (roundoff > 1e-4 * scale || Math.abs(l - u) > 0.005 * scale)) continue;
    if (Math.abs(expected - observed) > 2e-5 * scale + roundoff)
      fail(
        "rate",
        c.key +
          "=" +
          Number(x.toPrecision(6)) +
          " 时，" +
          k +
          " 对 " +
          c.key +
          " 的变化率约 " +
          Number((expected * r.factor).toPrecision(6)) +
          (r.unit ?? "") +
          "，" +
          r.key +
          " 显示 " +
          Number(measured[r.key].toPrecision(6)) +
          (r.unit ?? "") +
          "。请核对导数、符号和单位。",
      );
    counts.set(r, counts.get(r) + 1);
  }
}

// The student's actual joint setting can be far from every authored preset.
// Reuse the measured centre frame, so a live readout costs only two probes.
export function checkCurrentRates(model, state, measurements) {
  const rates = rateFields(model);
  if (!rates.length) return [];
  const counts = new Map(rates.map((r) => [r, 0]));
  compareRates(model, rates, state, state[model.driver.key], measurements, counts);
  return rates.filter((r) => counts.get(r)).map((r) => r.label + " · 当前状态差分复核");
}

export function auditRates(model) {
  const rates = rateFields(model);
  if (!rates.length) return [];
  const { driver: c, defaults } = model;
  const totals = new Map(rates.map((r) => [r, 0]));
  // Vary a single secondary control at a time. With at most eight controls
  // this gives at most 15 settings, without a Cartesian product.
  const settings = [defaults];
  for (const k of model.controls)
    if (k !== c)
      for (const bound of [k.min, k.max])
        if (bound !== defaults[k.key]) settings.push({ ...defaults, [k.key]: bound });
  for (const state of settings) {
    const counts = new Map(rates.map((r) => [r, 0]));
    for (let i = 0; i < 24; i++) {
      // Deterministic jitter avoids sampling a periodic signal at one phase.
      const phase = 0.1 + 0.8 * (((i + 0.5) * 0.6180339887498949) % 1);
      compareRates(model, rates, state, c.min + ((c.max - c.min) * (i + phase)) / 24, null, counts);
    }
    for (const [r, n] of counts) {
      if (n < 12) fail("rate", r.label + " 的平滑样本不足，无法核验变化率。");
      totals.set(r, totals.get(r) + n);
    }
  }
  return rates.map((r) => r.label + " · " + totals.get(r) + " 处差分复核");
}

// A formula that samples smoothly can still be unrelated to the shaded face.
// Bind by explicit readout or an unambiguous matching name, never by colour,
// list index, or guessing that all areas must refer to the same polygon.
export function measuredRegions(input) {
  const regions = input.objects.filter((o) => o.type === "area" && !o.boundaries);
  const name = (s) =>
    (s ?? "")
      .normalize("NFKC")
      .replace(/\s/g, "")
      .replace(/(?:的)?(?:区域|面积|部分|多边形|area)$/i, "");
  const bindings = [];
  for (const r of input.readings) {
    if (r.overlap) continue;
    if (r.fractionOf) {
      const part = regions.find(o => o.shape===r.region), whole = regions.find(o => o.shape===r.fractionOf);
      if (!part || !whole || part===whole || part.show!=null || whole.show!=null ||
          JSON.stringify(r.area)!==JSON.stringify(part.points))
        fail("area","面积占比须绑定实际可见的两个区域。");
      bindings.push({...r, whole:whole.points});
      continue;
    }
    if (r.area) bindings.push(r);
    if (
      !r.area &&
      !/(?:面积|area)$/i.test(r.label) &&
      !/^(?:[mcdkμu]?m|[厘毫千]?米)(?:\^2|²|2)$/i.test(r.unit)
    )
      continue;
    const explicit = regions.filter((o) => o.readout === r.key);
    const inferred = regions.filter((o) => !o.readout && name(o.label) && name(o.label) === name(r.label));
    for (const o of explicit.length ? explicit : inferred.length === 1 ? inferred : []) {
      if (!r.area || JSON.stringify(o.points) !== JSON.stringify(r.area))
        bindings.push({ ...r, area: o.points });
    }
  }
  // A region may be drawn without any measurement. Check the topology of
  // visible outlines separately, without inventing an area for a readout.
  const measured = new Set(bindings.map(r => JSON.stringify(r.area)));
  for (const [index,o] of input.objects.entries()) {
    if (o.type === "area" && o.points?.length >= 4 && !measured.has(JSON.stringify(o.points))) {
      bindings.push({boundaryOnly:true, area:o.points, label:o.label || "objects[" + index + "]",index});
    }
  }
  return bindings;
}

// Check the finite stroke, not its unbounded supporting line. When no
// tangency was declared, keep the measurement as a hint: chords, offsets
// and radial construction lines can deliberately pass through a disk.
export function strokeContacts(objects, hints = false) {
  const findings = [];
  const rims = objects.filter(o => o.type === "circle" || o.type === "wheel");
  for (const line of objects) {
    if (!line.tangentTo && (!hints || !["line", "rod", "band", "rope", "ray"].includes(line.type))) continue;
    const [a, b] = line.nodes;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const required = new Set(line.tangentTo);
    for (const rim of rims) {
      const center = rim.refs[0], forced = required.has(center);
      if (!forced && (!hints || findings.length >= 8)) continue;
      const c = rim.nodes[0];
      const eps = 1e-7 * rim.r + 64 * Number.EPSILON * Math.max(len, Math.abs(c.x), Math.abs(c.y));
      const along = ((c.x - a.x) * dx + (c.y - a.y) * dy) / len;
      const normal = Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / len;
      const tangent = len > eps && Math.abs(normal - rim.r) <= eps && along >= -eps && along <= len + eps;
      if (forced) {
        if (!tangent)
          fail("tangency", line.refs.join("–") + " 与 " + center +
            " 不相切。请检查半径垂直于切线，且垂足在线段上。");
        required.delete(center);
      }
      if (!hints || findings.length >= 8 || !(len > eps)) continue;
      const start = Math.hypot(a.x - c.x, a.y - c.y);
      const end = Math.hypot(b.x - c.x, b.y - c.y);
      if (!tangent && Math.min(Math.abs(start - rim.r),Math.abs(end - rim.r)) > eps) continue;
      const nearest = along < 0 ? start : along > len ? end : normal;
      findings.push({
        segment: line.refs, center, radius: Number(rim.r.toPrecision(7)),
        nearest: Number(nearest.toPrecision(7)),
        relation: tangent ? "相切" : nearest < rim.r - eps ? "进入圆内" : "端点接触但不相切",
      });
    }
    if (required.size) fail("tangency", "切线所指圆未显示，检查对象可见范围。");
  }
  return findings;
}
