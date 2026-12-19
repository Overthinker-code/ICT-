import test from "node:test";
import assert from "node:assert/strict";
import { affineModel } from "../labs/affine-model.mjs";
import { affineBounds } from "../labs/affine-view.mjs";
import { composeStage } from "./stage-tool.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { auditAffine, checkAffineFrame } from "./affine-audit.mjs";
import { reviseStage, editGuide } from "./stage-revision.mjs";
import { deriveObservation } from "./scene-observation.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
const parameter = { label: "t", min: -5, max: 5, value: 0 };
const single = { parameter, lines: [{ m: [0, -2], b: -1 }] };
const crossing = {
  parameter,
  lines: [
    { m: [2, 1], b: -1 },
    { m: 2, b: [-1, -2] },
  ],
};

test("单直线严格按开象限判断，斜率为零不产生无穷截距", () => {
  const { frame } = affineModel(single);
  assert.deepEqual(frame({ u: 1 }).quadrants, [2, 3, 4]);
  assert.deepEqual(frame({ u: -1 }).quadrants, [1, 3, 4]);
  const flat = frame({ u: 0 });
  assert.deepEqual(flat.quadrants, [3, 4]);
  assert.ok(!Object.hasOwn(flat.read, "root"));
  assert.deepEqual(affineModel({ parameter, lines: [{ m: 0, b: [0, 1] }] }).frame({ u: 0 }).quadrants, []);
});
test("平行、重合、坐标轴和两线穿越时不伪造唯一交点", () => {
  const model = affineModel(crossing);
  assert.equal(model.frame({ u: 0 }).mode, "coincident");
  const parallel = {
    parameter,
    lines: [
      { m: 2, b: 1 },
      { m: [2, 1], b: 0 },
    ],
  };
  const p = affineModel(parallel).frame({ u: 0 });
  assert.deepEqual(p.read, { det: 0 });
  assert.equal(p.mode, "parallel");
  assert.throws(() => checkAffineFrame({ source: parallel }, { u: 0 }, { ...p.read, x: 0 }), /唯一/);
  const d = affineModel({
    parameter,
    lines: [
      { m: 1, b: [0, 1] },
      { m: 3, b: 2 },
    ],
  }).frame({ u: 2 });
  assert.equal(Math.abs(d.read.x), 0);
  assert.deepEqual(d.quadrants, []);
  const q = model.frame({ u: 2 });
  assert.throws(() => checkAffineFrame({ source: crossing }, { u: 2 }, { ...q.read, y: q.read.y + 2 }));
});
test("闭区间与反射、负斜率、常数映射没有混入除零", () => {
  for (const m of [3, 0, -1.4]) {
    const source = { lines: [{ m, b: -2 }], domain: [-4, 1], inverse: true };
    const result = composeStage({ title: "定义域", affine: source });
    assert.equal(result.verification?.ok, true, result.summary);
    const lab = readConceptScene(result.html);
    const observed = deriveObservation(lab, { u: -2 });
    assert.equal(observed.x, -2);
    assert.ok(Math.abs(observed.y - (-2 * m - 2)) < 1e-10);
    if (!m) assert.match(result.verified.evidence.law, /非零/);
  }
});
test("改动一个参数的范围保留当前读数；缩小范围后收回有效位置", () => {
  const raw = composeStage({ title: "位移", affine: crossing });
  const prior = { ...readConceptScene(raw.html), state: { u: 3 }, version: raw.scene.version };
  assert.match(editGuide(prior), /affine/);
  for (const [max, want] of [
    [4, 3],
    [1, 1],
  ]) {
    const newVersion = reviseStage(prior, { version: prior.version, affine: { parameter: { max } } });
    assert.equal(newVersion.defaults?.u, want, newVersion.summary);
    assert.equal(newVersion.verification.ok, true);
  }
});
test("多种输入形式共用参数模型，排除高阶形式和非法结构", () => {
  for (const q of [
    "直线 y=−x+d 与 y=4x 的交点怎么随参数移动？",
    "改变供给 3+Q，需求量 6−Q，看税额变化",
    "看 f(x)=−2x−4 在区间 [2,6] 的反函数",
  ]) {
    assert.equal(sceneAffinity(q)?.protocol, "affine", q);
  }
  for (const q of ["直线和圆的交点随斜率变化，y=3x", "f(x)=x² 的反函数区间 [3,4]"]) {
    assert.notEqual(sceneAffinity(q)?.protocol, "affine", q);
  }
  for (const source of [
    { ...single, lines: [{ m: "t", b: 1 }] },
    { ...single, lines: [{ m: 1, b: 2 }] },
    { ...single, at: [6] },
    { ...single, quadrant: 5 },
    { ...single, extra: "bad" },
  ])
    assert.throws(() => affineModel(source));
});
test("确定性抽样单线和两线族，临界点与区间均回代", () => {
  let seed = 29167;
  const number = () => Math.round(20 * ((seed = (seed * 16807) % 2147483647) / 2147483647) - 10);
  for (let i = 0; i < 240; i++) {
    const source = {
      lines: Array.from({ length: 1 + (i % 2) }, () => ({
        m: [number(), number() || 1],
        b: [number(), number()],
      })),
      parameter,
    };
    const model = affineModel(source);
    const res = auditAffine({ source, controls: [model.control], landmarks: model.levels }, { u: 0 });
    assert.ok(res.ok, res.issues[0]?.message);
    assert.ok(affineBounds(model).every(([a, b]) => Number.isFinite(a + b) && b > a));
  }
});

test("vertical price wedges keep gross and net prices distinct under unequal slopes", () => {
  for (const slopeD of [0, -0.1, -1, -5])
    for (const slopeS of [0, 0.4, 1, 3]) {
      if (!slopeD && !slopeS) continue;
      const source = {
        parameter: { label: "每件税额", unit: "元", min: -6, max: 24, value: 4 },
        lines: [
          { m: slopeD, b: 30 },
          { m: slopeS, b: [6, 1] },
        ],
        wedge: true,
      };
      const artifact = composeStage({ title: "把供需画在同一坐标上", affine: source });
      assert.equal(artifact.verification?.ok, true, artifact.summary);
      const lab = readConceptScene(artifact.html);
      const base = 30 + (24 * slopeD) / (slopeS - slopeD);
      for (const u of [-6, 0, 4, 10, 24]) {
        const m = deriveObservation(lab, { u });
        const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9);
        near(m.x, (24 - u) / (slopeS - slopeD));
        near(m.net, 6 + slopeS * m.x);
        near(m.y, 30 + slopeD * m.x);
        near(m.sellerChange, m.net - base);
        near(m.buyerChange, m.y - base);
        assert.throws(() => checkAffineFrame(lab.input, { u }, { ...m, net: m.net + 0.05 }));
      }
    }
});
test("reject invalid wedge signs, percentages and negative quantity domains", () => {
  const lines = [
    { m: -2, b: 13 },
    { m: 1, b: [3, 1] },
  ];
  const valid = { parameter, lines, wedge: true };
  assert.throws(() => affineModel({ ...valid, lines: [lines[0], { m: 1, b: [3, -1] }] }));
  assert.throws(() => affineModel({ ...valid, parameter: { ...parameter, max: 11 } }));
  assert.throws(() => affineModel({ ...valid, lines: [lines[0], { m: [1, 1], b: 0 }] }));
  const read = affineModel(valid).frame({ u: 4 }).read;
  assert.equal(read.x, 2);
  assert.equal(read.y, 9);
  assert.equal(read.net, 5);
  assert.ok(!Object.hasOwn(affineModel({ parameter, lines }).initial.read, "net"));
});
