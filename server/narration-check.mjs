import { variationClaim } from "./scene-variation.mjs";
// Cross-check *claims*, not the topic. Numeric prose is often a comparison,
// a premise or a derivation at a different setting. Require an unambiguous
// quantity + state, or a closed arithmetic equality. Never infer a setting
// from the answer we are testing. A skipped claim is not a passed check.
import { directionClaims } from "./narration-direction.mjs";
import { discreteClaims } from "./narration-steps.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { measurementUnit, unitScale, greek } from "./scene-bindings.mjs";
import { chineseNumber } from "./experiment-input.mjs";
import { stripCanvasCues } from "../shared/canvas-lesson.mjs";

const chineseUnits = new Map(
  Object.entries({
    米: "m",
    厘米: "cm",
    毫米: "mm",
    千米: "km",
    平方米: "m2",
    平方厘米: "cm2",
    平方毫米: "mm2",
    立方厘米: "cm3",
    立方毫米: "mm3",
    立方米: "m3",
    升: "L",
    毫升: "mL",
    秒: "s",
    米每秒: "m/s",
    厘米每秒: "cm/s",
    米每秒平方: "m/s2",
    "米/秒": "m/s",
    "米/秒^2": "m/s2",
    公里每小时: "km/h",
    千米每小时: "km/h",
    "千米/小时": "km/h",
    毫秒: "ms",
    分钟: "min",
    小时: "h",
    克: "g",
    千克: "kg",
    帕: "Pa",
    千帕: "kPa",
    帕斯卡: "Pa",
    千帕斯卡: "kPa",
    牛顿: "N",
    牛: "N",
    焦耳: "J",
    伏特: "V",
    安培: "A",
    度: "°",
    弧度: "rad",
    弧度每秒: "rad/s",
    度每秒: "°/s",
    千瓦时: "kWh",
    瓦时: "Wh",
    千瓦: "kW",
    瓦: "W",
  }),
);
// An incompatible dimension is actionable only for two known, explicit units.
const bases = "m m2 m3 kg s Hz Pa N J W A V F C Ω m/s m/s2 rad rad/s".split(" ");
const dimension = (u) => bases.find((b) => scale(u, b) !== undefined);
const energy = { Wh: 3600, kWh: 3600000 };
const canonical = (u) => chineseUnits.get(u) ?? measurementUnit(u);
function scale(from, to) {
  const a = canonical(from),
    b = canonical(to);
  if (a === "°" && b === "rad") return Math.PI / 180;
  if (a === "rad" && b === "°") return 180 / Math.PI;
  if (a === "°/s" && b === "rad/s") return Math.PI / 180;
  if (a === "rad/s" && b === "°/s") return 180 / Math.PI;
  if (Object.hasOwn(energy, a) || Object.hasOwn(energy, b)) {
    const source = energy[a] ?? unitScale(a, "J");
    const target = energy[b] ?? unitScale(b, "J");
    if (Number.isFinite(source) && Number.isFinite(target)) return source / target;
    return;
  }
  const intervals = { ns: 1e-9, μs: 1e-6, ms: 1e-3, s: 1, min: 60, h: 3600 };
  if (Object.hasOwn(intervals, a) && Object.hasOwn(intervals, b)) return intervals[a] / intervals[b];
  if (a === "km/h" && b === a) return 1;
  if (a === "km/h") return unitScale("m/s", b) / 3.6 || undefined;
  if (b === "km/h") return unitScale(a, "m/s") * 3.6 || undefined;
  return unitScale(a, b);
}
function normalize(s) {
  return s
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .normalize("NFKC")
    .replace(/([\d)])\*\*(?=[\d(])/g, "$1^")
    .replace(/[θαβγωφΔλ]/g, (symbol) => greek[symbol])
    .replace(/\\(?:dfrac|tfrac)/g, "\\frac")
    .replace(/\\sqrt(\d)/g, "sqrt{$1}")
    .replace(/\\frac\{([cm]*m)\}\{s(\^2)?\}/g, "$1/s$2")
    .replace(/\\mathrm\s+([A-Za-z])\b/g, "$1")
    .replace(/\\(?:mathrm|text|boxed|mathbf|operatorname)\{([^{}]+)\}/g, "$1")
    .replace(/\\boxed\{([^{}]+)\}/g, "$1")
    .replace(/\$|\\[(),;!% ]|\*\*|\\(?:left|right|quad|qquad)\b/g, (m) => (m === "\\%" ? "%" : ""))
    .replace(/\\(?:approx|simeq)|≈/g, "≈")
    .replace(/\\(?:times|cdot)|[×·]/g, "*")
    .replace(/−/g, "-")
    .replace(/\^\{\\circ\}/g, "°")
    .replace(/\^\{([+-]?\d+)\}/g, "^$1")
    .replace(/(m)\s*\*\s*s\^-([12])/g, (_, m, p) => m + (p === "2" ? "/s^2" : "/s"))
    .replace(/_\{(\w+)\}/g, "_$1")
    .replace(/\^?\\circ/g, "°")
    .replace(/\\(frac|sin|cos|tan)(?=\d)/g, "$1")
    .replace(/\\([a-zA-Z]+)\b/g, "$1")
    .replace(/[ \t]/g, "");
}

