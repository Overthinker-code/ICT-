// Measure actual rendered directions. A common zero, a particular initial
// heading and a stationary pivot are not needed for a displacement check.
import { inSI } from "./scene-invariant-relations.mjs";

const tau = 2 * Math.PI;
const tol = 1e-5;
const marker = /指针|标记|刻线|辐条|贴纸|标志点|pointer|spoke|marker/i;
const free =
  /不随|不跟|独立(?:旋)?转|不固连|反向指针|自由(?:旋)?转|可相对|相对.{0,6}(?:转动|转角)|差速|接触点|时钟|钟表|表盘|仪表|clock|independent/i;
const reversed =
  /顺时针.{0,3}为正|镜像|从背面|反面看|屏幕坐标|向下为正|向左为正|[xy]轴向[下左]|\bclockwise positive|y[- ]down/i;
const axis = /轴向|透光轴|光轴|主轴方向|轴线|竖直轴|水平轴|垂直轴|偏振方向|传输轴|polarization axis/i;
// A rigid attachment can lie inside or outside the contact circle. Only
// a material marker, never an independent arm, inherits the hub's turn.
export function attachedMarker(question, item) {
  if (!marker.test(item.label) || free.test(question) || free.test(item.label)) return false;
  const text = question + " " + item.label;
  return !/不(?:随|与|跟)|独立|悬摆|铰接|可转动|自由摆|不固定|可伸缩|伸缩杆|相对于|hinge|pivoted|telescop/i.test(text) &&
    /固连|固接|刚性连接|固定[于在到]|随.{0,5}转|同轴同速|焊接|焊死|rigidly|fixed to|rotates? with/i.test(text);
}

const angleUnit = (v) => inSI(v.unit, "rad");
const wrap = (a, period) => a - period * Math.round(a / period);
const rounded = (a) => Number(a.toPrecision(6));

// Compare changes, not displayed angle values. For an unoriented axis its
// endpoints may swap. If handedness was not specified, require ONE global
// choice of sign to explain all frames, rather than choosing per frame.
function compare(rows, actual, expected, record, kind, subject, period = tau, signed = true) {
  if (rows.length < 3 || ![...actual, ...expected].every(Number.isFinite)) return;
  const diffs = rows.map((_, i) => ({
    a: wrap(actual[i] - actual[0], period),
    e: wrap(expected[i] - expected[0], period),
  }));
  // Samples separated by half/full turns cannot distinguish the two
  // hands. Do not certify or reject a direction from aliased samples.
  if (!diffs.some(({ e, a }) => Math.max(Math.abs(wrap(e, period / 2)), Math.abs(wrap(a, period / 2))) > tol))
    return;
  const fits = (sign) => diffs.every(({ a, e }) => Math.abs(wrap(a - sign * e, period)) < tol);
  const sign = !signed && !fits(1) && fits(-1) ? -1 : 1;
  for (let k = 1; k < rows.length; k++) {
    const { a, e } = diffs[k];
    const mismatch = Math.abs(wrap(a - sign * e, period)) > tol;
    if (!mismatch && Math.abs(e) < tol) continue;
    record(
      kind,
      rows[k].set,
      mismatch
        ? subject +
            "与实际朝向不符。相对起点，按图中端点测得转角 " +
            rounded(a) +
            " rad，预期 " +
            (signed ? "" : "±") +
            rounded(signed ? e : Math.abs(e)) +
            " rad。请从初始方向向量按同一有向转角旋转，再叠加中心平移。"
        : undefined,
    );
  }
}

function readoutFor(stage, shape, count) {
  const values = stage.readings.filter(
    (r) =>
      angleUnit(r) > 0 && !reversed.test(r.label) && !/夹角|绝对值|大小|相对|投影|内角|方位角/.test(r.label),
  );
  const bound = values.find((r) => shape.readout === r.key);
  if (bound) return bound;
  const named = values.filter((r) => marker.test(r.label) && /角|方向/.test(r.label));
  if (count === 1 && named.length === 1) return named[0];
}

// A pointer must have a unique centre attachment and maintain a finite
// radius throughout the sweep. A nearby arrow, link or contact is not a
// material marker. The wheel itself uses Cartesian CCW radians.
function checkRotor(stage, rows, record, i, count, q, onMarker) {
  const hub = stage.objects[i].at;
  const rotor = rows.map((r) => r.objects.get(i));
  if (!hub || rotor.some((o) => !o || !(o.r > 0) || Math.abs(o.r - rotor[0].r) > tol * o.r)) return;
  const candidates = [];
  for (const [j, item] of stage.objects.entries()) {
    if (
      i === j ||
      free.test(item.label) ||
      /投影|接触|支架|连杆|参照|坐标|固定参考|分量|速度|切线/.test(item.label)
    )
      continue;
    let tip;
    if (["arrow", "line", "rod"].includes(item.type) && (item.from === hub || item.to === hub))
      tip = item.from === hub ? item.to : item.from;
    else if (
      ["point", "pin", "ball"].includes(item.type) &&
      marker.test(item.label) &&
      (count === 1 || stage.points.some((p) => p.id === item.at && p.center === hub))
    )
      tip = item.at;
    if (!tip || !rows.every((row) => row.objects.has(j) && row.points[tip])) continue;
    const named = marker.test(item.label);
    if (!named && (item.type !== "line" || item.label || !marker.test(q))) continue;
    const vectors = rows.map((row, k) => {
      const p = row.points[tip],
        c = rotor[k].nodes[0];
      return { x: p.x - c.x, y: p.y - c.y };
    });
    const radii = vectors.map((p) => Math.hypot(p.x, p.y)),
      radius = radii[0];
    if (
      radius < tol * rotor[0].r ||
      (radius > (1 + tol) * rotor[0].r && !attachedMarker(q, item)) ||
      radii.some((r) => Math.abs(r - radius) > tol * radius)
    )
      continue;
    candidates.push({ j, tip, radius, named, angles: vectors.map(({ x, y }) => Math.atan2(y, x)) });
  }
  for (const candidate of candidates) {
    const { j, named, angles } = candidate;
    if (!named && candidates.length !== 1) continue;
    if (candidates.length === 1) onMarker?.({ ...candidate, i, rotor });
    const subject = "objects[" + j + "] 相对 objects[" + i + "] 的固连标记";
    if (rotor.every((o) => Number.isFinite(o.angle)))
      compare(
        rows,
        angles,
        rotor.map((o) => o.angle),
        record,
        "rotorMark",
        subject,
      );
    const reading = readoutFor(stage, stage.objects[j], count);
    if (reading)
      compare(
        rows,
        angles,
        rows.map((r) => r.vars[reading.key] * angleUnit(reading)),
        record,
        "markerAngle",
        subject + "与读数 " + reading.key,
        tau,
        /逆时针.{0,3}为正|有向/.test(q + reading.label),
      );
  }
}

