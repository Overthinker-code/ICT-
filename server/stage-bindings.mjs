import { readingText } from "../labs/reading-text.mjs";
import { stageReadings } from "../labs/stage-model.mjs";
import { fail } from "./experiment-rules.mjs";
import { riggingVerifier } from "./stage-rigging.mjs";

// The expression for a reading and the expressions for the drawing are
// independent inputs. A moving background can mask a stationary marker.
// Bind explicit claims only; a label such as "速度" on an arrow says nothing
// about the scale of its depicted length.
const normalize = (s) => typeof s === "string" ? s.normalize("NFKC").trim().replaceAll("−", "-") : "";
const compact = (s) => normalize(s).replace(/\s/g, "");
const number = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
const tuple = new RegExp("=?\\(" + number + "[,，]" + number + "\\)$");
const quantity = new RegExp("(?<![.\\d])(" + number + ")\\s*(%|[\\p{L}]+)\\)?$", "u");
const markers = new Set(["point", "pin", "ball", "source"]);
const reference = /参考|初始|基准|示意|相对|原始|原来|原有|目标|比例尺|上限|下限|最大|最小|误差|变化|增量|投影|分量/;
const format = n => String(Number(n.toPrecision(7)));

// Preserve the space between a numbered object and its value (e.g.
// "滑道 2  8 m" is eight metres, not twenty-eight).
function captionQuantity(label) {
  const text = normalize(label);
  const match = quantity.exec(text);
  if (!match) return;
  const name = compact(text.slice(0, match.index)).replace("(", "").replace(/[=:]$/, "");
  return { name, token: match[1], unit: match[2] };
}

function nameOf(s) {
  return s.replace(/^当前/, "").replace(/^点([A-Za-z]\d*)$/, "$1")
    .replace(/^([A-Za-z]\d*)点$/, "$1").replace(/质量中心|质心/g, "重心")
    .replace(/^([A-Z]\d*|CM)点?[:(]?(重心|形心|圆心|中点|原点)\)?$/, "$2$1")
    .replace(/^(重心|形心|圆心|中点|原点)(?:点|[:(])?([A-Z]\d*|CM)\)?$/, "$1$2");
}

function markerNames(label) {
  const name = nameOf(compact(label).replace(tuple, "").replace(/=?\(x,y\)$/, ""));
  if (!name || reference.test(name)) return [];
  // e.g. "G(质心)" and "重心 G". Do not merge a geometric centre
  // with a centre of mass, or different numbered bodies.
  const m = /^(.*(?:重心|形心|圆心|中点)|原点)([A-Z]\d*|CM)$/.exec(name);
  return m ? [name, m[1], m[2]] : [name];
}

function anchorIndex(input) {
  const refs = new Map(input.points.map(({ id }) => [id, { id, marks: [] }]));
  const axes = [];
  input.objects.forEach((item, index) => {
    if (["line", "arrow", "guide"].includes(item.type)) {
      const label = compact(item.label).toLowerCase();
      if (label === "x轴" || label === "横轴") axes.push([index, "x"]);
      if (label === "y轴" || label === "纵轴") axes.push([index, "y"]);
    }
    if (!markers.has(item.type) || reference.test(compact(item.label))) return;
    const names = markerNames(item.label);
    if (names.includes("原点")) axes.push([index, null]);
    for (const name of new Set([item.at, ...names])) {
      if (!refs.has(name)) refs.set(name, { id: item.at, marks: [] });
      const ref = refs.get(name);
      if (ref?.id === item.at) ref.marks.push(index);
      else refs.set(name, null); // ambiguous, including disagreement between a label and an ID
    }
  });
  // An explicitly translated origin or a rotated/reversed set of axes
  // leaves the frame of reference for a scalar coordinate ambiguous.
  function standardFrame(shown) {
    for (const [index, axis] of axes) {
      const o = shown.get(index);
      if (!o) continue;
      const [a, b] = o.nodes;
      if (!axis) {
        if (a.x || a.y) return false;
      } else {
        const other = axis === "x" ? "y" : "x";
        if (a[other] || b[other] || (o.type === "arrow" && b[axis] < a[axis])) return false;
      }
    }
    return true;
  }
  return { refs, standardFrame };
}

