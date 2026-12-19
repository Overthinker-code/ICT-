import { stageCompiler } from "../labs/stage-model.mjs";
import { fail, same } from "./experiment-rules.mjs";

export const flightGuide = "恒水头小孔水平射流或静止释放、无损滑到水平出口的物体，只传 title、长度 unit 和 flight:{kind:'jet'或'slide',source:H,outlet?:h,compare?:另一出口高度,gravity?:9.8,sourceRange?:[最低H,最高H]}。H 为水面或释放点距地高度，h 为出口距地高度，g 单位 m/s²。固定 H 可拖出口，指定 sourceRange 则固定出口拖 H。未给 h 取 H/3 作示例。移动小孔、比较出口、优化射程时省去 sourceRange，工具已内置 h 从 0 到 H 的拖动。";

const lengthScale = { mm: .001, cm: .01, dm: .1, m: 1, km: 1000, in: .0254, ft: .3048,
  毫米: .001, 厘米: .01, 分米: .1, 米: 1, 千米: 1000, 公里: 1000, 英寸: .0254, 英尺: .3048 };
const need = (ok, message) => { if (!ok) fail("flight", message); };
const fmt = n => Number(n.toPrecision(5));
const positive = n => Number.isFinite(n) && n > 0;
const fields = ["kind", "source", "outlet", "compare", "gravity", "sourceRange"];
const arms = [
  { suffix: "", outlet: "E", landing: "L", moving: "P", path: "U", ramp: "J", tone: "jade" },
  { suffix: "2", outlet: "F", landing: "M", moving: "Q", path: "V", ramp: "K", tone: "amber" },
];

function plan(raw, unit) {
  need(raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).every(k => fields.includes(k)),
    "flight 只接收水平飞出的装置类型、高度、供能范围和重力加速度。");
  const { kind, source: H, outlet: h = H / 3, compare, gravity: g = 9.8, sourceRange } = raw;
  need(kind === "jet" || kind === "slide", "请用 jet 表示恒水头小孔，slide 表示静止释放的无损滑道。");
  need(typeof unit === "string" && Object.hasOwn(lengthScale, unit), "请为各高度指定同一可换算成米的长度单位。");
  need(positive(H) && positive(g), "水面或释放点高度 H、重力加速度 g 都须为正。");
  const supply = sourceRange !== undefined;
  if (supply) need(Array.isArray(sourceRange) && sourceRange.length === 2 && sourceRange.every(Number.isFinite) &&
    sourceRange[0] >= 0 && sourceRange[0] < sourceRange[1] && H >= sourceRange[0] && H <= sourceRange[1],
  "sourceRange 为递增且非负的 [最低 H, 最高 H]，须包含当前 H。");
  const [low, high] = sourceRange ?? [H, H];
  const heights = compare === undefined ? [h] : [h, compare];
  if(supply && heights.some(x=>Number.isFinite(x)&&x>low))
    fail("flight","sourceRange 改变水面或释放点，而非出口。若移动出口，请去掉 sourceRange，工具会自动允许出口在 0 与 H 之间移动。若确实是供能变化，最低高度不能低于固定出口。");
  need(heights.every(x => Number.isFinite(x) && x >= 0 && x <= low),
    "出口高度须在地面与最低供能高度 " + fmt(low) + unit + " 之间。若给的是距水面深度，请先换成离地高度。");
  need(high <= 1e8 && high >= 1e-6 && g >= 1e-6 && g <= 1e6, "请更换单位或核对数值，当前高度或重力超出绘图精度。");
  const source = { kind, source: H, gravity: g, ...(raw.outlet !== undefined && { outlet: h }),
    ...(compare !== undefined && { compare }), ...(supply && { sourceRange: [...sourceRange] }) };
  const canFly = heights.map((x, i) => !supply && !i || x > 0 && x < high);
  const knob = supply ? "H" : "h";
  const driver = heights.some(x => x > 0 && x < H) ? "p" : knob;
  const protocol = { source, unit, outlet: h, example: raw.outlet === undefined, driver };
  // Reserve the remaining point budget for a height-driven parabola.
  const sections = driver === "p" || heights.length === 1 ? 14 : 8;
  return { protocol, heights, canFly, knob, low, high, supply, sections, jet: kind === "jet", scale: lengthScale[unit] };
}