const simple =
  /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:[eE]([+-]?\d+)|\*10\^([+-]?\d+))?([\p{L}°%Ωμ]+(?:\/[\p{L}]+)?(?:\^?[23])?)?$/u;
function quantity(s) {
  const literal = s.replace(/(?:时刻|的情况下|的状态下|左右|时有|处|下|(?<!小)时)$/, "");
  // Restrict spoken numerals to full quantities. “一百二” is ambiguous.
  const normalized = literal.startsWith("百分之") ? literal.slice(3) + "%" : literal;
  const input = normalized.replace(
    /^(负?)([零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]+)?)/,
    (raw, sign, n) => {
      if (/[百千][一二两三四五六七八九]$/.test(n)) return raw;
      const value = chineseNumber(n);
      return Number.isFinite(value) ? (sign ? "-" : "") + value : raw;
    },
  );
  const m = simple.exec(input);
  if (!m) {
    // An explicit radical or fraction followed by a unit is a valid
    // measurement too. Do not salvage a partial symbolic or mixed unit term.
    const match = /^(.{1,120}?)([\p{L}°%]+(?:\/[\p{L}]+)?(?:\^?[23])?)?$/u.exec(input);
    if (!match) return;
    const value = arithmetic(match[1]);
    if (value !== undefined) return { value, unit: match[2] ?? "", rounding: 0 };
    return;
  }
  const exponent = Number(m[2] ?? m[3] ?? 0);
  const value = Number(m[1]) * 10 ** exponent;
  if (!Number.isFinite(value) || Math.abs(exponent) > 60) return;
  // Respect the precision at which a rounded measurement was printed.
  const decimals = m[1].split(".")[1]?.length ?? 0;
  return { value, unit: m[4] ?? "", rounding: 0.500001 * 10 ** (exponent - decimals) };
}

