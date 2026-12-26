// Read the graph the learner can manipulate. A query names a measurement,
// never an expression, a tool, an alternate model or a replacement formula.
import { onGrid, stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { orderConstruction, orderReadings } from "../labs/stage-order.mjs";
import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";

const MAX_QUERIES = 6,
  MAX_FRAMES = 3200,
  MAX_TURNS = 18,
  MAX_INTERVALS = 8;
const EPS = Number.EPSILON;
const midpoint = (a, b) => a + (b - a) / 2;
const near = (a, b) => Math.abs(a - b) <= 8 * EPS * Math.max(Math.abs(a), Math.abs(b));
function requireResolved(ok) {
  if (!ok) throw new RangeError("无法可靠定位这一段的数值。");
}

function settings(model, row) {
  if (!row || typeof row.read !== "string" || !["at", "max", "min", "above", "below", "atLeast", "atMost"].includes(row.op))
    return;
  const field = model.readings.find((r) => r.key === row.read);
  const c = model.driver;
  if (!c.discrete && ["atLeast","atMost"].includes(row.op)) return;
  if (!field || (row.unit !== undefined && row.unit !== ((row.op === "at" ? c : field).unit ?? ""))) return;
  if (row.op === "min" || row.op === "max") {
    if (row.value != null) return;
  } else if (!Number.isFinite(row.value)) return;
  if (row.op === "at" && (row.value < c.min || row.value > c.max)) return;
  const fixed = Object.fromEntries(model.controls.filter((k) => k !== c).map((k) => [k.key, k.value]));
  return {
    read: field.key,
    op: row.op,
    unit: field.unit ?? "",
    driver: c.key,
    driverUnit: c.unit ?? "",
    ...(Object.keys(fixed).length && { fixed }),
    approximate: true,
  };
}

function grid(c, n) {
  const xs = Array.from({ length: n + 1 }, (_, i) => (i === n ? c.max : c.min + (c.max - c.min) * (i / n)));
  requireResolved(xs.every((x, i) => !i || x > xs[i - 1]));
  return xs;
}

// Tiny on/off windows can lie between both grids. Use authored numeric
// constants and preset positions as additional *probes*, never as roots.
// Every probe is evaluated by the same compiler as an ordinary frame.
function probes(model, observed, critical) {
  const c = model.driver;
  // Direct observations (even of another reading on the same frame) and
  // certification samples take precedence over optional literal hints.
  const hints = new Set([c.value, ...observed]);
  for (const turns of critical.values()) for (const x of turns) hints.add(x);
  const budget = hints.size + 36;
  function consider(n) {
    if (hints.size < budget && Number.isFinite(n) && n > c.min && n < c.max) hints.add(n);
  }
  for (const k of model.controls) consider(k.value);
  for (const s of (model.input.stops ?? []).slice(0, 8)) consider(s.set?.[c.key]);
  const expressions = [
    ...model.readings.map(r => r.expr),
    ...(model.input.values ?? []).map(r => r.expr),
    ...(model.input.checks ?? []).flatMap(r => [r.left, r.right]),
  ];
  for (const expr of expressions) {
    if (typeof expr !== "string") continue;
    const tokens = expr.match(/[A-Za-z]\w*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[^\s]/g) ?? [];
    for (let i = 0; i < tokens.length; i++) {
      const n = Number(tokens[i]);
      if (!Number.isFinite(n)) continue;
      consider(n);
      consider(-n);
      if (tokens[i + 1] === "/") {
        const ratio = n / Number(tokens[i + 2]);
        consider(ratio);
        consider(-ratio);
      }
    }
  }
  const mesh = new Set([...grid(c, 160), ...hints]);
  const ordered = [...mesh].sort((a, b) => a - b);
  for (let i = 1; i < ordered.length; i++) {
    if (hints.has(ordered[i - 1]) || hints.has(ordered[i])) mesh.add(midpoint(ordered[i - 1], ordered[i]));
  }
  return [...mesh].sort((a, b) => a - b);
}

// Search both sides of sampled turns. A narrow dip can contain two crossings
// even when no point of the primary mesh lies inside the requested interval.
function turningPoint(a, b, cost) {
  const k = (Math.sqrt(5) - 1) / 2;
  let x = b - k * (b - a),
    z = a + k * (b - a);
  for (let i = 0; i < 72 && a < x && x < z && z < b; i++) {
    if (cost(x) <= cost(z)) {
      b = z;
      z = x;
      x = b - k * (b - a);
    } else {
      a = x;
      x = z;
      z = a + k * (b - a);
    }
  }
  return cost(x) <= cost(z) ? x : z;
}

function profile(c, mesh, y, critical = []) {
  const xs = new Set([...mesh, ...critical]);
  const direction = (a, b) => (near(y(a), y(b)) ? 0 : Math.sign(y(b) - y(a)));
  let count = 0;
  function add(a, b, sign, anchor) {
    if (!sign) return;
    requireResolved(++count <= MAX_TURNS);
    const cost = (x) => sign * y(x);
    const t = turningPoint(a, b, cost);
    if (cost(t) < cost(anchor)) xs.add(t);
  }
  // Include basins whose sampled minimum/maximum is a domain endpoint.
  add(mesh[0], mesh[1], direction(mesh[0], mesh[1]), mesh[0]);
  for (let i = 1; i < mesh.length - 1; i++) {
    const [a, x, b] = [mesh[i - 1], mesh[i], mesh[i + 1]];
    const before = direction(a, x),
      after = direction(x, b);
    if (before !== after) add(a, b, after || -before, x);
  }
  add(mesh.at(-2), mesh.at(-1), -direction(mesh.at(-2), mesh.at(-1)), mesh.at(-1));
  const knots = [...xs].sort((a, b) => a - b);
  return { knots, checks: grid(c, 173), y, critical };
}

function extremum({ knots, checks, y }, op) {
  const sign = op === "max" ? 1 : -1;
  const at = knots.reduce((a, b) => (sign * (y(b) - y(a)) > 0 ? b : a));
  const value = y(at);
  requireResolved(checks.every((x) => sign * (y(x) - value) <= 0 || near(y(x), value)));
  return { at, value };
}

function ranges({ knots, checks, y, critical }, op, threshold) {
  const lo = knots[0],
    hi = knots.at(-1);
  const span = hi - lo;
  const sign = op === "above" ? 1 : -1;
  const residual = (x) => sign * (y(x) - threshold);
  const scale = Math.max(Math.abs(threshold), ...knots.map((x) => Math.abs(y(x))));
  const delta = span * 1e-6;
  function equals(x) {
    const error = Math.abs(residual(x));
    if (near(y(x), threshold)) return true;
    if (error > 64 * EPS * scale) return false;
    // At e.g. sin(pi), account for the local error in the argument. A
    // remote spike must not erase a genuinely nonzero small plateau.
    const a = Math.max(lo, x - delta),
      b = Math.min(hi, x + delta);
    const slope = (z) => Math.abs((y(x) - y(z)) / (x - z));
    const rate = x === a ? slope(b) : x === b ? slope(a) : Math.min(slope(a), slope(b));
    return error <= 8 * EPS * Math.max(Math.abs(x), span) * rate;
  }
  const inside = (x) => residual(x) > 0 && !equals(x);
  function boundary(a, b, left) {
    const turns = critical.filter((t) => (a <= t && t <= b) || near(a, t) || near(b, t));
    for (let i = 0; i < 70; i++) {
      const x = midpoint(a, b);
      if (x === a || x === b) break;
      const positive = residual(x) > 0;
      if (positive === left) a = x;
      else b = x;
    }
    const x = Math.abs(residual(a)) <= Math.abs(residual(b)) ? a : b;
    // A step can cross a threshold without ever taking that value. Do not
    // report a fabricated root. Only use an unambiguous representable switch.
    const h = Math.min(delta, 32 * (b - a));
    const variation = Math.max(
      Math.abs(y(a) - y(Math.max(lo, a - h))),
      Math.abs(y(b) - y(Math.min(hi, b + h))),
    );
    const change = Math.abs(y(a) - y(b));
    if (!near(y(a), y(b)) && (change > 8 * variation || change > 1e-8 * scale)) {
      const candidates = [a, b].filter(
        (t) => t === lo || t === hi || knots.includes(t) || +t.toPrecision(12) === t,
      );
      requireResolved(candidates.length === 1);
      return { x: candidates[0], closed: inside(candidates[0]) };
    }
    // A steep continuous crossing may lie between adjacent doubles: neither
    // endpoint can evaluate to the target even after bisection converges.
    requireResolved(equals(x) || (near(a, b) && change <= variation));
    // Float rounding creates an artificial plateau around a tangent root.
    // Only coalesce it when algebra independently places the turn here.
    const tangent = turns.filter((t) => Math.abs(x - t) < span * 1e-7 && y(t) === threshold);
    if (tangent.length === 1) return { x: tangent[0], closed: false };
    return { x, closed: false };
  }
  const intervals = [];
  function finish(a, b) {
    if (a.x === b.x && !(a.closed && b.closed)) return;
    requireResolved(intervals.length < MAX_INTERVALS && a.x <= b.x && inside(midpoint(a.x, b.x)));
    intervals.push({ from: a.x, to: b.x, leftClosed: a.closed, rightClosed: b.closed });
  }
  let left = inside(lo);
  let start = left && { x: lo, closed: true };
  for (let i = 1; i < knots.length; i++) {
    const right = inside(knots[i]);
    if (left === right) continue;
    const end = boundary(knots[i - 1], knots[i], left);
    if (left) finish(start, end);
    else start = end;
    left = right;
  }
  if (left) finish(start, { x: hi, closed: true });
  // Independent mesh. Reject a missed island or hole instead of reporting
  // a partial interval set as complete.
  for (const x of checks) {
    const included = intervals.some(
      (r) => (x > r.from || (x === r.from && r.leftClosed)) && (x < r.to || (x === r.to && r.rightClosed)),
    );
    requireResolved(included === inside(x));
  }
  return { threshold, intervals };
}

// Reduce each producer once, in the same dependency order as stageCompiler.
// The exact cubic parser consumes canonical rational terms. Reducing after
// every node keeps repeated references bounded, even in a deep DAG.
const algebra = polynomialTools();
function polynomials(model) {
  const expressions = new Map([[model.driver.key, "x"]]);
  const coefficients = new Map();
  const literal = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]\w*/g;
  function bind(key, raw) {
    try {
      const expr = String(raw).replace(literal, (token, i, text) => {
        if (/^[A-Za-z]/.test(token)) {
          // Never substitute a scalar for a primitive call of the same name.
          const source = expressions.get(token);
          requireResolved(
            source &&
              !text
                .slice(i + token.length)
                .trimStart()
                .startsWith("("),
          );
          return "(" + source + ")";
        }
        if (!/[eE]/.test(token)) return token;
        const [n, d] = algebra.decimal(token);
        return "(" + n + "/" + d + ")";
      });
      const descending = algebra.parse(expr).map(algebra.read);
      const terms = [...descending].reverse();
      while (terms.length > 1 && terms.at(-1)[0] === 0n) terms.pop();
      const values = terms.map(algebra.number);
      requireResolved(values.every(Number.isFinite));
      const canonical =
        terms
          .map(([n, d]) => n + (d === 1n ? "" : "/" + d))
          .map((t, i) => (!i || t === "0" ? t : t + "*x^" + i))
          .filter((t) => t !== "0")
          .join("+") || "0";
      expressions.set(key, canonical);
      coefficients.set(key, { values, descending });
    } catch {
      /* unsupported or too large for an exact certificate */
    }
  }
  for (const c of model.controls) if (c !== model.driver) bind(c.key, c.value);
  const { values = [], points } = model.input;
  for (const p of orderConstruction(values, points)) {
    if (!points.includes(p)) bind(p.key, p.expr);
    else if (p.between) {
      for (const axis of ["_x", "_y"]) {
        const [a, b] = p.between.map((id) => id + axis);
        bind(p.id + axis, a + "+(" + b + "-" + a + ")*(" + (p.ratio ?? 0.5) + ")");
      }
    }
  }
  for (const r of orderReadings(model.readings)) {
    if (!r.distance && !r.area && !r.overlap && r.expr !== r.key) bind(r.key, r.expr);
  }
  return coefficients;
}

