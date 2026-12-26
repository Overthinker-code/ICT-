import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { inspectInvariants, completeMotionGeometry } from "./scene-invariants.mjs";
import { authoredShapes } from "./stage-shapes.mjs";
import { composeStage } from "./stage-tool.mjs";
const verdict = (input, q = "") =>
  inspectInvariants({ stage: input, driver: input.driver, controls: input.controls }, q);
const input = (points, objects) => ({
  title: "范围复核",
  unit: "cm",
  driver: "u",
  controls: [{ key: "u", label: "横向偏移", unit: "cm", min: -3, max: 12, value: 4, step: 0.1 }],
  points: points.map(([id, x, y]) => ({ id, x, y })),
  objects,
  values: [],
  readings: [{ label: "坐标", key: "xpos", expr: "u", unit: "cm" }],
  checks: [],
});
const strip = (vert = false) =>
  input(
    [
      ["a", 0, 1],
      ["b", 10, 1],
      ["c", 10, 5],
      ["d", 0, 5],
      ["start", 3, 1],
      ["end", "u", 5],
    ].map(([k, x, y]) => (vert ? [k, y, x] : [k, x, y])),
    [
      { type: "area", points: ["a", "b", "c", "d"], label: "通道" },
      { type: "line", from: "b", to: "a" },
      { type: "track", from: "c", to: "d" },
      { type: "arrow", from: "start", to: "end", label: "行进路线" },
    ],
  );