function heading(obj) {
  if (!obj) return;
  if (obj.type === "block" && Math.abs(obj.w - obj.h) > tol * Math.max(obj.w, obj.h))
    return (obj.angle ?? 0) + (obj.h > obj.w ? Math.PI / 2 : 0);
  if (!["line", "guide", "rod", "arrow", "ray", "track", "band"].includes(obj.type)) return;
  const [p, b] = obj.nodes;
  if (Math.hypot(p.x - b.x, p.y - b.y) > 1e-9) return Math.atan2(b.y - p.y, b.x - p.x);
}

function checkAxis(stage, rows, record, driver, q) {
  const traces = [];
  for (let i = 0; i < stage.objects.length; i++) {
    const o = stage.objects[i];
    const a = rows.map((row) => heading(row.objects.get(i)));
    if (!a.every(Number.isFinite)) continue;
    const named = axis.test(o.label) || /转动轴|旋转轴|转轴方向/.test(o.label);
    if (named && o.readout) {
      const r = readoutFor(stage, o, 0);
      if (r && !/入射角|折射角|观察角|视角/.test(r.label)) {
        compare(
          rows,
          a,
          rows.map((row) => row.vars[r.key] * angleUnit(r)),
          record,
          "axisReadout",
          "objects[" + i + "] 轴向及其读数 " + r.key,
          Math.PI,
          /逆时针.{0,3}为正|有向/.test(q + r.label),
        );
      }
    }
    traces.push({ i, a, moving: a.some((x) => Math.abs(wrap(x - a[0], Math.PI)) > tol), named });
  }
  if (!driver) return;
  const expected = rows.map((row) => row.vars[driver.key] * angleUnit(driver));
  const rotating = traces.filter((t) => t.moving);
  const directed = rotating.filter((t) => t.named);
  if (directed.length === 1 && rotating.length === 1) {
    const { a, i } = directed[0];
    compare(
      rows,
      a,
      expected,
      record,
      "axisRotation",
      "objects[" + i + "] 的轴向与角控件 " + driver.key,
      Math.PI,
      false,
    );
    return;
  }
  // Absence of motion is conclusive only with explicit, visible direction
  // carriers. Do not infer orientation from the length of an intensity bar.
  if (
    rotating.length ||
    !traces.some((t) => t.named) ||
    stage.objects.some(
      (o) =>
        o.show != null ||
        !["block", "line", "guide", "rod", "arrow", "ray", "track", "band"].includes(o.type),
    )
  )
    return;
  const first = traces.find((t) => t.named);
  compare(
    rows,
    first.a,
    expected,
    record,
    "axisRotation",
    "全图所有可见轴线都未转动，角控件 " + driver.key,
    Math.PI,
    false,
  );
}

export function rotationChecks(verified, question, onMarker) {
  const { stage, controls } = verified;
  if (reversed.test(question) || /示意投影|透视|三维|投影图|只读数|不画轴|不显示轴/.test(question)) return;
  const rotors = stage.objects.flatMap((o, i) => (["wheel", "gear"].includes(o.type) ? [i] : []));
  const markers =
    rotors.length &&
    !free.test(question) &&
    (marker.test(question) || stage.objects.some((o) => marker.test(o.label)));
  const driver = controls.find((c) => c.key === verified.driver) ?? controls[0];
  const orient =
    driver &&
    angleUnit(driver) > 0 &&
    axis.test(question) &&
    /转动|旋转|转角|转到|偏转|rotate/i.test(question) &&
    /画|显示|看|观察|演示|拖动|展示|show|draw/i.test(question) &&
    !/入射角|折射角|观察角|视角|夹角/.test(driver.label);
  const axisReadout = stage.objects.some(
    (o) =>
      axis.test(o.label) && o.readout && stage.readings.some((r) => r.key === o.readout && angleUnit(r) > 0),
  );
  if (!markers && !orient && !axisReadout) return;
  return (rows, record) => {
    if (markers)
      for (const i of rotors) checkRotor(stage, rows, record, i, rotors.length, question, onMarker);
    if (orient || axisReadout) checkAxis(stage, rows, record, orient ? driver : undefined, question);
  };
}
