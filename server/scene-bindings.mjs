// The planner and builder do not share a namespace. Only transfer probes to
// unambiguous observables, never transfer predictions into the stage.
import { queryStage } from "./stage-query.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { onGrid, stageCompiler } from "../labs/stage-model.mjs";

export const greek = {
  θ: "theta",
  α: "alpha",
  β: "beta",
  γ: "gamma",
  ω: "omega",
  φ: "phi",
  Δ: "Delta",
  λ: "lambda",
};

export const measurementUnit = (s) =>
  String(s ?? "")
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/\^(?=[23]$)/, "");
const label = (s) => measurementUnit(s).toLowerCase().replace(/[_·]/g, "");
const base = (key) => key.replace(/_(?:read|val|r|out|value)$/i, "");

// Decimal exponents in each family. Never infer a scale from sample values,
// lower-case SI symbols, or treat percentages as unitless observations.
const scales = [
  { mm: -3, cm: -2, m: 0, km: 3 },
  { mm2: -6, cm2: -4, m2: 0, km2: 6 },
  { mm3: -9, cm3: -6, m3: 0, mL: -6, L: -3 },
  { mg: -6, g: -3, kg: 0 },
  { ns: -9, μs: -6, ms: -3, s: 0 },
  { Hz: 0, kHz: 3, MHz: 6, GHz: 9 },
  { Pa: 0, kPa: 3, MPa: 6 },
  { mN: -3, N: 0, kN: 3 },
  { mJ: -3, J: 0, kJ: 3, MJ: 6 },
  { mW: -3, W: 0, kW: 3, MW: 6 },
  { μA: -6, mA: -3, A: 0 },
  { mV: -3, V: 0, kV: 3 },
  { pF: -12, nF: -9, μF: -6, mF: -3, F: 0 },
  { pC: -12, nC: -9, μC: -6, mC: -3, C: 0 },
  { mΩ: -3, Ω: 0, kΩ: 3, MΩ: 6 },
  { "mm/s": -3, "cm/s": -2, "m/s": 0 },
  { "mm/s2": -3, "cm/s2": -2, "m/s2": 0 },
];
// Return the multiplier converting a value in 'from' into 'to'.
// Mismatched unfamiliar or incompatible unit pairs must never default to 1.
export function unitScale(from, to) {
  from = measurementUnit(from);
  to = measurementUnit(to);
  if (from === to) return 1;
  const family = scales.find((g) => Object.hasOwn(g, from) && Object.hasOwn(g, to));
  if (family) return 10 ** (family[from] - family[to]);
}
const identifier = (row, field) => base(row.key) === base(field.key) || field.expr === row.key;
const sameName = (row, field) =>
  row.name?.trim().normalize("NFKC") === field.label?.trim().normalize("NFKC") && !!row.name?.trim();
function binding(row, field) {
  const from = measurementUnit(row.unit),
    to = measurementUnit(field.unit);
  if (from === to) return { key: field.key, unit: field.unit ?? "", scale: 1 };
  // Changing units needs two independent signals. Labels alone or a reused
  // variable (e.g. tension vs period, left vs right) are insufficient.
  if (
    !identifier(row, field) ||
    !sameName(row, field) ||
    [row.unit, field.unit].some((u) => /\s/.test(String(u).trim()))
  )
    return;
  const scale = unitScale(from, to);
  if (scale) return { key: field.key, unit: field.unit, scale };
}

function join(rows, fields) {
  const names = new Map(),
    claimed = new Set();
  // Reserve exact names even when they conflict; aliases may not steal them.
  const available = rows.filter((row) => {
    const exact = fields.find((r) => r.key === row.key);
    if (!exact) return true;
    claimed.add(row.key);
    const link = binding(row, exact);
    if (link) names.set(row.key, link);
    return false;
  });
  const proposals = new Map();
  for (const row of available) {
    const matches = fields
      .filter(
        (r) =>
          !claimed.has(r.key) &&
          ((label(row.name) && label(row.name) === label(r.label)) || identifier(row, r)),
      )
      .map((r) => binding(row, r))
      .filter(Boolean);
    if (matches.length !== 1) continue;
    const link = matches[0];
    proposals.set(link.key, proposals.has(link.key) ? null : [row.key, link]);
  }
  for (const proposal of proposals.values()) if (proposal) names.set(...proposal);
  return names;
}

export function alignExperiment(plan, v) {
  const inputs = join(plan.spec.controls, v.controls);
  const outputs = join(plan.spec.readings, v.stage.readings);
  const mapped = (map) => (row) => {
    const link = map.get(row.key);
    return link ? { ...row, key: link.key, unit: link.unit } : row;
  };
  const controls = plan.spec.controls.map(mapped(inputs));
  const readings = plan.spec.readings.filter((r) => outputs.has(r.key)).map(mapped(outputs));
  const aligned = inputs.size === plan.spec.controls.length && inputs.size === v.controls.length;
  const tests = !aligned
    ? []
    : plan.tests
        .filter((t) => outputs.has(t.read))
        .map((t) => ({
          set: Object.fromEntries([...inputs].map(([a, b]) => [b.key, t.set[a] * b.scale])),
          read: outputs.get(t.read).key,
          want: t.want * outputs.get(t.read).scale,
        }))
        .filter((t) => Number.isFinite(t.want) && Object.values(t.set).every(Number.isFinite));
  const queries =
    !aligned || controls.length !== 1 || controls[0].key !== v.driver
      ? []
      : (plan.queries ?? [])
          .filter((t) => outputs.has(t.read))
          .map((t) => {
            const target = outputs.get(t.read);
            const unit = t.op === "at" ? inputs.get(plan.spec.controls[0].key) : target;
            return { ...t, read: target.key, ...(t.value != null && { value: t.value * unit.scale }) };
          })
          .filter((t) => t.value == null || Number.isFinite(t.value));
  return { spec: { ...plan.spec, controls, readings }, tests, queries };
}

