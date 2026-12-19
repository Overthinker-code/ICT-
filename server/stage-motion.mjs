import { stageCompiler } from "../labs/stage-model.mjs";
import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { tokensOf } from "./plot-domain.mjs";
import { fail, same } from "./experiment-rules.mjs";

export const motionGuide = "二维轨迹、位移、速度、加速度或切法向分解只传 title、长度 unit 和 motion:{x,y,range:[起时,终时],times?:关键时刻数组,initial?:初时刻,timeUnit?:s或ms或min或h,mass?:质量kg}。x、y 是 t 的位置表达式，支持显式四则、常数幂、sin/cos/exp/ln/sqrt，角用弧度。最多5个指定时刻。程序求导并差分核验，有质量时求合力。";

const requireThat = (ok, message) => { if (!ok) fail("motion", message); };
const finite = Number.isFinite;
const bounded = n => finite(n) && Math.abs(n) <= 1e12;
const fmt = n => Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(5));
const seconds = { s: 1, ms: .001, min: 60, h: 3600 };
const metres = { m: 1, mm: .001, cm: .01, dm: .1, km: 1000, 米: 1, 毫米: .001, 厘米: .01, 千米: 1000, 公里: 1000 };
const math = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b,
  "/": (a, b) => a / b, "^": (a, b) => a ** b, sin: Math.sin, cos: Math.cos, exp: Math.exp,
  ln: Math.log, sqrt: Math.sqrt };
const rank = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
const compilePosition = scalarCompiler({ t: true }, 1e12);

// Use the scene grammar for validation and an independent position oracle.
// The smaller smooth subset below builds data only. Never run model code.
function tree(raw) {
  const at = compilePosition(raw);
  const tokens = tokensOf(raw);
  requireThat(tokens.length <= 64, "请简化位置表达式，每个坐标最多 64 个符号。");
  let pos = 0;
  function expression(minimum) {
    const op = tokens[pos++];
    let a;
    if (op === "t") a = op;
    else if (op === "pi" || op === "e") a = op === "pi" ? Math.PI : Math.E;
    else if (finite(Number(op))) a = Number(op);
    else if (op === "+" || op === "-") a = node("*", op === "+" ? 1 : -1, expression(3));
    else {
      requireThat(op === "(" || Object.hasOwn(math, op), "位置函数须二次可导，暂不支持 " + op + "。");
      if (op !== "(") pos++;
      const inner = expression(1);
      pos++;
      a = op === "(" ? inner : node(op, inner);
    }
    while (Object.hasOwn(rank, tokens[pos]) && rank[tokens[pos]] >= minimum) {
      const sign = tokens[pos++], b = expression(rank[sign] + (sign === "^" ? 0 : 1));
      if (sign === "^" && a === Math.E) a = node("exp", b);
      else {
        if (sign === "^") requireThat(finite(b) && b !== 0 && Math.abs(b) <= 16,
          "位置幂次须是绝对值不超过 16 的非零常数，指数函数请用 exp。");
        a = node(sign, a, b);
      }
    }
    return a;
  }
  const p = expression(1), v = differentiate(p), a = differentiate(v);
  return { p, v, a, at: t => at({ t }) };
}

function node(op, a, b) {
  if (finite(a) && (b === undefined || finite(b))) {
    const value = math[op](a, b);
    requireThat(bounded(value), "常数超出位置函数的定义域或数值范围。");
    return value;
  }
  return { op, a, b };
}
const mul = (a, b) => a === 0 || b === 0 ? 0 : a === 1 ? b : b === 1 ? a : node("*", a, b);
const pow = (a, n) => n === 0 ? 1 : n === 1 ? a : node("^", a, n);
const sum = (a, b, op = "+") => b === 0 ? a : a === 0 ? mul(op === "+" ? 1 : -1, b) : node(op, a, b);
const div = (a, b) => a === 0 ? 0 : b === 1 ? a : node("/", a, b);

