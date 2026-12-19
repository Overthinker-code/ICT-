import { auditOperands, axisSamples, criticalStates, jointSamples, tokensOf } from "./plot-domain.mjs";
import { boundParameter, closeUp, plotGeometryRules, prepareGeometry } from "./plot-geometry.mjs";
import { prepareTrajectory, trajectoryRules } from "./plot-trajectory.mjs";
export { sweepValues } from "./plot-domain.mjs";
import { polynomialTools } from "../math-mcp/domains/polynomial.mjs";
import { domainUtilities } from "../math-mcp/domains/shared.mjs";
import { areaConstraint, verticalBalance } from "./plot-physics.mjs";
import { bindPlotRelations, normalizeLabels } from "./plot-relations.mjs";
import { plotRelations } from "../math-mcp/domains/relations.mjs";
import { plotCoordinateRules } from "./stage-bindings.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { fail, finite, result, same } from "./experiment-rules.mjs";

const { additiveGroup } = domainUtilities();
const names = /[A-Za-z][A-Za-z0-9_]*/g;
const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const id = /^[a-zA-Z][a-zA-Z0-9_]{0,19}$/;
const reserved = new Set(
  "x t pi e sqrt cbrt abs sin cos tan asin acos atan ln log exp floor ceil".split(" "),
);
const record = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const number = (v) => (typeof v === "string" && numeric.test(v.trim()) ? Number(v) : v);
const values = (v) => (Array.isArray(v) ? v : []);
const literal = scalarCompiler({});
function bound(v) {
  if (typeof v !== "string") return v;
  try {
    const n = literal(v)();
    return finite(n) ? n : v;
  } catch {
    return v;
  }
}

// A labelled locus has one source of truth, the point at each slider state.
// Do not guess which parameter to vary for a point driven by two controls.
function locus(curve, points, controls) {
  const label = curve.label
    ?.toString()
    .replace(/\s+/g, "")
    .match(/^(?:动点|点)?(.+?)(?:的)?(?:运动)?轨迹$/)?.[1];
  if (!label) return;
  const bare = (s) => s.replace(/\s+/g, "").replace(/^中点(?=[A-Z]$)|点$/g, "");
  const matches = points.filter(
    (pt) =>
      typeof pt.label === "string" &&
      (bare(pt.label) === bare(label) ||
        pt.label === "点" + label ||
        (/^中点(?:\s*[A-Z])?$/.test(pt.label) && label.endsWith("中点"))),
  );
  if (matches.length !== 1) return;
  const point = matches[0];
  if (point.curve !== undefined || point.at !== undefined) return;
  const at = boundParameter(curve, point);
  if (at !== undefined) return { point, at };
  const tokens = (point.x + " " + point.y).match(names) ?? [];
  const keys = Object.keys(controls).filter((k) => tokens.includes(k));
  if (keys.length !== 1) return;
  const key = keys[0],
    { min, max } = controls[key];
  const axis = (v) => (typeof v === "string" ? v.replace(names, (k) => (k === key ? "t" : k)) : v);
  return { key, point, path: { x: axis(point.x), y: axis(point.y), min, max } };
}

// A unique segment joining exactly two objects is unambiguous only
// when the caption asks for their instantaneous Euclidean separation.
export function separation(input) {
  const { points, segments, readings, title = "" } = input;
  if (
    values(points).length !== 2 ||
    values(segments).length !== 1 ||
    /比例尺|示意不按|公里换算|非等比|经纬度|球面|曼哈顿|格点路径/.test(title)
  )
    return;
  const [a, b] = points;
  if (
    !a?.label ||
    !b?.label ||
    !segments[0] ||
    ![segments[0].from, segments[0].to].includes(a.label) ||
    ![segments[0].from, segments[0].to].includes(b.label)
  )
    return;
  const matched = values(readings).filter((r) =>
    /^(?:当前|实时)?(?:两(?:点|车|船|人|物体|物块|小球|船只)(?:之间|间)?|甲乙(?:两船|两车)?(?:之间|间)?)?(?:直线距离|距离|间距|相距)(?:[(（/](?:海里|千米|公里|米|厘米|毫米|km|m|cm|mm|nmi)[)）]?)?$/i.test(
      String(r?.label).replace(/\s/g, ""),
    ),
  );
  if (matched.length !== 1) return;
  const square = ["x", "y"].map((k) => "(((" + a[k] + ")-(" + b[k] + "))^2)").join("+");
  return { a, b, reading: matched[0], square };
}

