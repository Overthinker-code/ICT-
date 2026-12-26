// Recover a rate from position/energy samples of the actual scene, even
// when the builder did not supply a rateOf binding. Never parse the proposed
// derivative or the planner's law. A duration or design knob is not a clock.
import { measurementUnit } from "./scene-bindings.mjs";
import { inSI } from "./scene-invariant-relations.mjs";
import { onGrid } from "../labs/stage-model.mjs";

const round = (v) => Number(v.toPrecision(6));
const labelled = (f) => {
  const text = String(f.label ?? f.key)
    .normalize("NFKC")
    .replace(/\s/g, "");
  const suffix = text.match(/\(([^()]+)\)$/);
  return suffix && measurementUnit(suffix[1]) === measurementUnit(f.unit)
    ? text.slice(0, -suffix[0].length)
    : text;
};

// Each tuple is [unit, unambiguous reading labels]. Distinguish signed
// components from magnitudes, and angular speed from frequency.
const channels = {
  x: ["m", ["横坐标", "x坐标", "水平位置", "水平位移", "x方向位移", "x"]],
  y: ["m", ["纵坐标", "y坐标", "竖直位置", "竖直位移", "y方向位移", "y"]],
  vx: ["m/s", ["水平速度", "水平分速度", "速度水平分量", "速度x分量", "x方向速度", "x速度", "vx"]],
  vy: ["m/s", ["竖直速度", "竖直分速度", "速度竖直分量", "速度y分量", "y方向速度", "y速度", "vy"]],
  ax: ["m/s2", ["水平加速度", "加速度x分量", "x方向加速度", "ax"]],
  ay: ["m/s2", ["竖直加速度", "加速度y分量", "y方向加速度", "ay"]],
  position: ["m", ["位置", "位移", "有向位移"]],
  velocity: ["m/s", ["速度", "有向速度"]],
  acceleration: ["m/s2", ["加速度", "有向加速度"]],
  travel: ["m", ["路程", "累计路程"]],
  speed: ["m/s", ["速率", "速度大小"]],
  angle: ["rad", ["角位移", "转角", "转过的角度", "旋转角度", "转动角度"]],
  omega: ["rad/s", ["角速度", "有向角速度"]],
  spin: ["rad/s", ["转速", "角速度大小"]],
  alpha: ["rad/s2", ["角加速度"]],
  work: ["J", ["做功", "功", "累计做功", "做功量"]],
  power: ["W", ["功率", "瞬时功率"]],
  kinetic: ["J", ["动能"]],
  netPower: ["W", ["合力功率", "合外力功率", "净功率"]],
  electricWork: ["J", ["累计耗电量", "消耗的电能", "累计电能", "电功"]],
  electricPower: ["W", ["电功率", "瞬时电功率"]],
};
const single = [
  ["x", "vx"],
  ["y", "vy"],
  ["vx", "ax"],
  ["vy", "ay"],
  ["travel", "speed"],
  ["angle", "omega"],
  ["omega", "alpha"],
  ["work", "power"],
  ["kinetic", "netPower"],
  ["electricWork", "electricPower"],
];

function fieldBinding(field) {
  let label = labelled(field)
    .replace(/^当前/, "")
    .replace(/_/g, "")
    .replace(/(?<=位移|横坐标)x$|(?<=纵坐标)y$|(?<=速度)v$|(?<=加速度)a$|(?<=角速度)ω$/, "");
  const prefix =
    /^(?:物体|动点|质点|小球|滑块|小车|点)?(?:[A-Z]\d?|[甲乙丙丁])的?|^(?:物体|质点|小球|滑块|小车)的?/.exec(
      label,
    );
  const owner = prefix?.[0].replace(/的$/, "") ?? "";
  if (prefix) label = label.slice(prefix[0].length);
  for (const [channel, [target, terms]] of Object.entries(channels)) {
    if (!terms.includes(label)) continue;
    const factor = quantityScale(field.unit, target);
    if (!factor) return;
    return { owner, channel, field, read: (frame) => frame.vars[field.key] * factor };
  }
}

