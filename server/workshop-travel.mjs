import { anchor, railCoordinates } from "../labs/joints.mjs";

// Certify an entire authored interval, including between all display samples.
// Project into rail coordinates, reversing both axes for the minus branch.
// A drive pin on a chain of rigid hinges is an affine root plus a sum of
// constant-length, uniformly rotating vectors on each interval.
const rad = Math.PI / 180,
  tau = Math.PI * 2,
  eps = 1e-10;
function orbit(frames, i, j, parents) {
  const a = frames[i].poses,
    b = frames[i + 1].poses;
  const rail = j.kind === "rocker" ? [...anchor(a[j.base], ...j.on), 1, 1, 0] : a[j.base];
  const turns = [];
  let id = j.driver,
    [u, v] = j.driveAt;
  for (;;) {
    const link = parents.get(id);
    if (link?.kind === "bar" || link?.rod !== undefined)
      throw new RangeError("不能把闭链的输出再次用作另一根连杆的驱动，请使用独立驱动点");
    const [, , w, h, angle] = a[id];
    if (w !== b[id][2] || h !== b[id][3]) throw new RangeError("驱动件和它的支承件要保持固定尺寸");
    const [px, py] = link?.at ?? [0, 0];
    const dx = ((u - px) * w) / 2,
      dy = ((v - py) * h) / 2;
    const length = Math.hypot(dx, dy);
    if (length)
      turns.push({
        length,
        phase: Math.atan2(dy, dx) + (angle - rail[4]) * rad,
        rate: (b[id][4] - angle) * rad,
      });
    if (!link || link.kind === "slide") break;
    id = link.base;
    [u, v] = link.on;
  }
  const [x, y] = railCoordinates(rail, a[id]),
    [x1, y1] = railCoordinates(rail, b[id]);
  // Merge co-rotating terms, including exactly cancelling offsets.
  const frequencies = new Map();
  for (const { length, phase, rate } of turns) {
    const [u, v] = frequencies.get(rate) ?? [0, 0];
    frequencies.set(rate, [u + length * Math.cos(phase), v + length * Math.sin(phase)]);
  }
  const [dx, dy] = frequencies.get(0) ?? [0, 0];
  frequencies.delete(0);
  const waves = Array.from(frequencies, ([rate, [u, v]]) => ({
    rate,
    phase: Math.atan2(v * j.sign, u * j.sign),
    length: Math.hypot(u, v),
  }));
  return { x: j.sign * (x + dx), y: j.sign * (y + dy), vx: j.sign * (x1 - x), vy: j.sign * (y1 - y), waves };
}
function cosine(phase, rate, lo, hi) {
  const a = phase + rate * lo,
    b = phase + rate * hi;
  const left = Math.min(a, b),
    right = Math.max(a, b),
    u = Math.cos(left),
    v = Math.cos(right);
  const crest = Math.ceil(left / tau) * tau <= right;
  const trough = Math.ceil((left - Math.PI) / tau) * tau + Math.PI <= right;
  return [trough ? -1 : Math.min(u, v), crest ? 1 : Math.max(u, v)];
}
function projection(start, velocity, waves, offset, lo, hi) {
  const a = start + velocity * lo,
    b = start + velocity * hi;
  let min = Math.min(a, b),
    max = Math.max(a, b);
  for (const w of waves) {
    const [l, h] = cosine(w.phase - offset, w.rate, lo, hi);
    min += l * w.length;
    max += h * w.length;
  }
  return [min, max];
}

// At a rail stop, separately bounding the horizontal and vertical projections
// can miss an exact equality. Bound squared distance directly, retaining the
// correlated sin² + cos² terms of each rotating vector.
function distanceRange({ x, y, vx, vy, waves }, stop, lo, hi) {
  x -= stop;
  const norm = (t) => (x + t * vx) ** 2 + (y + t * vy) ** 2;
  const speed = vx * vx + vy * vy;
  const t = speed ? Math.min(hi, Math.max(lo, -(x * vx + y * vy) / speed)) : lo;
  let min = norm(t),
    max = Math.max(norm(lo), norm(hi));
  function add(scale, phase, rate, linear = false) {
    const [l, h] = cosine(phase, rate, lo, hi);
    min += scale * (linear ? Math.min(lo * l, hi * l) : l);
    max += scale * (linear ? Math.max(lo * h, hi * h) : h);
  }
  for (const [i, w] of waves.entries()) {
    min += w.length ** 2;
    max += w.length ** 2;
    add(2 * w.length * Math.hypot(x, y), w.phase - Math.atan2(y, x), w.rate);
    if (speed) add(2 * w.length * Math.sqrt(speed), w.phase - Math.atan2(vy, vx), w.rate, true);
    for (let k = 0; k < i; k++) {
      const z = waves[k];
      add(2 * w.length * z.length, w.phase - z.phase, w.rate - z.rate);
    }
  }
  return [min, max];
}

