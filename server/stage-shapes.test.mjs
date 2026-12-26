import test from "node:test";
import assert from "node:assert/strict";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { checkStageFrame } from "./stage-audit.mjs";
import { editGuide, reviseStage } from "./stage-revision.mjs";

const control = { key: "q", min: 1, max: 5, value: 2, unit: "cm" };
const rect = { type: "rect", shape: "R", label: "矩形", tone: "blue", x: 0, y: 0, w: "q", h: 3 };
const lesson = {
  title: "矩形宽度与面积",
  unit: "cm",
  controls: [control],
  objects: [rect],
  readings: [{ key: "s", label: "矩形面积", unit: "cm²", region: "R" }],
};
const replace = (o) => ({ ...lesson, objects: [o] });
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + " != " + y);
function saved(result, q = 3) {
  assert.ok(result.html, result.summary);
  return { ...readConceptScene(result.html), version: result.scene.version, state: { q } };
}

test("矩形可单独建图，面积、交叠、差分和约束共用可动顶点", () => {
  const overlap = {
    ...lesson,
    controls: [control, { key: "z", value: 3, min: 2, max: 4 }],
    objects: [
      { ...rect, h: "z", readout: "s" },
      { type: "rect", shape: "B", x: 2, y: 0, w: 2, h: "z" },
    ],
    readings: [
      ...lesson.readings,
      { key: "joint", overlap: ["R", "B"] },
      { key: "slope", expr: "z", rateOf: "s" },
    ],
    checks: [{ label: "交叠不超过矩形", left: "s", op: "ge", right: "joint" }],
  };
  const result = composeStage(overlap);
  const { input } = saved(result);
  assert.equal(input.points.length, 8); // Width 2 is initial, not a shared coordinate.
  assert.equal(input.objects[0].type, "area");
  assert.equal(input.objects[0].tone, "blue");
  assert.deepEqual(result.verified.stage.readings[0].area, input.objects[0].points);
  assert.ok(input.points.some((p) => p.drag === "q" && p.dragY === "z"));
  const model = stageCompiler(input);
  for (const q of [1, 2, 2.7, 4, 5])
    for (const z of [2, 3.5, 4]) {
      const { measurements: m } = model.frame({ q, z });
      near(m.s, q * z);
      near(m.joint, Math.max(0, Math.min(q - 2, 2)) * z);
      assert.ok(checkStageFrame(input, { q, z }, m).checked);
      assert.throws(() => checkStageFrame(input, { q, z }, { ...m, s: m.s + 1 }));
    }
});

test("混用点名、数值与表达式时，按表达式复用锚点，不复用一次偶然重合", () => {
  const args = {
    ...lesson,
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: "q", y: 0, drag: "q" },
      { id: "mid", between: ["A", "B"] },
    ],
    objects: [
      rect,
      { type: "area", shape: "D", vertices: [["0.0", 0], "B", ["q", 3]] },
      { type: "area", shape: "E", vertices: ["mid", ["B_x", "B_y"], ["q", 3]] },
    ],
    readings: [...lesson.readings, { key: "half", region: "D" }, { key: "quarter", region: "E" }],
    checks: [{ left: "quarter*4", right: "s", label: "等高三角形" }],
  };
  const before = structuredClone(args);
  const { input } = stageLab(args);
  assert.deepEqual(args, before);
  assert.equal(input.points.length, 5);
  assert.deepEqual(
    input.points.filter((p) => p.drag).map((p) => p.id),
    ["B"],
  );
  assert.deepEqual(input.objects[1].points, input.objects[0].points.slice(0, 3));
  assert.deepEqual(input.objects[2].points.slice(1), input.objects[1].points.slice(1));
  assert.deepEqual(stageCompiler(input).frame({ q: 4 }).measurements, { s: 12, half: 6, quarter: 3 });
});

test("凹多边形不要求凸包，方向反转和参数极值均按实测轮廓", () => {
  const vertices = [
    [1, 1],
    [5, 1],
    [5, 5],
    ["q", 3],
    [1, 5],
  ];
  for (const v of [vertices, [...vertices].reverse()]) {
    const lab = stageLab(replace({ type: "area", shape: "R", vertices: v }));
    near(stageCompiler(lab.input).frame({ q: 3.4 }).measurements.s, 12);
  }
  const args = {
    ...lesson,
    objects: [{ ...rect, x: -7, y: "q-1", h: "6-q" }],
    events: [{ key: "s", op: "max" }],
  };
  const top = stageLab(args).input.stops.find((s) => s.event);
  near(top.set.q, 3);
  near(top.event.value, 9);
});