const symbols = new Map([
  ["毫米", "mm"], ["厘米", "cm"], ["分米", "dm"], ["米", "m"], ["千米", "km"], ["公里", "km"],
  ["微米", "μm"], ["纳米", "nm"], ["英寸", "in"], ["英尺", "ft"], ["光年", "ly"],
]);
const symbol = unit => symbols.get(unit) ?? unit;
function spatial(input, field, area = false) {
  const unit = compact(field.unit);
  if (!unit) return true;
  const length = area ? unit.replace(/^平方|\^?2$/, "") : unit;
  if (area && length === unit) return false;
  if (input.unit) return symbol(length) === symbol(compact(input.unit));
  return /^(?:[pnuμmcdhkM]?m|in|ft|ly|au|英寸|英尺|公里|光年|天文单位|[千分毫厘微纳皮]?米|格|单位长度|单位)$/.test(length);
}

function coordinate(label) {
  if (/^[A-Z]{2}$/.test(label)) return; // AX is a segment, A_x a coordinate.
  const fn = /^([xy])\(([\p{Script=Han}\w]+)\)$/u.exec(label) ?? /^([xy])_?([A-Z]\d*|CM)$/.exec(label);
  if (fn) return [nameOf(fn[2]), fn[1]];
  const simple = label.replaceAll("ȳ", "y").replaceAll("x\u0304", "x");
  const p = /^(.+?)(?:的|·|[._])?(横坐标[xX]?|纵坐标[yY]?|[xXyY]坐标|坐标[xXyY]|[xXyY])(?:_([A-Z]\d*|CM))?$/.exec(simple);
  if (p) return [nameOf(p[1]), /横|[xX]/.test(p[2]) ? "x" : "y", p[3]];
}

const tolerance = (x, y) => 1e-8 + 6e-5 * Math.max(Math.abs(x), Math.abs(y));
const coordinateRule = "标记点坐标与读数";

// constructed_plot stores points by label, not by stage anchor ID. Its
// normalization folds an optional unit into the title and reading labels.
// Compare the actual coordinates passed to geometryRules, never a guessed
// point from a key like "cx" or a second evaluation of the reading itself.
export function plotCoordinateRules(input) {
  const { points = [], readings = [], controls = {} } = input;
  const title = compact(input.title);
  if (!points.length || !readings.length || /示意|非等比|比例尺|相对坐标|坐标变换|屏幕坐标|向下为正/.test(title))
    return [];
  const labels = new Map();
  for (const point of points) {
    const names = markerNames(point.label);
    if (names.includes("原点") && (+point.x !== 0 || +point.y !== 0)) return [];
    for (const name of new Set(names))
      labels.set(name, labels.has(name) ? null : point.label);
  }
  const unit = compact(input.unit) || /\(单位[:=]?([^()]+)\)$/.exec(title)?.[1];
  const rules = [];
  for (const r of readings) {
    let label = compact(r.label);
    if (reference.test(label)) continue;
    const suffix = /\(([^()]+)\)$/.exec(label)?.[1];
    const hasUnit = suffix && spatial({}, { unit: suffix });
    const displayed = compact(r.unit) || (hasUnit ? suffix : "");
    if (displayed && (!unit || symbol(displayed) !== symbol(unit))) continue;
    if (hasUnit) label = label.slice(0, -suffix.length - 2);
    const coord = coordinate(label);
    if (!coord) continue;
    const [name, axis, subscript] = coord;
    const point = labels.get(name);
    if (!point || (subscript && labels.has(subscript) && labels.get(subscript) !== point)) continue;
    rules.push({
      name: coordinateRule,
      check(coords, values, p) {
        const drawn = coords.get(point)[axis === "x" ? 0 : 1];
        const reported = values[r.key];
        if (Math.abs(drawn - reported) <= tolerance(drawn, reported)) return;
        const params = Object.keys(controls).map(k => k + "=" + format(p[k])).join("，");
        fail("reading-binding", (params ? "在 " + params + " 时，" : "") +
          "点「" + point + "」的 " + axis + " 坐标为 " + format(drawn) + "，读数 " + r.key +
          " 为 " + format(reported) + "。请使该点的 " + axis + " 与读数按同一公式更新。");
      },
    });
  }
  return rules;
}