// A fixed-axis crank traces one circle. The squared distance to the
// second fixed pivot is a single sinusoid, so these interval bounds include
// its true extrema even on a partial turn or a multi-turn sweep.
function rockerLengths(frames, joint, parents, fullTurn) {
  const p = frames[0].poses[joint.part];
  const radius = Math.hypot(p[2] * joint.at[0], p[3] * joint.at[1]);
  let dmin = Infinity,
    dmax = 0;
  for (let i = 0; i < frames.length - 1; i++) {
    const motion = orbit(frames, i, joint, parents);
    if (fullTurn && motion.waves.length === 1) {
      const base = Math.hypot(motion.x, motion.y),
        crank = motion.waves[0].length;
      dmin = Math.abs(base - crank);
      dmax = base + crank;
      break;
    }
    const [s, t] = distanceRange(motion, 0, 0, 1);
    dmin = Math.min(dmin, Math.sqrt(Math.max(0, s)));
    dmax = Math.max(dmax, Math.sqrt(Math.max(0, t)));
  }
  if (dmin < 1e-7) throw new RangeError("驱动销经过摇杆支点，装配方向不唯一");
  return { low: Math.max(dmax - radius, radius - dmin), high: radius + dmin };
}

export function checkTravel(frames, joints, fullTurn = false) {
  const parents = new Map(joints.map((j) => [j.part, j]));
  for (const joint of joints) {
    if (joint.rod === undefined) continue;
    const length = frames[0].poses[joint.rod][2];
    if (joint.kind === "rocker") {
      const { low, high } = rockerLengths(frames, joint, parents, fullTurn);
      if (length < low - eps || length > high + eps) throw new RangeError("中间姿态两圆不相交，摇杆够不到连杆");
      continue;
    }
    const half = frames[0].poses[joint.base][2] / 2;
    let budget = 16384;
    for (let i = 0; i < frames.length - 1; i++) {
      const motion = orbit(frames, i, joint, parents);
      const { x, y, vx, vy, waves } = motion;
      const prefix = "第 " + (i + 1) + " 到 " + (i + 2) + " 步之间，";
      function certify(lo, hi, depth) {
        if (depth > 36 || --budget < 0)
          throw new RangeError(prefix + "无法确认连杆全程可达，请调整杆长或导轨行程");
        const [yl, yh] = projection(y, vy, waves, Math.PI / 2, lo, hi);
        const far = Math.max(Math.abs(yl), Math.abs(yh));
        const near = yl <= 0 && yh >= 0 ? 0 : Math.min(Math.abs(yl), Math.abs(yh));
        if (near > length + eps) throw new RangeError(prefix + "连杆够不到导轨，请加长连杆或靠近驱动轴");
        if (far <= length + eps) {
          const [xl, xh] = projection(x, vx, waves, 0, lo, hi);
          const low = xl + Math.sqrt(Math.max(0, length * length - far * far));
          const high = xh + Math.sqrt(Math.max(0, length * length - near * near));
          if (low > half + eps || high < -half - eps)
            throw new RangeError(prefix + "滑块超出导轨行程，请延长或移动导轨");
          // For the positive branch a stop to the right must lie outside
          // the drive circle, and a left stop ahead of x must lie inside it.
          const right =
            high <= half + eps ||
            (xh <= half + eps && distanceRange(motion, half, lo, hi)[0] >= (length - eps) ** 2);
          const left = low >= -half - eps || distanceRange(motion, -half, lo, hi)[1] <= (length + eps) ** 2;
          if (left && right) return;
        }
        const mid = (lo + hi) / 2;
        let a = x + mid * vx,
          b = y + mid * vy;
        for (const w of waves) {
          const angle = w.phase + mid * w.rate;
          a += w.length * Math.cos(angle);
          b += w.length * Math.sin(angle);
        }
        if (Math.abs(b) > length + eps) throw new RangeError(prefix + "连杆够不到导轨，请加长连杆或靠近驱动轴");
        if (Math.abs(a + Math.sqrt(Math.max(0, length * length - b * b))) > half + eps)
          throw new RangeError(prefix + "滑块超出导轨行程，请延长或移动导轨");
        certify(lo, mid, depth + 1);
        certify(mid, hi, depth + 1);
      }
      certify(0, 1, 0);
    }
  }
}