test("extend only a stationary background, preserving labelled edges, physical coordinates and editable source", () => {
  for (const vert of [true, false]) {
    const v = strip(vert);
    const source = structuredClone(v);
    const before = verdict(v);
    assert.ok(before.evidence.supportExtent >= 2);
    assert.match(before.issue, /运动端点/);
    completeMotionGeometry(v);
    assert.equal(v.points.length, source.points.length + 4);
    assert.equal(verdict(v).failed, 0);
    assert.deepEqual(authoredShapes(v), source);
    for (const u of [-3, 0, 8, 12]) {
      const a = stageCompiler(source).frame({ u }),
        b = stageCompiler(v).frame({ u });
      assert.deepEqual(a.measurements, b.measurements);
      assert.deepEqual(a.objects.at(-1), b.objects.at(-1));
      const z = vert ? "y" : "x";
      for (const item of b.objects.slice(0, 3)) {
        const samples = item.nodes.map((p) => p[z]);
        assert.ok(Math.min(...samples) < -3 && Math.max(...samples) > 12);
      }
    }
    completeMotionGeometry(v);
    assert.equal(v.points.length, source.points.length + 4);
  }
});
test("finite targets, off-axis arrows, occupied names and deliberately incomplete views do not trigger edits", () => {
  for (const edit of [
    (v) => {
      v.objects[0].label = "目标区域";
    },
    (v) => {
      v.objects[3].label = "速度方向";
    },
    (v) => {
      v.points[5].y = "u";
    },
    (v) => {
      v.points.push({ id: "supportEdge1", x: 0, y: 0 });
    },
    (v) => {
      v.objects.splice(1, 1);
    },
    (v) => {
      v.points[0].drag = "u";
    },
    (v) => {
      v.readings.push({ key: "width", unit: "cm", distance: ["a", "b"] });
    },
  ]) {
    const v = strip();
    edit(v);
    const source = structuredClone(v);
    completeMotionGeometry(v);
    assert.deepEqual(v, source);
  }
  for (const q of ["何时驶出场地", "路面长 5 m", "有限边界", "投影示意图"]) {
    const v = strip();
    completeMotionGeometry(v, q);
    assert.deepEqual(v, strip());
    assert.equal(verdict(v, q).failed, 0);
  }
});
test("check a centered slider against its actual finite enclosure at intermediate positions", () => {
  const v = strip();
  v.objects[0].label = "导槽";
  v.objects.splice(1, 3, { type: "block", label: "滑片", at: "end", w: 1, h: 3.5 });
  Object.assign(v.points.at(-1), { x: "5+9*sin((u+3)*pi/15)", y: 3 });
  assert.match(verdict(v).issue, /完全分离/);
  assert.equal(verdict(v, "模拟脱离导槽").failed, 0);
  v.points.at(-1).y = 6;
  assert.equal(verdict(v).failed, 0);
  Object.assign(v.points.at(-1), { x: "5+4*sin((u+3)*pi/15)", y: 3 });
  assert.equal(verdict(v).failed, 0);
});
test("only a uniquely named adjustment with a dimensional interval establishes reachable endpoints", () => {
  const v = strip();
  v.objects[0].label = "示意";
  const trial = (q) => verdict(v, q).evidence?.unreachable ?? 0;
  assert.equal(trial("把横向偏移从 -40 mm 调到 0.13 m"), 2);
  assert.equal(trial("让横向偏移从 -3 厘米拖到 0.12 米"), 0);
  for (const q of [
    "把横向偏移从0拖到10米每秒",
    "纵向偏移从 0 调到 100 米",
    "横向偏移从0到100米",
    "不要把横向偏移从0拖到100厘米",
    "把横向偏移从0拖到100毫秒",
  ])
    assert.equal(trial(q), 0, q);
  Object.assign(v.controls[0], { min: 0, step: 2, discrete: true });
  assert.equal(trial("把横向偏移从0拖到7cm"), 1);
});
const dual = input(
  [
    ["o", 0, 0],
    ["m", "5*cos(6*u)", "5*sin(6*u)"],
    ["a", -20, -5],
    ["b", 20, -5],
    ["c", -20, 5],
    ["d", 20, 5],
  ],
  [
    { type: "circle", at: "o", r: 5 },
    { type: "point", at: "m", label: "红点" },
    { type: "track", from: "a", to: "b", label: "底板" },
    { type: "track", from: "d", to: "c", label: "顶板" },
  ],
);
Object.assign(dual.controls[0], { min: 0, max: 2, value: 0, step: 0.01, label: "时间", unit: "s" });
const q = "底板以30厘米每秒向右运动，顶板每秒向左走30厘米。接触均无滑动。";
test("opposite contact speeds produce independently testable moving strokes, including wraps", () => {
  const v = structuredClone(dual);
  assert.match(verdict(v, q).unchecked, /刻线/);
  completeMotionGeometry(v, q);
  assert.deepEqual(authoredShapes(v), dual);
  assert.equal(v.objects.length, 16);
  assert.equal(verdict(v, q).unchecked, undefined);
  const model = stageCompiler(v);
  for (const u of [0.3, 1, 1.72]) {
    const objects = model.frame({ u }).objects;
    for (const stroke of objects.slice(4)) {
      const p = stroke.nodes[0];
      const x0 = model.frame({ u: 0 }).objects[stroke.index].nodes[0].x;
      const v = p.y > 0 ? -30 : 30;
      const turns = (p.x - x0 - v * u) / 40;
      assert.ok(Math.abs(turns - Math.round(turns)) < 1e-6);
    }
  }
  completeMotionGeometry(v, q);
  assert.equal(v.objects.length, 16);
  const composed = composeStage(dual, undefined, q);
  assert.ok(!composed.error, composed.summary);
  assert.equal(composed.verified.stage.objects.length, 16);
});
test("no display edit for conflicting motion, missing physical markers or ambiguous units", () => {
  for (const change of [
    (v) => (v.points[1].y = "-5*sin(6*u)"),
    (v) => v.objects.splice(1, 1),
    (v) => (v.unit = "示意"),
    (v) => (v.controls[0].unit = "min未知"),
  ]) {
    const v = structuredClone(dual);
    change(v);
    const source = structuredClone(v);
    completeMotionGeometry(v, q);
    assert.deepEqual(v, source);
  }
});
test("changing readouts alone do not animate a stationary subject; ambiguous frames abstain", () => {
  const v = input(
    [
      ["a", 0, 0],
      ["b", "u", 1],
    ],
    [
      { type: "block", at: "a", label: "推板", w: 2, h: 0.5 },
      { type: "point", at: "b", label: "指示点" },
    ],
  );
  v.readings[0].label = "推板的移动距离";
  assert.match(verdict(v).issue, /全程不动/);
  assert.equal(verdict(v, "以推板为参考系").failed, 0);
  v.points[0].x = "u";
  assert.equal(verdict(v).failed, 0);
  v.points[0].x = 0;
  v.objects[1].label = "推板";
  assert.equal(verdict(v).failed, 0);
});
test("a moving viewport does not set the velocity of its material", () => {
  const v = structuredClone(dual);
  for (const point of v.points.slice(2)) point.x = point.x + "+2*u";
  completeMotionGeometry(v, q);
  const audit = verdict(v, q);
  assert.deepEqual(audit.contact, {
    omega: 6,
    radius: 5,
    centerVelocity: [0, 0],
    supports: [
      { velocity: [30, 0], tangent: [1, 0] },
      { velocity: [-30, 0], tangent: [-1, 0] },
    ],
  });
  assert.equal(audit.unchecked, undefined);
  const model = stageCompiler(v);
  for (const u of [0.05, 0.82, 1.59]) {
    const frame = model.frame({ u });
    for (const item of frame.objects.slice(4)) {
      const { x, y } = item.nodes[0],
        x0 = model.frame({ u: 0 }).objects[item.index].nodes[0].x;
      const speed = y < 0 ? 30 : -30;
      const turns = (x - x0 - speed * u) / 40;
      assert.ok(Math.abs(turns - Math.round(turns)) < 1e-6);
      assert.ok(Math.abs(x - 2 * u) <= 20);
    }
  }
});
test("normalize signed angular readouts while leaving authoring data and wheel state untouched", () => {
  const v = structuredClone(dual);
  v.values.push({ key: "rot", expr: "-6" });
  v.readings = [
    { key: "rot", label: "角速度", expr: "rot", unit: "rad/s" },
    { key: "phi", label: "转角", expr: "rot*u", unit: "rad" },
  ];
  const original = structuredClone(v);
  const alias = new Map();
  completeMotionGeometry(v, q, alias);
  assert.deepEqual(authoredShapes(v), original);
  assert.equal(alias.get("rot"), "rot_signed");
  for (const u of [0, 0.4, 1.5]) {
    const raw = stageCompiler(original).frame({ u }),
      frame = stageCompiler(v).frame({ u });
    assert.deepEqual(frame.measurements, { rot_signed: 6, phi: 6 * u });
    assert.deepEqual(frame.points.m, raw.points.m);
    assert.equal(frame.vars.rot, -6);
  }
  const composed = composeStage(original, undefined, q);
  assert.ok(!composed.error, composed.summary);
  assert.equal(composed.verified.values[composed.verified.readingAliases.rot].value, 6);
  for (const text of ["规定顺时针为正。", "以逆时针为负角方向。", "只需要角速度大小。"]) {
    const explicit = structuredClone(original);
    completeMotionGeometry(explicit, text + q);
    assert.deepEqual(explicit.readings, original.readings);
  }
  const inconsistent = structuredClone(original);
  inconsistent.readings[1].expr = "5*u";
  completeMotionGeometry(inconsistent, q);
  assert.equal(inconsistent.readings[0].key, "rot");
});
test("centre and corner are distinct even with SI scaling and a bound readout", () => {
  const v = input(
    [
      ["aa", "u", 0],
      ["bb", "u+3", 0],
      ["cc", "u+3", 1],
      ["dd", "u", 1],
    ],
    [{ type: "area", points: ["aa", "bb", "cc", "dd"], label: "导块", readout: "xpos" }],
  );
  Object.assign(v.readings[0], { label: "导块中心", expr: "u*10", unit: "mm" });
  assert.match(verdict(v).issue, /边缘/);
  assert.equal(verdict(v, "在投影上比较").failed, 0);
  v.readings[0].expr = "(u+1.5)*10";
  assert.equal(verdict(v).failed, 0);
  v.readings[0].expr = "(u+3)*10";
  assert.match(verdict(v).issue, /边缘/);
  v.readings[0].label = "导块右边缘";
  assert.equal(verdict(v).failed, 0);
});
test("a named travel guide is extended independently of the movable anchor", () => {
  const v = input(
    [
      ["base", 9, 1],
      ["other", 0, 1],
      ["s", "u", 1],
    ],
    [
      { type: "line", label: "水平导轨", from: "base", to: "other" },
      { type: "block", label: "滑座", at: "s", w: 1, h: 1 },
    ],
  );
  assert.ok(verdict(v).failed);
  const source = structuredClone(v);
  completeMotionGeometry(v);
  assert.deepEqual(authoredShapes(v), source);
  assert.equal(verdict(v).failed, 0);
  assert.equal(verdict(source, "导轨长度为9cm").failed, 0);
});
test("two opposite named boundaries imply one strip; one alone is insufficient", () => {
  const v = strip(true);
  v.objects.shift();
  v.objects[0].label = "左边界";
  v.objects[1].label = "右边界";
  assert.ok(verdict(v).failed);
  const copy = structuredClone(v);
  copy.objects[0].label = "标尺";
  assert.equal(verdict(copy).failed, 0);
  completeMotionGeometry(v);
  assert.equal(verdict(v).failed, 0);
});

