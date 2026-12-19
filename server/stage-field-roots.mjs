// On a horizontal line through all sources, the only nonzero component is
// Ex (charges) or By (wires). On each open interval between singularities,
// multiplying by the common denominator gives a polynomial of degree <= 8.
// Count *distinct* real roots before approximating any of them. A sign sweep
// alone loses tangencies, clustered roots, and roots outside the viewport.
const abs = (v) => v < 0n ? -v : v;
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

// Keep decimal input exact during polynomial construction and Sturm counts.
function scaled(values) {
  const pairs = values.map((x) => {
    const [mantissa, exp = "0"] = String(x).split("e");
    const places = (mantissa.split(".")[1]?.length ?? 0) - Number(exp);
    return [BigInt(mantissa.replace(".", "")), places];
  });
  const digits = Math.max(0, ...pairs.map(([, p]) => p));
  return {
    unit: 10n ** BigInt(digits),
    terms: pairs.map(([value, p]) => value * 10n ** BigInt(digits - p)),
  };
}

// Coefficients are in ascending order. Normalize only by positive factors.
function primitive(a) {
  while (a.length && !a.at(-1)) a.pop();
  const divisor = a.reduce((d, v) => gcd(d, abs(v)), 0n);
  return divisor > 1n ? a.map((v) => v / divisor) : a;
}

function numerator(xs, weights, charges, region) {
  const sum = [];
  for (const [i, weight] of weights.entries()) {
    // E_x / k = Σ q sign(dx)/dx², B_y / (μ0/2π) = Σ I/dx.
    let t = [charges && i >= region ? -weight : weight];
    for (const [j, x] of xs.entries()) {
      if (i === j) continue;
      for (let p = 0; p < (charges ? 2 : 1); p++) {
        const a = t;
        t = Array.from({ length: a.length + 1 }, (_, k) => (a[k - 1] ?? 0n) - x * (a[k] ?? 0n));
      }
    }
    t.forEach((v, k) => sum[k] = (sum[k] ?? 0n) + v);
  }
  return primitive(sum);
}

const derivative = (poly) => poly.slice(1).map((v, k) => v * BigInt(k + 1));
function sturm(poly) {
  const seq = [poly];
  let a = poly, b = primitive(derivative(poly));
  while (b.length) {
    seq.push(b);
    if (b.length === 1) break;
    const lead = b.at(-1);
    while (a.length >= b.length) {
      const factor = a.at(-1) * (lead > 0n ? 1n : -1n), shift = a.length - b.length;
      a = primitive(a.map((v, k) => v * abs(lead) - factor * (b[k - shift] ?? 0n)));
    }
    [a, b] = [b, a.map((v) => -v)];
  }
  return seq;
}

function signAt(poly, num, den) {
  let value = poly.at(-1), power = den;
  for (let k = poly.length - 2; k >= 0; k--) {
    value = value * num + poly[k] * power;
    power *= den;
  }
  return value > 0n ? 1 : value < 0n ? -1 : 0;
}

// At an exact root (including a multiple root) take one-sided signs from
// the first nonzero derivative. Both child intervals exclude the midpoint.
function variations(seq, n, d) {
  let left = 0, right = 0, l = 0, r = 0, root = false;
  for (let i = 0; i < seq.length; i++) {
    let poly = seq[i], order = 0, sign = signAt(poly, n, d);
    if (i === 0) root = !sign;
    while (!sign) {
      poly = derivative(poly);
      order++;
      sign = signAt(poly, n, d);
    }
    const prev = order % 2 ? -sign : sign;
    if (l && l !== prev) left++;
    if (r && r !== sign) right++;
    l = prev;
    r = sign;
  }
  return { left, right, root };
}

export function axisZeros({ kind, sources }) {
  const byX = [...sources].sort((a, b) => a.x - b.x);
  const axisY = byX[0].y;
  if (byX.some((s) => s.y !== axisY)) return { axisY: null, roots: [], complete: false };
  const charges = kind === "charges", key = charges ? "q" : "current";
  const { terms: xs, unit } = scaled(byX.map((s) => s.x));
  const { terms: weights } = scaled(byX.map((s) => s[key]));
  const roots = [];
  let complete = true;
  function record(x, lo, hi) {
    // Substitute the numerical candidate into the original signed equation.
    // If machine precision cannot separate roots from each other or a pole,
    // keep only verified candidates and explicitly withdraw completeness.
    const clean = Number(x.toPrecision(15));
    if (Math.abs(clean - x) <= 16 * Number.EPSILON * Math.abs(x)) x = clean;
    let sum = 0, total = 0;
    for (const s of byX) {
      const dx = x - s.x;
      const term = s[key] / dx / (charges ? Math.abs(dx) : 1);
      sum += term;
      total += Math.abs(term);
    }
    if (!(x > lo && x < hi && total > 0 && Number.isFinite(total) && Math.abs(sum) <= 1e-10 * total) ||
      (roots.length && x <= roots.at(-1))) {
      complete = false;
    } else roots.push(x);
  }

  for (let region = 0; region <= xs.length; region++) {
    const poly = numerator(xs, weights, charges, region);
    if (!poly.length) { complete = false; continue; }
    if (poly.length === 1) continue;
    const seq = sturm(poly);
    // Strict Cauchy bound in the scaled coordinate.
    let bound = 2n + abs(xs[0]) + abs(xs.at(-1));
    for (const a of poly) {
      const b = 2n + abs(a) / abs(poly.at(-1));
      if (b > bound) bound = b;
    }
    const start = xs[region - 1] ?? -bound, end = xs[region] ?? bound;
    const lo = byX[region - 1]?.x ?? -Infinity, hi = byX[region]?.x ?? Infinity;
    const asNumber = (n, d) => Number(n) / Number(unit * d);
    function isolate(a, b, d, va, vb, depth) {
      const count = va - vb;
      if (!count) return;
      if (depth > 224 || count < 0) { complete = false; return; }
      const m = a + b, next = 2n * d;
      const x = asNumber(m, next);
      if (count === 1 && Math.abs(asNumber(b - a, d)) <= Number.EPSILON * Math.abs(x)) {
        record(x, lo, hi);
        return;
      }
      const v = variations(seq, m, next);
      isolate(2n * a, m, next, va, v.left, depth + 1);
      if (v.root) record(x, lo, hi);
      isolate(m, 2n * b, next, v.right, vb, depth + 1);
    }
    const startV = variations(seq, start, 1n).right, endV = variations(seq, end, 1n).left;
    if (start < 0n && end > 0n) {
      const zero = variations(seq, 0n, 1n);
      isolate(start, 0n, 1n, startV, zero.left, 0);
      if (zero.root) record(0, lo, hi);
      isolate(0n, end, 1n, zero.right, endV, 0);
    } else isolate(start, end, 1n, startV, endV, 0);
  }
  return { axisY, roots, complete };
}
