import { fail, same } from "./experiment-rules.mjs";
import { axisZeros } from "./stage-field-roots.mjs";

export const fieldGuide =
  "平面点电荷或垂直纸面无限长直导线仅传 title、距离 unit 和 field。点电荷 {kind:'charges',sources:[{x,y?:0,q:带符号数}],chargeUnit?:'q'|'C'|'μC'|'nC'}，同一水平线时核查轴上零点。导线 {kind:'wires',sources:[{x,y?:0,current:带符号数}],currentUnit?:'I'|'A'}，正电流出纸，负入纸。只给方向时选 ±1，保留相对单位 q 或 I。可给 probe:[x,y]，1 至 5 个场源，不传答案。";

const check = (condition, message) => { if (!condition) fail("field", message); };
const number = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6 && (!n || Math.abs(n) >= 1e-12);
const location = (p) => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 1e7);
const legal = (obj, keys) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(k => keys.includes(k));
const lengths = { 米: "m", 厘米: "cm", 毫米: "mm", 分米: "dm", 千米: "km", 公里: "km" };
const metres = { m: 1, cm: .01, mm: .001, dm: .1, km: 1000 };
const chargeUnits = { C: 1, "μC": 1e-6, nC: 1e-9, mC: 1e-3, pC: 1e-12 };
const fmt = (n) => Number(n.toPrecision(8));
const distance = (s, x, y) => Math.hypot(s.x - x, s.y - y);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function normalize(raw, unit) {
  const charges = raw?.kind === "charges", key = charges ? "q" : "current";
  const size = charges ? "chargeUnit" : "currentUnit";
  check(charges || raw?.kind === "wires", "field.kind 须为 charges 或 wires。");
  check(legal(raw, ["kind", "sources", "probe", size]), "只提供场源、相应单位和探针，箭头与零点由程序求得。");
  const sample = raw[size] ?? (charges ? "q" : "I");
  const symbol = sample === "µC" || sample === "uC" ? "μC" : sample;
  check(typeof symbol === "string" && (charges ? (symbol === "q" || Object.hasOwn(chargeUnits, symbol)) :
    symbol === "I" || symbol === "A"), charges ? "电荷量单位选 q、C、mC、μC、nC 或 pC。" : "电流单位选 I 或 A。");
  check(!unit || Object.hasOwn(metres, unit), "距离请使用 m、cm、mm、dm 或 km。");
  check(unit || symbol === "q" || symbol === "I", "求绝对场强时需给出距离单位，只有方向可用 q 或 I。");
  check(Array.isArray(raw.sources) && raw.sources.length >= 1 && raw.sources.length <= 5,
    "给出 1 至 5 个互不重合的场源。");
  const sources = raw.sources.map((s) => {
    check(legal(s, ["x", "y", key]) && number(s.x) && (s.y === undefined || number(s.y)),
      "每个场源只给 x、可选 y 和 " + key + "，坐标请用有限数值。");
    check(Number.isFinite(s[key]) && Math.abs(s[key]) >= 1e-24 && Math.abs(s[key]) <= 1e6,
      key + " 以正负号标方向，给出 10⁻²⁴ 至 10⁶ 范围内的非零大小。");
    return { x: s.x, y: s.y ?? 0, [key]: s[key] };
  });
  for (const [i, s] of sources.entries()) {
    check(sources.slice(0, i).every(t => distance(s, t.x, t.y) > 0), "同一点的场源请先按符号合并。");
  }
  check(raw.probe === undefined || location(raw.probe), "探针 probe 需要两个坐标 [x,y]。");
  const sorted = [...sources].sort((a, b) => a.x - b.x || a.y - b.y);
  const [a, b] = sorted;
  const probe = raw.probe ? [...raw.probe] : b
    ? [(a.x + b.x) / 2, (a.y + b.y) / 2]
    : [a.x + 1, a.y];
  check(location(probe), "请缩小坐标范围，或指定 probe 初始位置。");
  return { kind: raw.kind, sources, [size]: symbol, probe };
}