function certify(model, measure, tasks) {
  const critical = new Map();
  if (!tasks.some(Boolean)) return critical;
  const coefficients = polynomials(model);
  const probes = grid(model.driver, 11);
  for (const row of tasks.filter(Boolean)) {
    const poly = coefficients.get(row.read);
    if (!poly) continue;
    const { values: terms, descending } = poly;
    try {
      const consistent = probes.every((x) => {
        const expected = terms.reduceRight((s, n) => s * x + n, 0);
        const actual = measure(x, row.read);
        const scale = terms.reduceRight((s, n) => s * Math.abs(x) + Math.abs(n), 0);
        return (
          Number.isFinite(expected) &&
          Math.abs(actual - expected) <=
            1e-10 * Math.max(Math.abs(actual), Math.abs(expected)) + 32 * EPS * scale
        );
      });
      if (!consistent) continue;
      row.polynomialAscending = terms;
      if (!critical.has(row.read))
        critical.set(
          row.read,
          algebra
            .critical(descending)
            .map((r) => r.x)
            .filter((x) => x > model.driver.min && x < model.driver.max),
        );
    } catch {
      /* an undefined sample cannot certify a polynomial */
    }
  }
  return critical;
}

// Enumerate only reachable settings. Never interpolate between integers or
// report an optimum from a truncated search. A predecessor is a counterexample
// to any earlier threshold claim when the qualifying run is the first one.
function discreteQueries(c, tasks, queries, measure) {
  const ticks = Math.round((c.max - c.min) / c.step);
  const out = [];
  for (const [i, task] of tasks.entries()) {
    if (!task) continue;
    try {
      const { read, op } = task;
      const threshold = queries[i].value;
      const info = { ...task, discrete: true, step: c.step };
      if (op === "at") {
        const at = onGrid(c, threshold);
        if (near(at, threshold)) out.push({ ...info, at, value: measure(at, read) });
        continue;
      }
      if (ticks < 1 || ticks > 1024) continue;
      const xs = Array.from({ length:ticks+1 }, (_,k) => onGrid(c, c.min + k*c.step));
      if (!xs.every((x,k) => !k || x > xs[k-1]) || !near(xs.at(-1), c.max)) continue;
      const rows = xs.map(at => ({ at, value: measure(at, read) }));
      const summary = { ...info, enumerated:rows.length };
      if (op === "min" || op === "max") {
        const sign = op === "min" ? -1 : 1;
        const best = rows.reduce((a,b) => sign*(a.value-b.value) >= 0 ? a : b);
        out.push({ ...summary, ...best });
        continue;
      }
      const direction = op === "above" || op === "atLeast" ? 1 : -1;
      const inclusive = op === "atLeast" || op === "atMost";
      const matches = ({value}) => {
        const d = direction * (value - threshold);
        const noise = 16 * EPS * Math.max(Math.abs(value), Math.abs(threshold));
        return Math.abs(d) <= noise ? inclusive : d > 0;
      };
      const runs = [];
      for (let k=0; k<rows.length; k++) {
        if (!matches(rows[k])) continue;
        const start = k;
        while (k+1 < rows.length && matches(rows[k+1])) k++;
        runs.push({
          first: rows[start], last: rows[k],
          ...(start && { before: rows[start-1] }), ...(k<ticks && { after: rows[k+1] }),
        });
      }
      if (runs.length <= MAX_INTERVALS) out.push({ ...summary, threshold, runs });
    } catch {
      // An undefined tick breaks the completeness guarantee for this reading.
    }
  }
  return out;
}