// Bind only explicit geometry. A reading of |AB| is independently
// measurable, unlike a bare "AB" that could denote a signed quantity.
function geometryRules(input) {
  const { points = [], segments = [], readings = [] } = input;
  const labels = new Set(points.map((p) => p.label));
  const rules = plotCoordinateRules(input);
  const pair = separation(input);
  if (pair)
    rules.push({
      name: "两点间距",
      check(coords, m) {
        const [x, y] = coords.get(pair.a.label),
          [u, v] = coords.get(pair.b.label);
        same("两点间距", Math.hypot(x - u, y - v), m[pair.reading.key]);
      },
    });
  if (input.title === "无盖盒 · 剪角与折线")
    rules.push({
      name: "展开图与容积",
      check(coords, m, p) {
        const [x] = coords.get("A"),
          [right, top] = coords.get("G");
        const [L] = coords.get("D"),
          [, W] = coords.get("H");
        same("剪角", x, p.cut);
        same("底长", right - x, m.baseL);
        same("底宽", top - 2 * p.cut, m.baseW);
        same("容积", m.baseL * m.baseW * p.cut, m.volume);
        const ring = Array.from("ABCDEFGHIJKL", (id) => coords.get(id));
        const twice = ring.reduce((sum, [a, b], i) => {
          const [c, d] = ring[(i + 1) % ring.length];
          return sum + a * d - b * c;
        }, 0);
        same("纸板剩余面积", Math.abs(twice) / 2, L * W - 4 * p.cut ** 2, L * W);
        same("折起后表面积", m.baseL * m.baseW + 2 * p.cut * (m.baseL + m.baseW), Math.abs(twice) / 2, L * W);
      },
    });
  if (input.title === "交叉连杆 · 等长中铰机构") {
    rules.push({
      name: "定长与中铰约束",
      check(coords, m) {
        const pivot = coords.get("铰点");
        for (const [a, b] of [
          ["A", "D"],
          ["B", "C"],
        ]) {
          const [x, y] = coords.get(a),
            [u, v] = coords.get(b);
          same("整杆长度", Math.hypot(x - u, y - v), m.length);
          same("铰点横坐标", (x + u) / 2, pivot[0]);
          same("铰点高度", (y + v) / 2, pivot[1]);
          same("铰点读数", pivot[1], m.pivot);
          same("台面高度", v - y, m.height);
        }
      },
    });
  }
  const sides = new Set();
  for (const { from, to } of segments) {
    sides.add(from + to);
    sides.add(to + from);
    const mid = points.find((p) => p.label === "中点" || p.label === from + to + "中点");
    if (mid && (mid.label !== "中点" || segments.length === 1)) {
      rules.push({
        name: "线段中点",
        check(coords) {
          const a = coords.get(from),
            b = coords.get(to),
            m = coords.get(mid.label);
          for (let i = 0; i < 2; i++)
            same("中点位置", m[i], (a[i] + b[i]) / 2, Math.max(Math.abs(a[i]), Math.abs(b[i])));
        },
      });
    }
  }
  for (const { label, key } of readings) {
    const caption = label.replace(/\s/g, "");
    const poly = caption.match(/(?:△|三角形|面积)([A-Z]{3})(?![A-Z])/)?.[1];
    if (
      poly &&
      caption.includes("面积") &&
      !/有向|最大|最小|变化|比|差/.test(caption) &&
      new Set(poly).size === 3 &&
      [...poly].every((l) => labels.has(l))
    ) {
      rules.push({
        name: "指定三角形面积",
        check(coords, m) {
          const [[a, b], [c, d], [e, f]] = [...poly].map((l) => coords.get(l));
          same("三角形" + poly + "面积", Math.abs((c - a) * (f - b) - (d - b) * (e - a)) / 2, m[key]);
        },
      });
    }
    const equal = caption.match(/^([A-Z]{2})[=＝]([A-Z]{2})$/);
    if (equal && [...(equal[1] + equal[2])].every((l) => labels.has(l))) {
      rules.push({
        name: "线段等长",
        check(coords, m) {
          for (const [a, b] of equal.slice(1)) {
            const [x, y] = coords.get(a),
              [u, v] = coords.get(b);
            same("等长线段" + a + b, Math.hypot(x - u, y - v), m[key]);
          }
        },
      });
    }
    const sum = caption.match(/^(?:总光程|总长度|路径长|距离和|光路长)?([A-Z]{2})[+＋]([A-Z]{2})$/);
    if (sum && sides.has(sum[1]) && sides.has(sum[2]) && [...(sum[1] + sum[2])].every((l) => labels.has(l))) {
      rules.push({
        name: "路径长度",
        check(coords, m) {
          const length = ([a, b]) => {
            const [x, y] = coords.get(a),
              [u, v] = coords.get(b);
            return Math.hypot(x - u, y - v);
          };
          same("两段路径之和", length(sum[1]) + length(sum[2]), m[key]);
        },
      });
    }
    const edge = caption.match(/^(?:\|([A-Z])([A-Z])\||([A-Z])([A-Z])(?:的)?长度)$/);
    if (!edge) continue;
    const a = edge[1] ?? edge[3],
      b = edge[2] ?? edge[4];
    if (!labels.has(a) || !labels.has(b) || !sides.has(a + b)) continue;
    rules.push({
      name: "线段长度",
      check(coords, m) {
        const [x, y] = coords.get(a),
          [u, v] = coords.get(b);
        same(label, Math.hypot(x - u, y - v), m[key]);
      },
    });
  }
  return rules;
}