function build(config) {
  const { protocol: flight, heights, canFly, knob, low, high, supply, sections, jet, scale } = config;
  const { source: { source: H, gravity: g }, driver, unit, outlet: h } = flight;
  const controls = [{ key: knob, label: supply ? jet ? "水面高度 H" : "释放高度 H" : "出口离地高度 h",
    min: supply ? low : 0, max: high, step: (high - (supply ? low : 0)) / 200, value: supply ? H : h, unit }];
  const values = [], readings = [], points = [], objects = [], checks = [];
  const add = (key, expr) => values.push({ key, expr });
  const read = (key, label, unit) => readings.push({ key, label, unit, expr: key });
  const mark = (id, x, y, drag) => points.push({ id, x, y, ...(drag && { drag }) });
  const draw = (type, at, tone, label, show) => objects.push({ type, at, tone, label, show });
  const link = (type, from, to, tone, label, show) => objects.push({ type, from, to, tone, label, show });
  if (canFly.some(Boolean)) {
    const progress = { key: "p", label: "飞行进度", unit: "%", min: 0, max: 100, value: 40, step: .5 };
    if (driver === "p") controls.unshift(progress);
    else controls.push(progress);
  } else add("p", 0);
  add(supply ? "h" : "H", supply ? h : H);
  add("fraction", "p/100");
  add("g", g);
  add("metre", scale);
  const width = high * (jet ? .4 : .8);
  mark("B", 0, 0); mark("G", -width, 0); mark("D", 1.08 * high, 0);
  mark("S", jet ? -width / 2 : -width, "H", supply && "H");
  if (jet) {
    const top = 1.06 * high;
    mark("Tank", -width / 2, top / 2);
    objects.push({ type: "tank", at: "Tank", w: width, h: top, fill: "H/" + top, tone: "blue" });
  } else {
    mark("Top", -width, high);
    link("guide", "G", "Top", "mist");
  }
  link("track", "G", "D", "ink");
  draw("point", "S", "blue", jet ? "水面 H" : "释放点 H");
  const paired = heights.length > 1;
  if (paired) {
    add("h2", heights[1]);
    add("distinct", "select(h!=h2,1,0)");
  }
  // All heights in drawing units. Convert to metres exactly once before
  // applying v² = 2g(H−h) and y = h−g t²/2. No head means no release.
  for (const { suffix: s } of arms.slice(0, heights.length)) {
    const level = "h" + s;
    add("head" + s, "H-" + level);
    add("speed" + s, "sqrt(2*g*head" + s + "*metre)");
    add("duration" + s, "select(head" + s + ">0,sqrt(2*" + level + "*metre/g),0)");
    add("reach" + s, "speed" + s + "*duration" + s + "/metre");
    add("visible" + s, "select(duration" + s + ">0,1,0)" + (s ? "*distinct" : ""));
    const prefix = s ? "对照" : "";
    read("head" + s, prefix + (jet ? "水头" : "供能落差"), unit);
    read("speed" + s, prefix + "出口速率", "m/s");
    read("duration" + s, prefix + "飞行时长", "s");
    read("reach" + s, prefix + "水平射程", unit);
    checks.push({ label: prefix + "落差与动能", left: "speed" + s + "^2", right: "2*g*head" + s + "*metre" },
      { label: prefix + "水平射程", left: "reach" + s + "^2", right: "4*head" + s + "*" + level });
  }
  add("elapsed", "fraction*" + (paired ? "max(duration,duration2)" : "duration"));
  read("elapsed", paired ? "同步计时" : "当前时刻", "s");
  if (paired) add("shared", "visible*visible2*select(abs(reach-reach2)<=" + 1e-10 * high + ",1,0)");

  for (const [i, arm] of arms.slice(0, heights.length).entries()) {
    const { suffix: s, outlet, landing, moving, path, ramp, tone } = arm;
    const level = "h" + s, reach = "reach" + s, visible = "visible" + s, time = "time" + s;
    const distinct = s ? "distinct" : undefined;
    mark(outlet, 0, level, !s && !supply && "h");
    mark(landing, reach, 0);
    draw("point", outlet, tone, s ? "对照出口" : jet ? "侧孔 h" : "出口 h", distinct);
    if (!jet) {
      // Finish with a short horizontal lip. The two slides illustrate
      // alternative trials from the same release level.
      let last = "S";
      for (let j = 1; j <= sections; j++) {
        const name = ramp + j;
        mark(name, -width * (1 - .88 * j / sections), level + "+head" + s + "*" + (1 - j / sections) ** 2);
        link("line", last, name, tone, undefined, distinct);
        last = name;
      }
      link("line", last, outlet, tone, undefined, distinct);
    }
    add(time, "min(elapsed,duration" + s + ")");
    mark(moving, "speed" + s + "*" + time + "/metre", "max(0," + level + "-g*" + time + "^2/(2*metre))");
    const at = (name, u) => mark(name, reach + "*" + u, "select(duration" + s + ">0," + level + "*(1-" + u + "^2)," + level + ")");
    if (driver === "p") {
      // The displayed particle uses common elapsed time. Sampling each
      // trail on its own interval keeps short flights just as smooth.
      at(path, "fraction");
      draw("trail", path, tone, undefined, visible);
      if (jet) for (let k = 1; k <= 4; k++) {
        const id = path + k;
        at(id, k / 5);
        objects.push({ type: "ball", at: id, r: .008 * high, tone, show: visible });
      }
    } else if (canFly[i] && !(s && heights[0] === heights[1])) {
      // A non-launching initial state has nothing for a time driver to
      // advance. Drive the height and sample the remaining possible path.
      let last = outlet;
      for (let j = 1; j <= 16; j++) {
        const next = j === 16 ? landing : path + j;
        if (next !== landing) at(next, j / 16);
        link("line", last, next, tone, undefined, visible);
        last = next;
      }
    }
    objects.push({ type: "ball", at: moving, r: .022 * high, tone, show: visible });
    draw("point", landing, tone, s ? "对照落点" : "落点", paired ? visible + "*(1-shared)" : visible);
  }
  if (paired) draw("point", "L", "rose", "共同落点", "shared");
  link("dimension", "L", "B", "jade", undefined, "visible");
  return { driver, unit, flight, controls, values, points, objects, readings, checks };
}