function units(source, unit, span) {
  const charges = source.kind === "charges";
  const key = charges ? "q" : "current", power = charges ? 2 : 1;
  const length = unit || "ℓ";
  if (source.chargeUnit === "q" || source.currentUnit === "I")
    return { factor: 1, fieldUnit: charges ? "kq/" + length + "²" : "μ₀I/(2π" + length + ")" };
  const base = charges ? 9e9 * chargeUnits[source.chargeUnit] / metres[unit] ** 2 : 2e-7 / metres[unit];
  const typical = Math.max(...source.sources.map(s => Math.abs(s[key]))) * base / span ** power;
  // Keep common school problems in N/C. Use engineering prefixes when the
  // standard reading would be too small or too large to compare comfortably.
  const prefixes = ["p", "n", "μ", "m", "", "k", "M", "G", "T"];
  const e = charges && typical >= .01 && typical < 1e6 ? 0 : clamp(Math.floor(Math.log10(typical) / 3), -4, 4);
  return { factor: base / 1000 ** e, fieldUnit: prefixes[e + 4] + (charges ? "N/C" : "T") };
}

function geometry(source, unit) {
  const { sources, probe: [px, py] } = source;
  const charges = source.kind === "charges", key = charges ? "q" : "current";
  const xs = sources.map(s => s.x), ys = sources.map(s => s.y);
  const left = Math.min(...xs), right = Math.max(...xs), bottom = Math.min(...ys), top = Math.max(...ys);
  const span = Math.max(right - left, top - bottom) || distance(sources[0], px, py) || 1;
  check(span >= 1e-6 && span <= 1e6, "请换算长度单位，使场源间距便于观察。");
  const { factor, fieldUnit } = units(source, unit, span);
  const peak = sources.reduce((n, s) => n + factor * Math.abs(s[key]), 0);
  check(peak <= 1e12 && peak / span ** (charges ? 2 : 1) < 1e7,
    "当前量级超出读数范围，请缩小场源大小或改用合适的相对单位。");
  // This is a *numerical* exclusion radius only. Do not soften the force
  // near a pole or treat the placeholder at the pole as a zero of the field.
  const guard = Math.max(span * 1e-11, (peak / 5e11) ** (charges ? .5 : 1));
  for (const [i, s] of sources.entries())
    check(sources.slice(0, i).every(t => distance(s, t.x, t.y) > 4 * guard),
      "场源相距太近，无法分辨奇点，请核对尺度。");
  const { axisY, roots, complete } = axisZeros(source);
  const pad = sources.length === 1 ? 1.6 : .6;
  const marginY = axisY !== null && sources.length > 2 ? .28 : pad;
  const local = roots.filter(x => x >= Math.min(left - 5 * span, px) && x <= Math.max(right + 5 * span, px) &&
    sources.every(s => distance(s, x, axisY) >= guard));
  const x0 = Math.min(left - span * pad, px - span * .3, ...local.map(x => x - span * .42));
  const x1 = Math.max(right + span * pad, px + span * .3, ...local.map(x => x + span * .42));
  const y0 = Math.min(bottom - span * marginY, py - span * .25);
  const y1 = Math.max(top + span * marginY, py + span * .25);
  const length = Math.min((x1 - x0) * .19, (y1 - y0) * .38, span * (sources.length === 1 ? .68 : sources.length === 2 ? .34 : .24));
  const bounds = { x0, x1, y0, y1 };
  return { source, unit, factor, fieldUnit, guard, axisY, roots, complete, local, bounds, length };
}

