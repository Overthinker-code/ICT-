import { onGrid, stageCompiler } from "../labs/stage-model.mjs";
import { tokensOf } from "./plot-domain.mjs";
import { fail } from "./experiment-rules.mjs";

export const rollingGuide = "固定轴无滑动传动用 gear(at,r,teeth?)，r 为节圆半径。driver 是主动轮转角，单位 °、rad 或圈，正向按题意，未说明按逆时针。加 rolling:{kind:'rack',gear:'O',rack:['A','B'],side:'bottom'} 或 {kind:'mesh',gear:'O',mate:'P'}。O、P 为轮心，A、B 为齿条节线端点。side 指从主动轮看另一件的方位 top/bottom/left/right，斜置时用点位确定。方向、接触点、位移和转角由约束复算。";

const tau = 2 * Math.PI;
const finite = Number.isFinite;
const number = v => typeof v === "string" && v.trim() ? Number(v) : v;
const text = x => String(x ?? "").normalize("NFKC").trim();
const format = n => Number(n.toPrecision(6));
const has = (o, k) => Object.hasOwn(o, k);
const name = s => typeof s === "string" && /^[A-Za-z][A-Za-z0-9_]{0,28}$/.test(s);
const close = (a, b, size = 0) => finite(a) && finite(b) &&
  Math.abs(a - b) <= 2e-9 * Math.max(Math.abs(a), Math.abs(b), size) + 1e-11;
function need(condition, message) {
  if (!condition) fail("rolling", message);
}
const normals = { top: [0, 1], bottom: [0, -1], left: [-1, 0], right: [1, 0] };
const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" };
const tangent = ([x, y]) => [-y, x];
const dot = (x, y, [u, v]) => x * u + y * v;
const along = (a, b, dir) => dot(a.x - b.x, a.y - b.y, dir);
const pitch = teeth => tau / teeth;
const validTeeth = z => Number.isInteger(z) && z >= 4 && z <= 96;
const rackText = /齿条|\brack\b/i;
const meshText = /外啮合|外齿轮|齿轮对|两(?:个|只)?齿轮.{0,10}啮合|(?:一对|一组).{0,6}齿轮|externally\s+mesh/i;
const gearText = /齿轮|pinion|\bgear\b/i;
const signs = /逆时针|反时针|顺时针|counter[ -]?clockwise|anti[ -]?clockwise|clockwise|\bccw\b|\bcw\b/gi;
const direction = token => /^(顺时针|cw|clockwise)$/i.test(token) ? -1 : 1;
const magnitude = /(?:\d+(?:\.\d+)?|\.\d+)\s*(?:°|度|弧度|圈|\b(?:deg(?:rees?)?|rad(?:ians?)?|turns?)\b)/i;

function one(values, what) {
  const set = new Set(values);
  need(set.size <= 1, "没有唯一的" + what + "，请明确主动轮、传动方向和初始装配。");
  return values[0];
}

function signConvention(question) {
  const conventions = [];
  for (const m of text(question).matchAll(signs)) {
    const definition = m.input.slice(m.index + m[0].length)
      .match(/^\s*(?:转动|旋转|方向)?\s*(?:为|取|作为|规定为|定义为|记为|is)\s*(正|负|positive|negative)/i);
    if (definition) conventions.push(direction(m[0]) * (/负|negative/i.test(definition[1]) ? -1 : 1));
  }
  return one(conventions, "转角正方向");
}

// A question about the direction of the output is not a prescription for
// the drive. Only read direction words in the input statement, never the
// generated answer, stop notes, drawing arrows or the sign of an old arc.
function prescribedRotation(question) {
  const result = [];
  for (const clause of text(question).split(/[，,。；;！？!?\n]/)) {
    if (/从动轮|输出轮|driven gear/i.test(clause) && !/主动轮|输入轮|driver/i.test(clause)) continue;
    if (/还是|或者|whether|\bor\b/i.test(clause) && !magnitude.test(clause)) continue;
    for (const m of clause.matchAll(signs)) {
      const before = clause.slice(0, m.index), after = clause.slice(m.index + m[0].length);
      if (/^\s*(?:转动|旋转|方向)?\s*(?:为|取|作为|规定为|定义为|记为|is)\s*(正|负|positive|negative)/i.test(after)) continue;
      if (/(?:是否|是不是|还是|是|会|吗|能够|应该|应当)\s*$/.test(before) && !magnitude.test(after)) continue;
      if (/(?:吗|呢|还是|或是|是否|对不对)\s*$/.test(after) && !magnitude.test(clause)) continue;
      if (/(?:不要|没有|并非|不是|非|not)\s*$/i.test(before)) continue;
      if (magnitude.test(clause) || /转|旋|驱动|输入|主动|齿轮|rotat|turn|driv|spin/i.test(before + after) ||
          !(before + after).trim()) result.push(direction(m[0]));
    }
  }
  return one(result, "主动轮转向");
}

function angleUnit(unit) {
  const u = text(unit).toLowerCase();
  if (/^(?:°|度|deg(?:rees?)?)$/.test(u)) return { unit: "°", factor: Math.PI / 180, expr: "*pi/180" };
  if (/^(?:圈|转|turns?|rev(?:olutions?)?)$/.test(u)) return { unit: "圈", factor: tau, expr: "*2*pi" };
  if (/^(?:rad(?:ians?)?|弧度)$/.test(u)) return { unit: "rad", factor: 1, expr: "" };
}