export function measuredQueries(verified, explicit, plan) {
  if (!verified?.stage?.readings) return [];
  const tasks = new Map();
  const bound = plan && alignExperiment(plan, verified);
  const fallback =
    bound && verified.controls.length === 1
      ? bound.tests.map((t) => ({ op: "at", value: t.set[verified.driver], read: t.read }))
      : [];
  for (const t of [
    ...(Array.isArray(explicit) ? explicit.slice(0, 6) : []),
    ...(bound?.queries ?? []),
    ...fallback,
  ]) {
    if (
      !["at", "above", "below", "min", "atLeast", "atMost", "max"].includes(t?.op) ||
      typeof t.read !== "string" ||
      t.read.length > 48
    )
      continue;
    const { op, value, unit } = t;
    const aliases = verified.readingAliases;
    const read = aliases && Object.hasOwn(aliases, t.read) ? aliases[t.read] : t.read;
    if (op !== "min" && op !== "max" && !Number.isFinite(value)) continue;
    tasks.set(JSON.stringify([read, op, value, unit]), { read, op, value, unit });
  }
  return queryStage(verified, [...tasks.values()].slice(0, 6));
}

// Positions alone make it easy to mistake the head of an arrow for its tail.
// Supply measured directions at the ends of travel as well as at the opening.
export function vectorFrames(v) {
  if (!v.stage.objects.some((o) => o.type === "arrow")) return;
  const model = stageCompiler({ ...v.stage, controls: v.controls, driver: v.driver });
  const c = model.driver;
  const rows = [];
  for (const at of new Set([c.value, c.min, c.max])) {
    const shot = model.frame({ ...model.defaults, [c.key]: at });
    const arrows = shot.objects
      .filter((o) => o.type === "arrow")
      .map((o) => {
        const [a, b] = o.nodes;
        return { from: o.refs[0], to: o.refs[1], label: o.label, dx: b.x - a.x, dy: b.y - a.y };
      });
    rows.push({ set: { [c.key]: at }, arrows });
  }
  return rows;
}

// Evaluate a separately authored measurement law in a namespace containing
// only the original inputs. These values are cross-checks, never replacements
// for what the learner actually sees. Skip singular and unbound predictions.
export function compareLaws(plan, verified) {
  if (!plan?.laws?.length || !verified.stage?.readings) return [];
  const sources = join(plan.spec.controls, verified.controls);
  const targets = join(plan.spec.readings, verified.stage.readings);
  if (sources.size !== verified.controls.length || sources.size !== plan.spec.controls.length) return [];
  const model = stageCompiler({
    ...verified.stage,
    controls: verified.controls,
    driver: verified.driver,
  });
  const variables = {
    ...plan.constants,
    ...Object.fromEntries(Array.from(sources.keys(), (k) => [k, true])),
  };
  const compile = scalarCompiler(variables, 1e12, undefined, {
    min: Math.min,
    max: Math.max,
    hypot: Math.hypot,
  });
  // A single sweep along the driver cannot expose a missing interaction
  // (products often vanish on the default slice). Keep cost linear in
  // the number of controls, and never project one control into another.
  const settings = new Map();
  function add(patch) {
    const set = { ...model.defaults, ...patch };
    settings.set(JSON.stringify(set), set);
  }
  add({});
  const xs = model.controls;
  for (const c of xs) {
    const fractions = c === model.driver ? [0,.25,.5,.75,1] : [0,.37,1];
    for (const t of fractions) add({[c.key]: onGrid(c,c.min+t*(c.max-c.min))});
  }
  if (xs.length > 1) {
    for (const shift of [0,1,2,3]) {
      add(Object.fromEntries(xs.map((c,i)=>{
        const u = (shift + 3*i) % 4;
        return [c.key, onGrid(c,c.min + [0,.27,1,.73][u]*(c.max-c.min))];
      })));
    }
  }
  const frames = Array.from(settings.values(), set => {
    return {
      set,
      vars: {
        ...plan.constants,
        ...Object.fromEntries([...sources].map(([a, b]) => [a, set[b.key] / b.scale])),
      },
      measured: model.frame(set).measurements,
    };
  });
  const result = [];
  for (const { read, expr } of plan.laws.slice(0, 5)) {
    const link = targets.get(read);
    if (!link) continue;
    const field = link.key;
    try {
      const evaluate = compile(expr);
      const differences = [];
      let checked = 0;
      for (const { set, vars, measured } of frames) {
        const actual = measured[field];
        let independent;
        try {
          independent = evaluate(vars) * link.scale;
        } catch {
          continue;
        }
        if (!Number.isFinite(actual) || !Number.isFinite(independent) || Math.abs(independent) > 1e12)
          continue;
        checked++;
        if (
          Math.abs(actual - independent) >
          1e-6 * Math.min(1, link.scale) + 0.002 * Math.max(Math.abs(actual), Math.abs(independent))
        )
          differences.push({ set, actual, independent });
      }
      if (checked >= 2)
        result.push({
          field,
          checked,
          disagree: differences.length,
          ...(differences.length && { example: differences[0] }),
        });
    } catch {
      // Invalid independent expressions cannot veto an otherwise valid graph.
    }
  }
  return result;
}