function checkpoints(config, model) {
  const { protocol, supply, jet, low, high, knob, canFly } = config;
  const { source: { source: H, gravity: g }, example, outlet: h, unit } = protocol;
  const initial = supply ? H : h;
  const stops = [];
  const add = (title, value, p, message) => {
    const set = { [knob]: value, ...(canFly.some(Boolean) && { p }) };
    if (stops.some(s => s.set[knob] === value && s.set.p === set.p)) return;
    const { measurements: m, vars } = model.frame(set);
    const intro = example && !stops.length ? "未指定出口，示例取初始 H/3。" : "";
    const condition = !m.head ? jet ? "水头为零，没有射流，飞行时长和射程按零显示。" :
      "无供能落差，静止物体不会自行滑出，飞行时长和射程按零显示。" :
      !vars.h ? "出口贴地，虽有水平初速，没有空中飞行段。" :
      "出口速率 " + fmt(m.speed) + " m/s，飞行 " + fmt(m.duration) + " s，射程 " + fmt(m.reach) + unit + "。";
    const contrast = m.reach2 == null ? "" : !m.duration2 ? "对照出口无空中飞行段。" :
      vars.shared ? "两出口高度互补，射程相等，飞行时间不同。" : "对照射程 " + fmt(m.reach2) + unit + "。";
    stops.push({ title, set, note: intro + condition + contrast + message });
  };
  const premise = jet ? "水面恒定，两端同压，忽略损耗和空气阻力。" :
    "物体从静止无损下滑，离开水平出口后只受重力。";
  add(example ? "示例高度" : "给定高度", initial, 40, premise + "g = " + fmt(g) + " m/s²。");
  if (canFly.some(Boolean) && model.frame().measurements.elapsed > 0)
    add("落地", initial, 100, "从各自离开出口开始计时，先落地的点停留在地面。");
  if (supply) {
    add("最低供能", low, 40, "保持出口离地高度不变。");
    add("最高供能", high, 40, "提高供能高度会增加水平初速，离地高度决定落地用时。");
  } else {
    add("半高 · 最远", H / 2, 50, "射程平方为 4h(H−h)，故 h=H/2 时最远，射程为 H。");
    add("出口贴地", 0, 40, "这是离地高度趋于零的边界。");
    add(jet ? "零水头" : "零落差", H, 40, "不能把零初速当作已水平飞出。");
  }
  return stops;
}

const plans = new WeakMap();
export function compileFlight(raw, unit = "") {
  const config = plan(raw, unit === "" ? "m" : unit);
  const input = build(config);
  const model = stageCompiler(input);
  input.stops = checkpoints(config, model);
  for (const stop of input.stops) verifyFlightFrame(input.flight, model.frame(stop.set));
  return input;
}