// Optional correction for an unscaled illustration only. For an isolated
// rotating input, q = x + r cos t + sqrt(L² - (y + r sin t)²). Differentiating
// shows every interior extremum satisfies y+r sin t = ±L sin t. Also check
// tangencies, both endpoints and the degenerate L=r case. No sampled padding.
function strokeBounds(m, L) {
  const { x, y, vx, vy, waves } = m;
  const output = [];
  const add = (a, b) => {
    if (Math.abs(b) > L + 1e-9) throw new RangeError("连杆够不到导轨");
    output.push(a + Math.sqrt(Math.abs(L - Math.abs(b)) < 1e-12 ? 0 : Math.max(0, L * L - b * b)));
  };
  if (!waves.length) {
    const st = (t) => add(x + t * vx, y + t * vy);
    st(0);
    st(1);
    if (vy)
      for (const sign of [-1, 1]) {
        const t = ((sign * L * vx) / Math.hypot(vx, vy) - y) / vy;
        if (t > 0 && t < 1) st(t);
      }
  } else {
    const { phase, rate, length: r } = waves[0];
    const lo = Math.min(phase, phase + rate),
      hi = Math.max(phase, phase + rate);
    const evaluate = (t) => add(x + r * Math.cos(t), y + r * Math.sin(t));
    evaluate(lo);
    evaluate(hi);
    for (const u of [-1, 0, 1, y / (L - r), y / (-L - r), (L - y) / r, (-L - y) / r]) {
      if (!(Math.abs(u) <= 1)) continue;
      const t = Math.asin(u);
      for (const a of [t, Math.PI - t]) if (a + Math.ceil((lo - a) / tau) * tau <= hi) evaluate(a);
    }
  }
  return Math.max(...output.map(Math.abs));
}
export function sizeIllustration(frames, joints, fullTurn = false) {
  const parents = new Map(joints.map((j) => [j.part, j]));
  const widths = new Map();
  const expand = (id, required) => {
    const old = frames[0].poses[id][2];
    if (required <= old + eps) return;
    const width = Math.ceil((required - eps) * 1000) / 1000;
    if (width > 100) throw new RangeError("修正后的长度超出画布");
    widths.set(id, Math.max(widths.get(id) ?? 0, width));
  };
  for (const j of joints) {
    if (j.kind === "rocker") {
      const { low, high } = rockerLengths(frames, j, parents, fullTurn);
      const original = frames[0].poses[j.rod][2];
      if (original > high + eps || low + 0.001 > high) return null;
      if (original < low - eps) expand(j.rod, low + 0.001);
      continue;
    }
    if (j.kind !== "slide") continue;
    if (j.rod === undefined) {
      for (const f of frames)
        expand(j.base, 2 * Math.abs(railCoordinates(f.poses[j.base], f.poses[j.part])[0]));
      continue;
    }
    const motions = [];
    for (let i = 0; i < frames.length - 1; i++) {
      const m = orbit(frames, i, j, parents);
      // Leave complex compound drives and authored dimensions untouched.
      if (m.waves.length > 1 || (m.waves.length && (m.vx || m.vy)) || parents.get(j.driver)?.kind === "slide")
        return null;
      motions.push(m);
    }
    let length = frames[0].poses[j.rod][2];
    for (const { y, vy, waves } of motions) {
      const [low, high] = projection(y, vy, waves, Math.PI / 2, 0, 1);
      const needed = Math.max(Math.abs(low), Math.abs(high));
      // One authored grid unit above an otherwise singular tangent.
      if (needed > length + eps) expand(j.rod, needed + 0.001);
    }
    length = widths.get(j.rod) ?? length;
    for (const m of motions) expand(j.base, 2 * strokeBounds(m, length));
  }
  return widths;
}
