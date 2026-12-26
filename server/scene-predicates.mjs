import { greek } from "./scene-bindings.mjs";
import { stageCompiler, onGrid } from "../labs/stage-model.mjs";

// A reader may propose relationships, never floating point targets or
// replacement expressions. Validate only named, simultaneously visible
// points. A mismatch asks for a reconstruction, it is not a proof that
// the reader interpreted the student's problem correctly.
const constraints = new Map([
  ["angle", [4, "两射线夹角"]],
  ["onLine", [3, "共线"]],
  ["onSegment", [3, "点在线段上"]],
  ["parallel", [4, "平行"]],
  ["perpendicular", [4, "垂直"]],
  ["equalLength", [4, "等长"]],
]);
// A quote containing two points and a separation cannot support a
// collinearity claim about a third. Require an explicit relation before
// letting an inferred predicate request a rebuild.
const incidence =
  /共线|直线上|在.{0,12}线上|同一.{0,4}线|沿.{0,12}线|线段|延长线|轨道|导轨|边上|中点|穿过|交于|过点|落在|collinear|on (?:the )?(?:line|segment)|midpoint/i;
const relation = {
  onLine: incidence,
  onSegment: /之间|位于.{0,12}内|between|within/i,
  perpendicular: /垂直|正交|直角|垂线|垂足|垂距|垂径|高线|⊥|perpendicular|orthogonal|right angle/i,
  parallel: /平行|同向|∥|parallel/i,
  equalLength: /等距|等长|相等|等边|等腰|长度相同|同样长|全等|中点|等分|equal|equidistant|midpoint/i,
};
function stated(kind, quote) {
  if (kind === "angle") return true;
  if (kind === "onSegment")
    return !/延长线|extension/i.test(quote) && (incidence.test(quote) || relation.onSegment.test(quote));
  return relation[kind].test(quote);
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function residual(kind, [a, b, c, d], degrees) {
  const l = distance(a, b),
    m = d ? distance(c, d) : distance(a, c);
  const scale = Math.max(l, m, 1e-12);
  if (kind === "equalLength") return Math.abs(l - m) / scale;
  if (l <= 1e-9 * scale) return;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  if (!d) {
    const x = c.x - a.x,
      y = c.y - a.y;
    const t = (dx * x + dy * y) / (l * l);
    return kind === "onSegment" && (t < 0 || t > 1)
      ? Math.min(distance(c, a), distance(c, b)) / scale
      : Math.abs(dx * y - dy * x) / (l * scale);
  }
  if (m <= 1e-9 * scale) return;
  const x = d.x - c.x,
    y = d.y - c.y;
  if (kind === "angle") {
    const observed = Math.atan2(Math.abs(dx * y - dy * x), dx * x + dy * y);
    return Math.abs(observed - (degrees * Math.PI) / 180);
  }
  return Math.abs(kind === "parallel" ? dx * y - dy * x : dx * x + dy * y) / (l * m);
}

// Only the stated angle between two directed rays (0..180 degrees).
// Do not guess the reference axis, the sense of rotation or supplementary angles.
function mentions(control, quote) {
  const symbols = quote.match(/[A-Za-z_]\w*|[α-ωΑ-Ω]/g) ?? [];
  return (
    symbols.some((name) => name === control.key || greek[name] === control.key) ||
    (control.label && !/^[A-Za-z_]\w*$/.test(control.label) && quote.includes(control.label))
  );
}

function angleSource(rule, controls) {
  if (rule.control !== undefined) {
    const c = controls.find((c) => c.key === rule.control);
    return (
      c &&
      /^(?:°|度|deg)$/i.test(c.unit) &&
      c.min >= 0 &&
      c.max <= 180 &&
      mentions(c, rule.quote) &&
      controls.filter((other) => mentions(other, rule.quote)).length === 1 &&
      rule.degrees === undefined
    );
  }
  const values = [...rule.quote.matchAll(/(?:^|[^0-9.−+\-])(\d+(?:\.\d+)?)\s*(?:°|度)/g)];
  return values.length === 1 && Number(values[0][1]) === rule.degrees && rule.degrees <= 180;
}
export function checkPredicates(rows, question, v) {
  if (!Array.isArray(rows) || !rows.length || !v.stage?.points || v.stage.axes) return;
  const known = new Set(v.stage.points.map((p) => p.id));
  const claims = rows.slice(0, 4).filter((rule) => {
    const { kind, ids, quote } = rule ?? {};
    return (
      constraints.has(kind) &&
      typeof quote === "string" &&
      quote.trim().length >= 3 &&
      quote.length <= 72 &&
      question.includes(quote) &&
      stated(kind, quote) &&
      !/不共线|不平行|不垂直|不等距|不等长|不相等|不在|未必|不一定|并非|[?？<>\n]|是否|能否|猜想|是不是|证明|可能|对不对|不一定|不再/.test(
        quote,
      ) &&
      (kind !== "angle" || angleSource(rule, v.controls)) &&
      Array.isArray(ids) &&
      ids.length === constraints.get(kind)[0] &&
      ids.every((k) => known.has(k)) &&
      ids[0] !== ids[1] &&
      (!ids[3] || ids[2] !== ids[3]) &&
      new Set(ids).size >= 3
    );
  });
  if (!claims.length) return;
  const model = stageCompiler({ ...v.stage, controls: v.controls, driver: v.driver });
  const sets = new Map();
  for (const c of model.controls)
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const state = { ...model.defaults, [c.key]: onGrid(c, c.min + k * (c.max - c.min)) };
      sets.set(JSON.stringify(state), state);
    }
  const samples = claims.map(() => ({ tested: 0, failed: 0 }));
  for (const set of sets.values()) {
    const { points, objects } = model.probeState(set);
    const visible = new Set(objects.flatMap((o) => o.refs));
    claims.forEach(({ kind, ids, degrees, control }, i) => {
      if (!ids.every((k) => visible.has(k))) return;
      const err = residual(
        kind,
        ids.map((k) => points[k]),
        control === undefined ? degrees : set[control],
      );
      if (!Number.isFinite(err)) return;
      const sample = samples[i];
      sample.tested++;
      if (err > 1e-5) {
        sample.failed++;
        if (!sample.set) sample.set = set;
      }
    });
  }
  const index = samples.findIndex((s) => s.failed >= 2);
  const result = {
    tests: samples.reduce((n, s) => n + s.tested, 0),
    failures: samples.reduce((n, s) => n + s.failed, 0),
  };
  if (index !== -1) {
    const { quote, kind, ids } = claims[index];
    const sample = samples[index];
    result.issue =
      "请复核原题「" +
      quote +
      "」对应的" +
      constraints.get(kind)[1] +
      "关系。" +
      "图中 " +
      ids.join("、") +
      " 在 " +
      sample.failed +
      "/" +
      sample.tested +
      " 个可见状态不满足，" +
      "例如 " +
      JSON.stringify(sample.set) +
      "。请优先用点的几何构造或约束方程校正。若关系不适用，保留正确结构。";
  }
  return result;
}