test("clip vertices, not the nominal area readout, must fit the actual vessel", () => {
  const q = "给出圆形管道的横截面，拖动液位看管内水的区域。";
  const scene = input(
    [["O", 2, 1]],
    [
      { type: "circle", at: "O", r: 2, label: "管壁" },
      { type: "clip", x: 0, y: -1, w: 4, h: 4, halfplanes: [[0, 1, "u"]], label: "水区", fill: 0.3 },
    ],
  );
  const initial = structuredClone(scene);
  const bad = verdict(scene, q);
  assert.ok(bad.failed && bad.evidence.regionExtent);
  assert.match(bad.issue, /超过.*半径/);
  assert.deepEqual(scene, initial);
  const valid = structuredClone(scene);
  Object.assign(valid.objects[1], { x: 1, y: 0, w: 2, h: 2 });
  const good = verdict(valid, q);
  assert.ok(good.evidence.regionExtent > 1 && !good.failed);
  for (const question of ["局部放大：" + q, "水下的管道。", "水从容器流出。", "观察圆与矩形。"]) {
    assert.equal(verdict(scene, question).evidence?.regionExtent, undefined);
  }
  for (const edit of [
    (s) => s.objects.push({ ...s.objects[0], r: 5 }),
    (s) => (s.objects[1].fill = 0),
    (s) => (s.objects[0].label = "参照圆"),
    (s) => (s.objects[1].label = "外部区域"),
    (s) => (s.points[0].x = "u"),
  ]) {
    const ambiguous = structuredClone(scene);
    edit(ambiguous);
    assert.equal(verdict(ambiguous, q).evidence?.regionExtent, undefined);
  }
});

