import { expandTransition } from "./stage-transition.mjs";
import { repairTensionVectors } from "./stage-vector-display.mjs";
import {expandExpressions} from "./stage-subexpressions.mjs";
// Normalize authoring syntax only. All derived declarations still go through
// symbol binding, cycle detection, domain checks and the physical reviewer.
const row = (x) => x && typeof x === "object" && !Array.isArray(x);
const scalar = (x) => typeof x === "string" || Number.isFinite(x);
const valid = (key) =>
  typeof key === "string" &&
  /^[A-Za-z]\w{0,30}$/.test(key) &&
  !Object.hasOwn(Object.prototype, key) &&
  !["constructor", "prototype", "Infinity", "NaN"].includes(key);
const list = (v) => (Array.isArray(v) ? v : []);
const fields = (r, aliases) => {
  const entries = Object.entries(aliases);
  for (const [from, to] of entries) {
    if (!Object.hasOwn(r, from) || Object.hasOwn(r, to)) continue;
    const conflict = entries.some(
      ([other, target]) => target === to && Object.hasOwn(r, other) && r[other] !== r[from],
    );
    if (conflict) continue;
    r[to] = r[from];
    delete r[from];
  }
};

// Some tool clients double encode a table or send a map keyed by variable
// name. Never discard a conflicting name or interpret object order as an ID.
function unpack(kind, data) {
  if (typeof data === "string" && data.length <= 26000 && /^\s*[\[{]/.test(data)) {
    try {
      data = JSON.parse(data);
    } catch {
      return data;
    }
  }
  if (!row(data)) return data;
  const pairs = Object.entries(data);
  if (!pairs.length || pairs.length > 64) return data;
  if (kind === "objects" && typeof data.type === "string") return [data];
  if (pairs.every(([key, item], i) => String(i) === key && row(item))) return pairs.map(([, item]) => item);
  if (kind === "objects") return data;
  const id = kind === "points" ? "id" : "key";
  if (
    typeof data[id] === "string" &&
    (kind === "points"
      ? "x" in data && "y" in data
      : kind === "controls"
        ? "min" in data && "max" in data
        : "expr" in data)
  )
    return [data];
  const out = [];
  for (let [key, item] of pairs) {
    if (!valid(key)) return data;
    if (kind === "points" && Array.isArray(item) && item.length === 2) item = { x: item[0], y: item[1] };
    if ((kind === "readings" || kind === "values") && scalar(item)) item = { expr: item };
    if (!row(item) || ["key", "id"].some((k) => Object.hasOwn(item, k) && item[k] !== key)) return data;
    out.push({ [id]: key, ...item });
  }
  return out;
}

// A pair of explicitly defined axis variables can supply a missing anchor.
// No guesses from labels, proximity, initial readings or single coordinates.
function bindAxes(out) {
  const anchors = new Set(list(out.points).map((p) => p.id));
  const keys = new Set(list(out.values).map((v) => v.key));
  const bind = (id) => {
    if (!valid(id) || anchors.has(id) || keys.has(id) || !keys.has(id + "_x") || !keys.has(id + "_y")) return;
    (out.points ??= []).push({ id, x: id + "_x", y: id + "_y" });
    anchors.add(id);
  };
  for (const p of [...list(out.points)]) {
    bind(p.center);
    for (const key of ["foot", "cross", "secant", "between", "meet"]) list(p[key]).forEach(bind);
  }
  for (const o of list(out.objects)) {
    for (const key of ["from", "to", "at"]) bind(o[key]);
    for (const key of ["vertices", "points"]) list(o[key]).forEach(bind);
  }
  for (const r of list(out.readings)) for (const key of ["distance", "area"]) list(r[key]).forEach(bind);
  return anchors;
}

const variables = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]\w*|[^\s]/g;

// Only translate an explicit comparison. A numeric x ? a : b does not
// necessarily mean select(x,a,b), whose first branch includes x = 0.
// Keep both branches in the scalar compiler so domain checks still apply.
function grouping(source) {
  const groups = [];
  let depth = 0,
    start,
    surface = "";
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "(" && depth++ === 0) start = i;
    surface += depth ? " " : ch;
    if (ch === ")") {
      if (--depth < 0) return {};
      if (!depth) groups.push([start, i]);
    }
  }
  return depth ? {} : { groups, surface };
}
function explicitPredicate(source) {
  const { groups, surface } = grouping(source);
  if (!groups) return false;
  if (groups.length === 1 && !surface.trim())
    return explicitPredicate(source.slice(groups[0][0] + 1, groups[0][1]));
  return /[<>!=]/.test(surface);
}
function conditional(source, standalone = true) {
  if (!/[?<>!=]/.test(source)) return source;
  const { groups, surface } = grouping(source);
  if (!groups) return source;
  // Nested arguments are not standalone predicates. In particular, keep
  // select's first argument as a condition, never a numeric 0/1 expression.
  if (surface.includes(",")) {
    let offset = 0;
    return surface
      .split(",")
      .map((part) => {
        const s = source.slice(offset, offset + part.length);
        offset += part.length + 1;
        return conditional(s, false);
      })
      .join(",");
  }
  const q = surface.indexOf("?");
  if (q !== -1) {
    const test = source.slice(0, q);
    if (!explicitPredicate(test)) return source;
    let nested = 0;
    for (let i = q + 1; i < surface.length; i++) {
      if (surface[i] === "?") nested++;
      if (surface[i] === ":" && nested-- === 0) {
        const yes = conditional(source.slice(q + 1, i));
        const no = conditional(source.slice(i + 1));
        return "select(" + conditional(test, false) + "," + yes + "," + no + ")";
      }
    }
    return source;
  }
  const wrapped = groups.length === 1 && !surface.trim();
  let s = source;
  for (const [a, b] of groups.reverse()) {
    const part = source.slice(a + 1, b);
    const before = source.slice(0, a);
    const comma = /\bif\s*$/.test(before) ? grouping(part).surface?.indexOf(",") : -1;
    const isIf = comma > 0 && explicitPredicate(part.slice(0, comma));
    const numericGroup = standalone && !wrapped && explicitPredicate(part) &&
      !/[A-Za-z0-9_]\s*$/.test(before) && !surface.includes(",") &&
      !/[<>=!&|]/.test(surface) && !part.includes(",");
    if (numericGroup || isIf || wrapped || part.includes("?") || /\bif\s*\(/.test(part)) {
      const prefix = isIf ? before.replace(/\bif\s*$/, "select") : before;
      s = prefix + "(" + conditional(part, numericGroup || wrapped && standalone) + s.slice(b);
    }
  }
  return standalone && /[<>!=]/.test(surface) ? "select(" + s + ",1,0)" : s;
}

// A curve's parameter binds only the two coordinate expressions, not its
// bounds, visibility or readout. Never steal a global symbol to fill a gap.
function bindLocals(out, anchors) {
  const globals = new Set([...anchors, ...list(out.system?.unknowns)]);
  for (const id of anchors) {
    globals.add(id + "_x");
    globals.add(id + "_y");
  }
  for (const r of [...list(out.controls), ...list(out.values), ...list(out.readings)]) globals.add(r.key);
  for (const o of list(out.objects)) {
    if (!["curve", "contour"].includes(o.type)) continue;
    fields(o, { parameter: "param", variable: "param" });
    const range = o.domain ?? o.range;
    if (
      o.type === "curve" &&
      Array.isArray(range) &&
      range.length === 2 &&
      o.min == null &&
      o.max == null &&
      !(o.domain && o.range)
    )
      [o.min, o.max] = range;
    const seen = new Set();
    for (const s of [o.x, o.y]) {
      if (typeof s !== "string") continue;
      const tokens = s.match(variables) ?? [];
      tokens.forEach((v, i) => {
        if (valid(v) && !["pi", "e", "and", "or"].includes(v) && tokens[i + 1] !== "(") seen.add(v);
      });
    }
    const key = o.param;
    if (key != null && (!valid(key) || ["pi", "e"].includes(key))) continue;
    if (!seen.has(key)) {
      const free = [...seen].filter((k) => !globals.has(k));
      if (
        free.length === 1 &&
        [o.x, o.y].some((v) => typeof v === "string" && v.trim() === free[0]) &&
        (key == null || !globals.has(key))
      )
        o.param = free[0];
    } else if (globals.has(key)) {
      // Resolve explicit shadowing by alpha-renaming; do not rewrite
      // scientific notation, substrings or names of primitive calls.
      let alias = "local";
      for (let i = 1; globals.has(alias) || seen.has(alias); i++) alias = "local" + i;
      for (const k of ["x", "y"])
        if (typeof o[k] === "string")
          o[k] = o[k].replace(/\b[A-Za-z]\w*\b(?!\s*\()/g, (v) => (v === key ? alias : v));
      o.param = alias;
    }
  }
}

function coordinateTokens(source, aliases) {
  if (!aliases || typeof source !== "string") return source;
  return source.replace(/(?<![.\w])([A-Za-z]\w*)[._]([xy])(?![.\w]|\s*\()/g,
    (ref, id, axis) => aliases.get(id + "_" + axis) ?? ref);
}

// Point references have their own grammar. In P*gain, P is a scalar;
// in from:P or P_x it denotes the anchor. Rename only the latter binding.
// Do this after curve-local shadowing and before promoting scalar readings.
function separatePointNames(out, anchors) {
  const points = list(out.points), values = list(out.values);
  const clashes = values.filter((v) => anchors.has(v.key));
  if (!clashes.length || points.length !== anchors.size) return;
  if (out.system != null && (!row(out.system) || !Array.isArray(out.system.unknowns) ||
      Object.keys(out.system).some(k => !["unknowns", "equations", "rows"].includes(k)))) return;
  const controls = list(out.controls), readings = list(out.readings);
  const unknowns = list(out.system?.unknowns);
  const declared = new Set([...unknowns, ...[...values, ...controls, ...readings].map((v) => v.key)]);
  const occupied = new Set(JSON.stringify(out).match(/[A-Za-z]\w*/g));
  const renamed = new Map(), coordinates = new Map();
  for (const { key, expr } of clashes) {
    // Ambiguous coordinate producers and conflicting declarations must
    // remain visible to the normal compiler, including its cycle checks.
    if (!valid(key) || key.length > 29 || /_[xy]$/.test(key) || ["e","pi"].includes(key) ||
        !scalar(expr) || renamed.has(key) || unknowns.includes(key) || controls.some((c) => c.key === key) ||
        readings.some((r) => r.key === key && r.expr !== key) ||
        ["_x","_y"].some((suffix) => declared.has(key + suffix) || anchors.has(key + suffix))) return;
    const stem = "pt" + key.slice(0, 21);
    let alias = stem;
    for (let i = 1; ["","_x","_y"].some((s) => occupied.has(alias + s)); i++) alias = stem + i;
    renamed.set(key, alias);
    occupied.add(alias);
    for (const suffix of ["_x", "_y"]) {
      coordinates.set(key + suffix, alias + suffix);
      occupied.add(alias + suffix);
    }
  }
  const point = (ref) => {
    // An inline [x,y] is a pair of scalar expressions, never two point IDs.
    if (row(ref) && Object.keys(ref).length === 1 && renamed.has(ref.id)) return { id: renamed.get(ref.id) };
    return renamed.get(ref) ?? ref;
  };
  const sequence = (r, key) => {
    if (Array.isArray(r[key])) r[key] = r[key].map(point);
  };
  for (const p of points) {
    p.id = point(p.id);
    if (p.center != null) p.center = point(p.center);
    for (const k of ["between", "cross", "foot", "secant", "meet"]) sequence(p, k);
  }
  for (const o of list(out.objects)) {
    for (const k of ["from", "to", "at"]) if (o[k] != null) o[k] = point(o[k]);
    for (const k of ["points", "vertices", "tangentTo"]) sequence(o, k);
    if (coordinates.has(o.readout)) o.readout = coordinates.get(o.readout);
  }
  for (const r of readings) for (const k of ["distance", "area", "angle"]) sequence(r, k);
  if (out.system) {
    // Equations keep '=' as an equation, not a standalone predicate.
    out.system = structuredClone(out.system);
    for (const key of ["rows", "equations"]) {
      if (!Array.isArray(out.system[key])) continue;
      out.system[key] = out.system[key].map((item) => {
        if (!row(item)) return coordinateTokens(item, coordinates);
        for (const k of ["left","right","rhs","speed","contactY"])
          if (Object.hasOwn(item, k)) item[k] = coordinateTokens(item[k], coordinates);
        if (Array.isArray(item.coefficients))
          item.coefficients = item.coefficients.map((v) => coordinateTokens(v, coordinates));
        return item;
      });
    }
  }
  for (const [id, alias] of renamed) {
    anchors.delete(id);
    anchors.add(alias);
  }
  return coordinates;
}

function rewriteExpressions(out, anchors, coordinates) {
  const need = new Set();
  function expression(s, construction = false, field = "") {
    if (typeof s !== "string" || s.length > 220) return s;
    s = coordinateTokens(s, coordinates);
    const canonical = conditional(
      s
        .replace(/(?<![.\w])([A-Za-z]\w*)\.([xy])(?![.\w])/g, (ref, id, axis) =>
          anchors.has(id) ? id + "_" + axis : ref,
        )
        .replace(/−/g, "-")
        .replace(/×/g, "*")
        .replace(/÷/g, "/")
        .replace(/(?<![.\w])π(?![.\w])/g, "pi")
        .replace(/≤/g, "<=")
        .replace(/≥/g, ">="),
      field !== "show" || s.includes("select"),
    );
    if (construction) {
      const tokens = canonical.match(variables) ?? [];
      tokens.forEach((v, i) => {
        if (valid(v) && tokens[i + 1] !== "(") need.add(v);
      });
    }
    return canonical;
  }
  function rewrite(r, keys, construction = false) {
    for (const k of keys.split(" ")) if (Object.hasOwn(r, k)) r[k] = expression(r[k], construction, k);
  }
  for (const p of list(out.points)) {
    rewrite(p, "x y ratio radius angle side", true);
    if (Array.isArray(p.radii)) p.radii = p.radii.map((x) => expression(x, true));
  }
  for (const v of list(out.values)) rewrite(v, "expr", true);
  for (const r of list(out.readings)) rewrite(r, "expr");
  for (const c of list(out.checks)) if (row(c)) rewrite(c, "left right");
  const vertex = (p) => {
    if (Array.isArray(p)) return p.map((x) => expression(x, true));
    if (row(p)) rewrite(p, "x y", true);
    return p;
  };
  for (const o of list(out.objects)) {
    rewrite(o, "x y w h", o.type === "rect");
    rewrite(o, "dx dy", true);
    rewrite(o, "r angle show fill shade min max baseY count teeth");
    for (const k of ["from", "to", "at"]) if (k in o) o[k] = vertex(o[k]);
    for (const k of ["points", "vertices"]) if (Array.isArray(o[k])) o[k] = o[k].map(vertex);
    if (Array.isArray(o.halfplanes))
      o.halfplanes = o.halfplanes.map((a) => (Array.isArray(a) ? a.map((x) => expression(x)) : a));
  }

  // An explicit reading sometimes drives a point. Promote only its formula,
  // recursively, keeping the original public order and measurement identity.
  // orderConstruction remains the single evaluation order and cycle detector.
  const bound = new Set([...list(out.controls), ...list(out.values)].map((v) => v.key));
  for (const id of anchors) {
    bound.add(id + "_x");
    bound.add(id + "_y");
  }
  for (const id of list(out.system?.unknowns)) bound.add(id);
  const formulas = new Map(
    list(out.readings)
      .filter(
        (r) =>
          scalar(r.expr) &&
          !["distance", "area", "overlap", "region", "fractionOf", "rateOf"].some((k) => r[k] != null),
      )
      .map((r) => [r.key, r]),
  );
  for (const key of need) {
    const r = formulas.get(key);
    if (bound.has(key) || !r || r.expr === key) continue;
    (out.values ??= []).push({ key, expr: expression(r.expr, true) });
    bound.add(key);
    r.expr = key;
  }
}

// If the author supplied the full constraints and named the required outputs
// but omitted the solve, there is no need to ask the model for a closed form.
// Only an otherwise unbound, explicitly requested scalar may be an unknown.
// A coefficient array without column names has no recoverable ordering.
function completeNamedSystem(out) {
  if (out.system != null && (!row(out.system) || Object.keys(out.system).some(k => k !== "equations"))) return;
  const equations = out.system == null
    ? list(out.checks).filter(c => (c.op ?? "eq") === "eq").map(({left, right}) => ({left, right}))
    : list(out.system.equations);
  if (equations.length < 1 || equations.length > 4) return;
  const symbols = new Set();
  for (const item of equations) {
    const equation = typeof item === "string" ? item
      : row(item) && scalar(item.left) && scalar(item.right) ? item.left + "=" + item.right : "";
    if (!equation || equation.length > 400) return;
    for (const match of equation.matchAll(/[a-zA-Z]\w*/g)) symbols.add(match[0]);
  }
  const bound = new Set([...list(out.controls), ...list(out.values)].map(v => v.key));
  const outputs = list(out.readings);
  const direct = r => ["area","angle","distance","fractionOf","overlap","region","rateOf"].every(k => r[k] == null);
  for (const r of outputs) if (!direct(r) || r.expr != null && r.expr !== r.key) bound.add(r.key);
  const missing = new Set();
  for (const r of outputs) {
    if (!direct(r)) continue;
    const name = r.expr ?? r.key;
    if (valid(name) && symbols.has(name) && !bound.has(name) && !/_[xy]$/.test(name) &&
        !["e","pi"].includes(name)) missing.add(name);
  }
  if (missing.size !== equations.length) return;
  // The original checks, inequalities and controls remain in force. Rank,
  // affine dependence and all residuals are checked again by compileSystem.
  out.system = { unknowns: [...missing], equations };
}

export function normalizeStage(raw) {
  if (!row(raw)) return raw;
  if (raw.system?.transition != null) return expandTransition(raw);
  const out = { ...raw };
  for (const k of ["controls", "points", "objects", "values", "readings", "checks"]) {
    if (raw[k] == null) continue;
    const table = k === "checks" ? raw[k] : unpack(k, raw[k]);
    if (!Array.isArray(table) || table.length > 64 || !table.every(row)) return raw;
    out[k] = structuredClone(table);
  }
  for (const c of list(out.controls)) fields(c, { id: "key", default: "value", initial: "value" });
  for (const p of list(out.points)) fields(p, { key: "id" });
  for (const r of [...list(out.readings), ...list(out.values)])
    fields(r, { id: "key", formula: "expr", expression: "expr" });
  const aliases = new Map();
  const reserved = new Set(list(out.values).map((v) => v.key));
  for (const p of list(out.points)) {
    reserved.add(p.id + "_x");
    reserved.add(p.id + "_y");
  }
  const readings = [...list(out.controls), ...list(out.readings)];
  for (const r of readings) if (r.label) aliases.set(r.label, aliases.has(r.label) ? null : r.key);
  for (const o of list(out.objects)) {
    // Some drafts append a coordinate suffix to a named readout.
    // Prefer a unique, actually declared field. Never bind by proximity.
    if (o.at && typeof o.readout==="string" && o.readout.endsWith("@xy") && o.readout!=="@xy") {
      const name=o.readout.slice(0,-3);
      const matches=readings.filter(r=>r.key===name);
      if (matches.length===1 && name!==o.at) o.readout=name;
      else if (!matches.length && name===o.at) o.readout="@xy";
    }
    if (o.type === "segment") o.type = "line";
    if (o.type === "polygon") o.type = "area";
    if (["circle", "wheel", "gear"].includes(o.type)) fields(o, { center: "at", radius: "r" });
    if (["block", "tank", "lens", "rect"].includes(o.type)) fields(o, { width: "w", height: "h" });
    if (["line", "arrow", "ray", "guide", "dimension"].includes(o.type))
      fields(o, { start: "from", end: "to" });
    if (
      aliases.get(o.readout) &&
      o.readout !== "@xy" &&
      !reserved.has(o.readout) &&
      !readings.some((r) => r.key === o.readout)
    )
      o.readout = aliases.get(o.readout);
  }
  if(Array.isArray(raw.events)) out.events=raw.events.map(event=>
    event?.op==="at" && Number.isFinite(event.target) && !Object.hasOwn(event,"value")
      ? {...event,op:"first"} : event);
  expandExpressions(out);
  const anchors = bindAxes(out);
  bindLocals(out, anchors);
  const coordinates = separatePointNames(out, anchors);
  rewriteExpressions(out, anchors, coordinates);
  completeNamedSystem(out);
  const replacements = repairTensionVectors(out);
  if (!replacements) return out;
  // A newly bound display readout may have to enter the construction
  // graph. Do not let that optional edit exceed the compiler's value budget.
  const revised = structuredClone(out);
  for (const p of revised.points) Object.assign(p, replacements.get(p.id));
  rewriteExpressions(revised, anchors);
  return revised.values?.length > 42 ? out : revised;
}