test("区域简写适配原点名多边形与圆，可混合求交", () => {
  const args = {
    ...lesson,
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "A", x: 20, y: 0 },
      { id: "B", x: 0, y: 20 },
    ],
    objects: [
      { type: "circle", at: "O", r: "q+1", shape: "C" },
      { type: "area", points: ["O", "A", "B"], shape: "R" },
    ],
    readings: [...lesson.readings, { key: "disk", region: "C" }, { key: "cut", overlap: ["C", "R"] }],
  };
  const { input } = stageLab(args);
  const values = stageCompiler(input).frame({ q: 4 }).measurements;
  near(values.disk, Math.PI * 25);
  near(values.s, 200);
  near(values.cut, values.disk / 4);
});

test("编辑反复修改尺寸、绑定及轮廓时，按原稿重编，保留控件和约束", () => {
  let prior = saved(
    composeStage({ ...lesson, checks: [{ label: "正面积", left: "s", op: "ge", right: 0 }] }),
    4,
  );
  const edit = (delta) => saved(reviseStage(prior, { version: prior.version, ...delta }), 4);
  assert.match(editGuide(prior), /"type":"rect"/);
  assert.doesNotMatch(editGuide(prior), /sv\d+/);
  for (const h of [4, 2, 5]) {
    prior = edit({ objects: [{ index: 0, h }] });
    assert.equal(prior.input.points.length, 4);
    assert.equal(prior.input.checks.length, 2);
    assert.equal(prior.input.checks[0].label, "正面积");
    assert.equal(prior.defaults.q, 4);
    near(stageCompiler(prior.input).frame().measurements.s, 4 * h);
  }
  prior = edit({
    objects: [
      {
        index: 0,
        type: "area",
        shape: "R",
        vertices: [
          [0, 0],
          ["q", 0],
          [0, 2],
        ],
      },
    ],
  });
  assert.equal(prior.input.points.length, 3);
  assert.equal(prior.input.checks.length, 1);
  near(stageCompiler(prior.input).frame().measurements.s, 4);
  prior = edit({
    points: [
      { id: "O", x: 0, y: 0 },
      { id: "X", x: "q", y: 0 },
      { id: "Y", x: 0, y: 6 },
    ],
    objects: [{ index: 0, points: ["O", "X", "Y"] }],
  });
  near(stageCompiler(prior.input).frame().measurements.s, 12);
  prior = edit({
    objects: [{ index: 0, vertices: ["O", "X", [0, 8]] }],
    readings: [{ key: "s", expr: "q*4" }],
  });
  near(stageCompiler(prior.input).frame().measurements.s, 16);
  prior = edit({ readings: [{ key: "s", region: "R" }] });
  assert.equal(prior.input.readings[0].area.length, 3);
  assert.equal(
    reviseStage(prior, { version: prior.version, objects: [{ index: 0, remove: true }] }).error,
    true,
  );
});

test("拒绝无效几何、歧义读数、名称冲突及任一状态的负尺寸", () => {
  const polygon = {
    type: "area",
    shape: "R",
    vertices: [
      [0, 0],
      ["q", 0],
      [0, 2],
    ],
  };
  const broken = [
    { ...lesson, readings: [{ key: "s", region: "unknown" }] },
    { ...lesson, readings: [{ key: "s", region: "R", expr: "q*3" }] },
    { ...lesson, readings: [{ key: "s", region: "R", distance: ["A", "B"] }] },
    { ...lesson, objects: [rect, rect] },
    replace({ ...rect, w: "3-q" }),
    replace({ ...rect, h: 0 }),
    replace({ ...rect, x: undefined }),
    replace({ ...rect, angle: 1 }),
    replace({ ...rect, show: "q" }),
    replace({ ...rect, at: "O" }),
    replace({ ...polygon, points: ["A", "B", "C"] }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 0],
      ],
    }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 0],
        [0, 2],
        [0, 0],
      ],
    }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 2],
        [0, 2],
        ["q", 0],
      ],
    }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 2],
        [0, 2, 5],
      ],
    }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 0],
        ["sv0_x", 2],
      ],
    }),
    replace({ ...polygon, vertices: ["A", ["q", 0], [0, 2]] }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 0],
        [false, 2],
      ],
    }),
    replace({
      ...polygon,
      vertices: [
        [0, 0],
        ["q", 0],
        ["1 1", 2],
      ],
    }),
    replace({ ...polygon, vertices: Array.from({ length: 13 }, (_, i) => [i, "q"]) }),
    { ...lesson, points: Array.from({ length: 44 }, (_, i) => ({ id: "P" + i, x: i + 1, y: 1 })) },
  ];
  for (const args of broken) assert.throws(() => stageLab(args), undefined, JSON.stringify(args));
});