// An authored stop may use the signed mathematical convention while the
// question names a clockwise magnitude. Read the drive angle from the
// actual question and convert once to radians. Pressure angles, speeds,
// output angles and speculative directions are not drive positions.
function requestedAngles(question) {
  const s = text(question).replace(/[−–]/g, "-").replace(/⁄/g, "/").replace(/π/gi, "pi")
    .replace(/半圈/g, "0.5圈").replace(/四分之一圈/g, "1/4圈");
  const numberOrPi = /([+-]?)\s*((?:\d+(?:\.\d*)?|\.\d+)(?:\s*[*×]?\s*pi)?|pi)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*(°|弧度|度|圈|deg(?:rees?)?\b|rad(?:ians?)?\b|turns?\b|rev(?:olutions?)?\b)?/gi;
  const results = [];
  for (const clause of s.split(/[，,。；;！？!?\n]/)) {
    for (const m of clause.matchAll(numberOrPi)) {
      const before = clause.slice(0, m.index), after = clause.slice(m.index + m[0].length);
      const pi = /pi/i.test(m[2]);
      const u = angleUnit(m[4] ?? (pi ? "rad" : ""));
      if (!u || pi && !m[4] && /^[a-z]/i.test(after)) continue;
      if (/^\s*(?:\/|每|per\b|[CF]\b|角速度|压力角|倾角)/i.test(after)) continue;
      if (/(?:压力角|接触角|夹角|倾角|温度|速度|初相|相位|齿形角|pressure angle)\s*(?:是|为|等于|of|is|=)?\s*$/i.test(before)) continue;
      if (/(?:从动轮|从动齿轮|输出轴|输出轮|driven gear|output gear)[^，,]{0,16}$/i.test(before) &&
          !/(?:主动轮|主动齿轮|输入轮|输入轴)[^，,]{0,8}$/.test(before)) continue;
      const action = /旋转|转动|转过|转了|转角|转\s*$|角位移|顺时针|逆时针|反时针|(?:θ|theta)\s*(?:=|:|为)\s*$|\b(?:turn|turns|rotate|rotates|rotation|angle|clockwise|counterclockwise|cw|ccw)\b/i;
      if (!action.test(before) && !/^\s*(?:顺时针|逆时针|反时针|旋转|转角|clockwise|counterclockwise|cw\b|ccw\b)/i.test(after)) continue;
      if (/是否|是不是|能否|会不会/.test(before) || /^\s*(?:吗|呢|还是|对不对)/.test(after)) continue;
      const raw = m[2].replace(/\s/g, "").replace(/[*×]?pi/i, "");
      const denominator = Number(m[3] ?? 1);
      const value = Number(raw || 1) * (pi ? Math.PI : 1) / denominator;
      need(finite(value) && denominator > 0, "请给出有限且分母非零的主动轮转角。");
      const radians = value * u.factor * (m[1] === "-" ? -1 : 1);
      if (results.some(r => close(r.radians, radians))) continue;
      const label = pi ? m[2].replace(/\s/g, "").replace(/[*×]?pi/i, "π") +
        (m[3] ? "/" + m[3] : "") : String(format(value));
      results.push({ radians, unit: u.unit, label: label + u.unit });
    }
  }
  return results;
}