function differentiate(expr) {
  if (finite(expr)) return 0;
  if (expr === "t") return 1;
  const { op, a, b } = expr, da = differentiate(a);
  switch (op) {
    case "+": case "-": return sum(da, differentiate(b), op);
    case "*": return sum(mul(da, b), mul(a, differentiate(b)));
    case "/": return div(sum(da, mul(expr, differentiate(b)), "-"), b);
    case "^": return mul(mul(b, pow(a, b - 1)), da);
    case "sin": return mul(node("cos", a), da);
    case "cos": return mul(mul(-1, node("sin", a)), da);
    case "exp": return mul(expr, da);
    case "ln": return div(da, a);
    case "sqrt": return div(da, mul(2, expr));
  }
}

function evaluate(expr, t) {
  if (finite(expr)) return expr;
  if (expr === "t") return t;
  const { op, a, b } = expr;
  return math[op](evaluate(a, t), b === undefined ? undefined : evaluate(b, t));
}

// Enclose every time cell of the rendered trail. Even a pole between all
// sampled times must fail. Bound trigonometric phase advance before sampling.
function enclosure(expr, cell) {
  if (finite(expr)) return [expr, expr];
  if (expr === "t") return cell;
  const { op, a, b } = expr;
  const [x, y] = enclosure(a, cell);
  if (op === "sin" || op === "cos") {
    const r = (y - x) / 2, mid = math[op](x + r);
    requireThat(r <= .16 && Math.max(Math.abs(x), Math.abs(y)) < 1e9,
      "轨迹相位变化过快，无法分辨，请缩短时间范围或化简相位。");
    return [Math.max(-1, mid - r), Math.min(1, mid + r)];
  }
  if (op === "ln" || op === "sqrt" || op === "^" && !Number.isInteger(b))
    requireThat(x > 0, "根号内、对数真数或分数幂的底数须在全时段严格为正，才能保证二次可导。");
  if (op === "^" && b < 0) requireThat(x > 0 || y < 0, "负幂底数可能为零，请核对时间范围。");
  if (b === undefined || op === "^") {
    const p = math[op](x, b), q = math[op](y, b);
    const zero = op === "^" && x <= 0 && y >= 0 && b % 2 === 0;
    return [zero ? 0 : Math.min(p, q), Math.max(p, q)];
  }
  const [u, v] = enclosure(b, cell);
  if (op === "/") requireThat(u > 0 || v < 0, "位置分母可能为零，请核对时间范围。");
  const f = math[op], corners = [f(x, u), f(x, v), f(y, u), f(y, v)];
  return [Math.min(...corners), Math.max(...corners)];
}

// Factor long derivatives into bounded expressions that can be replayed
// by the regular scene evaluator. Repeated factors share one named value.
function expressions(x, y) {
  const values = [], names = new Map();
  function emit(expr) {
    if (finite(expr)) return expr < 0 ? "(" + expr + ")" : String(expr);
    if (expr === "t") return expr;
    const { op, a, b } = expr;
    const code = b === undefined ? op + "(" + emit(a) + ")" : "(" + emit(a) + op + emit(b) + ")";
    if (code.length <= 42) return code;
    if (!names.has(code)) {
      const key = "term" + names.size;
      values.push({ key, expr: code });
      names.set(code, key);
    }
    return names.get(code);
  }
  for (const [key, term] of Object.entries({ vx: x.v, vy: y.v, ax: x.a, ay: y.a }))
    values.push({ key, expr: emit(term) });
  requireThat(values.length <= 30, "求导后表达式太长，请减少嵌套运算。");
  return values;
}

// Fourth-order centered differences, or one-sided stencils at an endpoint.
// Subtract the center value before summing so translations cancel. The
// second pass halves h and estimates truncation error independently.
function differences(curve, t, span, min, max, v, a, vmax, amax) {
  const h = span / 768;
  const side = t < min + 2 * h ? 1 : t > max - 2 * h ? -1 : 0;
  const p = curve.at(t);
  let largest = Math.abs(p);
  function step(k) {
    const f = i => {
      const q = curve.at(t + (side || 1) * k * i);
      largest = Math.max(largest, Math.abs(q));
      return q - p;
    };
    const u = f(1), w = f(2);
    if (!side) {
      const r = f(-1), s = f(-2);
      return [(8 * (u - r) + s - w) / (12 * k), (16 * (u + r) - w - s) / (12 * k * k)];
    }
    const x = f(3), y = f(4), z = f(5);
    return [side * (48 * u - 36 * w + 16 * x - 3 * y) / (12 * k),
      (-154 * u + 214 * w - 156 * x + 61 * y - 10 * z) / (12 * k * k)];
  }
  const coarse = step(h), fine = step(h / 2);
  for (const [i, exact] of [v, a].entries()) {
    const scale = i ? Math.max(amax, vmax / span) : vmax;
    const roundoff = 256 * Number.EPSILON * largest / h ** (i + 1);
    const error = Math.abs(fine[i] - coarse[i]);
    requireThat(error <= .001 * scale + 4 * roundoff &&
      Math.abs(exact - fine[i]) <= error / 4 + 1e-7 * scale + roundoff,
    "t=" + fmt(t) + " 处" + (i ? "加速度" : "速度") + "与位置差分不一致，请缩短区间或调整量纲。");
  }
}