// Numeric chains can be checked even without a named canvas field. Accept
// only complete, bounded expressions; never execute pasted formula text.
const compile = scalarCompiler({}, 1e14);
function arithmetic(s) {
  if (s.length > 120 || !/^[\d+\-*/^.(){}a-zπ°]+$/.test(s) || !/\d/.test(s)) return;
  if (/tan(?!\(?[+-]?\d+(?:\.\d+)?°)/.test(s)) return;
  let expr = s.replace(/π/g, "pi");
  // Degree marks scope a single numeric argument. Bare angles, misplaced
  // parentheses, inverse functions and tangent poles must remain unbound.
  if (expr.includes("°")) {
    if (/arc|asin|acos|atan/.test(expr)) return;
    expr = expr.replace(
      /(sin|cos|tan)(?:\(([+-]?\d+(?:\.\d+)?)°\)|([+-]?\d+(?:\.\d+)?)°)/g,
      (term, fn, grouped, bare) => {
        const x = Number(grouped ?? bare);
        if (Math.abs(x) > 1e5 || (fn === "tan" && Math.abs(x % 180) === 90)) return term;
        return fn + "((" + x + ")*pi/180)";
      },
    );
    if (expr.includes("°")) return;
  }
  // Resolve only balanced TeX terms. Radian trig inputs require explicit π.
  for (let depth = 0; depth < 4; depth++) {
    const next = expr
      .replace(
        /frac(?:\{([^{}]+)\}|(\d))(?:\{([^{}]+)\}|(\d))/g,
        (_, a, b, c, d) => "((" + (a ?? b) + ")/(" + (c ?? d) + "))",
      )
      .replace(/sqrt\{([^{}]+)\}/g, "sqrt($1)");
    if (next === expr) break;
    expr = next;
  }
  // Juxtaposition after an ungrouped divisor (1/2π, 6/2(1+2)) is ambiguous.
  if (/\/\d+(?:\.\d+)?(?=π|pi|sin|cos|tan|sqrt|\()/.test(s)) return;
  for (const call of expr.matchAll(/(?:sin|cos|tan)\(/g)) {
    let end = call.index + 4,
      depth = 1;
    while (depth && end < expr.length) {
      if (expr[end] === "(") depth++;
      if (expr[end] === ")") depth--;
      end++;
    }
    if (depth || !expr.slice(call.index + 4, end).includes("pi")) return;
  }
  expr = expr.replace(/(\d|\)|pi)(?=pi|sin|cos|tan|sqrt|\()/g, "$1*");
  if (!/[+*/^]|\d-|sqrt|pi/.test(expr) || /[a-z]/.test(expr.replace(/sqrt|pi|sin|cos|tan/g, ""))) return;
  try {
    const n = compile(expr)({});
    if (Number.isFinite(n) && Math.abs(n) < 1e13) return n;
  } catch {
    /* unsupported syntax */
  }
}

// Build an unambiguous name table. A symbol shared by two bindings is
// discarded, even if both happen to have the same value in the first frame.
function labels(fields, aliases = {}) {
  const names = new Map();
  for (const field of fields) {
    const keys = Object.keys(aliases).filter((k) => aliases[k] === field.key);
    const caption =
      typeof field.label === "string" &&
      field.label.match(/^(.+?[\p{Script=Han}])(?:\s+|\()([A-Za-z]\w*|[θαβγωφΔλ])\)?$/u);
    // Only explicit caption boundaries authorize a symbol alias. If two
    // quantities advertise that same symbol the alias stays ambiguous.
    for (const raw of [field.label, field.key, ...keys, caption?.[1], caption?.[2]]) {
      if (typeof raw !== "string" || !raw || raw.length > 48) continue;
      const name = normalize(raw);
      if (names.has(name) && names.get(name) !== field) names.set(name, null);
      else names.set(name, field);
    }
  }
  return names;
}

// A formula often repeats the label and its symbol together ("电流 I").
// Require that both parts bind to that same reading. Never split an
// unknown label into a guessed scope and a familiar suffix.
function lookup(names, c) {
  for (const raw of [c.name, c.trimmed]) {
    if (names.has(raw)) return names.get(raw);
    const name = raw.replace(/^读数|(?:的?读数|控件|滑块)$/g, "").replace(/^[“「]([^”」]+)[”」]$/, "$1");
    if (names.has(name)) return names.get(name);
    const parts = /^([\p{Script=Han}]{2,})\(?([A-Za-z]\w*)\)?$/u.exec(name);
    if (parts && names.get(parts[1]) && names.get(parts[1]) === names.get(parts[2]))
      return names.get(parts[1]);
  }
}

function geometry(shot, unit) {
  const result = [];
  if (!unit || !shot) return result;
  function measure(names, value) {
    for (const label of names) result.push({ key: label, label, unit, value, geometry: true });
  }
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const routed = new Set();
  const points = new Set(shot.objects.flatMap((o) => o.refs));
  for (const id of points) {
    if (!/^[A-Z]$/.test(id)) continue;
    const obj = shot.objects.find((o) => o.type === "point" && o.refs[0] === id);
    if (obj?.label && obj.label !== id) continue;
    for (const [key, axis] of [
      ["x", "横坐标"],
      ["y", "纵坐标"],
    ])
      measure([id + axis, id + "的" + axis, id + "点" + axis], shot.points[id][key]);
  }
  for (const o of shot.objects) {
    if (o.refs.length !== 2 || !o.refs.every((name) => /^[A-Z]$/.test(name))) continue;
    const edge = [...o.refs].sort().join("");
    if (routed.has(edge)) continue;
    routed.add(edge);
    const length = distance(...o.nodes);
    for (const id of [edge, [...edge].reverse().join("")])
      measure(["|" + id + "|", id + "长", "线段" + id + "的长度"], length);
  }
  // Distinct constructions can share the same units. Derive shape facts
  // from visible geometry, never from model-authored captions or equations.
  const disks = shot.objects.filter((o) => o.type === "circle");
  if (disks.length === 1) measure(["半径"], disks[0].r);
  if (disks.length === 2) {
    const [a, b] = disks,
      d = distance(a.nodes[0], b.nodes[0]);
    measure(["圆心距", "两圆圆心距"], d);
    if (d > Math.abs(a.r - b.r) && d < a.r + b.r) {
      const x = (d * d + (a.r - b.r) * (a.r + b.r)) / (2 * d);
      const h = Math.sqrt(Math.max(0, (a.r - x) * (a.r + x)));
      measure(["公共弦长", "公共弦长度"], 2 * h);
      measure(["半弦长", "公共弦的一半"], h);
      if (a.r === b.r) measure(["弦心距", "圆心到公共弦的距离"], d / 2);
    }
  }
  return result;
}

// A reading may be independent of an omitted control. Trace the complete
// expression graph first; agreement at two frames is not independent proof.
// Non-scalar geometry, rates, cyclic or unknown bindings remain unverified.
function timeIndependent({ stage, controls, driver }, field, set) {
  // A configuration can determine an outcome independent of playback
  // position. Never fill in a missing physical parameter or angle.
  const missing = controls.filter((a) => !Object.hasOwn(set, a.key));
  if (missing.length !== 1 || missing[0].key !== driver || !scale(missing[0].unit, "s")) return false;
  const values = new Map((stage.values ?? []).map((item) => [item.key, item.expr]));
  const state = new Map();
  let reliesOnInput = false;
  function known(id) {
    if (id === "pi") return true;
    if (Object.hasOwn(set, id)) {
      reliesOnInput = true;
      return true;
    }
    if (!values.has(id) || state.has(id)) return state.get(id) === true;
    state.set(id, false);
    const valid = expression(values.get(id));
    state.set(id, valid);
    return valid;
  }
  function expression(expr) {
    if (Number.isFinite(expr)) return true;
    if (typeof expr !== "string" || !expr.length || expr.length > 220) return false;
    const symbols = expr.match(/[A-Za-z][A-Za-z_0-9]*/g) ?? [];
    return symbols.every(known);
  }
  return !field.rateOf && expression(field.expr) && reliesOnInput;
}

function sceneReplay(v) {
  const frames = new Map();
  let model;
  return (set) => {
    const key = JSON.stringify(set);
    if (frames.has(key)) return frames.get(key);
    if (frames.size >= 24) return;
    let names;
    try {
      model ??= stageCompiler({ ...v.stage, driver: v.driver, controls: v.controls });
      const shot = model.frame({ ...model.defaults, ...set });
      const read = stageReadings(model.input, shot.measurements);
      names = labels(
        v.stage.readings.map((r) => ({ ...r, value: read[r.key] })),
        v.readingAliases,
      );
      for (const fact of geometry(shot, v.stage.unit)) {
        // A direct display of this same point is one observation, not a
        // second ambiguous binding. A differing display stays ambiguous.
        const name = normalize(fact.label),
          existing = names.get(name);
        if (!names.has(name)) names.set(name, fact);
        else if (existing) {
          const displayed = existing.value * scale(existing.unit, fact.unit);
          const same =
            normalize(existing.label ?? existing.key) === name &&
            Math.abs(displayed - fact.value) <= 1e-10 * Math.max(Math.abs(displayed), Math.abs(fact.value));
          if (!same) names.set(name, null);
        }
      }
    } catch {
      names = undefined; // a missing/invalid state is not evidence
    }
    frames.set(key, names);
    return names;
  };
}

function parseClause(s) {
  // Only accept complete assignments. "动力势能" must never match "势能"
  // by suffix; stripping arbitrary words would also lose signs and deltas.
  const parts = s.split(
    /(?:大约|约|大概|差不多|恰好|就|应)?(?:等于|(?:为|是|取|设为|调到|调至|拉到|移到|约|大概)(?=frac\{|sqrt\{|[+\-\d约.(负零〇一二两三四五六七八九十百千]))|≈|=|:/,
  );
  if (parts.length === 1) {
    // Phrasing such as “厚度 2 mm 时”. A bare formula symbol followed
    // by a digit could be a subscript instead. Only allow a full name.
    const implicit = /^(.{1,40}?[\p{Script=Han}”」])([+\-]?\d.+)$/u.exec(s);
    if (implicit) parts.splice(0, 1, implicit[1], implicit[2]);
  }
  if (parts.length < 2 || parts.length > 7) return;
  const q = quantity(parts.at(-1).replace(/^约/, "").replace(/\.$/, ""));
  if (!q) return;
  const name = parts[0];
  const trimmed = name.replace(
    /^(?:此时的|此时|此刻|这时候|这时|当|令|把|将|则|所以|因此|得到|可得|可读出|可以看到|画布上|初始状态下|初始时|初始|默认时|默认)/,
    "",
  );
  return { s, name, trimmed, q, expr: parts.at(-2), approximate: /约|≈|左右|大概|差不多/.test(s) };
}
function setting(controls, assignments, initial) {
  const set = Object.create(null);
  for (const { control, q, approximate } of assignments) {
    if (!control) continue;
    if (approximate) return;
    // Canonicalize unit-conversion roundoff so equivalent rephrases carry
    // the same state identity (e.g. 29 cm and 0.29 m).
    const n = +(q.value * scale(q.unit, control.unit)).toPrecision(15);
    if (!Number.isFinite(n) || n < control.min || n > control.max) return;
    if (Object.hasOwn(set, control.key) && n !== set[control.key]) return;
    set[control.key] = n;
  }
  for (const c of controls) {
    if (initial && Object.hasOwn(set, c.key) && set[c.key] !== c.value) return;
    if (initial) set[c.key] = c.value;
  }
  if (Object.keys(set).length)
    return Object.fromEntries(
      controls.filter((c) => Object.hasOwn(set, c.key)).map((c) => [c.key, set[c.key]]),
    );
}

// Preserve physical line indices so a bounded local repair can re-check
// only the implicated lines. A code block is not a claim about the scene.
function* sentenceLines(text) {
  const lines = text.slice(0, 16000).split("\n");
  if (text.length > 16000) {
    const tail = lines.at(-1);
    let end = tail.length;
    while (end && !/[。；;!?！？]/.test(tail[end - 1])) end--;
    lines[lines.length - 1] = tail.slice(0, end);
  }
  let fence;
  for (const [line, raw] of lines.entries()) {
    const marker = raw.match(/^\s*(```|~~~)/)?.[1];
    if (marker) {
      if (!fence || fence === marker) fence = fence ? undefined : marker;
      continue;
    }
    if (fence || !raw.trim()) continue;
    const row = stripCanvasCues(raw).replace(/^\s*(?:[-*+#]+|\d{1,2}[.)、])\s+/u, "");
    // A complete numeric chain nested in a prose clause has its own
    // boundaries. Keep trailing units, questions and negations in scope.
    const separated = row.replace(
      /(?:\\\(([^\n$]{1,130}?)\\\)|(?<!\$)\$([^\n$]{1,130})\$)(?=[ \t]*[\u4e00-\u9fff])/gu,
      (raw, parens, dollars) => {
        const value = normalize(parens ?? dollars);
        if (!/^[a-zA-Z]\w*=/.test(value) || /[,<>≤≥]/.test(value)) return raw;
        const claim = parseClause(value);
        if (!claim || !dimension(claim.q.unit) || arithmetic(claim.expr) === undefined) return raw;
        return "," + raw + ",";
      },
    );
    for (const part of normalize(separated).split(/[。;!]|(?<=\?)/)) {
      // A separate comment on the interpretation of an actual measurement
      // need not negate a numeric equality in the preceding clause.
      const interpretation = /[?错误]|反例|假设|不对|不成立/.test(part)
        ? [part]
        : part.split(/[,:](?=(?:这|该|此)(?:不是|并非|不表示|不意味着))/);
      for (const sentence of interpretation) yield { line, sentence };
    }
  }
}

export function checkNarration(text, verified, { arithmeticOnly = false } = {}) {
  const result = { checked: 0, witnesses: [], conflicts: [], feedback: "" };
  if (
    typeof text !== "string" ||
    (!arithmeticOnly &&
      (!verified?.verification?.checked ||
        verified.verification.ok === false ||
        verified.type !== "dynamicScene" ||
        verified.evidence?.unresolved ||
        !Array.isArray(verified.stage?.readings) ||
        !verified.stage.readings.length ||
        !Array.isArray(verified.controls) ||
        !verified.controls.length))
  )
    return result;
  for (const { conflict, ...witness } of arithmeticOnly ? [] : directionClaims(text, verified)) {
    result.checked++;
    result.witnesses.push(witness);
    if (conflict && result.conflicts.length < 3) result.conflicts.push(witness);
  }
  // A single letter declared as a variable elsewhere in the derivation
  // is not an explicit unit (e.g. 5h with a depth h, or 2m with mass m).
  const variables = new Set(
    Array.from(text.matchAll(/(?<![A-Za-z0-9])([A-Za-z])\s*(?:[=≈<>≤≥]|\\(?:le|ge)\b)/g), (m) => m[1]),
  );
  const replay = arithmeticOnly ? undefined : sceneReplay(verified);

  const controls = labels(arithmeticOnly ? [] : verified.controls);
  const add = (claim, field, expected, unit, set, source, incompatible = false) => {
    if (!Number.isFinite(expected)) return;
    const witness = { field, source, set: { ...set }, expected: +expected.toPrecision(8), unit };
    result.checked++;
    result.witnesses.push(witness);
    const difference = Math.abs(expected - claim.q.value);
    const tolerance = claim.indexed
      ? 1e-9 * Math.abs(expected)
      : (claim.approximate && source !== "算术复算" ? 0.006 : 0.001) * Math.abs(expected);
    // A fixed absolute epsilon would accept a tenfold error at SI scales.
    // Do not let an equality to an exact integer hide an error as large
    // as half a unit. Approximate and displayed measurements may round.
    const exactInteger = source === "算术复算" && !claim.approximate && claim.q.rounding === 0.500001;
    const allowed = exactInteger
      ? 1e-12 * Math.max(Math.abs(expected), Math.abs(claim.q.value), /sin|cos|tan/.test(field) ? 1 : 0)
      : Math.max(claim.q.rounding, tolerance);
    if (!incompatible && difference <= allowed) return;
    result.conflicts.push({
      line: claim.line,
      claim: claim.s,
      ...witness,
      ...(incompatible && { issue: "量纲不一致" }),
    });
  };
  for (const { line, sentence } of sentenceLines(text)) {
    if (result.conflicts.length >= 3) break;
    const variation = !arithmeticOnly && variationClaim(sentence, line, verified);
    if (variation) {
      const { conflict, ...witness } = variation;
      result.checked++;
      result.witnesses.push(witness);
      if (conflict) result.conflicts.push(witness);
      if (result.conflicts.length >= 3) break;
    }
    if (
      !sentence ||
      sentence.length > 500 ||
      /\?|错误|误以为|有误|不符|不对|并非|不是|假设|假如|若改|若不|若忽略|不应|不能|不要|差异|不成立|反例|不等|误差|假想|相反|另取|换成|分别|对比|比较|变为|变成|改为|改到|改成|改至|增至|升至|降至|从.+到|接着|随后|再将|再把/.test(
        sentence,
      )
    )
      continue;
    // A discrete series can use a subscript instead of the name of the
    // display field. Require the *same explicit index* on both sides, a
    // single control and a unique reading with the printed unit. Never bind
    // a bare sequence number, a probability without units, or a comparison.
    const axis = verified?.controls?.[0];
    const series =
      !arithmeticOnly &&
      verified.controls.length === 1 &&
      axis.discrete &&
      !verified.evidence?.unchecked &&
      /^([a-zA-Z]\w*)=(\d+)[:,]([a-zA-Z]+)_(\d+)(?:≈|=)([+-]?\d+(?:\.\d+)?)%\.?$/.exec(sentence);
    if (series && axis.key === series[1] && series[2] === series[4]) {
      const set = { [axis.key]: Number(series[2]) };
      const percent = verified.stage.readings.filter((f) => canonical(f.unit) === "%");
      const field = percent.length === 1 && replay(set)?.get(normalize(percent[0].key));
      if (field && canonical(field.unit) === "%") {
        add(
          { line, s: sentence, indexed: true, q: quantity(series[5] + "%") },
          field.label || field.key,
          field.value,
          "%",
          set,
          "画布读数",
        );
        continue;
      }
    }
    // Keep the two axes separate. A unit after the pair applies to both.
    const clauses = sentence
      .replace(/:(?=当|初始|默认)|读数:/g, ",")
      .replace(/([\d°%A-Za-z]):(?=[\p{Script=Han}A-Za-z])/gu, "$1,")
      .replace(/\.$/, "")
      .replace(/^(初始状态|初态|默认状态|初始时):/, "$1,")
      .replace(
        /([=为是取到至][+-]?[\d零〇一二两三四五六七八九十百千][\p{L}\d.^-]{0,14}时):?(?=[A-Za-z\p{Script=Han}])/gu,
        "$1,",
      )
      .replace(
        /(^|[,、])([A-Z])=\(([+-]?[\d.]+),([+-]?[\d.]+)\)([\p{L}]+)(?=$|[,、])/gu,
        "$1$2横坐标=$3$5,$2纵坐标=$4$5",
      );
    // An inequality separates assertions. Joining its two sides would
    // assign the right-most value to the left-most label.
    const claims = clauses
      .split(/[,、<>≤≥]|(?:leq?|geq?)(?=[A-Z])/)
      .map(parseClause)
      .filter(Boolean);
    if (!claims.length) continue;
    for (const c of claims) {
      c.line = line;
      c.control = lookup(controls, c);
    }
    // Rebind an explicit angular assignment within this one assertion.
    // This catches a correct-looking inverse angle attached to the wrong
    // projection even when the canvas and narration share the same error.
    for (const c of claims) {
      const trig = /^(sin|cos)(?:\(([a-zA-Z]+)\)|([a-zA-Z]+))$/.exec(c.trimmed);
      if (!trig || c.q.unit || result.conflicts.length >= 3) continue;
      const name = trig[2] ?? trig[3];
      if (!/^(?:theta|alpha|beta|gamma|phi|[a-zA-Z])$/.test(name)) continue;
      const angles = claims.filter((x) => x.trimmed === name);
      if (angles.length !== 1 || canonical(angles[0].q.unit) !== "°") continue;
      const { value, rounding } = angles[0].q;
      if (Math.abs(value) > 1e5) continue;
      const expected = Math[trig[1]]((value * Math.PI) / 180);
      const claim = { ...c, q: { ...c.q, rounding: c.q.rounding + (rounding * Math.PI) / 180 } };
      add(claim, c.trimmed, expected, "", { [name]: value }, "算术复算");
    }
    const initial = /^(?:画布)?(?:初始|默认|开场|初态)/.test(sentence);
    const set = !arithmeticOnly && setting(verified.controls, claims, initial);
    const fields = set && !verified.evidence?.unchecked && replay(set);
    for (const c of claims) {
      if (result.conflicts.length >= 3) break;
      // The percent marker on an explicit x100% determines the scale;
      // an unmarked ratio is treated separately below.
      const percent = c.q.unit === "%" && /\*100%$/.test(c.expr);
      const computed = arithmetic(percent ? c.expr.slice(0, -1) : c.expr);
      // If a previously rounded intermediate value is used again, the last
      // printed digit alone is not enough to call a contradiction.
      const arithmeticClaim =
        computed !== undefined && (c.s.match(/≈/g) ?? []).length > 1 && /\d+\.\d+/.test(c.expr)
          ? { ...c, q: { ...c.q, rounding: c.q.rounding + Math.abs(computed) * 0.001 } }
          : c;
      // A dimension written once after an entire closed numeric chain
      // applies to its computed result. Do not infer implicit unit changes
      // in prose, percentages or equalities that name another unit.
      if (
        computed !== undefined &&
        (!c.q.unit || (dimension(c.q.unit) && c.s.split(/[=≈]/).length >= 3 && !/%/.test(c.expr)))
      )
        add(arithmeticClaim, c.expr, computed, c.q.unit, {}, "算术复算");
      if (computed !== undefined && percent) add(arithmeticClaim, c.expr, computed, "%", {}, "算术复算");
      if (
        computed !== undefined &&
        c.q.unit === "%" &&
        !percent &&
        Math.abs(computed) <= 1 &&
        Math.abs(c.q.value) > 1 &&
        Math.abs(c.q.value) <= 100 &&
        /frac|\//.test(c.expr)
      )
        add(arithmeticClaim, c.expr, 100 * computed, "%", {}, "算术复算");
      const left = c.q.unit && /[=≈][^=≈]+$/.test(c.s) && !/(?<!小)时$/.test(c.expr) && quantity(c.expr);
      if (
        left?.unit &&
        !variables.has(left.unit) &&
        !variables.has(c.q.unit) &&
        dimension(left.unit) &&
        dimension(c.q.unit)
      ) {
        const factor = scale(left.unit, c.q.unit);
        if (factor != null) add(c, c.expr, left.value * factor, c.q.unit, {}, "算术复算");
        else if (dimension(left.unit) !== dimension(c.q.unit))
          add(c, c.expr, left.value, left.unit, {}, "算术复算", true);
      }
      if (c.control || !fields || result.conflicts.length >= 3) continue;
      const field = lookup(fields, c);
      if (!field) continue;
      if (Object.keys(set).length < verified.controls.length && !timeIndependent(verified, field, set))
        continue;
      const factor = scale(field.unit, c.q.unit);
      const source = field.geometry ? "图形测量" : "画布读数";
      if (factor != null) add(c, field.label, field.value * factor, c.q.unit, set, source);
      else if (
        field.unit &&
        c.q.unit &&
        dimension(field.unit) &&
        dimension(c.q.unit) &&
        dimension(field.unit) !== dimension(c.q.unit)
      )
        add(c, field.label, field.value, field.unit, set, source, true);
    }
  }
  // A Markdown row on its own lacks its field names and settings. Keep
  // these witnesses separate from local arithmetic edits to a single line.
  if (!arithmeticOnly && result.conflicts.length < 3) {
    const context = { normalize, quantity, scale, replay: sceneReplay(verified) };
    for (const { conflict, ...witness } of discreteClaims(text, verified, context)) {
      result.checked++;
      result.witnesses.push(witness);
      if (conflict && result.conflicts.length < 3) result.conflicts.push(witness);
    }
  }
  if (result.conflicts.length)
    result.feedback =
      "以下是正文与同一状态的画布读数或数值等式的冲突。expected 使用 unit，set 为画布控件取值。画布读数仅用于比对，不是标准答案。请按题意独立复算，只改有误的数值、术语和受影响的推导；若画布本身有误，请保留正确结论并说明差异。\n" +
      JSON.stringify(result.conflicts);
  return result;
}