function explain({ source, unit, roots, axisY, complete, local, guard }) {
  const { kind, sources, probe: [x, y] } = source;
  const charges = kind === "charges", field = charges ? "电场" : "磁场";
  const scale = unit ? " " + unit : " ℓ";
  const relative = source.chargeUnit === "q" ? "q 为正的电荷量单位。" :
    source.currentUnit === "I" ? "I 为正的电流单位，未给实际电流大小。" : "";
  const law = charges
    ? "由场源指向 P 的位移为 r，E=ΣkQ r/|r|³，正电荷向外、负电荷向内。" +
      (relative ? "" : "取 k≈9×10⁹ N·m²/C²。")
    : "无限长直导线垂直纸面，B=Σμ₀I(−Δy,Δx)/(2πr²)。⊙ 出纸逆时针，⊗ 入纸顺时针。" +
      (relative ? "" : "取 μ₀/(2π)≈2×10⁻⁷ T·m/A。");
  const axis = axisY === null ? "场源不在同一水平线上，只核验探针位置的合场。" :
    "在 y=" + fmt(axisY) + scale + " 上，" +
    (complete ? (roots.length ? "有限零点共 " + roots.length + " 个，" : "无有限零点。") : "不保证找全零点。") +
    (roots.length ? "x≈" + roots.map(fmt).join("、") + scale + "。" : "") +
    (roots.length !== local.length ? "部分零点在画幅或可读范围外。" : "");
  const pair = sources.length === 2 && axisY !== null && charges ?
    (sources[0].q * sources[1].q < 0 ? "两电荷之间两分场同向，不能抵消。" : "同号电荷之间两分场方向相反。") : "";
  const singular = sources.some(s => distance(s, x, y) < guard);
  let opening = "拖动 P，比较分场与合" + field + "的方向和大小。";
  if (singular) opening = "初始位置在场源处或过近，移开 P 后才能读数。";
  else if (!charges && sources.length === 1) {
    const [s] = sources, out = s.current > 0;
    const dx = x - s.x, dy = y - s.y;
    const side = !dy ? (dx > 0 ? "导线右侧" : "导线左侧") :
      !dx ? (dy > 0 ? "导线上方" : "导线下方") : "P 点";
    const direction = x === s.x ? ((dy > 0) === out ? "向左" : "向右") :
      y === s.y ? ((dx > 0) === out ? "向上" : "向下") :
        "指向" + ((dy > 0) === out ? "左" : "右") + ((dx > 0) === out ? "上方" : "下方");
    opening = (out ? "⊙ 电流出纸面，右手四指逆时针弯曲。" : "⊗ 电流入纸面，右手四指顺时针弯曲。") +
      side + "的磁场" + direction + "。";
  } else if (axisY !== null) opening = pair + axis + "沿水平方向拖动 P 验证。";
  return {
    opening,
    law: law + relative + (unit ? "" : "ℓ 表示任意长度单位。") + pair + axis +
      "场源处无定义，过近时停止读数。箭头在同一帧按同一比例绘制。",
  };
}

function presets({ source, axisY, local, unit, bounds, guard }) {
  const { sources, probe: [px, py] } = source;
  const stops = [];
  const add = (title, x, y, note) => {
    if (stops.length >= 5 || x < bounds.x0 || x > bounds.x1 || y < bounds.y0 || y > bounds.y1 ||
      stops.some(s => s.set.px === x && s.set.py === y)) return;
    stops.push({ title, set: { px: x, py: y }, note });
  };
  const charges = source.kind === "charges", [a] = sources;
  const singular = sources.some(s => distance(s, px, py) < guard);
  const root = py === axisY && local.includes(px);
  const two = sources.length === 2 && py === axisY && (px - a.x) * (px - sources[1].x) < 0;
  const initial = singular ? "场源处或过近，暂停读数。" : "先观察 P 点各场的方向。";
  if (sources.length === 1) {
    const r = distance(a, px, py) || 1;
    const dirs = [["右", 1, 0], ["上", 0, 1], ["左", -1, 0], ["下", 0, -1]];
    const match = dirs.some(([, i, j]) => a.x + i * r === px && a.y + j * r === py);
    if (!match) add("初始位置", px, py, initial);
    for (const [name, i, j] of dirs)
      add(name + "侧", a.x + i * r, a.y + j * r, charges ? "正电荷向外，负电荷向内。" :
        a.current > 0 ? "电流出纸面，磁场逆时针环绕。" : "电流入纸面，磁场顺时针环绕。");
  } else {
    if (!root) add(two ? "两者之间" : "初始位置", px, py, initial);
    for (const x of local) add("零点 · " + fmt(x) + (unit ? " " + unit : ""), x, axisY, "分场的矢量和为零，场源处不在解集中。");
    if (axisY !== null) {
      const xs = sources.map(s => s.x).sort((m, n) => m - n);
      const pad = (xs.at(-1) - xs[0]) * .45;
      add("左侧", xs[0] - pad, axisY, "比较各分场在最左侧的符号。");
      add("右侧", xs.at(-1) + pad, axisY, "比较各分场在最右侧的符号。");
    }
    add("离轴观察", px, (bounds.y1 + py) / 2, "横纵分量分别相加，再求合场大小。");
  }
  return stops;
}