function prepare(raw, unit) {
  requireThat(raw && typeof raw === "object" && !Array.isArray(raw) &&
    Object.keys(raw).every(k => ["x", "y", "range", "initial", "times", "timeUnit", "mass"].includes(k)),
  "motion 只接收位置、时间范围、初值、关键时刻、时间单位和质量，不要预填计算结果。");
  const { x, y, range, times = [], initial = times?.[0] ?? range?.[0], timeUnit = "s", mass } = raw;
  requireThat(Array.isArray(range) && range.length === 2 && range.every(bounded) && range[1] > range[0],
    "时间范围 range 须为两个递增的有限数值。");
  const [min, max] = range, span = max - min;
  requireThat(span >= Math.max(1, Math.abs(min), Math.abs(max)) * 1e-9, "时间间隔过小，请平移时间原点或更换单位。");
  requireThat(Array.isArray(times) && times.length <= 5 && [initial, ...times].every(t => finite(t) && t >= min && t <= max),
    "初时刻和至多 5 个关键时刻都须在时间范围内。");
  requireThat(typeof timeUnit === "string" && Object.hasOwn(seconds, timeUnit), "时间单位请使用 s、ms、min 或 h。");
  requireThat(typeof unit === "string" && unit.length > 0 && unit.length <= 10, "请提供统一的空间长度单位。");
  const factor = mass === undefined ? undefined : mass * metres[unit] / seconds[timeUnit] ** 2;
  if (mass !== undefined) requireThat(bounded(mass) && mass > 0 && bounded(factor) && factor > 0,
    "合力计算需要以 kg 计的正质量以及可换算为米的长度单位。");
  const moments = new Set([...times, initial]);
  requireThat(moments.size <= 5, "包含初时刻在内请指定至多 5 个时刻。");
  for (const t of [min, max, ...(!times.length ? [min + span / 2] : [])]) if (moments.size < 5) moments.add(t);
  const source = { x, y, range: [...range], timeUnit, times: [...times], initial, ...(mass !== undefined && { mass }) };
  const X = tree(x), Y = tree(y);
  const at = t => ({
    x: X.at(t), y: Y.at(t), vx: evaluate(X.v, t), vy: evaluate(Y.v, t),
    ax: evaluate(X.a, t), ay: evaluate(Y.a, t),
  });
  const tick = i => i === 320 ? max : min + span * i / 320;
  const probes = [];
  for (let i = 0; i <= 320; i++) {
    if (i % 2 === 0 && i < 320) for (const curve of [X, Y]) {
      const band = enclosure(curve.p, [tick(i), tick(i + 2)]);
      requireThat(band.every(bounded), "位置表达式在所选时间区间内超出数值范围。");
    }
    probes.push(at(tick(i)));
  }
  for (const t of moments) probes.push(at(t));
  const widths = ["x", "y"].map(k => {
    const axis = probes.map(p => p[k]);
    return Math.max(...axis) - Math.min(...axis);
  });
  const extent = Math.max(...widths);
  const vmax = Math.max(...probes.map(p => Math.hypot(p.vx, p.vy)));
  const amax = Math.max(...probes.map(p => Math.hypot(p.ax, p.ay)));
  requireThat([extent, vmax, amax].every(bounded) && extent > 1e-9 && vmax > 0,
    "位置须随时间变化，并且位置、速度和加速度都须在可计算范围内。");
  const vScale = .25 * extent / vmax;
  const aScale = amax > 1e-12 * vmax / span ? .32 * extent / amax : 1;
  const epsilon = vmax * 1e-10;
  requireThat([vScale, aScale].every(bounded), "请更换时间或长度单位以区分各向量。");
  const protocol = { source, unit, accelUnit: unit + "/" + timeUnit + "²", vScale, aScale, epsilon,
    ...(factor !== undefined && { forceScale: aScale / factor }) };
  return { protocol, X, Y, at, start: probes[0], vmax, amax, factor, extent,
    times: [...moments].sort((a, b) => a - b) };
}