// Match the *name* of a measured state to a derivative displayed alongside
// it, without relying on the model's proposed rateOf edge. Preserve the
// complete owner/axis, including case. "A的面积变化率" cannot refer to B,
// and "平均变化率" or an initial value is not a local derivative.
function namedRates(fields, question) {
  const named = fields.map((field) => ({
    field,
    name: labelled(field)
      .replace(/^(?:当前|此时|瞬时)/, "")
      .replace(/的(?=变化|增加|减少|下降|上升|增长|降低|升高)/, ""),
  }));
  const pairs = [];
  for (const { field, name } of named) {
    const formula = name.match(/^d([A-Za-z][A-Za-z0-9_]*)\/dt$/);
    const change = name.match(/^(.*?)(变化|增加|减少|下降|上升|增长|降低|升高)(速率|速度|率)$/);
    if ((!formula && !change) || /初始|起始|最大|最小|平均|相对|累计|预测|理论|拟合|约定/.test(name))
      continue;
    const [, subject, verb] = change ?? [];
    const signed = formula || verb === "变化";
    const vertical = /^(?:上升|下降|升高|降低)$/.test(verb);
    const matches = named.filter(({ field: source, name: state }) => {
      if (source === field || !state) return false;
      if (formula) return [state, source.key, source.expr].includes(formula[1]);
      if (state === subject) return true;
      if (
        !vertical ||
        !inSI(source.unit, "m") ||
        /相对|参考系|坐标变换|伸缩|底[部面]?(?:在|也|同时)?(?:移|升|降|运动)/.test(question)
      )
        return false;
      // A level may be described by its height above a fixed base or the
      // depth of that layer. Never treat an object's immersion depth as
      // an altitude, or bind the rate to the only length in the scene.
      return (
        state === subject + "高度" ||
        state === subject + "标高" ||
        (subject.endsWith("面") && state === subject.slice(0, -1) + "深")
      );
    });
    if (matches.length !== 1) continue;
    const source = matches[0].field;
    if (/\b(?:floor|ceil)\s*\(/.test(source.expr)) continue;
    const factor = rateUnitScale(source.unit, field.unit, "s");
    if (!factor) continue;
    pairs.push({
      inputs: [{ field: source, read: (frame) => frame.vars[source.key] * factor }],
      rate: { field, read: (frame) => frame.vars[field.key] },
      unit: field.unit,
      order: 1,
      direction: signed ? 0 : /减少|下降|降低/.test(verb) ? -1 : 1,
      norm: verb === "变化" && change[3] === "速率",
    });
  }
  return pairs;
}

// Named units that express a time derivative without an explicit divisor.
const derived = new Map([
  ["m", "m/s"],
  ["m/s", "m/s2"],
  ["rad", "rad/s"],
  ["rad/s", "rad/s2"],
  ["J", "W"],
  ["C", "A"],
]);
const bases = [
  ...new Set([
    ...derived.keys(),
    ...derived.values(),
    "m2",
    "m3",
    "s",
    "kg",
    "V",
    "Ω",
    "F",
    "K",
    "N",
    "Pa",
    "Hz",
  ]),
];
function quantityScale(input, base) {
  const u = measurementUnit(input);
  if (base === "J" && /^(?:[kM]?Wh|千瓦时)$/.test(u))
    return 3600 * inSI(u === "千瓦时" ? "kW" : u.slice(0, -1), "W");
  // Temperature offsets cancel under differentiation.
  if (base === "K" && ["°C", "摄氏度"].includes(u)) return 1;
  return inSI(u, base);
}
function quantity(input) {
  for (const base of bases) {
    const factor = quantityScale(input, base);
    if (factor) return { base, factor };
  }
}

// Multiplier from one raw difference quotient to the rate's display unit.
// null means a known conflict, undefined an unknown or unitless quantity.
// For example, d(mL)/d(min) → cm³/s gives 1/60, d(cm)/d(ms) → m/s gives 10.
export function rateUnitScale(state, rate, driver) {
  const span = inSI(driver, "s");
  if (!span || !state || !rate) return;
  const normalize = (u) => measurementUnit(u).replace(/\^(?=[23](?:\/|$))/g, "");
  const source = normalize(state),
    out = normalize(rate);
  const a = quantity(source);
  const match = out.match(/^(.+)\/([^/]+)$/);
  const seconds = match && inSI(match[2], "s");
  if (seconds) {
    const direct = inSI(source, match[1]);
    if (direct) return (direct * seconds) / span;
    const b = quantity(match[1]);
    if (a && b) return a.base === b.base ? (a.factor * seconds) / (b.factor * span) : null;
  }
  const b = quantity(out);
  if (a && b) return derived.get(a.base) === b.base ? a.factor / (b.factor * span) : null;
}

// A point may replace a missing position readout only if a single visible
// body has a physical length scale and there is no alternative frame.
// Always compare the centre, never the tip of a rotating pointer.
function centre(verified, question) {
  if (
    /示意|比例|放大|缩小|投影|三维|透视|跟随|相机|参考系|相对|向下为正|向左为正|坐标变换|镜像|翻转/.test(
      question,
    )
  )
    return;
  const scale = inSI(verified.stage.unit, "m");
  if (!scale) return;
  const bodies = verified.stage.objects.filter((o) =>
    ["ball", "block", "gear", "wheel", "point", "pin", "source", "tank", "lens"].includes(o.type),
  );
  if (
    bodies.length !== 1 ||
    !["ball", "block", "wheel", "point"].includes(bodies[0].type) ||
    bodies[0].show != null
  )
    return;
  const { at } = bodies[0];
  if (!at || verified.stage.objects.some((o) => o.type === "arrow" && /轴|方向|坐标/.test(o.label))) return;
  return (axis) => ({ field: { key: at + "." + axis }, read: (frame) => frame.points[at]?.[axis] * scale });
}

function resolveChannels(verified, question) {
  const sets = new Map();
  for (const field of verified.stage.readings) {
    const b = fieldBinding(field);
    if (!b) continue;
    if (!sets.has(b.owner)) sets.set(b.owner, new Map());
    const set = sets.get(b.owner);
    set.set(b.channel, set.has(b.channel) ? null : b);
  }
  const pairs = [];
  const linear =
    /一维|直线运动|沿[一同]条直线|正方向|向[左右上下]为正|有向位移/.test(question) &&
    !/速度大小|速率|合速度|圆周|转动|抛体|曲线运动|二维|三维|相对/.test(question);
  const position = sets.size === 1 && sets.has("") ? centre(verified, question) : undefined;
  for (const group of sets.values()) {
    const read = (channel) =>
      group.has(channel)
        ? group.get(channel)
        : position && ["x", "y"].includes(channel)
          ? position(channel)
          : undefined;
    function pair(sources, target, norm = false, order = 1) {
      const inputs = sources.map(read),
        rate = read(target);
      if (!inputs.every(Boolean) || !rate) return;
      if (inputs.some((i) => /\b(?:floor|ceil)\s*\(/.test(i.field.expr))) return;
      pairs.push({ inputs, rate, norm, unit: channels[target][0], order });
    }
    for (const [from, to] of single) pair([from], to);
    pair(["x"], "ax", false, 2);
    pair(["y"], "ay", false, 2);
    pair(["angle"], "alpha", false, 2);
    if (linear) {
      pair(["position"], "velocity");
      pair(["velocity"], "acceleration");
      pair(["position"], "acceleration", false, 2);
    }
    pair(["angle"], "spin", true);
    if (!group.has("travel")) pair(["x", "y"], "speed", true);
  }
  return pairs.concat(namedRates(verified.stage.readings, question));
}

export function rateChecks(verified, question) {
  const d = verified.controls.find((c) => c.key === verified.driver);
  if (
    !d ||
    d.discrete ||
    (d.step && 24 * d.step > d.max - d.min) ||
    !/^(?:t|time|时间轴|(?:运动|经过|经历|物理|运行|实验|计时|观测|当前|仿真|模拟|流逝)?(?:时间|时刻))(?:t)?$/i.test(
      labelled(d),
    )
  )
    return;
  const seconds = inSI(d.unit, "s");
  if (!seconds) return;
  const pairs = resolveChannels(verified, question);
  if (!pairs.length) return;
  return (model, rows, record) => {
    // Centre every test at a reachable value; only a continuous expression
    // is allowed local off-tick probes. Distinct scales and an irrational
    // ratio avoid mistaking an oscillation sampled near resonance for drift.
    const base = rows[0].set;
    const cache = new Map();
    const initial = Math.min(d.step ?? Infinity, (d.max - d.min) / 1024);
    const precision = 1e5 * Number.EPSILON * Math.max(Math.abs(d.min), Math.abs(d.max));
    const at = (t) => {
      if (cache.has(t)) return cache.get(t);
      let shot;
      try {
        const { points, vars } = model.probeState({ ...base, [d.key]: t });
        shot = { points, vars };
      } catch {
        // A singular or clipped neighbourhood cannot witness a derivative.
      }
      cache.set(t, shot);
      return shot;
    };
    const ticks = new Set(rows.map((row) => row.set[d.key]));
    for (const f of [0.163, 0.398, 0.833]) ticks.add(onGrid(d, d.min + f * (d.max - d.min)));
    let pending = pairs;
    // Only insufficient resolution warrants refinement. Never resample a
    // contradiction to make it disappear, and never count a centre twice.
    for (const divisor of [1, 8, 64, 512]) {
      const h = initial / divisor;
      if (!pending.length || !(h * seconds > 0) || h < precision) break;
      const stencils = [];
      for (const t of ticks) {
        if (t - 4 * h < d.min || t + 4 * h > d.max) continue;
        const frames = [-4, -2, -1, 0, 1, 2, 4, -Math.SQRT2, Math.SQRT2].map((k) => at(t + k * h));
        if (frames.every(Boolean)) stencils.push({ set: { ...base, [d.key]: t }, frames });
      }
      pending = pending.filter((p) => compare(stencils, h * seconds, p, record) === "refine");
    }
  };
}

// Compare nested central stencils and the one-sided limits. A cusp, a
// wrapped angle, a step or insufficient numerical precision is not evidence
// for or against the derivative at that instant.
function derivative(frames, read, h, order) {
  const values = frames.map(read);
  if (!values.every(Number.isFinite)) return;
  const [a, b, c, d, e, f, g, l, r] = values;
  const noise = (128 * Number.EPSILON * Math.max(...values.map(Math.abs))) / h ** order;
  let fine, coarse, err;
  if (order === 1) {
    const left = (4 * (d - c) - (d - b)) / (2 * h),
      right = (4 * (e - d) - (f - d)) / (2 * h);
    fine = (8 * (e - c) - (f - b)) / (12 * h);
    coarse = (8 * (f - b) - (g - a)) / (24 * h);
    const alternate = (r - l) / (2 * Math.SQRT2 * h);
    err = Math.max(Math.abs(fine - coarse), Math.abs(right - left), Math.abs(fine - alternate));
  } else {
    // Pair each ordinate with the centre before subtraction to remove
    // large offsets in world coordinates. Extrapolate two nested stencils.
    const second = (u, v, span) => (u - d + (v - d)) / (span * span);
    const s1 = second(c, e, h),
      s2 = second(b, f, 2 * h),
      s4 = second(a, g, 4 * h);
    fine = (4 * s1 - s2) / 3;
    coarse = (4 * s2 - s4) / 3;
    const alternate = second(l, r, Math.SQRT2 * h);
    err = Math.max(Math.abs(fine - coarse), Math.abs(fine - alternate));
  }
  if (!Number.isFinite(fine + noise + err) || err > 0.015 * Math.abs(fine) + noise) return;
  return {
    value: fine,
    uncertainty: Math.max(noise, 4 * err),
    position: d,
    locallyFlat: values.every((x) => x === d),
    refinable: 4 * err > noise,
  };
}

function compare(stencils, h, { inputs, rate, norm, unit, order, direction }, record) {
  const accepted = [];
  for (const { set, frames } of stencils) {
    const components = inputs.map(({ read }) => derivative(frames, read, h, order));
    if (!components.every(Boolean)) continue;
    const actual = rate.read(frames[3]);
    const expected = norm
      ? Math.hypot(...components.map((c) => c.value))
      : components[0].value * (direction || 1);
    const uncertainty = components.reduce((u, c) => u + c.uncertainty, 0);
    // A rise or fall speed may be clipped outside the named phase.
    // Negative velocities may use a signed axis instead of a magnitude.
    if (direction && (expected <= uncertainty || actual < 0)) continue;
    if (![actual, expected].every(Number.isFinite) || (norm && actual < 0)) continue;
    accepted.push({ set, actual, expected, uncertainty, components });
  }
  if (accepted.length < 3) return "refine";
  // A sampled staircase must not appear to have zero velocity. This
  // includes quantisation hidden behind intermediate named expressions.
  if (
    inputs.some(
      (_, i) =>
        accepted.every((s) => s.components[i].locallyFlat) &&
        accepted.some((s) => s.components[i].position !== accepted[0].components[i].position),
    )
  )
    return;
  const span = Math.max(...accepted.flatMap((s) => [Math.abs(s.actual), Math.abs(s.expected)]));
  const good = accepted.filter((s) => s.uncertainty < 0.01 * span);
  if (good.length < 3)
    return accepted.some((s) => s.components.some((c) => c.refinable)) ? "refine" : undefined;
  const disagrees = (s) =>
    Math.abs(s.expected - s.actual) >
    s.uncertainty + 0.01 * Math.max(Math.abs(s.actual), Math.abs(s.expected)) + 0.0001 * span;
  if (good.filter(disagrees).length === 1) return;
  for (const s of good) {
    const witness = inputs.map((i) => i.field.key).join(",");
    const operation = direction === -1 ? "下降速度" : order === 1 ? "变化率" : "二阶变化率";
    record(
      "rate",
      s.set,
      disagrees(s)
        ? `按时间轴对 ${witness} 估算${operation}${norm ? "大小" : ""}，应约为 ${round(s.expected)} ${unit}，` +
            `而 ${rate.field.key} 换算后为 ${round(s.actual)} ${unit}。请统一时间单位、正方向与参考系后重算。`
        : undefined,
    );
  }
}