// Later searches can expose a missed peak or a failed constraint in an
// earlier scan. Do not return conflicting evidence from the same graph.
function agreesWithFrames(result, frames) {
  if (result.op === "at") return true;
  for (const [x, frame] of frames) {
    const y = frame?.[result.read];
    if (!Number.isFinite(y)) return false;
    if (result.op === "max" || result.op === "min") {
      if (near(y, result.value)) continue;
      if (result.op === "max" ? y > result.value : y < result.value) return false;
    } else {
      if (near(y, result.threshold) || result.intervals.some(r => near(x, r.from) || near(x, r.to))) continue;
      const covered = result.intervals.some(r => x > r.from && x < r.to);
      if (covered !== (result.op === "above" ? y > result.threshold : y < result.threshold)) return false;
    }
  }
  return true;
}

// Invalid or unresolved queries are absent. Sampling alone cannot certify
// the absence of a short-lived event between two probes.
export function queryStage(verified, queries) {
  if (
    !Array.isArray(queries) ||
    !queries.length ||
    !Array.isArray(verified?.stage?.points) ||
    (verified.verification && (!verified.verification.checked || !verified.verification.ok))
  )
    return [];
  let model;
  try {
    model = stageCompiler({
      ...verified.stage,
      controls: verified.controls,
      driver: verified.driver,
    });
  } catch {
    return [];
  }
  const c = model.driver;

  const frames = new Map(),
    profiles = new Map(),
    results = [];
  function measure(x, read) {
    if (!frames.has(x)) {
      requireResolved(frames.size < MAX_FRAMES);
      // Keep a failed replay as a counterexample for all full-domain claims.
      frames.set(x, null);
      const raw = model.probeState({ ...model.defaults, [c.key]: x }).measurements;
      frames.set(x, stageReadings(model.input, raw));
    }
    const value = frames.get(x)?.[read];
    requireResolved(Number.isFinite(value));
    return value;
  }
  // Reserve direct probes even if another question exhausts its scan budget.
  const tasks = queries.slice(0, MAX_QUERIES).map((row) => settings(model, row));
  if (c.discrete) return discreteQueries(c, tasks, queries, measure);
  let critical = new Map();
  try {
    critical = certify(model, measure, tasks);
  } catch {
    /* optional symbolic evidence */
  }
  let mesh;
  for (const [i, task] of tasks.entries()) {
    if (task?.op !== "at") continue;
    const at = queries[i].value;
    try {
      results[i] = { ...task, at, value: measure(at, task.read) };
    } catch {
      /* undefined here */
    }
  }
  for (const [i, task] of tasks.entries()) {
    if (!task || task.op === "at") continue;
    const { read, op } = task;
    try {
      mesh ??= probes(model, frames.keys(), critical);
      if (!profiles.has(read))
        profiles.set(
          read,
          profile(c, mesh, (x) => measure(x, read), critical.get(read)),
        );
      const sampled = profiles.get(read);
      const answer =
        op === "min" || op === "max" ? extremum(sampled, op) : ranges(sampled, op, queries[i].value);
      results[i] = { ...task, ...answer, ...(!task.polynomialAscending && { sampledOnly: true }) };
    } catch {
      /* no numerical evidence for this query */
    }
  }
  return results.filter(row => row && agreesWithFrames(row, frames));
}

// A transfer system is authored as a compact matrix. Only the graph already
// audited by scanStage has controls, dimensions and the private mass operator.
export function evaluateTransitionQueries(input, queries) {
  if (!input?.transition) return [];
  return queryStage({ stage: input, controls: input.controls, driver: input.driver }, queries);
}

// Numeric detents cannot rule out off-grid oscillation. A rail with stationary
// ends and an affine marker is certified across its entire continuous range
// by the two endpoints. A missing polynomial is not a zero polynomial.
export function affineTravel(model,rail,body) {
  if (!rail?.from || !rail.to || !body?.at || model.controls.length !== 1) return false;
  const coeffs = polynomials(model);
  const bounded = (id,n) => ["_x","_y"].every(axis => coeffs.get(id+axis)?.values.length <= n);
  return bounded(rail.from,1) && bounded(rail.to,1) && bounded(body.at,2);
}