function angularDrive(control, question, config) {
  const defined = angleUnit(control.unit);
  need(!text(control.unit) || defined, "固定轴传动的 driver 必须是主动轮的转角，单位用 °、rad 或圈。");
  const source = text(control.label);
  need(defined || !/时间|时刻|频率|转速|速度|位移|距离|行程|\btime\b/i.test(source),
    "请以主动轮转角直接驱动此装配，不可把时间、速度或平移量当作角度。");
  const targets = requestedAngles(question);
  const angular = defined ?? angleUnit(source.match(/°|(?<=[(/])度|圈|rad(?:ians?)?|deg(?:rees?)?/i)?.[0])
    ?? (targets.length === 1 ? angleUnit(targets[0].unit) : undefined)
    ?? angleUnit("rad");
  const explicit = prescribedRotation(question), convention = signConvention(question);
  let sign = convention ?? explicit ?? (!text(question) && config.direction === "cw" ? -1 : 1);
  // Negative-only signed coordinates can already encode a clockwise
  // rotation. Applying a second minus sign would reverse the motion.
  if (!convention && sign < 0 && control.max === 0 && control.min < 0) sign = 1;
  if (!convention && explicit === 1 && control.max <= 0) need(false, "逆时针转角应落在可操作的正向区间内。");
  for (const target of targets) {
    if (explicit && target.radians < 0 && (convention ?? 1) * explicit > 0)
      need(false, "带符号角与指定的旋转方向矛盾，请核对主动轮转向。");
    target.radians = explicit ? explicit * Math.abs(target.radians) : (convention ?? 1) * target.radians;
  }
  if (!convention && explicit === -1 && targets.length && targets.every(t => t.radians / angular.factor >= control.min) &&
      (targets.some(t => -t.radians / angular.factor > control.max + 1e-10) ||
       targets.some(t => control.value < 0 && close(t.radians / angular.factor, control.value)))) sign = 1;
  const label = sign < 0 ? "主动轮转角（顺时针为正）" : "主动轮转角（逆时针为正）";
  return { sign, angular, label, targets, explicit, expr: (sign < 0 ? "-" : "") + control.key + angular.expr };
}

// Extract location only from a clause that describes a relative placement.
// “向右移动吗” and “轮顺时针旋转” contain no location information.
function prescribedSide(question, kind) {
  const results = [];
  const other = kind === "rack" ? "齿条" : "(?:从动轮|从动齿轮|输出轮)";
  const driver = "(?:主动齿轮|主动轮|小齿轮|输入轮|齿轮|轮)";
  const lookup = { 上: "top", 下: "bottom", 左: "left", 右: "right" };
  for (const raw of text(question).split(/[，,。；;！？!?\n]/)) {
    const s = raw.replace(/\s+/g, "");
    if (/吗|是否|还是|并非|不是|未知/.test(s)) continue;
    for (const [a, b, inverse] of [[other, driver, false], [driver, other, true]]) {
      const placement = new RegExp(a + "(?:位于|设置在|放在|置于|装在|在|处于|沿着?)" +
        "(?:该|这个)?" + b + "(?:的|正|之){0,2}([上下左右])(?:方|侧|边|面|端|$)");
      const adjacent = new RegExp(b + "(?:的|正|之){0,2}([上下左右])(?:方|侧|边|面)" +
        "(?:的|有|是|为|设有|放着|装有|设置了)?(?:一根|一条|一个)?" + a);
      const match = s.match(placement) ?? s.match(adjacent);
      if (match) results.push(inverse ? opposite[lookup[match[1]]] : lookup[match[1]]);
    }
    const english = raw.match(/\b(rack|driven gear|gear|pinion)\s+(?:is\s+)?(?:located\s+)?(below|beneath|under|above|over|to (?:the )?left of|to (?:the )?right of)\s+(?:the\s+)?(rack|driven gear|gear|pinion)\b/i);
    if (english) {
      const side = /left/i.test(english[2]) ? "left" : /right/i.test(english[2]) ? "right" :
        /above|over/i.test(english[2]) ? "top" : "bottom";
      const isOther = s => /^(rack|driven gear)$/i.test(s);
      if (isOther(english[1]) !== isOther(english[3])) results.push(isOther(english[1]) ? side : opposite[side]);
    }
  }
  return one(results, "啮合方位");
}

function declaration(raw) {
  if (raw === undefined) return {};
  need(raw && typeof raw === "object" && !Array.isArray(raw), "rolling 应为齿轮装配约束对象。");
  const keys = ["kind", "gear", "rack", "mate", "direction", "side"];
  need(Object.keys(raw).every(k => keys.includes(k)), "rolling 只能声明装配关系，不能提供已验证标记、计算结果或内部数据。");
  need(["rack", "mesh"].includes(raw.kind) && name(raw.gear), "rolling 需要 kind 为 rack 或 mesh，并填写主动轮心 gear。");
  need(raw.direction === undefined || ["cw", "ccw"].includes(raw.direction), "direction 只允许 cw 或 ccw。");
  need(raw.side === undefined || has(normals, raw.side), "side 应为 top、bottom、left 或 right。");
  if (raw.kind === "mesh") {
    need(name(raw.mate) && raw.gear !== raw.mate && raw.rack === undefined, "请指定两个不同的轮心 gear、mate。");
  } else {
    need(raw.mate === undefined && Array.isArray(raw.rack) && raw.rack.length === 2 &&
      raw.rack.every(name) && new Set([raw.gear, ...raw.rack]).size === 3, "rack 需要两个不同的齿条端点名。");
  }
  return raw;
}

function locate(args, question, config) {
  const objects = args.objects ?? [];
  if (!Array.isArray(objects)) {
    need(!config.kind, "传动物件必须写在 objects 数组内。");
    return;
  }
  const source = text(question) + " " + text(args.title);
  const gears = objects.filter(o => o?.type === "gear" ||
    (["wheel", "circle"].includes(o?.type) && (gearText.test(o.label) ||
      config.kind && [config.gear, config.mate].includes(o.at)) &&
      !objects.some(g => g?.type === "gear" && g.at === o.at)));
  const racks = objects.filter(o => o?.type === "rack" || (
    ["rod", "line", "track", "band"].includes(o?.type) &&
    (rackText.test(o.label) || (rackText.test(source) && [o.from, o.to].every(id => /^rack/i.test(id))))));
  const kind = config.kind ?? (racks.length && gears.length ? "rack" :
    gears.length === 2 && meshText.test(source) ? "mesh" : undefined);
  if (!kind) {
    need(!objects.some(o => o?.type === "rack"), "rack 必须有一个配对的主动齿轮与有效节圆半径。");
    return;
  }
  const mechanism = source.replace(/不打滑|无打滑|无滑动|没有打滑|纯滚动|不发生滑动|no[- ]?slip/gi, "");
  need(!/内啮合|内齿圈|行星|差速器|发生打滑|会打滑|滑差|齿条固定|固定齿条|固定的齿条|internal gear|planetary|fixed rack/i.test(mechanism),
    "该装配约束仅适用于固定轴、无滑动的齿轮齿条或一对外齿轮。");
  need(gears.length === (kind === "rack" ? 1 : 2), "请先确定唯一的主动齿轮及其配对件，不能混用额外齿轮。");
  const driver = args.driver ?? args.controls?.[0]?.key;
  const role = gears.filter(g => /主动|驱动|输入|driver|driving/i.test(g.label));
  const literal = gears.filter(g => g.angle === driver);
  const linked = gears.filter(g => tokensOf(g.angle).includes(driver));
  const chosen = config.gear ? gears.filter(g => g.at === config.gear) : kind === "rack" ? gears :
    [role, literal, linked].find(list => list.length === 1);
  need(chosen?.length === 1 && name(chosen[0].at), "请用 rolling.gear 明确主动轮心，不能猜测输入轮。");
  const wheel = chosen[0];
  if (kind === "mesh") {
    const mate = gears.find(g => g !== wheel);
    need(!racks.length && name(mate.at) && mate.at !== wheel.at && (!config.mate || config.mate === mate.at),
      "请指定单独一对外啮合轮及不同的轮心。");
    return { kind, wheel, mate, driver };
  }
  const pair = config.rack ?? [racks[0]?.from, racks[0]?.to];
  need(racks.length <= 1 && pair.every(name) && new Set([wheel.at, ...pair]).size === 3 &&
    (!racks.length || pair.includes(racks[0].from) && pair.includes(racks[0].to)),
  "请指定同一根齿条的两个节线端点。");
  return { kind, wheel, rack: racks[0], pair, driver };
}

function normalizedControls(inputs) {
  need(Array.isArray(inputs) && inputs.length >= 1 && inputs.length <= 8, "请指定 1 至 8 个传动参数。");
  return inputs.map(c => ({ ...c, min: number(c.min), max: number(c.max), value: number(c.value),
    ...(c.step != null && { step: number(c.step) }) }));
}

function depends(source, names) {
  return tokensOf(source).some(k => names.has(k));
}

function baseGeometry(args, scene, controls, side) {
  const { wheel, mate, pair, driver } = scene;
  const wheels = [wheel, mate].filter(Boolean);
  const centers = new Set(wheels.map(g => g.at));
  const dynamic = new Set([driver]);
  const aliases = args.values ?? [];
  need(Array.isArray(aliases) && aliases.length <= 42 && Array.isArray(args.points) && args.points.length <= 44,
    "请提供有限的锚点和中间量。");
  for (const v of aliases) if (depends(v.expr, dynamic)) dynamic.add(v.key);
  for (const p of args.points) {
    if (centers.has(p.id)) {
      need(p.x != null && p.y != null && ![p.x, p.y].some(s => depends(s, dynamic)) && p.drag !== driver,
        "固定轴传动的轮心不能随主动转角移动。");
    }
    if ([p.x, p.y, p.angle, p.radius, p.ratio, p.side, ...(p.radii ?? [])].some(s => depends(s, dynamic)) ||
        [p.center, ...(p.between ?? []), ...(p.meet ?? [])].some(id => dynamic.has(id))) {
      dynamic.add(p.id); dynamic.add(p.id + "_x"); dynamic.add(p.id + "_y");
    }
  }
  for (const item of [...wheels, scene.rack].filter(Boolean))
    need(item.show == null || finite(number(item.show)) && number(item.show) > 0,
      "无滑动装配要求传动件全程可见，不接受条件消失的啮合。");
  for (const g of wheels)
    need(g.r != null && !depends(g.r, dynamic) && !depends(g.teeth, dynamic),
      "节圆半径 r 与齿数不能随主动转角变化。");
  let id = "testRadius";
  const used = new Set([...args.points.map(p => p.id), ...aliases.map(v => v.key), ...controls.map(c => c.key)]);
  while (used.has(id)) id += "X";
  // Resolve only the supplied dimensions and baseline. Do not run or
  // trust the proposed motion, checks, labels, stop notes or measurements.
  const base = stageCompiler({
    controls, driver, values: aliases, points: args.points,
    readings: [{ key: id, expr: 0 }],
    objects: wheels.map(g => ({ type: "gear", at: g.at, r: g.r, teeth: g.teeth, angle: 0 })),
  });
  const { points, objects } = base.frame();
  const center = points[wheel.at];
  const radius = objects[0].r, second = objects[1]?.r;
  const a = points[pair?.[0]], b = points[pair?.[1]];
  let normal = side && normals[side];
  if (!normal && mate) {
    const other = points[mate.at], dx = other.x - center.x, dy = other.y - center.y;
    const length = Math.hypot(dx, dy);
    need(length > 1e-10, "两个轮心重合，请给出啮合方位或不重合的中心。");
    normal = [dx / length, dy / length];
  }
  if (!normal) {
    need(a && b, "请给出齿条的两个节线端点或填写 side。");
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    need(length > 1e-10, "齿条的两个端点不能重合。");
    const n = [dy / length, -dx / length], offset = along(a, center, n);
    need(Math.abs(offset) > 1e-10 * radius, "齿条穿过轮心，无法判断哪一侧接触，请填写 side。");
    normal = n.map(v => v * Math.sign(offset));
  }
  const teeth = objects.map(o => o.teeth);
  return { center, radius, second, a, b, normal, teeth, dynamic };
}

function meshTeeth(r, s, a, b) {
  const pairs = [];
  for (let i = 4; i <= 96; i++) {
    const j = Math.round(i * s / r);
    if ((!a || i === a) && (!b || j === b) && validTeeth(j) && close(r * j, s * i))
      pairs.push([i, j]);
  }
  need(pairs.length, "节圆半径比须等于齿数比。请核对模数、齿数和节圆半径。");
  const rank = ([i, j]) => Math.abs(i + j - 40) + Math.max(0, 12 - Math.min(i, j)) * 3;
  return pairs.sort((x, y) => rank(x) - rank(y))[0];
}

function meshPhase(normal, z1, z2) {
  const alpha = Math.atan2(normal[1], normal[0]), step = pitch(z2);
  const raw = alpha + Math.PI + (alpha * z1 - Math.PI) / z2;
  return raw - Math.round(raw / step) * step;
}

// In pitch-radius units the entire travel is an affine interval. Position
// the first rack tooth at half a pitch from the endpoint. If u is the gear
// phase at the contact, the contact is u pitches (mod 1) from that endpoint:
// a tooth on the wheel then meets a space on the rack, and conversely.
function rackSpan(base, drive, control, teeth, question) {
  const { a, b, center, normal, radius } = base;
  const t = tangent(normal), p = pitch(teeth);
  const limit = value => drive.sign * drive.angular.factor * value;
  const low = Math.min(0, limit(control.min), limit(control.max));
  const high = Math.max(0, limit(control.min), limit(control.max));
  const phase = Math.atan2(normal[1], normal[0]) / p;
  const hasLength = a && b && Math.hypot(a.x - b.x, a.y - b.y) > 0;
  const given = /(?:有效)?齿条(?:的)?(?:全长|长度|长为|长约|长\s*\d)|rack length/i.test(text(question));
  need(!given || hasLength, "题设给出齿条长度，请按真实尺寸提供两个端点。");
  const length = hasLength ? Math.hypot(a.x - b.x, a.y - b.y) / radius : 0;
  const pad = given ? 0 : Math.max(.65, 1.1 * p);
  const span = given ? length : Math.max(length, 3.4, high - low + 2 * pad + p);
  const min = Math.ceil((high + pad) / p - phase - 1e-10);
  const max = Math.floor((span + low - pad) / p - phase + 1e-10);
  need(finite(span) && max >= min, "齿条给定的有效长度不足以覆盖全部转角和接触齿相，请核对行程。");
  const reversed = hasLength && along(b, a, t) < 0;
  const original = hasLength ? -along(reversed ? b : a, center, t) / radius + limit(control.value) : span / 2;
  const left = p * (phase + Math.max(min, Math.min(max, Math.round(original / p - phase))));
  return { left, right: span - left, reversed };
}

function allocator(args) {
  const used = new Set([...(args.points ?? []).flatMap(p => [p.id, p.id + "_x", p.id + "_y"]),
    ...[...args.controls, ...(args.values ?? []), ...(args.readings ?? [])].map(c => c.key),
    ...(args.rolling?.rack ?? [])]);
  return base => {
    let key = base;
    for (let i = 2; used.has(key) || used.has(key + "_x") || used.has(key + "_y"); i++) key = base + i;
    used.add(key); used.add(key + "_x"); used.add(key + "_y");
    return key;
  };
}

function readingRole(reading, kind) {
  const label = text(reading.label);
  if (/角速|转速|加速|力矩|功率|速度|扭矩|力臂|角度比|传动比|比值/.test(label)) return;
  if (/弧长|滚动距离|arc length/i.test(label) || /^arc(?:Length)?$/i.test(reading.key)) return "arc";
  if (kind === "rack" && /路程|行程|平移距离|位移大小|移动距离/.test(label)) return "arc";
  if (kind === "rack" && (/位移|平移量|移动量|displacement/i.test(label) ||
      /^(disp|shift|displacement|travel|rackShift)$/i.test(reading.key))) return "shift";
  if (kind === "mesh" && /(从动|输出|第二|轮二|driven|output).*(转角|角度|转过|角位移|角|angle)/i.test(label)) return "output";
  if (/转角|角位移|旋转角|转过角度|角度|rotation|angle/i.test(label)) return "angle";
}

// Keep independent annotations and measurements. For the rolling pair,
// replace old binders (including duplicate radius arrows) as a unit. Other
// moving branches cannot be validated by this two-body constraint.
function remainder(args, scene, dynamic) {
  const anchors = new Set([scene.wheel.at, scene.mate?.at, ...(scene.pair ?? [])].filter(Boolean));
  const values = (args.values ?? []).filter(v => !dynamic.has(v.key));
  const points = args.points.filter(p => !anchors.has(p.id) && !dynamic.has(p.id));
  const objects = [];
  for (const o of args.objects) {
    if (o === scene.wheel || o === scene.mate || o === scene.rack) continue;
    const refs = [o.at, o.from, o.to, ...(o.points ?? [])].filter(Boolean);
    const touches = refs.some(k => anchors.has(k));
    const moving = refs.some(k => dynamic.has(k)) ||
      [o.angle, o.fill, o.r, o.show, o.w, o.h].some(s => depends(s, dynamic));
    if (touches && ["circle", "pin", "line", "guide", "arrow", "dimension"].includes(o.type)) continue;
    if (moving && ["point", "trail", "arrow", "guide", "dimension"].includes(o.type)) continue;
    if (touches && ["rod", "track", "band"].includes(o.type) && scene.pair?.every(k => refs.includes(k))) continue;
    need(!moving, "另一个运动物件与主动转角相关，请将独立传动支路分开建模。");
    objects.push(o);
  }
  const roles = {}, readings = [];
  for (const r of args.readings ?? []) {
    const role = readingRole(r, scene.kind);
    if (role) {
      roles[role] ??= r;
      dynamic.add(r.key);
      continue;
    }
    need(!depends(r.expr, dynamic) && !r.distance?.some(k => dynamic.has(k) || anchors.has(k)),
      "读数「" + text(r.label).slice(0, 30) + "」无法用该无滑动约束独立复算，请说明它是转角、位移还是弧长。");
    readings.push(r);
  }
  const checks = (args.checks ?? []).filter(c => {
    if (/齿条|齿轮|弧长|啮合|节圆|无滑动|位移|转角|rack|rolling|pinion/i.test(text(c.label))) return false;
    need(!depends(c.left, dynamic) && !depends(c.right, dynamic),
      "存在额外的转动约束，请明确它与主动轮的关系。");
    return true;
  });
  return { values, points, objects, readings, checks, roles };
}

function makeAssembly(args, scene, config, question) {
  const { kind, driver, wheel, mate } = scene;
  const controls = normalizedControls(args.controls), control = controls.find(c => c.key === driver);
  need(control && name(driver), "请指定有效的主动轮转角控件。");
  const drive = angularDrive(control, question, config);
  control.label = drive.label;
  control.unit = drive.angular.unit;
  const side = prescribedSide(question, kind) ?? config.side;
  const base = baseGeometry(args, scene, controls, side);
  const { normal, radius, second, dynamic } = base;
  const t = tangent(normal);
  const [z1, z2] = mate ? meshTeeth(radius, second, ...base.teeth) : [base.teeth[0] ?? 16];
  const extra = remainder(args, scene, dynamic);
  const id = allocator(args);
  const values = extra.values.slice(), readings = [], checks = extra.checks.slice(), objects = extra.objects.slice();
  const center = args.points.find(p => p.id === wheel.at);
  const points = [{ id: wheel.at, x: center.x, y: center.y }];
  const value = (base, expr) => {
    const key = id(base);
    values.push({ key, expr });
    return key;
  };
  const radiusKey = value("rollRadius", wheel.r);
  const theta = value("rollTheta", drive.expr);
  const travel = value("rollTravel", radiusKey + "*" + theta);
  const unit = text(args.unit);
  const protocol = { version: 1, kind, driver, sign: drive.sign, driverUnit: control.unit, unit,
    gear: wheel.at, radiusKey, teeth: z1, normal, readings: {} };
  if (controls.length === 1) {
    protocol.origin = [base.center.x, base.center.y];
    protocol.radius = radius;
    if (mate) protocol.second = second;
  }
  const addReading = (role, label, unit, expr) => {
    const old = extra.roles[role]?.key;
    const keys = [...points.map(p => p.id), ...[...values, ...controls, ...readings, ...extra.readings].map(r => r.key)];
    const key = name(old) && !keys.includes(old) ? old : id("roll" + role[0].toUpperCase() + role.slice(1));
    readings.push({ key, label, unit, expr });
    protocol.readings[role] = key;
    return key;
  };
  const point = (base, coords) => {
    const key = id(base);
    points.push({ id: key, ...coords });
    return key;
  };
  const move = (origin, axis, amount) => ({
    x: origin + "_x+(" + axis[0] + ")*(" + amount + ")",
    y: origin + "_y+(" + axis[1] + ")*(" + amount + ")",
  });
  const check = (label, left, right, op = "eq") => checks.push({ label, left, right, op });
  const angular = (role, label, angle) => {
    const selected = angleUnit(extra.roles[role]?.unit) ?? drive.angular;
    protocol[role + "Unit"] = selected.unit;
    return addReading(role, label, selected.unit, angle + (selected.unit === "°" ? "*180/pi" :
      selected.unit === "圈" ? "/(2*pi)" : ""));
  };
  const wheelObject = (origin, r, angle, teeth, tone, label, moving, zero) => {
    objects.push({ type: "gear", at: origin, r, teeth, angle, tone, label });
    const start = point("rollZero", { center: origin, radius: r + "*.87", angle: zero });
    // The control sits on the spoke inside the pitch radius, so it does
    // not conceal the tangent point when the index sweeps past contact.
    const tip = point("rollIndex", { center: origin, radius: r + "*.62", angle, drag: driver });
    const behind = point("rollBefore", { center: origin, radius: r + "*.62",
      angle: angle + "-clamp(" + moving + ",-.62,.62)" });
    objects.push(
      { type: "guide", from: origin, to: start, tone: "mist" },
      { type: "point", at: tip, tone: "rose" },
      { type: "arrow", from: behind, to: tip, tone: "rose", show: "abs(" + moving + ")" },
    );
    return { start, tip, behind };
  };
  protocol.index = wheelObject(wheel.at, radiusKey, theta, z1, "jade",
    kind === "rack" ? "主动齿轮" : "主动轮", theta, 0);
  const contact = point("rollContact", move(wheel.at, normal, radiusKey));
  protocol.contact = contact;
  const arcExpr = "abs(" + travel + ")";
  if (kind === "rack") {
    const { left, right, reversed } = rackSpan(base, drive, control, z1, question);
    const [from, to] = reversed ? [...scene.pair].reverse() : scene.pair;
    const baseA = travel + "-(" + left + ")*" + radiusKey;
    const baseB = travel + "+(" + right + ")*" + radiusKey;
    points.push({ id: from, ...move(contact, t, baseA) }, { id: to, ...move(contact, t, baseB) });
    const material = point("rollMark", { ...move(contact, t, travel), drag: driver });
    const arrowStart = point("rollReference", move(contact, normal, radiusKey + "*" + Math.max(.48, 5 / z1)));
    const arrowEnd = point("rollShift", move(arrowStart, t, travel));
    Object.assign(protocol, { rack: [from, to], left, right, material, arrowStart, arrowEnd });
    objects.push(
      { type: "rack", from, to, r: radiusKey, teeth: z1, label: "齿条", tone: "amber" },
      { type: "guide", from: wheel.at, to: contact, tone: "blue" },
      { type: "guide", from: contact, to: arrowStart, tone: "mist" },
      { type: "guide", from: material, to: arrowEnd, tone: "mist", show: arcExpr },
      { type: "point", at: material, tone: "rose", show: arcExpr },
      { type: "arrow", from: arrowStart, to: arrowEnd, tone: "rose", show: arcExpr },
    );
    const horizontal = Math.abs(t[1]) < 1e-10, vertical = Math.abs(t[0]) < 1e-10;
    const delta = axis => material + "_" + axis + "-" + contact + "_" + axis;
    const signed = horizontal ? delta("x") : vertical ? delta("y") : travel;
    const heading = horizontal ? "向右为正" : vertical ? "向上为正" : "沿节线为正";
    const displacement = addReading("shift", "齿条位移（" + heading + "）", unit, signed);
    const arc = addReading("arc", "节圆弧长", unit, arcExpr);
    angular("angle", "主动轮转角（逆时针为正）", theta);
    if (!horizontal && !vertical) {
      addReading("dx", "横向位移", unit, delta("x"));
      addReading("dy", "纵向位移", unit, delta("y"));
    }
    check("位移大小等于节圆弧长", "abs(" + displacement + ")", arc);
    check("齿条的切向位移", "(" + delta("x") + ")*(" + t[0] + ")+(" + delta("y") + ")*(" + t[1] + ")", travel);
    check("节线起点未越过接触点", baseA, 0, "le");
    check("节线终点覆盖接触点", baseB, 0, "ge");
  } else {
    const radius2 = value("rollRadiusB", mate.r);
    const rotation = value("rollRotationB", "-" + travel + "/" + radius2);
    const phase = meshPhase(normal, z1, z2);
    const pose = value("rollPoseB", rotation + "+(" + phase + ")");
    points.push({ id: mate.at, ...move(wheel.at, normal, radiusKey + "+" + radius2) });
    const index2 = wheelObject(mate.at, radius2, pose, z2, "amber", "从动轮", rotation, phase);
    Object.assign(protocol, { mate: mate.at, radius2, teeth2: z2, index2 });
    objects.push({ type: "guide", from: wheel.at, to: mate.at, tone: "blue" });
    angular("angle", "主动轮转角（逆时针为正）", theta);
    angular("output", "从动轮转角（逆时针为正）", rotation);
    addReading("arc", "两节圆滚过的弧长", unit, arcExpr);
    check("外啮合两轮节圆无滑动", travel + "+" + rotation + "*" + radius2, 0);
    check("两轮齿距相同", radiusKey + "*" + z2, radius2 + "*" + z1);
    check("两轮中心距等于节圆半径之和", "hypot(" + mate.at + "_x-" + wheel.at + "_x," +
      mate.at + "_y-" + wheel.at + "_y)", radiusKey + "+" + radius2);
  }
  objects.push({ type: "point", at: contact, tone: "blue", label: "接触点" });
  points.push(...extra.points);
  readings.push(...extra.readings);
  return {
    title: args.title || (mate ? "外齿轮传动" : "齿轮与齿条"),
    unit, driver, controls, values, points, objects, readings, checks, rolling: protocol,
  };
}

function distinctObject(shot, type, at, to) {
  const matches = shot.objects.filter(o => o.type === type && o.refs[0] === at &&
    (to === undefined || o.refs[1] === to));
  need(matches.length === 1, "请保留唯一可见的 " + type + " 物件及其真实锚点。");
  const [object] = matches;
  for (const [i, id] of object.refs.entries()) {
    const p = shot.points[id], q = object.nodes[i];
    need(p && q && close(p.x, q.x) && close(p.y, q.y), "物件位置与锚点 " + id + " 不符。");
  }
  return object;
}

// Independent replay uses actual object poses and Cartesian offsets. An
// expression or a supplied equality can be self-consistent and still turn
// the gear the wrong way, use degrees as radians, or miss the pitch line.
export function verifyRollingFrame(input, shot) {
  const protocol = input?.rolling;
  if (!protocol) {
    need(!input?.objects?.some(o => o.type === "rack"), "齿条缺少可回代的无滑动装配约束。");
    return;
  }
  const { kind, gear, mate, driver, normal, sign, driverUnit, readings } = protocol;
  need(protocol.version === 1 && ["mesh", "rack"].includes(kind) && name(gear) &&
    [-1, 1].includes(sign) && Array.isArray(normal) && normal.length === 2 &&
    close(Math.hypot(...normal), 1) && readings, "无效的无滑动装配记录，请重新生成约束。");
  const control = input.controls.find(c => c.key === driver);
  const unit = angleUnit(driverUnit);
  need(control && control.unit === driverUnit && input.driver === driver && unit,
    "主动轮转角控件或角度单位不一致。");
  if (protocol.target !== undefined) {
    need([protocol.start, protocol.target].every(v => finite(v) && v >= control.min && v <= control.max) &&
      close(protocol.target * sign * unit.factor, protocol.targetRadians) &&
      (!input.stops || input.stops.some(s => close(s.set?.[driver], protocol.target))),
    "主动轮关键时刻未覆盖题给转角。");
  }
  const raw = shot.vars[driver], theta = raw * sign * unit.factor;
  const same = (actual, expected, label, scale) => {
    need(close(actual, expected, scale), label + " 与无滑动约束不符。");
  };
  const at = id => {
    const p = shot.points[id];
    need(p && finite(p.x) && finite(p.y), "缺少有效的传动锚点 " + id + "。");
    return p;
  };
  const read = (role, value, u) => {
    const key = readings[role], field = input.readings.find(r => r.key === key);
    need(field && text(field.unit) === u, "传动读数 " + role + " 缺失或单位不一致。");
    same(shot.measurements[key], value, field.label);
  };
  const rotation = (role, value) => {
    const u = angleUnit(protocol[role + "Unit"]);
    need(u, "旋转读数的角度单位无效。");
    read(role, value / u.factor, u.unit);
  };
  const checkPose = (id, index, r, teeth, theta, phase) => {
    const g = distinctObject(shot, "gear", id);
    need(r > 0 && validTeeth(teeth) && g.teeth === teeth, "节圆半径或齿数不能改变。");
    same(g.r, r, "节圆半径");
    same(g.angle, theta + phase, "齿轮朝向（弧度）");
    const center = at(id);
    for (const [key, ratio, a] of [["tip", .62, g.angle], ["start", .87, phase],
      ["behind", .62, g.angle - Math.sign(theta) * Math.min(.62, Math.abs(theta))]]) {
      const p = at(index[key]);
      same(p.x - center.x, r * ratio * Math.cos(a), "齿轮标记横坐标", r);
      same(p.y - center.y, r * ratio * Math.sin(a), "齿轮标记纵坐标", r);
    }
    if (theta !== 0) distinctObject(shot, "arrow", index.behind, index.tip);
    return g;
  };
  const origin = at(gear), contact = at(protocol.contact), r = shot.vars[protocol.radiusKey];
  const g = checkPose(gear, protocol.index, r, protocol.teeth, theta, 0);
  if (protocol.origin) {
    same(origin.x, protocol.origin[0], "固定轮心横坐标", r);
    same(origin.y, protocol.origin[1], "固定轮心纵坐标", r);
    same(r, protocol.radius, "题设节圆半径");
  }
  const t = tangent(normal), signedArc = r * theta;
  const alpha = Math.atan2(normal[1], normal[0]);
  const wheelPhase = (alpha - g.angle) * g.teeth / tau;
  same(along(contact, origin, normal), r, "接触点到轮心的法向距离", r);
  same(along(contact, origin, t), 0, "节圆切点位置", r);
  rotation("angle", theta);
  read("arc", Math.abs(signedArc), protocol.unit);
  distinctObject(shot, "point", protocol.contact);
  if (kind === "rack") {
    const [from, to] = protocol.rack;
    const rack = distinctObject(shot, "rack", from, to);
    need(rack.teeth === g.teeth, "齿条与主动轮使用的节距不一致。");
    same(rack.r, r, "齿条配对半径");
    const a = at(from), b = at(to), material = at(protocol.material);
    const start = along(a, contact, t), end = along(b, contact, t);
    for (const p of [a, b, material]) same(along(p, origin, normal), r, "齿条节线与节圆相切", r);
    need(start <= 1e-8 * r && end >= -1e-8 * r && end > start, "齿条未覆盖节圆接触点。");
    same(start + protocol.left * r, signedArc, "齿条起点位移", r);
    same(end - protocol.right * r, signedArc, "齿条终点位移", r);
    same(along(material, contact, t), signedArc, "齿条标记的带符号切向位移", r);
    const phase = -start / (tau * r / g.teeth) - wheelPhase;
    same(phase - Math.round(phase), 0, "齿轮与齿条的错齿相位", 1);
    const a0 = at(protocol.arrowStart), a1 = at(protocol.arrowEnd);
    same(a1.x - a0.x, material.x - contact.x, "位移箭头横向分量", r);
    same(a1.y - a0.y, material.y - contact.y, "位移箭头纵向分量", r);
    if (theta !== 0) distinctObject(shot, "arrow", protocol.arrowStart, protocol.arrowEnd);
    if (Math.abs(t[1]) < 1e-10) read("shift", signedArc * t[0], protocol.unit);
    else if (Math.abs(t[0]) < 1e-10) read("shift", signedArc * t[1], protocol.unit);
    else {
      read("shift", signedArc, protocol.unit);
      read("dx", signedArc * t[0], protocol.unit);
      read("dy", signedArc * t[1], protocol.unit);
    }
    return;
  }
  const second = at(mate), s = shot.vars[protocol.radius2];
  if (protocol.origin) same(s, protocol.second, "从动轮题设半径");
  const turn = -signedArc / s, phase = meshPhase(normal, protocol.teeth, protocol.teeth2);
  const h = checkPose(mate, protocol.index2, s, protocol.teeth2, turn, phase);
  same(along(second, contact, normal), s, "从轮中心距", s);
  same(along(second, contact, t), 0, "两轮切点共线", s);
  same(g.teeth * s, h.teeth * r, "两轮节距");
  same(g.angle * r + (h.angle - phase) * s, 0, "两轮节圆弧长守恒", Math.abs(signedArc) + s);
  const registration = wheelPhase + (alpha + Math.PI - h.angle) * h.teeth / tau - .5;
  same(registration - Math.round(registration), 0, "外啮合错齿相位", 1);
  rotation("output", turn);
}

function describe(input, frame, set) {
  const { driver, sign, driverUnit, readings, unit, kind, normal, outputUnit } = input.rolling;
  const theta = sign * frame.vars[driver];
  const spin = angle => angle < 0 ? "顺时针" : angle > 0 ? "逆时针" : "";
  const title = theta === 0 ? "零转角" : spin(theta) + " " + format(Math.abs(theta)) + driverUnit;
  const arc = format(frame.measurements[readings.arc]) + unit;
  const note = () => {
    if (theta === 0) return "蓝点标出节圆的接触位置，转角和滚过的弧长均为零。";
    if (kind === "mesh") {
      const output = frame.measurements[readings.output];
      return "从动轮" + spin(output) + "转过 " + format(Math.abs(output)) + outputUnit +
        "，两轮在接触处滚过相同的弧长 " + arc + "。";
    }
    const [dx, dy] = tangent(normal).map(n => n * Math.sign(theta));
    const heading = (Math.abs(dx) < 1e-10 ? "" : dx > 0 ? "右" : "左") +
      (Math.abs(dy) < 1e-10 ? "" : dy > 0 ? "上" : "下");
    return "齿条沿节圆切线向" + heading + "移动 " + arc + "。红色箭头表示位移，蓝点是瞬时接触位置。";
  };
  return { title, set, note: note() };
}

function checkpoints(args, question, input) {
  const model = stageCompiler(input);
  const { driver, defaults } = model;
  const { targets, explicit } = angularDrive(driver, question, args.rolling ?? {});
  const { sign, driverUnit } = input.rolling;
  const { factor } = angleUnit(driverUnit);
  const marks = new Map();
  const put = (set, target) => {
    const state = { ...defaults, ...set };
    const frame = model.frame(state);
    verifyRollingFrame(input, frame);
    const entry = describe(input, frame, set);
    if (target && target.radians !== 0) {
      entry.title = (target.radians < 0 ? "顺时针 " : "逆时针 ") + target.label;
    }
    marks.set(Object.keys(defaults).map(key => state[key]).join(","), entry);
  };
  const instant = v => put({ [driver.key]: v });
  // Keep the complete slider range for exploration. In the lesson itself
  // present the initial condition followed by the requested poses only.
  // Reverse-direction exploratory stops from generated code never outrank
  // the drive position explicitly stated in the question.
  if (targets.length) {
    const positioned = targets.map(target => {
      let v = target.radians / (factor * sign);
      if (close(v, driver.min)) v = driver.min;
      else if (close(v, driver.max)) v = driver.max;
      else if (close(v, Math.round(v), 1)) v = Math.round(v);
      need(v >= driver.min && v <= driver.max, "题设转角 " + target.label + " 不在主动轮控件范围内，请保留该角度。");
      need(!driver.discrete || close(v, onGrid(driver, v)), "题设转角 " + target.label + " 不在离散刻度上。");
      return { ...target, value: v };
    });
    const last = positioned.at(-1);
    const start = driver.value === last.value && driver.min <= 0 && driver.max >= 0 ? 0 : driver.value;
    Object.assign(input.rolling, { start, target: last.value, targetRadians: last.radians });
    instant(start);
    for (const target of positioned) put({ [driver.key]: target.value }, target);
    need(marks.size <= 5, "请将主动轮的指定观察位置精简到五个以内。");
    if (marks.size >= 2) return [...marks.values()];
  }
  const relevant = v => !explicit || v * sign * explicit >= 0 || v === driver.value;
  if (relevant(driver.min)) instant(driver.min);
  instant(driver.value);
  if (relevant(driver.max)) instant(driver.max);
  for (const stop of args.stops ?? []) {
    const set = Object.entries(stop?.set ?? {});
    need(set.length && set.every(([k, v]) => has(defaults, k) && finite(number(v))),
      "关键时刻必须引用已有控件并给出数值。");
    if (relevant(number(stop.set[driver.key] ?? driver.value)))
      put(Object.fromEntries(set.map(([k, v]) => [k, number(v)])));
  }
  const stops = [...marks.values()];
  need(stops.length <= 5, "请将初始条件、转角端点与中间观察位置精简到五个以内。");
  const order = explicit ? explicit * sign : 1;
  return stops.sort((a, b) => order * ((a.set[driver.key] ?? driver.value) - (b.set[driver.key] ?? driver.value)));
}

export function compileRolling(args, question = "") {
  if (!args || typeof args !== "object") return args;
  const config = declaration(args.rolling);
  const selection = locate(args, question, config);
  if (!selection) return args;
  const input = makeAssembly(args, selection, config, question);
  input.stops = checkpoints(args, question, input);
  return structuredClone(input);
}
