import test from "node:test";
import assert from "node:assert/strict";
import { affineModel } from "../labs/affine-model.mjs";
import { affineBounds } from "../labs/affine-view.mjs";
import { composeStage } from "./stage-tool.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { auditAffine, checkAffineFrame } from "./affine-audit.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { declaredChain } from "./affine-input.mjs";
import { updateAffine } from "./affine-tool.mjs";
const f = { name: "f", m: -3, b: 2 },
  g = { name: "g", m: 2, b: -1 };
const pipeline = [f, f];

test("原函数是数据来源，拒绝倒置的映射；未声明、超出范围和非线性留给开放建模", () => {
  const q = "f(x)=2-3x，g(x)=x*2-1。想看看 f(g(x)) 与原输入的关系";
  assert.deepEqual(declaredChain(q), [g, f]);
  assert.deepEqual(declaredChain("已知 f(x) = 2−3x，能不能画出套自己两次的结果？"), pipeline);
  assert.deepEqual(declaredChain("令 f(x)=2−3x。连续应用六次"), Array(6).fill(f));
  assert.deepEqual(declaredChain("f(x)=2-3x；g(x)=2x-1。先 f 再 g"), [f, g]);
  assert.equal(sceneAffinity(q).kind, "pipeline");
  const reversed = composeStage({ title: "两次作用", affine: { pipeline: [f, g] } }, null, q);
  assert.equal(reversed.repairCanvas, true);
  for (const x of [
    "f(x)=1/x",
    "f(x)=2x²",
    "f(x)=cos(x)",
    "f(x)=3x^2+1",
    "g(x)=5-x",
    "f(x)=2/0",
    "f(x)=2x+3)",
  ]) {
    assert.equal(declaredChain(x + "，f(f(x)) 呢？"), undefined, x);
  }
  assert.equal(sceneAffinity(q + "，只给结论。"), null);
  assert.equal(declaredChain("f(x)=3x，连续作用99次"), undefined);
  const upload = composeStage(
    {
      title: "校对原始条件",
      affine: {
        pipeline: [
          { ...g, b: 20 },
          { ...f, m: 1 },
        ],
      },
    },
    null,
    q,
  );
  assert.deepEqual(upload.verified.evidence.source.pipeline, [g, f]);
});
test("展开复合，取点和不动点独立复核，三类交点及篡改恢复", () => {
  const r = composeStage({ title: "反复作用", affine: { pipeline } });
  assert.equal(r.verification.ok, true);
  const scene = readConceptScene(r.html);
  const experiment = affineModel(scene.input.source);
  assert.deepEqual(experiment.frame({ u: 1 }).path, [1, -1, 5]);
  assert.deepEqual(experiment.frame({ u: 0.5 }).read, { x: 0.5, y: 0.5, gap: 0 });
  assert.ok(scene.input.landmarks.includes(0.5));
  assert.throws(() => checkAffineFrame(scene.input, { u: 0.5 }, { x: 0.5, y: 11.5, gap: 11 }));
  assert.ok(!auditAffine(scene.input, { u: 10 }).ok);
  const rev = updateAffine({ ...scene, state: { u: 0.5 } }, { affine: { pipeline: [f, g] } });
  assert.equal(affineModel(rev).initial.u, 0.5);
  const flip = { name: "r", m: -1, b: 9 };
  assert.equal(affineModel({ pipeline: [flip, flip] }).composition.mode, "all");
  const shift = { name: "t", m: 1, b: -0.5 };
  assert.equal(affineModel({ pipeline: [shift, shift] }).composition.mode, "none");
  assert.throws(() => affineModel({ pipeline: [f, { ...f, m: 3 }] }));
  assert.throws(() => affineModel({ pipeline: [f, g], window: [20, 30] }));
});
test("对照逐层代入和复合结果，独立改变两层的符号、斜率与截距", () => {
  let cases = 0;
  for (const m of [-4, -1, 0, 0.3, 1, 2])
    for (const b of [-1, 0, 2])
      for (const d of [-1, 0.5, 1, 4])
        for (const e of [0, 1, 3]) {
          const source = {
            pipeline: [
              { name: "f", m, b },
              { name: "g", m: d, b: e },
            ],
          };
          const model = affineModel(source),
            controls = [model.control];
          const result = auditAffine(
            { source, controls, landmarks: model.references },
            { u: model.control.value },
          );
          assert.equal(result.ok, true, JSON.stringify({ source, result }));
          for (const x of model.references) {
            const { path, read } = model.frame({ u: x });
            assert.ok(Math.abs(read.y - (m * d * x + b * d + e)) < 1e-8);
            assert.equal(path[1], m * x + b);
          }
          cases++;
        }
  assert.equal(cases, 216);
});
test("坐标截距的绝对值决定面积，两个参数标定同一结果，水平线不伪造交点", () => {
  const q = "在坐标系里画出直线 y=2x+t 和两坐标轴围成的三角形，截距 t=6 时面积？";
  const source = { lines: [{ m: 2, b: [0, 1] }], parameter: { label: "t", min: -8, max: 8, value: 6 } };
  const r = composeStage({ title: "同面积的两种位置", affine: source }, null, q);
  assert.ok(r.verification.ok);
  const scene = readConceptScene(r.html);
  for (const t of [-6, 6]) assert.ok(scene.input.landmarks.includes(t));
  const model = affineModel(scene.input.source);
  for (const u of [-7, -6, -3, 0, 3, 6, 8]) assert.equal(model.frame({ u }).read.area, (u * u) / 4);
  const [xs, ys] = affineBounds(model);
  assert.ok(xs[0] < -4 && xs[1] > 4 && ys[0] < -8 && ys[1] > 8);
  const changing = affineModel({ ...source, triangle: true, lines: [{ m: [0, 1], b: 3 }] });
  assert.equal(changing.frame({ u: 0 }).read.area, undefined);
  assert.deepEqual(sceneAffinity(q), { method: "compose_scene", protocol: "affine", kind: "triangle" });
  assert.equal(sceneAffinity("沿用上图，截距能拖成负值吗？", { priorQuery: q })?.kind, "triangle");
  assert.equal(
    sceneAffinity("沿用上图，截距能拖成负值吗？", { priorQuery: q, editing: true })?.method,
    "revise_scene",
  );
  assert.equal(sceneAffinity("截距能取负值吗？", { priorQuery: q }), null);
});
