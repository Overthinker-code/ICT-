// Structural comparison only. Preserve token boundaries, function calls and
// grouping. In particular, neither matching a few frames nor stripping spaces
// from "a b" makes it safe to replace an expression by an existing quantity.
const name = /^[A-Za-z]\w*$/;
const tokenPattern = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]\w*|[^\s]/g;
function signature(expr, resolve = (key) => key) {
  if (typeof expr !== "string" && !Number.isFinite(expr)) return;
  const text = Object.is(expr, -0) ? "-0" : String(expr);
  if (text.length > 220) return;
  const tokens = text.match(tokenPattern);
  if (!tokens || tokens.length > 100) return;
  let i = 0;
  function collect(call = false) {
    const parts = [];
    while (i < tokens.length && tokens[i] !== ")") {
      const token = tokens[i++];
      if (token === "(") {
        const isFunction = name.test(tokens[i - 2] ?? "");
        const group = collect(isFunction);
        if (!group || tokens[i++] !== ")") return;
        parts.push(isFunction ? parts.pop() + group : group);
      } else if (name.test(token) && tokens[i] !== "(") {
        const value = resolve(token);
        if (!value) return;
        parts.push(value);
      } else if (/^[.0-9]/.test(token) && Number.isFinite(+token)) parts.push(String(+token));
      else parts.push(token);
    }
    if (!parts.length) return;
    // Exact numeric identities on a single identifier. Do not commute,
    // cancel factors, or remove a possibly singular division.
    if (!call) {
      const [a, op, b] = parts;
      if (parts.length === 2 && a === "+" && name.test(op)) return op;
      if (parts.length === 3 && b === "1" && ["*", "/", "^"].includes(op) && name.test(a)) return a;
      if (parts.length === 3 && a === "1" && op === "*" && name.test(b)) return b;
    }
    const result = parts.join(" ");
    if (result.length > 2048) return;
    return call || parts.length > 1 ? "(" + result + ")" : result;
  }
  const result = collect();
  return i === tokens.length ? result : undefined;
}

// Materialize aliases lazily and with a hard size bound. A dependency cycle
// can never prove equivalence. The real graph compiler reports its full path.
function expanded(definitions) {
  const cache = new Map();
  const resolve = (key) => {
    if (!definitions.has(key)) return key;
    if (!cache.has(key)) {
      cache.set(key, undefined);
      cache.set(key, signature(definitions.get(key), resolve));
    }
    return cache.get(key);
  };
  return (expr) => signature(expr, resolve);
}
function equal(a, b, expand) {
  const direct = signature(a);
  if (direct && direct === signature(b)) return true;
  if (!expand) return false;
  const resolved = expand(a);
  return !!resolved && resolved === expand(b);
}

// Display-only scaling: the rendering coordinates still use the original
// quantity. Accept only a single explicit, positive decimal scale and a
// named unit. Never infer that the chosen scale is physically correct.
function displayScale({ key, expr, unit }) {
  if (!unit || typeof expr !== "string") return false;
  const tokens = expr.match(tokenPattern);
  if (tokens?.length !== 3) return false;
  const [left, op, right] = tokens;
  const factor =
    left === key && (op === "*" || op === "/") ? right : right === key && op === "*" ? left : null;
  const value = Number(factor);
  return (
    value > 0 &&
    value !== 1 &&
    Math.abs(Math.log10(value)) <= 12 &&
    10 ** Math.round(Math.log10(value)) === value
  );
}