test("新旧协议逐帧等价，短稿不再重复角点和测量边界", () => {
  const common = {
    title: "移动窗口与三角形裁片",
    unit: "cm",
    controls: [{ key: "shift", min: -4, max: 8, value: 1 }],
    readings: [{ key: "cut", overlap: ["mask", "card"] }],
  };
  const classic = {
    ...common,
    points: [
      { id: "A", x: "shift", y: -1 },
      { id: "B", x: "shift+3", y: -1 },
      { id: "C", x: "shift+3", y: 4 },
      { id: "D", x: "shift", y: 4 },
      { id: "E", x: 0, y: 0 },
      { id: "F", x: 6, y: 0 },
      { id: "G", x: 4, y: 5 },
    ],
    objects: [
      { type: "area", shape: "mask", points: ["A", "B", "C", "D"] },
      { type: "area", shape: "card", points: ["E", "F", "G"] },
    ],
    readings: [...common.readings, { key: "frameArea", area: ["A", "B", "C", "D"] }],
  };
  const compact = {
    ...common,
    objects: [
      { type: "rect", shape: "mask", x: "shift", y: -1, w: 3, h: 5 },
      {
        type: "area",
        shape: "card",
        vertices: [
          [0, 0],
          [6, 0],
          [4, 5],
        ],
      },
    ],
    readings: [...common.readings, { key: "frameArea", region: "mask" }],
  };
  const [before, after] = [classic, compact].map((spec) => stageCompiler(stageLab(spec).input));
  assert.ok(Buffer.byteLength(JSON.stringify(compact)) < Buffer.byteLength(JSON.stringify(classic)));
  for (let i = 0; i <= 150; i++) {
    const state = { shift: -4 + (12 * i) / 150 };
    const a = before.frame(state),
      b = after.frame(state);
    assert.deepEqual(a.measurements, b.measurements);
    assert.deepEqual(
      a.objects.map((o) => o.nodes),
      b.objects.map((o) => o.nodes),
    );
  }
});

test("A region may disappear at a boundary but never turn negative or remain collapsed", () => {
  const lamp = { type: "rect", x: 0, y: 0, w: 5, h: 3 };
  const aperture = { ...rect, w: "max(0,q-2)" };
  const scene = { ...lesson, objects: [lamp, aperture] };
  const model = stageCompiler(stageLab(scene).input);
  for (const q of [1, 1.5, 2, 2.2, 3, 5]) {
    assert.ok(Math.abs(model.frame({ q }).measurements.s - 3 * Math.max(q - 2, 0)) < 1e-10);
  }
  for (const w of ["q-2", "q-q", "1e-30+q-q"]) {
    const invalid = { ...scene, objects: [lamp, { ...aperture, w }, { type: "point", at: ["q", 3] }] };
    assert.ok(composeStage(invalid).error);
  }
});

test("可在端点收缩至零的标距与始终退化的标距分别处理", () => {
  const span = (x, show) =>
    composeStage({
      ...lesson,
      points: [
        { id: "P", x: 0, y: 0 },
        { id: "Q", x, y: 0 },
      ],
      objects: [rect, { type: "dimension", from: "P", to: "Q", label: "位移", show }],
    });
  assert.match(span(0).summary, /两端.*重合/);
  assert.ok(span("q-1").html);
  assert.ok(span(0, 0).html);
});

test("区域透明度独立于实测面积，拒绝越界值", () => {
  const { input } = stageLab(replace({ ...rect, fill: "q/5" }));
  const m = stageCompiler(input);
  for (const q of [1, 2, 5]) {
    const f = m.frame({ q });
    near(f.objects[0].fill, q / 5);
    near(f.measurements.s, q * 3);
  }
  assert.throws(() => stageLab(replace({ ...rect, fill: "q/4" })), /不透明度/);
});

test("未绑定面积公式的实体也要检查可见帧自交，支持隐藏和单点接触",()=>{
  const extra={type:"area",vertices:[[0,0],["q",2],[0,2],[4,0]]};
  const withArea=(o)=>({...lesson,objects:[rect,o]});
  assert.throws(()=>stageLab(withArea(extra)),/边界交叉/);
  assert.ok(stageLab(withArea({...extra,show:0})).input);
  assert.ok(stageLab(withArea({...extra,vertices:[[0,0],["q",0],[4,2],[0,2]]})).input);
});