function scene(r) {
  const { protocol: motion, X, Y, start, factor, extent } = r;
  const { source, vScale, aScale, unit, accelUnit, epsilon } = motion;
  const { range: [min, max], initial, timeUnit } = source;
  const velocityUnit = unit + "/" + timeUnit;
  const controls = [{ key: "t", label: "时间", min, max, value: initial, unit: timeUnit, step: (max - min) / 256 }];
  const values = expressions(X, Y);
  const add = (key, expr) => values.push({ key, expr });
  add("speed", "hypot(vx,vy)");
  add("acceleration", "hypot(ax,ay)");
  add("direction", "step(speed-" + epsilon + ")");
  for (const axis of ["x", "y"]) {
    add("u" + axis, "direction*v" + axis + "/max(speed," + epsilon + ")");
    if (factor) add("f" + axis, "a" + axis + "*" + factor);
  }
  // The zero-speed placeholders never become physical component readings.
  add("aT", "ax*ux+ay*uy");
  add("aN", "abs(ay*ux-ax*uy)");
  add("parts", "min(abs(aT),aN)*" + aScale + "-" + .025 * extent);
  const points = [
    { id: "S", x: start.x, y: start.y },
    { id: "P", x: source.x, y: source.y, drag: "t" },
    { id: "V", x: "P_x+vx*" + vScale, y: "P_y+vy*" + vScale },
    { id: "A", x: "P_x+ax*" + aScale, y: "P_y+ay*" + aScale },
    { id: "N", x: "P_x+(ax*direction-ux*aT)*" + aScale, y: "P_y+(ay*direction-uy*aT)*" + aScale },
  ];
  const displaced = "displacement-" + .015 * extent;
  const arrow = (from, to, tone, label, show) => ({ type: "arrow", from, to, tone, label, show });
  const objects = [
    { type: "trail", at: "P", tone: "blue" },
    { type: "point", at: "S", tone: "ink", label: "起点", show: displaced },
    arrow("S", "P", "ink", "位移", displaced),
    arrow("P", "V", "blue", "速度", "direction"),
    arrow("P", "A", "rose", factor ? "加速度 · 合力" : "加速度", "acceleration-" + r.amax * 1e-10),
    arrow("P", "N", "jade", "法向", "parts"),
    arrow("N", "A", "amber", "切向", "parts"),
    { type: "ball", at: "P", tone: "jade", label: "P" },
  ];
  const read = (key, label, unit, expr = key) => ({ key, label, unit, expr });
  const readings = [
    read("speed", "速率", velocityUnit), read("acceleration", "加速度大小", accelUnit),
    { key: "displacement", label: "位移大小", unit, distance: ["S", "P"] },
    ...(factor ? [read("force", "合力大小", "N", "hypot(fx,fy)")] : []),
    read("vx", "水平速度", velocityUnit), read("vy", "竖直速度", velocityUnit),
    read("ax", "水平加速度", accelUnit), read("ay", "竖直加速度", accelUnit),
  ];
  const checks = [{ label: "切向与法向加速度合成", left: "hypot(aT,aN)", right: "acceleration*direction" }];
  return { driver: "t", motion, unit, controls, values, points, objects, readings, checks };
}

const compiled = new WeakMap();
export function compileMotion(raw, unit = "") {
  const run = prepare(raw, unit === "" ? "m" : unit);
  const input = scene(run);
  const { motion, motion: { source: { timeUnit }, vScale, aScale, accelUnit } } = input;
  compiled.set(motion, { ...run, protocol: structuredClone(motion) });
  const model = stageCompiler(input);
  input.stops = run.times.map(t => {
    const shot = model.frame({ t });
    verifyMotionFrame(motion, shot);
    const { direction, aT, aN } = shot.vars;
    const components = direction ? "切向加速度 " + fmt(aT) + "，法向加速度大小 " + fmt(aN) + " " + accelUnit + "。"
      : "此刻速度为零或太小，不定义切向和法向分解。";
    return { title: "t = " + fmt(t) + " " + timeUnit, set: { t },
      note: components + "位移与轨迹同尺度。速度箭头乘 " + fmt(vScale) + " " + timeUnit +
        "，加速度箭头乘 " + fmt(aScale) + " " + timeUnit + "²。" + (run.factor ? "合力与加速度同向，共用箭头。" : "") };
  });
  return input;
}