const minExpr = (items) => items.reduce((a, b) => "min(" + a + "," + b + ")");
function graph(field) {
  const { source, unit, factor, fieldUnit, guard, local, axisY, bounds, length } = field;
  const { sources, probe: [px, py] } = source;
  const charges = source.kind === "charges", symbol = charges ? "E" : "B";
  const { x0, x1, y0, y1 } = bounds;
  const controls = [
    { key: "px", label: "探针 x", min: x0, max: x1, value: px, unit },
    { key: "py", label: "探针 y", min: y0, max: y1, value: py, unit },
  ];
  const points = [
    { id: "P", x: "px", y: "py", drag: "px", dragY: "py" },
    { id: "W", x: x0, y: (y0 + y1) / 2 }, { id: "E", x: x1, y: (y0 + y1) / 2 },
    { id: "S", x: (x0 + x1) / 2, y: y0 }, { id: "N", x: (x0 + x1) / 2, y: y1 },
  ];
  const objects = [
    { type: "point", at: "P", tone: "jade", label: "探针 P" },
    { type: "guide", from: "W", to: "E" }, { type: "guide", from: "S", to: "N" },
  ];
  const values = [];
  const value = (key, expr) => values.push({ key, expr });
  const readings = [];
  const reading = (key, label, unit = fieldUnit) => readings.push({ key, label, unit, expr: key });
  reading("strength", "|" + symbol + "|");
  reading("sumX", symbol + "ₓ");
  reading("sumY", symbol + "ᵧ");
  const indexes = sources.map((_, i) => i + 1);
  for (const i of indexes) {
    const s = sources[i - 1], signed = charges ? s.q : s.current;
    const c = factor * signed, radius = "safe" + i;
    value("dx" + i, "px-(" + s.x + ")");
    value("dy" + i, "py-(" + s.y + ")");
    value("r" + i, "hypot(dx" + i + ",dy" + i + ")");
    value(radius, "max(r" + i + "," + guard + ")");
    const divisor = "/" + radius + "/" + radius + (charges ? "/" + radius : "");
    value("vx" + i, (charges ? c + "*dx" : -c + "*dy") + i + divisor);
    value("vy" + i, c + (charges ? "*dy" : "*dx") + i + divisor);
    const id = "A" + i;
    points.push({ id, x: s.x, y: s.y });
    objects.push({ type: "point", at: id, tone: signed > 0 ? "rose" : "blue",
      label: symbol + i + " · " + (signed > 0 ? "+" : "") + signed + (charges ? source.chargeUnit : source.currentUnit) });
    if (sources.length > 1) reading((charges ? "vx" : "vy") + i, symbol + "₁₂₃₄₅"[i - 1] + (charges ? " 水平分量" : " 竖直分量"));
  }
  value("defined", "step(" + minExpr(indexes.map(i => "r" + i)) + "-" + guard + ")");
  value("rawX", indexes.map(i => "vx" + i).join("+"));
  value("rawY", indexes.map(i => "vy" + i).join("+"));
  value("total", indexes.map(i => "hypot(vx" + i + ",vy" + i + ")").join("+"));
  // Remove the last rounding residue only for a verified stored root, never
  // by a broad epsilon that would create a false plateau near a double root.
  const groups = [];
  for (let n = 0; n < local.length; n += 4) {
    const key = "gap" + n;
    value(key, minExpr(local.slice(n, n + 4).map(x => "abs(px-(" + x + "))")));
    groups.push(key);
  }
  value("cancel", groups.length ? "select(py==" + axisY + ",select(" + minExpr(groups) + "==0,1,0),0)" : 0);
  value("sumX", "(1-cancel)*rawX");
  value("sumY", "(1-cancel)*rawY");
  value("strength", "hypot(sumX,sumY)");
  const arrow = (id, x, y, tone, show) => {
    // Normalise vector lengths once per frame. All components have the same
    // multiplier, including when they nearly cancel.
    points.push({ id, x: "px+" + length + "*" + x + "/max(total,1e-60)",
      y: "py+" + length + "*" + y + "/max(total,1e-60)" });
    objects.push({ type: "arrow", from: "P", to: id, tone, show });
  };
  if (sources.length > 1)
    for (const i of indexes) {
      const s = sources[i - 1], signed = charges ? s.q : s.current;
      arrow("V" + i, "vx" + i, "vy" + i, signed > 0 ? "rose" : "blue", "defined");
    }
  arrow("Net", "sumX", "sumY", "jade", "defined*step(strength-1e-60)");
  reading("defined", "可读状态", "");
  return { unit, controls, driver: "px", points, objects, values, readings, stops: presets(field), field };
}

export function compileField(raw, unit = "") {
  const spatial = Object.hasOwn(lengths, unit) ? lengths[unit] : unit;
  const data = geometry(normalize(raw, spatial), spatial);
  return graph({ ...data, ...explain(data) });
}

export function reviseField(old, patch, state) {
  check(patch && typeof patch === "object" && !Array.isArray(patch) && Object.keys(patch).length > 0,
    "请给出需要修改的场源或探针。");
  check(!Object.hasOwn(patch, "kind") || patch.kind === old.source.kind, "请另建不同类型的场。");
  const active = [state?.px, state?.py];
  return { ...old.source, ...(location(active) ? { probe: active } : {}), ...patch };
}