// Recognize only the quantity itself, not an extremum, ratio or derivative.
// A bare AB also needs an actual edge AB in the geometry.
function endpoints(label) {
  const segment = /^(?:线段)?([A-Z])([A-Z])(?:的)?(?:长度|长|距离)$/.exec(label) ??
    /^\|([A-Z])([A-Z])\|$/.exec(label) ??
    /^([A-Z])(?:到|至)([A-Z])(?:的)?(?:直线)?距离$/.exec(label) ??
    /^([A-Z])([A-Z])$/.exec(label);
  if (segment) return segment.slice(1);
  const area = /^(?:△|三角形)?([A-Z]{3})(?:的)?面积$/.exec(label) ??
    /^面积(?:△|三角形)?([A-Z]{3})$/.exec(label);
  if (area) return [...area[1]];
}

function measure(a, b, c) {
  // Subtracting large coordinates can lose significant digits even when
  // the original length/area expressions are accurate.
  const uncertainty = 16 * Number.EPSILON * Math.max(
    Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y), Math.abs(c?.x ?? 0), Math.abs(c?.y ?? 0),
  );
  if (!c) return { expected: Math.hypot(a.x - b.x, a.y - b.y), uncertainty };
  const x = a.x - c.x, y = a.y - c.y, u = b.x - c.x, v = b.y - c.y;
  return {
    expected: Math.abs(x*v - y*u) / 2,
    uncertainty: uncertainty * (Math.hypot(x,y) + Math.hypot(u,v) + uncertainty),
  };
}
function edge(objects, a, b) {
  return objects.some(o => {
    if (o.type === "area") {
      const i = o.refs.indexOf(a), n = o.refs.length;
      return i >= 0 && (o.refs[(i+1)%n] === b || o.refs[(i+n-1)%n] === b);
    }
    return o.refs.length === 2 && o.refs.includes(a) && o.refs.includes(b);
  });
}

function setting(input, shot) {
  return input.controls.map(c => c.key + "=" + format(shot.vars[c.key])).join("，");
}

// An arrow is not a ruler. A force, for example, is allowed to have an
// arbitrary drawing scale. It still needs a direction when it is nonzero.
const vectorUnit = "(?:[μmkM]?N|牛顿?|[mcdk]?m/(?:s(?:\\^?2)?|h)|米/秒|N/C|V/m)";
const vectorUnits = new RegExp("^" + vectorUnit + "$");
const vectorNumber = new RegExp("^(?:[\\p{L}\\d_]+[=:]|[\\p{L}_]*)(" + number + ")(" +
  vectorUnit + ")(?:向[左右上下])?$", "u");
function arrowField(item, fields) {
  if (item.readout) return fields.find(f => f.key === item.readout);
  const label = compact(item.label);
  if (!label) return;
  const matches = fields.filter(f => {
    const name = compact(f.label);
    return f.key === label || name === label || name + f.key === label || name + "(" + f.key + ")" === label;
  });
  if (matches.length === 1) return matches[0];
}
function checkArrow(input, shot, o, field) {
  const [a, b] = o.nodes;
  if (a.x !== b.x || a.y !== b.y) return true;
  // The painter omits a zero-length link *including* its caption. One
  // anchor used twice can never draw anything at any control setting.
  // Two different anchors can legitimately meet, e.g. at a turning point.
  const label = compact(o.label);
  if (reference.test(label) || reference.test(compact(field?.label))) return;
  const literal = vectorNumber.exec(label);
  const measured = field && vectorUnits.test(compact(field.unit));
  const value = measured ? shot.vars[field.key] : literal ? Number(literal[1]) : undefined;
  const [from, to] = o.refs;
  if (value !== undefined) {
    if (Math.abs(value) < 1e-8) return;
  } else {
    if (from !== to || !label || (field && Math.abs(shot.vars[field.key]) < 1e-8)) return;
    if (/静止|零矢量|零向量|[=:为]零|初速|(?:^|[=:为])[-+]?0+(?:\.0+)?(?:[^\d.]*)$/.test(label)) return;
  }
  const reason = from === to ? "起点和终点都引用 " + from + "，在任何状态下都无法画出"
    : from + " 和 " + to + " 坐标重合";
  const claim = value === undefined ? "" : "标出的量为 " + format(value) +
    (measured ? field.unit : literal[2]) + "，";
  fail("arrow-endpoints", "第 " + (o.index + 1) + " 个物件是箭头。在 " + setting(input, shot) +
    " 时，" + claim + reason + "。请用独立终点按矢量分量更新位置。恒为零时只保留读数。");
}