// The tool language has no local variables. Inline only supplied constants
// and explicit acyclic scalar aliases. Never evaluate JavaScript or infer data.
export function preparePlot(args) {
  if (args?.type !== "constructed_plot" || !record(args.inputs) || args.scene) return args;
  const copy = structuredClone(args),
    spec = copy.inputs,
    controls = spec.controls ?? {};
  if (
    Object.keys(controls).length > 10 ||
    values(spec.points).length > 16 ||
    values(spec.curves).length > 12 ||
    values(spec.readings).length > 12
  )
    throw Error("请精简图形与控制参数。");
  normalizeLabels(spec);
  const p = (copy.parameters ??= {});
  if (!record(p) || !record(controls)) return args;
  // x/t are the curve parameter inside curves only. Rename a colliding
  // slider in the other expressions; leave an ambiguous curve to the model.
  for (const key of ["x", "t"]) {
    if (!Object.hasOwn(controls, key)) continue;
    const other = key === "x" ? "t" : "x";
    const collision = values(spec.curves).some((c) => {
      const tokens = (String(c?.x ?? "") + " " + String(c?.y ?? "")).match(names) ?? [];
      return tokens.includes(key) && tokens.includes(other);
    });
    if (collision) throw Error("曲线自变量只能用 t，请把控件 " + key + " 改名为 u，并区分两者。");
    let alias = "ctrl" + key.toUpperCase();
    while (Object.hasOwn(controls, alias) || Object.hasOwn(p, alias)) alias += "1";
    controls[alias] = controls[key];
    delete controls[key];
    if (Object.hasOwn(p, key)) {
      p[alias] = p[key];
      delete p[key];
    }
    for (const o of [...values(spec.readings), ...values(spec.points)]) {
      if (!record(o)) return args;
      for (const prop of ["expression", "x", "y", "at", "dragX", "dragY"])
        if (typeof o[prop] === "string") o[prop] = o[prop].replace(names, (s) => (s === key ? alias : s));
    }
  }
  const aliases = new Map(),
    used = new Set(Object.keys(controls));
  for (const [key, field] of Object.entries(controls)) {
    if (!record(field)) return args;
    for (const k of ["min", "max", "step"]) if (Object.hasOwn(field, k)) field[k] = bound(field[k]);
    if (!Object.hasOwn(p, key) && finite(field.default)) p[key] = field.default;
    if (p[key] === field.default) delete field.default;
    if (Object.hasOwn(p, key)) p[key] = number(p[key]);
  }
  for (const [key, v] of Object.entries(p)) {
    if (!used.has(key) && id.test(key) && !reserved.has(key) && finite(number(v))) {
      aliases.set(key, number(v));
      delete p[key];
    }
  }
  if (record(spec.constants)) {
    for (const [key, v] of Object.entries(spec.constants)) {
      if (
        !id.test(key) ||
        reserved.has(key) ||
        used.has(key) ||
        !finite(number(v)) ||
        (aliases.has(key) && aliases.get(key) !== number(v))
      )
        return args;
      aliases.set(key, number(v));
    }
    delete spec.constants;
  }
  for (const [i, r] of values(spec.readings).entries()) {
    if (!record(r)) return args;
    if (r.expression === undefined && r.value !== undefined) {
      r.expression = r.value;
      delete r.value;
    }
    if (
      typeof r.key === "string" &&
      id.test(r.key) &&
      !reserved.has(r.key) &&
      !used.has(r.key) &&
      !aliases.has(r.key)
    )
      aliases.set(r.key, r.expression);
    if (!id.test(r.key ?? "") || used.has(r.key) || r.key === "constructor") {
      let k = "reading" + (i + 1);
      while (used.has(k)) k += "_";
      r.key = k;
    }
    used.add(r.key);
  }
  const memo = new Map();
  const expand = (v, stack = new Set()) => {
    if (typeof v !== "string") return v;
    if (stack.size > 12 || v.length > 220) throw Error("请简化联动公式。");
    const s = v
      .replace(/[−–]/g, "-")
      .replace(/[×·]/g, "*")
      .replace(/π/g, "pi")
      .replace(names, (key) => {
        if (!aliases.has(key)) return key;
        if (stack.has(key)) throw Error("读数不能循环引用 " + key);
        if (!memo.has(key)) memo.set(key, expand(aliases.get(key), new Set([...stack, key])));
        return "(" + memo.get(key) + ")";
      });
    if (s.length > 220) throw Error("请缩短展开后的公式。");
    return s;
  };
  for (const r of values(spec.readings)) r.expression = expand(r.expression);
  for (const pt of values(spec.points)) {
    if (!record(pt)) return args;
    if (pt.at !== undefined) pt.at = expand(pt.at);
    for (const axis of ["x", "y"]) if (pt[axis] !== undefined) pt[axis] = expand(pt[axis]);
  }
  for (const curve of values(spec.curves)) {
    if (!record(curve)) return args;
    for (const k of ["x", "y", "min", "max"]) if (Object.hasOwn(curve, k)) curve[k] = expand(curve[k]);
    for (const k of ["min", "max"]) if (Object.hasOwn(curve, k)) curve[k] = bound(curve[k]);
  }
  for (const curve of values(spec.curves)) {
    const match = locus(curve, values(spec.points), controls);
    if (match?.path) Object.assign(curve, match.path);
    // A curve of the form (u, f(u)) with u tied to a slider evaluates
    // to one repeated pixel. Reparameterize only on the exact same domain.
    const key = curve.x,
      field = Object.hasOwn(controls, key) ? controls[key] : null;
    if (field && field.min === curve.min && field.max === curve.max && typeof curve.y === "string") {
      const tokens = curve.y.match(names) ?? [];
      if (tokens.includes(key) && !tokens.includes("t") && !tokens.includes("x")) {
        curve.x = "t";
        curve.y = curve.y.replace(names, (k) => (k === key ? "t" : k));
      }
    }
  }
  if (spec.window === undefined && values(spec.points).length) spec.window = [-8, 8, -6, 6];
  if (Array.isArray(spec.window)) spec.window = spec.window.map((v) => bound(expand(v)));
  prepareGeometry(spec, p);
  for (const pt of values(spec.points)) {
    for (const axis of ["x", "y"]) {
      const drag = "drag" + axis.toUpperCase();
      if (typeof pt[axis] === "string" && Object.hasOwn(controls, pt[axis])) pt[drag] = pt[axis];
      else if (pt[drag] !== undefined) delete pt[drag];
    }
  }
  if (Array.isArray(spec.segments)) {
    const edges = new Set();
    spec.segments = spec.segments
      .map((s) => (Array.isArray(s) && s.length === 2 ? { from: s[0], to: s[1] } : s))
      .filter((s) => {
        if (
          !record(s) ||
          typeof s.from !== "string" ||
          typeof s.to !== "string" ||
          Object.keys(s).length !== 2
        )
          return true;
        const key = JSON.stringify([s.from, s.to].sort());
        if (edges.has(key)) return false;
        edges.add(key);
        return true;
      });
  }
  const pair = separation(spec);
  if (pair) {
    const expression = "sqrt(" + pair.square + ")";
    // A long expression may exceed the expression budget. In that case
    // keep the supplied formula and let the independent geometry check decide.
    try {
      scalarCompiler(controls)(expression);
      pair.reading.expression = expression;
      if (Object.keys(controls).length === 1 && /时间|时刻/.test(Object.values(controls)[0].label))
        Object.values(controls)[0].step = "any";
    } catch {}
  }
  prepareTrajectory(spec,p);
  // Fit the keyboard grid, continuous drag samples and the critical points
  // of supported polynomials into a single stable viewport.
  // Large excursions need a new model rather than an unreadably tiny drawing.
  if (
    values(spec.points).length && !closeUp(spec) &&
    Array.isArray(spec.window) &&
    spec.window.length === 4 &&
    spec.window.every(finite)
  ) {
    const compile = scalarCompiler(controls);
    const expressions = spec.points.flatMap((pt) => [pt.x, pt.y]);
    const tokens = new Set(expressions.flatMap(tokensOf));
    const entries = Object.entries(controls).filter(([k]) => tokens.has(k));
    const states = [
      p,
      ...entries.flatMap(([key, f]) => [...axisSamples(f, entries.length)].map((v) => ({ ...p, [key]: v }))),
      ...jointSamples(entries, p).states.map((state) => ({ ...p, ...state })),
      ...criticalStates(expressions, entries, p),
    ];
    for (const [j, axis] of ["x", "y"].entries()) {
      const coords = spec.points.map((pt) => compile(pt[axis]));
      let min = Infinity, max = -Infinity;
      for (const state of states) for (const fn of coords) {
        const value = fn(state);
        if (!finite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      const k = j * 2,
        lo = spec.window[k],
        hi = spec.window[k + 1],
        span = hi - lo;
      if (span <= 0 || !finite(min)) continue;
      if (min < lo - span * 3 || max > hi + span * 3)
        throw Error("端点离开视野过远，请检查 " + axis + " 的单位、范围与分母。");
      if (min < lo) spec.window[k] = min - 0.06 * span;
      if (max > hi) spec.window[k + 1] = max + 0.06 * span;
    }
  }
  bindPlotRelations(spec,p);
  return copy;
}

// The same exact coefficient parser used for calculus supplies all interior
// critical points of a single polynomial, not a best-of-five sample.
function plotExtrema(entries, input, compile) {
  if (entries.length !== 1) return;
  const { readings = [] } = input;
  const pair = separation(input);
  const areas = readings.filter(
    (r) => /面积/.test(r.label) && !/最大|最小|变化率|面积比|误差|差值|面积\/底/.test(r.label),
  );
  const volume = readings.filter((r) => /^(?:体积|容积)(?:\s*[(（/]|$)/.test(r.label));
  const quantity = pair ? "距离" : areas.length === 1 ? "面积" : "体积";
  const target = pair?.reading ?? (areas.length === 1 ? areas[0] : volume.length === 1 ? volume[0] : null);
  if (!target) return;
  const { expression, label } = target;
  const [[key, { min, max, label: control }]] = entries;
  if (typeof expression !== "string" || !expression.match(names)?.includes(key)) return;
  try {
    const poly = polynomialTools(),
      evaluate = compile(expression);
    const coefficients = poly
      .parse((pair?.square ?? expression).replace(names, (k) => (k === key ? "x" : k)))
      .map(poly.read);
    const interior = poly
      .critical(coefficients)
      .map((r) => r.x)
      .filter((x) => x > min && x < max);
    if (!interior.length) return;
    const candidates = [min, ...interior, max].map((x) => ({ x, value: evaluate({ [key]: x }) }));
    if (candidates.some((c) => !finite(c.value))) return;
    const sorted = [...candidates].sort((a, b) => a.value - b.value);
    return {
      key,
      quantity,
      control: control || key,
      label,
      formula: pair
        ? "sqrt(" + poly.expression(coefficients, true) + ")"
        : poly.expression(coefficients, true),
      candidates,
      minimum: sorted[0],
      maximum: sorted.at(-1),
    };
  } catch {
    return;
  } // Non-polynomial, e.g. circular arcs, is outside this proof.
}

export function checkedLinkageText(content, proof) {
  const compact = content.replace(/[\s${}\\]/g, "").replace(/(?:t?fracL2|0\.5L)/g, "L/2");
  if (
    !/(?:\+L\/2|L\/2\+|根杆长[度的]*一半作为高度|再高半根杆|H(?:to|=|→)L\/2|sqrt.{2,32}\+L(?![a-z])|台面比铰点高半根杆)/i.test(
      compact,
    )
  )
    return content;
  const { length: L, height: H, d, pivot: h, min, max } = proof;
  const fmt = (v) => Number(v.toPrecision(6));
  return (
    "把一根完整的杆看成直角三角形的斜边。杆长为 $L$，两脚间距为 $d$，竖直边就是台面高度 $H$。因此\n\n$$H=\\sqrt{L^2-d^2},\\qquad h=H/2.$$\n\n" +
    "两杆在中点铰接，铰点上下两段的竖直投影相等。半杆长度与竖直投影只有在杆竖直时才相等。\n\n" +
    "代入杆长 " +
    L +
    " m 和间距 " +
    fmt(d) +
    " m，台面高度约为 " +
    fmt(H) +
    " m，铰点高度约为 " +
    fmt(h) +
    " m。拖动滑块 B，把间距从 " +
    fmt(min) +
    " m 增大到 " +
    fmt(max) +
    " m，台面高度从 " +
    fmt(Math.sqrt(L * L - min * min)) +
    " m 降至 " +
    fmt(Math.sqrt(L * L - max * max)) +
    " m。"
  );
}

export function areaCheckFor(query, observations) {
  const verified = observations.filter((o) => o.has_view && o.verified?.verification?.checked);
  if (verified.length !== 1 || !/面积/.test(query)) return;
  const proof = verified[0].verified.verification.areaExtrema;
  if (!proof) return;
  const min = /最小/.test(query),
    max = /最大/.test(query);
  if (min === max) return;
  const optimum = min ? proof.minimum : proof.maximum;
  if (!proof.candidates.slice(1, -1).some((v) => v.x === optimum.x)) return;
  return { ...proof, optimum, kind: min ? "最小" : "最大" };
}

// Only intercept an explicit, contradictory numerical conclusion. Leave
// expressions (e.g. 16√2), rounded answers and unrelated values alone.
export function checkedAreaText(content, proof) {
  const { kind, optimum, control, formula, candidates } = proof;
  const clean = content.replace(/[ \t*$]/g, "");
  const tag = kind === "最小" ? "min" : "max";
  const claimed = new RegExp(
    "(?:" +
      kind +
      "面积|面积" +
      kind +
      "(?:值)?|S_\\{?\\\\?" +
      tag +
      "\\}?)(?:，|,)?(?:等于|为|是|=|≈)(\\d+(?:\\.\\d+)?)(?=(?:平方单位|平方米|平方厘米|平方分米)?[。，,；;！\\n]|$)",
    "g",
  );
  const conflict = [...clean.matchAll(claimed)].some(
    ([, value]) => Math.abs(+value - optimum.value) > 0.50001 * 10 ** -(value.split(".")[1]?.length || 0),
  );
  if (!conflict) return content;
  const fmt = (v) => Number(v.toPrecision(8));
  const points = candidates.map(({ x, value }) => "$S(" + fmt(x) + ")=" + fmt(value) + "$").join("，");
  return (
    "按画布坐标复算，**" +
    kind +
    "面积为 " +
    fmt(optimum.value) +
    "**。将「" +
    control +
    "」调到 " +
    fmt(optimum.x) +
    " 即可核对。\n\n记该控件的值为 $x$，由图形得到 $S(x)=" +
    formula +
    "$。比较区间两端和区间内导数为零的位置，得到 " +
    points +
    "。因此在 $x=" +
    fmt(optimum.x) +
    "$ 时面积" +
    kind +
    "。"
  );
}

// This checks numerical consistency and visibility. It cannot certify that
// the model chose the right physical law for an arbitrary word problem.
export function auditPlot(params, measurements, input, sweep = false) {
  const { controls = {}, points = [], curves = [], readings = [], window: w = [-8, 8, -6, 6] } = input;
  const domains = new Map();
  const compile = scalarCompiler(controls, 1e6, sweep
    ? (kind, tokens) => domains.set(kind + ":" + tokens.join(" "), [kind, tokens])
    : undefined);
  if (Object.keys(controls).length > 10 || points.length > 16 || curves.length > 12 || readings.length > 12)
    fail("size", "构造规模超限。");
  const markers = points.map((pt) => [compile(pt.x), compile(pt.y), pt.label,
    !closeUp(input) && (pt.dragX || pt.dragY || /当前点|实时位置|动点/.test(pt.label))]);
  const paths = curves.map((c) => [
    compile(c.x ?? "t", true),
    compile(c.y, true),
    c.min ?? w[0],
    c.max ?? w[1],
  ]);
  const loci = curves.flatMap((c, i) => {
    const match = locus(c, points, controls);
    return match ? [{ ...match, sample: compile(match.at ?? match.key), compiled: paths[i] }] : [];
  });
  for (const c of curves) {
    const tokens = (String(c.x ?? "t") + " " + c.y).match(names) ?? [];
    if (!tokens.includes("t") && !tokens.includes("x"))
      fail("collapsed", "曲线 " + (c.label || "") + " 未使用自变量 t，所有采样点重合。");
  }
  const metrics = readings.map((r) => [r.key, compile(r.expression), r.label]);
  const inside = (x, y) => x >= w[0] && x <= w[1] && y >= w[2] && y <= w[3];
  const group = additiveGroup(readings);
  const area = areaConstraint(input),
    balance = verticalBalance(input),
    geometry = [...geometryRules(input), ...plotGeometryRules(input, compile), ...trajectoryRules(input)];
  const relations=plotRelations(input);
  const checkpoints = [];
  const probe = (p, where) => {
    const reason=relations.violation(p);
    if(reason){
      if(p===params)fail("relation",reason);
      // The UI excludes this combination. It contributes no trajectory,
      // extrema or checkpoint to the valid portion of the domain.
      return [];
    }
    const coords = new Map(),
      readingsAtPoint = Object.create(null);
    let visible = 0;
    const samples = [];
    for (const [x, y, label, tracked] of markers) {
      const a = x(p),
        b = y(p);
      if (!finite(a) || !finite(b) || Math.max(Math.abs(a), Math.abs(b)) > 1e6)
        fail("point", where + "的点 " + label + " 坐标无效，请检查根号和分母。");
      coords.set(label, [a, b]);
      if (inside(a, b)) visible++;
      else if (tracked && (a < w[0]-1e-9 || a > w[1]+1e-9 || b < w[2]-1e-9 || b > w[3]+1e-9))
        fail("window", where + "的动点 " + label + " 离开画面，请调整 window 覆盖完整行程。");
      samples.push(a, b);
    }
    for (const [x, y, a, b] of paths) {
      let count = 0;
      for (let i = 0; i <= 64; i++) {
        const t = a + ((b - a) * i) / 64,
          v = x(p, t),
          z = y(p, t);
        if (inside(v, z)) count++;
        samples.push(v, z);
      }
      if (count >= 2) visible++;
    }
    if (!visible) fail("window", where + "的点和曲线均在画面外，请调整 window 或核对单位。");
    for (const [key, read, label] of metrics) {
      const v = read(p);
      if (!finite(v)) fail("domain", where + "的" + label + "无定义，请调整控制范围。");
      readingsAtPoint[key] = v;
      if (p === params) same(label, measurements[key], v);
      samples.push(v);
    }
    for (const {
      sample,
      point,
      compiled: [x, y, a, b],
    } of loci) {
      const t = sample(p),
        [u, v] = coords.get(point.label);
      if (t < a || t > b) fail("locus", "轨迹没有覆盖动点的范围。");
      same("轨迹横坐标", x(p, t), u);
      same("轨迹纵坐标", y(p, t), v);
    }
    if (input.title === "阶跃光纤 · 导光与漏光") {
      const { internal, incidence, critical, acceptance, coreIndex: n, cladIndex: m } = readingsAtPoint;
      const sin = (deg) => Math.sin((deg * Math.PI) / 180);
      same("端面折射", sin(p.theta), n * sin(internal));
      same("法线夹角", internal + incidence, 90);
      same("临界角", n * sin(critical), m);
      same("数值孔径", sin(acceptance) ** 2, (n - m) * (n + m));
      if (controls.theta.max <= acceptance || controls.theta.min >= acceptance)
        fail("range", "入射角需能跨过接收半角。");
    }
    if (group) {
      const [a, b] = group.parts.map((r) => readingsAtPoint[r.key]);
      same("分量之和与总量", a + b, readingsAtPoint[group.total.key]);
    }
    relations.inspect(coords,readingsAtPoint);
    for (const rule of geometry) rule.check(coords, readingsAtPoint, p);
    area?.(coords, readingsAtPoint);
    balance?.(p, readingsAtPoint);
    if (sweep && entries.length === 1 && checkpoints.length < 6) {
      checkpoints.push({
        at: p[entries[0][0]],
        values: Object.values(readingsAtPoint)
          .slice(0, 6)
          .map((v) => Number(v.toPrecision(8))),
      });
    }
    return samples;
  };
  const entries = Object.entries(controls);
  for (const [key, f] of entries)
    if (!finite(params[key]) || params[key] < f.min || params[key] > f.max)
      fail("range", "参数 " + key + " 超出可调范围。");
  const domainCount = sweep && auditOperands([...domains.values()], entries, params);
  const base = probe(params, "当前参数");
  const extrema = sweep && plotExtrema(entries, input, compile);
  let count = 1;
  if (sweep)
    for (const [key, f] of entries) {
      let changed = false,
        moved = false;
      const tests=axisSamples(f,entries.length);
      if(relations.bounded){
        for(const v of relations.bounds(params,key))tests.add(v);
      }
      for(const rule of geometry)for(const point of rule.critical??[])
        if(point.key===key&&point.value>=f.min&&point.value<=f.max)tests.add(point.value);
      for (const v of tests) {
        if (v === params[key]) continue;
        if(relations.violation({...params,[key]:v}))continue;
        const s = probe({ ...params, [key]: v }, key + "=" + v);
        count++;
        if (s.some((x, i) => !Object.is(x, base[i]))) changed = true;
        if (
          s
            .slice(0, s.length - metrics.length)
            .some((x, i) => Number.isFinite(x) && Number.isFinite(base[i]) && x !== base[i])
        )
          moved = true;
      }
      if (
        !moved &&
        entries.length === 1 &&
        input.segments?.length &&
        /剪角|剪口|动点|移动|滑动|平移|展开图/.test(input.title) &&
        !group
      )
        fail("frozen", "只有读数在变。请将 " + key + " 写进轮廓顶点或动点坐标，拖动时同步改变图形。");
      // At a zero initial amplitude a second control can be masked, e.g.
      // a*b with a=0. Compare two settings of this key while freezing all
      // the other controls at exactly the same alternate values.
      if (!changed && entries.length > 1) {
        for (const fraction of [1, .5, 0, .375]) {
          const state = Object.fromEntries(entries.map(([k, field]) =>
            [k, fraction === 1 ? field.max : field.min + fraction * (field.max - field.min)]));
          const at = (v) => {
            count++;
            return probe({ ...state, [key]: v }, "联调 " + key + "=" + v);
          };
          const anchor = at(f.min);
          changed = [f.max, (f.min + f.max) / 2, f.min + (f.max - f.min) / 4].some((v) =>
            at(v).some((x, i) => !Object.is(x, anchor[i])));
          if (changed) break;
        }
      }
      if (!changed) fail("inactive", "调节 " + key + " 不影响图形或读数，请绑定公式或删除空控件。");
    }
  if (extrema)
    for (const { x } of extrema.candidates.slice(1, -1)) {
      probe({ ...params, [extrema.key]: x }, extrema.quantity + "驻点");
      count++;
    }
  const combinations = sweep ? jointSamples(entries, params) : null;
  for (const state of combinations?.states ?? []) {
    if(relations.violation(state))continue;
    probe(state, "联调 " + entries.map(([k]) => k + "=" + Number(state[k].toPrecision(7))).join("、"));
    count++;
  }
  if (sweep) {
    const expressions = points.flatMap((pt) => [pt.x, pt.y]);
    for (const state of criticalStates(expressions, entries, params)) {
      probe(state, "坐标极值检查");
      count++;
    }
  }
  return {
    ...result(
      "自定义图形 · 数值一致性",
      "参数范围",
      "图形可见性",
      ...(metrics.length ? ["表达式与读数"] : []),
      ...(relations.bounded?["参数联动范围"]:[]),
      ...(relations.angles.length?["两边夹角复算"]:[]),
      ...(count > 1 ? ["单变量抽样"] : []),
      ...(domainCount ? ["定义域边界"] : []),
      ...(combinations?.states.length ? [combinations.grid ? "步长网格联调" : "组合边界抽样"] : []),
      ...(extrema ? [extrema.quantity + "驻点与端点"] : []),
      ...(group ? ["分量之和"] : []),
      ...new Set(geometry.map((r) => r.name)),
      ...(loci.length ? ["动点与轨迹"] : []),
      ...(input.title === "阶跃光纤 · 导光与漏光" ? ["端面折射", "临界角"] : []),
      ...(area ? ["轮廓面积"] : []),
      ...(balance ? ["体积守恒", "临界位置"] : []),
    ),
    probes: count,
    ...(checkpoints.length && metrics.length
      ? {
          sweep: { parameter: entries[0][0], columns: readings.slice(0, 6).map((r) => r.label), checkpoints },
        }
      : {}),
    ...(input.title === "交叉连杆 · 等长中铰机构" && sweep
      ? {
          linkage: {
            length: measurements.length,
            d: params.d,
            height: measurements.height,
            pivot: measurements.pivot,
            min: controls.d.min,
            max: controls.d.max,
            law: "H²+d²=L²，H=2h。铰点上下各半根杆的竖直投影相等，半杆长 L/2 不能当作竖直高度。极限 d=L 时 H=0。",
          },
        }
      : {}),
    ...(extrema && (extrema.quantity === "面积" ? { areaExtrema: extrema } : { metricExtrema: extrema })),
  };
}