// One scan reuses a protocol for hundreds of states. Recount the roots once
// per unchanged input, including on import. A mutation invalidates the cache.
const verified = new WeakMap();
function verifyProtocol(field, input) {
  const fingerprint = JSON.stringify(field);
  let cached = verified.get(field);
  if (!cached || cached.fingerprint !== fingerprint) {
    const data = geometry(normalize(field.source, field.unit), field.unit);
    const expected = { ...data, ...explain(data) };
    for (const k of Object.keys(expected)) check(JSON.stringify(field[k]) === JSON.stringify(expected[k]),
      "场源、轴上零点、方向或量纲与重新推导的结果不符。");
    cached = { fingerprint, graph: graph(expected) };
    verified.set(field, cached);
  }
  if (!input) return;
  const expected = cached.graph;
  check(input.unit === field.unit && input.readings.length === expected.readings.length &&
    expected.readings.every(({ key, unit }) => input.readings.some(r => r.key === key && r.unit === unit)),
    "场强的读数与单位不匹配。");
  check(input.driver === "px" && input.controls.length === 2 && expected.controls.every(c =>
    input.controls.some(k => k.key === c.key && k.unit === c.unit && k.min === c.min && k.max === c.max)),
    "探针的坐标范围或单位与题设不符。");
}

export function verifyFieldFrame(field, shot, input) {
  if (!field) return;
  verifyProtocol(field, input);
  const { source, guard, factor, local, axisY, length } = field;
  const { sources } = source, charges = source.kind === "charges";
  const { vars: v, measurements: m, points, objects } = shot;
  const P = points.P, arrows = objects.filter(o => o.type === "arrow");
  check(P && P.x === v.px && P.y === v.py, "探针和坐标控件不一致。");
  const distances = sources.map((s, i) => {
    const a = points["A" + (i + 1)];
    check(a && a.x === s.x && a.y === s.y && objects.some(o => o.type === "point" && o.refs[0] === "A" + (i + 1)),
      "请核对每个场源的位置。");
    return distance(s, P.x, P.y);
  });
  const defined = Number(Math.min(...distances) >= guard);
  check(m.defined === defined && v.defined === defined, "场源处和数值不可分辨处要暂停读数。");
  if (!defined) {
    check(!arrows.length, "场源处不能画方向箭头。");
    return;
  }

  // Independent polar check: E is radial and scales as 1/r², B is
  // perpendicular and scales as 1/r. A negative source reverses direction.
  const components = sources.map((s, i) => {
    const r = distances[i], u = (P.x - s.x) / r, w = (P.y - s.y) / r;
    const a = charges ? factor * s.q / (r * r) : factor * s.current / r;
    const x = a * (charges ? u : -w), y = a * (charges ? w : u);
    same("分场水平分量", v["vx" + (i + 1)], x);
    same("分场竖直分量", v["vy" + (i + 1)], y);
    if (sources.length > 1)
      same("分场读数", m[(charges ? "vx" : "vy") + (i + 1)], charges ? x : y);
    return { x, y, magnitude: Math.abs(a), id: "V" + (i + 1) };
  });
  const sum = (key) => components.reduce((acc, item) => acc + item[key], 0);
  const total = sum("magnitude"), net = { id: "Net", x: sum("x"), y: sum("y") };
  const atRoot = P.y === axisY && local.includes(P.x);
  const norm = Math.hypot(net.x, net.y);
  check(v.cancel === Number(atRoot) && (!atRoot || (norm <= 1e-10 * total && m.strength === 0)),
    "抵消点须将坐标代回各带符号分量。");
  same("合场水平分量", m.sumX, net.x, total);
  same("合场竖直分量", m.sumY, net.y, total);
  same("合场大小", m.strength, norm, total);
  const expected = sources.length > 1 ? [...components] : [];
  if (m.strength > 0) expected.push(net);
  check(arrows.length === expected.length, "分场箭头或合场箭头缺失。");
  for (const vector of expected) {
    const arrow = arrows.find(o => o.refs[0] === "P" && o.refs[1] === vector.id);
    check(arrow && arrow.nodes[0].x === P.x && arrow.nodes[0].y === P.y, "场强箭头须从探针 P 出发。");
    const end = arrow.nodes[1];
    same("箭头水平投影", end.x - P.x, length * vector.x / total, length);
    same("箭头竖直投影", end.y - P.y, length * vector.y / total, length);
  }
}