test("an intersection area bound to exactly two scaled disks must include full containment", () => {
  const q = "两圆的交叠面积随中心距离怎样变化？";
  const scene = input(
    [
      ["A", 3, 2],
      ["B", 3, "u"],
    ],
    [
      { type: "circle", at: "A", r: 4 },
      { type: "circle", at: "B", r: 1 },
    ],
  );
  scene.controls[0].min = 1;
  scene.readings = [{ key: "common", label: "交叠面积", expr: "0", unit: "cm²" }];
  const bad = verdict(scene, q);
  assert.ok(bad.failed && bad.evidence.overlapReadout > bad.failed);
  assert.match(bad.issue, /交集.*3.141593/);
  const valid = structuredClone(scene);
  Object.assign(valid.controls[0], { min: 1, max: 5, value: 3 });
  valid.readings[0].expr = "pi";
  const good = verdict(valid, q);
  assert.ok(good.evidence.overlapReadout > 3 && !good.failed);
  for (const edit of [
    (s) => (s.readings[0].label = "非重叠面积"),
    (s) => (s.readings[0].unit = "m²"),
    (s) => (s.unit = ""),
    (s) => s.objects.push({ ...s.objects[0], r: 0.4 }),
    (s) => s.readings.push({ ...s.readings[0], key: "another" }),
  ]) {
    const uncertain = structuredClone(scene);
    edit(uncertain);
    assert.equal(verdict(uncertain, q).evidence?.overlapReadout, undefined);
  }
  assert.equal(verdict(scene, "用比例尺显示两圆交叠。").evidence?.overlapReadout, undefined);
});
