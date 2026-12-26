import { inSI } from "./scene-invariant-relations.mjs";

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

// Some builders repeat the source formula rather than its name. Only
// factor a single decimal power off an entire product. A sum must be
// parenthesized: "1000*a+b" is not a conversion of "a+b".
function scaledDefinition(row, definition) {
  const unit = row.unit;
  if (typeof unit !== "string" || !unit || /\s/.test(unit)) return;
  if (!unitFamily(unit) && !["%", "Pa", "A", "V", "C", "F", "Ω", "Hz", "kg"].some(u => inSI(unit, u))) return;
  const source = signature(definition), product = signature(row.expr);
  if (!source || !product?.startsWith("(")) return;
  const tokens = product.slice(1, -1).match(tokenPattern);
  if (!tokens || tokens.length < 3) return;
  let depth = 0;
  for (const t of tokens) {
    if (t === "(") depth++;
    else if (t === ")") depth--;
    else if (!depth && /^[+\-,<>=!]$/.test(t)) return;
  }
  for (const [factor, op, body] of [
    [tokens[0], tokens[1], tokens.slice(2)],
    [tokens.at(-1), tokens.at(-2), tokens.slice(0, -2)],
  ]) {
    if (op !== "*" || signature(body.join(" ")) !== source) continue;
    const expr = factor + "*" + row.key;
    if (displayScale({ ...row, expr })) return expr;
  }
}

// Labels may name a source variable instead of the unique readout that
// displays it. Never select between competing views or follow a conversion.
function bindReadouts(input, controls, definitions, coords) {
  if (!input.objects.some(o => o.readout)) return;
  const fields = new Set(input.readings.map(r => r.key));
  const direct = new Map();
  for (const r of input.readings) {
    if (r.distance || r.area || r.overlap) continue;
    const key = signature(r.expr);
    if (!definitions.has(key) && !coords.has(key)) continue;
    direct.set(key, direct.has(key) ? null : r.key);
  }
  for (const object of input.objects) {
    const key = object.readout;
    if (!key || controls.has(key) || fields.has(key)) continue;
    const field = direct.get(key);
    if (field) object.readout = field;
  }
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
    let scale;
    if (
      !Object.hasOwn(r, "expr") ||
      signature(r.expr) === key ||
      (definitions.has(key) && equal(r.expr, definitions.get(key), expand))
    )
      r.expr = key;
    else {
      if (definitions.has(key) && !coords.has(key) && !controls.has(key))
        scale = displayScale(r) ? r.expr : scaledDefinition(r, definitions.get(key));
      if (!scale)
        throw Error("名称 " + key + " 重复，引用原量请填 expr 为 " + key + "，换算或新公式须另取读数名。");
      r.expr = scale;
    }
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
  bindReadouts(input, controls, definitions, coords);
  for (const r of input.readings) if (aliases.has(r.rateOf)) r.rateOf = aliases.get(r.rateOf);
  return aliases;
}

// A single-letter control may shadow Euler's constant. Rename the explicit
// binding before compiling, including drags and stored settings. No general
// text substitution: labels, units, scientific notation and point ids survive.
export function bindControlNames(args) {
  if (!Array.isArray(args.controls))return args;
  const control=args.controls.some(c=>c?.key==="e");
  const declared=Array.isArray(args.values) && args.values.filter(v=>v?.key==="e");
  if (!control && (!declared || declared.length!==1 ||
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(declared[0].expr).trim()))) return args;
  const serialized = JSON.stringify(args);
  let alias = control ? "controlE" : "declaredE";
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
  rows(out.values, "key expr");
  rows(out.readings, "key expr rateOf");
  rows(out.events, "key");
  rows(out.points, "x y drag dragY ratio radius angle");
  rows(out.objects, "x y w h dx dy r baseY angle show fill shade min max count readout");
  rows(out.checks, "left right");
  for (const name of ["rows", "equations"]) {
    const equations = out.system?.[name];
    if (!Array.isArray(equations)) continue;
    rows(equations, "speed rhs contactY left right");
    for (const r of equations)
      if (Array.isArray(r?.coefficients)) r.coefficients = r.coefficients.map(token);
    out.system[name] = equations.map(token);
  }
  for (const point of Array.isArray(out.points) ? out.points : [])
    if (Array.isArray(point?.radii)) point.radii = point.radii.map(token);
  // Coordinates embedded in a shape have the same expression scope as
  // authored points. A reference to a point named "e" is never an expression.
  const vertex = (row) => {
    if (Array.isArray(row)) return row.map(token);
    if (row && typeof row === "object") {
      for (const k of ["x", "y"]) if (Object.hasOwn(row, k)) row[k] = token(row[k]);
    }
    return row;
  };
  for (const object of Array.isArray(out.objects) ? out.objects : []) {
    if (!object || typeof object !== "object") continue;
    for (const field of ["at", "from", "to"]) if (Object.hasOwn(object, field)) object[field] = vertex(object[field]);
    for (const field of ["vertices", "points", "halfplanes"])
      if (Array.isArray(object[field])) object[field] = object[field].map(vertex);
  }
  for (const stop of Array.isArray(out.stops) ? out.stops : []) {
    if (!stop?.set || !Object.hasOwn(stop.set,"e")) continue;
    stop.set[alias]=stop.set.e;
    delete stop.set.e;
  }
  return out;
}