// A second estimate is fallible. Keep the last draft that passed physical,
// visual and semantic checks when the *only* objection came from that estimate.
// Compare the exact same quoted constraints at the same coordinates on both
// drafts. No fallback across unrelated constructions or a hard rejection.
export function regressedGeometry(previous, current, question, verdict) {
  if (
    !previous ||
    !current ||
    verdict.status !== "consistent" ||
    !verdict.structural?.issue ||
    verdict.unchecked ||
    verdict.constraintFailures ||
    !Array.isArray(verdict.predicates)
  )
    return false;
  const domain = (v) =>
    v.controls.map(({ key, unit, min, max, value, step }) => [key, unit, min, max, value, step]);
  if (
    previous.driver !== current.driver ||
    JSON.stringify(domain(previous)) !== JSON.stringify(domain(current))
  )
    return false;
  for (const rule of verdict.predicates.slice(0, 4)) {
    const now = checkPredicates([rule], question, current);
    if (!now?.tests || now.tests < 3) return false;
    const prior = checkPredicates([rule], question, previous);
    if (prior?.tests !== now.tests || prior.failures) return false;
  }
  return verdict.predicates.length > 0 && verdict.predicates.length <= 4;
}

// A second patch with the same counterexample cannot certify the law.
// End only this advisory loop after independent geometric probes pass on
// BOTH drafts. An unresolved result never enables the fast verified tutor.
export function repeatedEstimate(before, after) {
  const soft = (v) =>
    v?.lawOnly &&
    v.status === "consistent" &&
    !v.constraintFailures &&
    !v.unchecked &&
    v.structural?.tests >= 3 &&
    v.structural.failures === 0 &&
    v.lawMismatches >= 2 &&
    v.lawChecks >= v.lawMismatches &&
    v.discrepancy;
  return Boolean(
    soft(before) &&
      soft(after) &&
      before.discrepancy === after.discrepancy &&
      before.lawChecks === after.lawChecks &&
      before.lawMismatches === after.lawMismatches &&
      before.structural.tests === after.structural.tests &&
      JSON.stringify(before.predicates) === JSON.stringify(after.predicates),
  );
}