// Replay in geometric form. The launch speed and fall time were solved in
// SI units, whereas the range identity R² = 4h(H−h) uses drawing lengths
// alone. The flight fraction also determines the height without using g.
export function verifyFlightFrame(protocol, shot) {
  if (protocol == null) return;
  if (!plans.has(protocol)) plans.set(protocol, plan(protocol.source, protocol.unit));
  const { protocol: expected, heights, canFly, low, high, jet, scale, sections, supply } = plans.get(protocol);
  need(Object.keys(protocol).length === Object.keys(expected).length &&
    ["unit", "outlet", "example", "driver"].every(k => expected[k] === protocol[k]) &&
    Object.keys(protocol.source).length === Object.keys(expected.source).length &&
    fields.every(k => k === "sourceRange" ? JSON.stringify(protocol.source[k]) === JSON.stringify(expected.source[k]) :
      protocol.source[k] === expected.source[k]), "水平飞出装配信息与给定高度不符。");
  const { vars: s, measurements: m, points, objects } = shot;
  const { H, h, p } = s, { gravity: g } = expected.source;
  need(H >= low && H <= high && h >= 0 && h <= H && p >= 0 && p <= 100, "供能、出口或飞行进度超出范围。");
  if (supply) same("固定出口", h, expected.outlet);
  same("重力加速度", s.g, g);
  same("长度换算", s.metre, scale);
  const width = high * (jet ? .4 : .8);
  const point = (id, x, y) => {
    same(id + " 横坐标", points[id]?.x, x, high);
    same(id + " 纵坐标", points[id]?.y, y, high);
  };
  const shown = new Set();
  for (const body of objects) {
    need(body.refs.length === body.nodes.length, "轨迹或装置的绘图端点不完整。");
    shown.add(body.type + ":" + body.refs.join(","));
    body.refs.forEach((id, i) => {
      same(id + " 的绘图横坐标", body.nodes[i]?.x, points[id]?.x, high);
      same(id + " 的绘图纵坐标", body.nodes[i]?.y, points[id]?.y, high);
    });
  }
  need(shown.size === objects.length, "存在重复的轨迹或装置。");
  const drawn = (type, id, visible = true) => {
    const key = type + ":" + id;
    need(shown.has(key) === visible, id + " 的轨迹或装置显示状态不符。");
    shown.delete(key);
  };
  point("B", 0, 0); point("G", -width, 0); point("D", 1.08 * high, 0);
  point("S", jet ? -width / 2 : -width, H);
  drawn("point", "S");
  drawn("track", "G,D");
  if (jet) {
    drawn("tank", "Tank");
    const tank = objects.find(o => o.type === "tank" && o.refs[0] === "Tank");
    need(tank && tank.h > 0 && tank.w > 0, "水箱尺寸无效。");
    point("Tank", -tank.w / 2, tank.h / 2);
    same("水面高度", tank.h * tank.fill, H);
    same("水箱宽度", tank.w, width);
    same("水箱高度", tank.h, 1.06 * high);
  } else {
    point("Top", -width, high);
    drawn("guide", "G,Top");
  }
  const cases = heights.map((nominal, i) => {
    const y = i ? nominal : h, head = H - y;
    const T = head > 0 ? Math.sqrt(2 * y * scale / g) : 0;
    return { y, head, T, R: 2 * Math.sqrt(y * head), distinct: !i || h !== y };
  });
  const elapsed = p / 100 * Math.max(...cases.map(c => c.T));
  same("共同计时", m.elapsed, elapsed);
  const shared = cases.length === 2 && cases.every(c => c.T > 0 && c.distinct) &&
    Math.abs(cases[0].R - cases[1].R) <= high * 1e-10;
  drawn("dimension", "L,B", cases[0].T > 0);
  for (const [i, { y, head, T, R, distinct }] of cases.entries()) {
    const { suffix, moving, landing, outlet, path, ramp } = arms[i];
    const time = Math.min(T, elapsed), u = T ? time / T : 0;
    const v = m["speed" + suffix], visible = T > 0 && distinct;
    need(v >= 0, "水平初速度应指向出口外侧。");
    same("出口离地高度", s["h" + suffix], y);
    same("供能落差", m["head" + suffix], head);
    same("出口机械能", v * v / (2 * g) / scale, head, H);
    same("落地时长", m["duration" + suffix], T);
    same("水平射程", m["reach" + suffix], R);
    same("实际飞行时长", s["time" + suffix], time);
    point(outlet, 0, y);
    point(landing, R, 0);
    point(moving, u * R, y * (1 - u * u));
    same("空中机械能", (v ** 2 + (g * time) ** 2) / (2 * g * scale) + points[moving].y, H, high);
    drawn("point", outlet, distinct);
    drawn("point", landing, visible && (!i || !shared));
    drawn("ball", moving, visible);
    const sample = (id, f) => point(id, R * f, T ? y * (1 - f * f) : y);
    if (expected.driver === "p") {
      sample(path, p / 100);
      drawn("trail", path, visible);
      if (jet) for (let j = 1; j <= 4; j++) {
        sample(path + j, j / 5);
        drawn("ball", path + j, visible);
      }
    } else if (canFly[i] && !(i && heights[0] === heights[1])) {
      for (let j = 1; j <= 16; j++) {
        if (j < 16) sample(path + j, j / 16);
        drawn("line", (j === 1 ? outlet : path + (j - 1)) + "," + (j === 16 ? landing : path + j), visible);
      }
    }
    if (!jet) {
      for (let j = 1; j <= sections; j++) {
        point(ramp + j, -width * (1 - .88 * j / sections), y + head * (1 - j / sections) ** 2);
        drawn("line", (j === 1 ? "S" : ramp + (j - 1)) + "," + ramp + j, distinct);
      }
      drawn("line", ramp + sections + "," + outlet, distinct);
    }
  }
  need(!shown.size, "出现未由装配关系确定的额外轨迹。");
}