// A slider value is useful context, but cannot also be a requested output of
// a different dimension. Require all three signals before rejecting a draft:
// an explicit quantitative request, known unlike units, and a graph whose
// every readout is structurally just a control (including alias chains).
const physicalDimensions = [
  [/^(?:[cmunμk]?m|[毫厘千微]?米)$/, /长度|边长|周长|距离|位移|路程|高度|半径|直径/],
  [/^(?:[cmunμk]?m2|平方[毫厘千微]?米)$/, /面积/],
  [/^(?:[cmunμk]?m3|立方[毫厘千微]?米|m?L|毫?升)$/, /体积|容积/],
  [/^(?:[munμ]?s|min|h|毫?秒|分钟|小时)$/, /时间|时长|周期/],
  [/^(?:[cmunμk]?m\/s|km\/h|米每秒)$/, /(?<!角|加)速度|(?<!角)速率/],
  [/^(?:[cmunμk]?m\/s2|米每二次方秒)$/, /加速度/],
  [/^(?:rad|°|度|弧度)$/, /夹角|角度|转角/],
  [/^(?:[mk]?N|[千毫]?牛顿?)$/, /推力|张力|重力|拉力|合力|摩擦力/],
  [/^(?:[mkM]?J|[mkM]?Wh|[千毫]?焦耳?|千瓦时)$/, /动能|势能|能量|热量|做功|机械功/],
  [/^(?:[mkM]?W|[千毫]?瓦特?)$/, /功率/],
];
function unitFamily(unit) {
  const symbol = String(unit ?? "").normalize("NFKC").replace(/[\s^]/g, "");
  return physicalDimensions.find(([pattern]) => pattern.test(symbol));
}
export function unmeasuredOutput(input, question) {
  if (!question || question.length > 2200 || !input.readings.length) return;
  const definitions = new Map(input.values.map(({ key, expr }) => [key, expr]));
  const resolve = expanded(definitions);
  const incoming = new Set();
  for (const reading of input.readings) {
    const name = resolve(reading.expr);
    const source = input.controls.find((c) => c.key === name);
    const family = unitFamily(source?.unit);
    if (!source || !family || unitFamily(reading.unit) !== family) return;
    incoming.add(family);
  }
  for (const clause of question.split(/[，,。！？!?；;\n]/)) {
    if (/不要|不用|只看|只要|不必|不需|无需|不求|不算|先不|仅需|只需|只标|不显示/.test(clause)) continue;
    const target = clause.match(/([一-鿿]{1,30}?)(?:分别|应当|应该|能|是|为|有|等于|大约|约|会){0,3}(?:多少|多大|多长|多远|如何变化|怎样变化|怎么变化)/);
    if (!target) continue;
    for (const family of physicalDimensions) {
      const term = target[1].match(family[1])?.[0];
      if (!term || !target[1].endsWith(term)) continue;
      if (incoming.has(family) || input.controls.some((c) => c.label?.includes(term))) break;
      return term;
    }
  }
}