function equalData(actual, expected) {
  return actual === expected || (actual && expected && typeof actual === "object" && typeof expected === "object" &&
    Array.isArray(actual) === Array.isArray(expected) && Object.keys(actual).length === Object.keys(expected).length &&
    Object.keys(expected).every(k => Object.hasOwn(actual, k) && equalData(actual[k], expected[k])));
}

export function verifyMotionFrame(protocol, shot) {
  if (protocol == null) return;
  if (!compiled.has(protocol)) compiled.set(protocol, prepare(protocol.source, protocol.unit));
  const run = compiled.get(protocol);
  const { protocol: expected, at, X, Y, start: S, vmax, amax, factor, extent } = run;
  requireThat(equalData(protocol, expected), "运动学协议与位置函数、向量倍率不一致。");
  const { source: { range: [min, max] }, vScale, aScale, epsilon } = expected;
  const { vars, points, measurements: m, objects } = shot;
  const t = vars.t;
  requireThat(finite(t) && t >= min && t <= max, "当前时刻超出了轨迹定义区间。");
  const p = at(t), { vx, vy, ax, ay } = p;
  differences(X, t, max - min, min, max, vx, ax, vmax, amax);
  differences(Y, t, max - min, min, max, vy, ay, vmax, amax);
  const speed = Math.hypot(vx, vy), acceleration = Math.hypot(ax, ay);
  const displacement = Math.hypot(p.x - S.x, p.y - S.y);
  for (const [key, value] of Object.entries({ vx, vy, ax, ay, speed, acceleration, displacement })) {
    same(key, m[key], value);
    same(key, vars[key], value);
  }
  const moving = speed >= epsilon;
  same("切向有效性", vars.direction, Number(moving));
  const aT = moving ? (ax * vx + ay * vy) / speed : 0;
  const signedNormal = moving ? (ay * vx - ax * vy) / speed : 0;
  const aN = Math.abs(signedNormal);
  same("切向加速度", vars.aT, aT, acceleration);
  same("法向加速度", vars.aN, aN, acceleration);
  const n = moving ? signedNormal * aScale / speed : 0;
  const targets = { S, P: p, V: { x: p.x + vx * vScale, y: p.y + vy * vScale },
    A: { x: p.x + ax * aScale, y: p.y + ay * aScale }, N: { x: p.x - vy * n, y: p.y + vx * n } };
  function locate(id, point) {
    for (const k of ["x", "y"]) same(id + " 的绘图位置", point?.[k] - targets[id][k], 0, extent);
  }
  for (const id of Object.keys(targets)) locate(id, points[id]);
  if (factor) {
    same("合力", m.force, acceleration * factor);
    for (const k of ["x", "y"]) {
      same("合力分量", vars["f" + k], p["a" + k] * factor);
      same("合力箭头", vars["f" + k] * expected.forceScale, points.A[k] - points.P[k], extent);
    }
  }
  const parts = Math.min(Math.abs(aT), aN) * aScale > .025 * extent;
  const visible = ["trail:P", "ball:P", ...(displacement > .015 * extent ? ["point:S", "arrow:SP"] : []),
    ...(moving ? ["arrow:PV"] : []), ...(acceleration > amax * 1e-10 ? ["arrow:PA"] : []),
    ...(parts ? ["arrow:PN", "arrow:NA"] : [])];
  for (const item of objects) {
    const i = visible.indexOf(item.type + ":" + item.refs.join(""));
    requireThat(i >= 0 && item.refs.length === item.nodes.length, "运动物体、轨迹或向量箭头与当前方向不符。");
    visible.splice(i, 1);
    item.refs.forEach((id, j) => locate(id, item.nodes[j]));
  }
  requireThat(!visible.length, "缺少与运动点联动的轨迹或向量箭头。");
}