// Restrict literal length claims to straight members. A line can also be
// a schematic, a path with a scale break, a projected span, or a time axis.
function namesLength(type, name) {
  if (!name) return type !== "line";
  if (reference.test(name) || /水平|竖直|垂直|原长|总长|半径|高度|高差|约|≈|缩放|比例|离|距|到|偏移|刻度/.test(name)) return false;
  return /^(?:[Ll]_?\d*|长(?:度)?|(?:线段)?[A-Z]{2})$/.test(name) ||
    /(?:轨道|滑道|滑轨|斜面|斜坡|坡道|杆)[甲乙丙丁A-Z一二三四\d]{0,3}(?:的?长(?:度)?)?(?:[Ll]_?\d*)?$/.test(name);
}
function checkLength(input, shot, o) {
  const claim = captionQuantity(o.label);
  if (!claim || symbol(claim.unit) !== symbol(compact(input.unit)) || !namesLength(o.type, claim.name)) return;
  const length = Number(claim.token);
  if (!Number.isFinite(length) || length <= 0) return;
  // A caption rounded to 4.1 m can legitimately describe sqrt(17) m.
  const [mantissa, exponent = 0] = claim.token.split(/[eE]/);
  const digits = mantissa.split(".")[1]?.length ?? 0;
  const rounding = 0.5 * 10 ** (Number(exponent) - digits);
  const { expected, uncertainty } = measure(...o.nodes);
  if (Math.abs(expected - length) > rounding + uncertainty + 1e-8 + 6e-5 * length) {
    const [a,b] = o.refs;
    fail("length-caption", "在 " + setting(input, shot) + " 时，" + a + " 与 " + b + " 两端实际相距 " +
      format(expected) + input.unit + "，标注却为 " + format(length) + input.unit +
      "。请按同一比例确定端点，或用 distance:" + JSON.stringify(o.refs) + " 绑定长度。");
  }
  return true;
}

