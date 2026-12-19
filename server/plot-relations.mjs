import { plotRelations } from "../math-mcp/domains/relations.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";

// Merge unit annotations into display fields without changing a number or
// guessing a conversion. Plot inputs are display coordinates, not SI units.
export function normalizeLabels(spec) {
  const safe = (s) =>
    typeof s === "string" && s.trim().length > 0 && s.length <= 14 && !/[<>\x00-\x1f]/.test(s);
  const append = (o, n = 60) => {
    if (!o || !safe(o.unit) || typeof o.label !== "string") return;
    const next = o.label.includes(o.unit) ? o.label : o.label + "（" + o.unit + "）";
    if (next.length > n) return;
    o.label = next;
    delete o.unit;
  };
  for (const f of Object.values(spec.controls ?? {})) append(f, 44);
  if (Array.isArray(spec.readings)) for (const r of spec.readings) append(r);
  if (safe(spec.unit) && typeof spec.title === "string") {
    const suffix = "（单位 " + spec.unit + "）";
    if (spec.title.length + suffix.length <= 64) {
      spec.title += suffix;
      delete spec.unit;
    }
  }
}

export function bindPlotRelations(spec, p) {
  const { controls, points = [], segments = [] } = spec;
  const relations = plotRelations(spec);
  if (relations.bounded) {
    const reason = relations.violation(p);
    if (reason) throw Error(reason);
    // Bind the two ends only if exactly one segment matches both actual
    // coordinates and no other controls already move those endpoints.
    for (const [lo, hi] of relations.pairs) {
      if (!Number.isFinite(p[lo]) || !(p[lo] < p[hi])) continue;
      const ends = segments.flatMap((s) => {
        const a = points.find((t) => t.label === s.from),
          b = points.find((t) => t.label === s.to);
        if (!a || !b || a.y !== b.y || a.dragX || b.dragX) return [];
        if (Number(a.x) === p[lo] && Number(b.x) === p[hi]) return [[a, b]];
        if (Number(a.x) === p[hi] && Number(b.x) === p[lo]) return [[b, a]];
        return [];
      });
      if (ends.length === 1) for (const [i, pt] of ends[0].entries()) pt.x = pt.dragX = i ? hi : lo;
    }
  }
  if (!relations.angles.length || Object.keys(controls ?? {}).length !== 1) return;
  const [[key, f]] = Object.entries(controls);
  if (!(Number.isFinite(p[key]) && f.max > f.min)) return;
  const compile = scalarCompiler(controls);
  const byId = new Map(points.map((pt) => [pt.label, [compile(pt.x), compile(pt.y)]]));
  const collapsed = (v) =>
    relations.angles.some(({ ids }) => {
      const [a, b, c] = [...ids].map((id) => byId.get(id).map((fn) => fn({ [key]: v })));
      const len = (q) => Math.hypot(b[0] - q[0], b[1] - q[1]);
      return Math.min(len(a), len(c)) <= 1e-10 * Math.max(1, len(a), len(c));
    });
  // Preserve any requested initial degeneracy: the tutor must explain it.
  // For other endpoints stop one tick inside the open arc.
  if (collapsed(p[key])) throw Error("初始位置两个端点重合，不能标出角度。请核对题设。");
  for (const [k, sign] of [
    ["min", 1],
    ["max", -1],
  ]) {
    if (!collapsed(f[k])) continue;
    const tick = f.step > 0 ? Math.min(f.step, (f.max - f.min) * 0.1) : (f.max - f.min) * 0.001;
    f[k] += sign * Math.min(tick, Math.abs(p[key] - f[k]));
    if (f.min >= f.max || collapsed(f[k])) throw Error("端点重合，请将角的顶点限定在开弧上。");
  }
}
