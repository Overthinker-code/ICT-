import { normalizeStage } from "./stage-recovery.mjs";

// A failed equality may be more informative than the proposed closed form.
// Only use the author's complete coupled system. Never select a convenient
// subset of equations or infer an equation from a label or a sample.
const generic = new Set(
  "title unit axes driver controls points objects values readings checks stops events queries".split(" "),
);
const tokens = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]\w*|[^\s]/g;
const terms = (expr) => String(expr).match(tokens) ?? [];

export function recoverEquations(source) {
  if (Object.keys(source).some((key) => !generic.has(key))) return;
  const data = normalizeStage(source);
  const { controls, values = [], readings, checks } = data;
  if (![controls, values, readings, checks].every(Array.isArray)) return;
  const equations = checks.filter((c) => (c.op ?? "eq") === "eq");
  if (equations.length < 2 || equations.length > 4) return;
  const rows = equations.map(({ left, right }) => new Set([...terms(left), ...terms(right)]));
  const identifiers = new Set(rows.flatMap((row) => [...row]));
  const axes = new Set(controls.map((c) => c.key));
  const definitions = new Map(values.map(({ key, expr }) => [key, expr]));
  if (definitions.size !== values.length) return;

  // A public scalar can be defined directly, or refer to a named value.
  // Controls, coordinates, measured geometry and numeric givens are immutable.
  const candidates = new Set();
  const measured = new Set();
  for (const r of readings) {
    if (["area", "distance", "overlap", "region", "fractionOf", "rateOf"].some((k) => r[k] != null)) {
      measured.add(r.key);
      continue;
    }
    const expr = typeof r.expr === "string" ? r.expr.trim() : r.expr;
    const key = definitions.has(expr) && !definitions.has(r.key) ? expr : r.key;
    if (axes.has(key) || /_[xy]$/.test(key) || !identifiers.has(key)) continue;
    if (definitions.has(key) && expr != null && expr !== key && expr !== definitions.get(key)) return;
    if (!definitions.has(key)) definitions.set(key, expr);
    const formula = terms(definitions.get(key));
    if (formula.length > 1 && formula.some((t) => /^[a-zA-Z]/.test(t))) candidates.add(key);
  }
  const unknowns = [...candidates];
  if (unknowns.length !== rows.length) return;
  if (rows.some((row) => unknowns.filter((k) => row.has(k)).length < 2)) return;
  if (unknowns.some((k) => rows.filter((row) => row.has(k)).length < 2)) return;

  // Both the proposed outputs and the independent equations must depend on
  // actual controls. In particular a static worked example is never a driver.
  const dependents = new Map();
  for (const [name, expr] of definitions) {
    for (const token of terms(expr)) {
      if (/_[xy]$/.test(token)) measured.add(token);
      if (!dependents.has(token)) dependents.set(token, new Set());
      dependents.get(token).add(name);
    }
  }
  function driven(inputs, blocked = new Set()) {
    const dynamic = new Set(inputs);
    for (const key of dynamic) {
      for (const name of dependents.get(key) ?? []) if (!blocked.has(name)) dynamic.add(name);
    }
    return dynamic;
  }
  const protectedNames = driven(measured);
  const proposed = driven(axes);
  if (!unknowns.every((k) => proposed.has(k) && !protectedNames.has(k))) return;
  const external = driven(axes, candidates);
  if (![...identifiers].some((k) => external.has(k))) return;
  return {
    ...data,
    system: { unknowns, equations: equations.map(({ left, right }) => ({ left, right })) },
    values: values.filter(({ key }) => !candidates.has(key)),
    readings: readings.map((r) => (candidates.has(r.key) ? { ...r, expr: r.key } : r)),
  };
}