export function stageBindings(input) {
  const rigging = riggingVerifier(input);
  const { refs, standardFrame } = anchorIndex(input);
  const fields = [...input.controls, ...input.readings];
  const probes = [], links = [], rules = new Set();
  for (const field of input.readings) {
    let label = compact(field.label);
    const suffix = "(" + compact(field.unit) + ")";
    if (field.unit && label.endsWith(suffix)) label = label.slice(0, -suffix.length);
    if (!label || reference.test(label)) continue;
    const coord = coordinate(label);
    if (coord && spatial(input, field)) {
      const [name, axis, subscript] = coord;
      const ref = refs.get(name);
      if (!ref?.marks.length) continue;
      if (subscript && refs.has(subscript) && refs.get(subscript)?.id !== ref.id) continue;
      const key = ref.id + "_" + axis;
      probes.push({
        rule: coordinateRule, field, fix: "请统一标记的位置与读数 " + key + "。",
        value(shot, shown) {
          if (!ref.marks.some(i => shown.has(i)) || !standardFrame(shown)) return;
          return { expected: shot.points[ref.id][axis] };
        },
      });
      continue;
    }
    const names = endpoints(label);
    if (!names || !spatial(input, field, names.length === 3)) continue;
    const corners = names.map(name => refs.get(name));
    if (!corners.every(Boolean)) continue;
    const ids = corners.map(c => c.id);
    if (new Set(ids).size !== ids.length) continue;
    const area = ids.length === 3;
    probes.push({
      rule: area ? "指定三角形面积" : "指定线段长度", field,
      fix: area ? "请用 " + ids.join("、") + " 三点的实际坐标复算面积。"
        : "请核对线段端点，可用 distance:" + JSON.stringify(ids) + "。",
      value(shot, shown) {
        if (!area && label.length === 2 && !edge(shot.objects, ...ids)) return;
        if (!corners.every(c => c.marks.some(i => shown.has(i))) &&
            !ids.every((id, i) => edge(shot.objects, id, ids[(i + 1) % ids.length]))) return;
        return measure(...ids.map(id => shot.points[id]));
      },
    });
  }
  input.objects.forEach((item, index) => {
    const label = compact(item.label);
    if (reference.test(label)) return;
    const straight = ["track", "rod", "line", "dimension"].includes(item.type);
    if (straight && !item.readout && input.unit && /\d/.test(label)) {
      links.push({ index, rule: "直段长度标注", check: checkLength });
    }
    if (straight && item.readout && (item.type === "dimension" || namesLength(item.type, label))) {
      const field = fields.find(f => f.key === item.readout);
      if (!field || !spatial(input, field) || reference.test(compact(field.label))) return;
      if (!field.unit && !field.distance && !/长度|距离|宽度|高度/.test(label)) return;
      probes.push({
        rule: item.type === "dimension" ? "标距与端点" : "直段长度与端点", field,
        fix: "请核对两端的位置，可用 distance:" + JSON.stringify([item.from, item.to]) + " 计算长度。",
        value(_shot, shown) {
          const o = shown.get(index);
          if (o) return measure(...o.nodes);
        },
      });
    }
    if (item.type !== "arrow") return;
    links.push({ index, rule: "箭头端点", field: arrowField(item, fields), check: checkArrow });
    const claim = captionQuantity(item.label);
    if (!claim?.name || claim.unit !== "%") return;
    const targets = fields.filter(f => compact(f.unit) === "%" &&
      (f.key === claim.name || compact(f.label) === claim.name));
    if (targets.length !== 1) return;
    const field = targets[0];
    probes.push({
      rule: "箭头百分比", field,
      fix: "请只留名称并用 readout 引用 " + field.key + "，不要把当前比例写死在箭头上。",
      value(_shot, shown) {
        // The renderer can already rebind legacy captions such as r=10%.
        const current = captionQuantity(shown.get(index)?.label);
        if (current?.unit === "%") {
          const bound = item.readout === field.key || (claim.name === field.key && /[=＝]/.test(label));
          return { expected: Number(current.token), caption: bound };
        }
      },
    });
  });
  return {
    rules,
    inspect(shot) {
      if (rigging) {
        rigging.inspect(shot);
        rules.add(rigging.rule);
      }
      if (!probes.length && !links.length) return;
      const shown = new Map(shot.objects.map(o => [o.index, o]));
      for (const { index, rule, field, check } of links) {
        const o = shown.get(index);
        if (o && check(input, shot, o, field)) rules.add(rule);
      }
      if (!probes.length) return;
      const visible = stageReadings(input, shot.measurements);
      for (const { field, rule, value, fix } of probes) {
        if (input.readings.includes(field) && !Object.hasOwn(visible, field.key)) continue;
        const witness = value(shot, shown);
        if (!witness) continue;
        const { expected, uncertainty = 0 } = witness;
        const actual = shot.vars[field.key];
        // Only generated on-screen strings are rounded. Physical lengths,
        // static claims and other independent witnesses retain full precision.
        const mismatch = witness.caption
          ? expected !== Number(readingText(actual))
          : Math.abs(expected - actual) > uncertainty + tolerance(expected, actual);
        if (!Number.isFinite(expected) || mismatch) {
          fail("reading-binding", rule + "不符。在 " + setting(input, shot) + " 时，图中为 " + format(expected) +
            "，" + field.key + " 为 " + format(actual) + "。" + fix);
        }
        rules.add(rule);
      }
    },
  };
}