// A repeated self-reference is harmless only when another declaration
// actually supplies its value. A lone x=x stays in the graph and fails.
export function bindStageSymbols(input) {
  const controls = new Set(input.controls.map((c) => c.key));
  const coords = new Map();
  for (const p of input.points) {
    if (typeof p.id !== "string") continue;
    for (const axis of ["x", "y"]) coords.set(p.id + "_" + axis, [p, axis]);
  }
  const producers = new Map();
  for (const v of input.values) {
    const self = signature(v.expr) === v.key;
    if (self && (controls.has(v.key) || coords.has(v.key) || producers.has(v.key))) continue;
    const old = producers.get(v.key);
    if (old && signature(old.expr) !== v.key && !equal(old.expr, v.expr))
      throw Error("中间量 " + v.key + " 重复且表达式不同，请分开命名。");
    producers.set(v.key, v);
  }
  for (const [key, [point, axis]] of coords) {
    const v = producers.get(key);
    if (!v) continue;
    const prior = point[axis];
    if (prior == null || v.expr == null || (signature(prior) !== key && !equal(prior, v.expr)))
      throw Error(key + " 已由点坐标定义，请为其他量换一个名称。");
    point[axis] = v.expr;
    producers.delete(key);
  }
  input.values = [...producers.values()];
  const definitions = new Map(input.values.map((v) => [v.key, v.expr]));
  for (const [key, [point, axis]] of coords) if (point[axis] != null) definitions.set(key, point[axis]);
  const expand = expanded(definitions);
  const aliases = new Map();
  const used = new Set([
    ...controls,
    ...coords.keys(),
    ...definitions.keys(),
    ...input.points.map((p) => p.id),
    ...input.readings.map((r) => r.key),
  ]);
  for (const r of input.readings) {
    if (r.distance || r.area || r.overlap) continue;
    const key = r.key;
    if (!(controls.has(key) || coords.has(key) || definitions.has(key))) continue;
    const scale = definitions.has(key) && !coords.has(key) && !controls.has(key) && displayScale(r);
    if (
      !Object.hasOwn(r, "expr") ||
      signature(r.expr) === key ||
      (definitions.has(key) && equal(r.expr, definitions.get(key), expand))
    )
      r.expr = key;
    else if (!scale)
      throw Error("名称 " + key + " 重复，引用原量请填 expr 为 " + key + "，换算或新公式须另取读数名。");
    if (controls.has(key) || scale) {
      if (aliases.has(key)) throw Error("读数名不能重复。");
      let stem = scale ? key.slice(0, 26) + "_out" : ("read" + key).slice(0, 31),
        candidate = stem;
      for (let n = 1; used.has(candidate); n++) candidate = stem.slice(0, 27) + "_" + n;
      aliases.set(key, candidate);
      used.add(candidate);
      if (scale) {
        for (const o of input.objects) if (o.readout === key) o.readout = candidate;
      }
      r.key = candidate;
    }
  }
  for (const r of input.readings) if (aliases.has(r.rateOf)) r.rateOf = aliases.get(r.rateOf);
  return aliases;
}

// A single-letter control may shadow Euler's constant. Rename the explicit
// binding before compiling, including drags and stored settings. No general
// text substitution: labels, units, scientific notation and point ids survive.
export function bindControlNames(args) {
  if (!Array.isArray(args.controls) || !args.controls.some(c => c?.key === "e")) return args;
  const serialized = JSON.stringify(args);
  let alias = "controlE";
  while (serialized.includes(alias)) alias += "x";
  if (alias.length > 26) throw Error("请为控制量 e 指定唯一的英文名。");
  const token = s => typeof s === "string" ? s.replace(/\be\b/g, alias) : s;
  const rows = (table, keys) => {
    if (!Array.isArray(table)) return;
    for (const row of table) {
      if(!row || typeof row !== "object") continue;
      for (const key of keys.split(" ")) if (Object.hasOwn(row,key)) row[key] = token(row[key]);
    }
  };
  const out = structuredClone(args);
  out.driver = token(out.driver);
  rows(out.controls, "key");
  rows(out.values, "expr");
  rows(out.readings, "expr");
  rows(out.points, "x y drag dragY ratio radius angle");
  rows(out.objects, "x y w h dx dy r baseY angle show fill shade min max count readout");
  rows(out.checks, "left right");
  rows(out.system?.rows, "speed rhs");
  for (const point of Array.isArray(out.points) ? out.points : [])
    if (Array.isArray(point?.radii)) point.radii = point.radii.map(token);
  for (const object of Array.isArray(out.objects) ? out.objects : [])
    for(const field of ["vertices","halfplanes"])
      if(Array.isArray(object?.[field]))
        object[field]=object[field].map(row=>Array.isArray(row)?row.map(token):row);
  for (const stop of Array.isArray(out.stops) ? out.stops : []) {
    if (!stop?.set || !Object.hasOwn(stop.set,"e")) continue;
    stop.set[alias]=stop.set.e;
    delete stop.set.e;
  }
  return out;
}
