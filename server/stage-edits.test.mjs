import { test } from "node:test";
import assert from "node:assert/strict";
import { editObjects } from "./stage-edits.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
import { reviseStage, editGuide } from "./stage-revision.mjs";
const rig = {
  title: "探针与负载",
  unit: "m",
  controls: [{ key: "z", value: 1, min: -3, max: 4, step: 0.5, label: "端点高度", unit: "m" }],
  points: [
    { id: "O", x: 0, y: 0 },
    { id: "A", x: 3, y: "z", drag: "z" },
    { id: "B", x: 4, y: "z" },
  ],
  objects: [
    { type: "point", at: "O", label: "原点" },
    { type: "point", at: "A", label: "取样点(3,1)" },
    { type: "arrow", from: "O", to: "A", label: "T=12 N" },
    { type: "arrow", from: "A", to: "B", label: "距离", readout: "L" },
  ],
  readings: [
    { key: "T", expr: "12+z", label: "负载", unit: "N" },
    { key: "L", distance: ["A", "B"], label: "距离", unit: "m" },
  ],
};
test("修改后按锚点复用对象，同向重复线不叠加，位置与读数同帧更新", () => {
  const result = composeStage(rig);
  assert.ok(result.html, result.summary);
  const prior = { ...readConceptScene(result.html), version: result.scene.version, state: { z: -1.5 } };
  assert.match(editGuide(prior), /"index":3/);
  const revision = reviseStage(prior, {
    version: prior.version,
    objects: rig.objects,
    readings: [{ key: "T", expr: "18+z" }],
    points: [{ id: "A", x: 2 }],
  });
  assert.ok(revision.html, revision.summary);
  const scene = readConceptScene(revision.html);
  assert.equal(scene.input.objects.length, 4);
  assert.equal(scene.defaults.z, -1.5);
  const model = stageCompiler(scene.input);
  for (let z = -3; z <= 4; z += 0.5) {
    const f = model.frame({ z });
    assert.deepEqual(
      f.objects.map((o) => o.label),
      ["原点", "取样点(2, " + String(z).replace("-", "−") + ")", "T = " + (18 + z) + " N", "距离 = 2 m"],
    );
    assert.equal(f.measurements.T, 18 + z);
  }
  assert.equal(prior.input.objects[1].label, "取样点(3,1)");
});
test("新增、删除和替换按旧位置定位，不静默改变同心图形的半径", () => {
  const a = { type: "circle", at: "A", r: 1 },
    b = { ...a, r: 2 };
  assert.throws(() => editObjects([a], [b]));
  assert.deepEqual(editObjects([a], [{ ...b, append: true }]), [a, b]);
  assert.throws(() => editObjects([a, b], [a]));
  assert.deepEqual(
    editObjects(
      [a, b],
      [
        { index: 0, remove: true },
        { index: 1, tone: "rose" },
      ],
    ),
    [{ ...b, tone: "rose" }],
  );
  assert.deepEqual(editObjects([a], [{ index: 0, type: "line", from: "A", to: "B" }]), [
    { type: "line", from: "A", to: "B" },
  ]);
  for (const bad of [
    [{ index: -1 }],
    [{ index: 0, append: true }],
    [{ remove: true }],
    [{ index: 1 }],
    [{ index: 0 }, { ...a }],
    [null],
  ])
    assert.throws(() => editObjects([a], bad));
});
test("单一百分比控件可迁移一致的比例箭头，比较基准、冲突单位不被误改", () => {
  const make = (label, ctrl = []) => {
    const arg = structuredClone(rig);
    arg.controls.push(
      { key: "rate", min: 1, max: 100, step: 1, value: 20, label: "占比", unit: "%" },
      ...ctrl,
    );
    arg.objects[2].label = label;
    arg.readings.push({ key: "share", expr: "rate/100", label: "比例", unit: "" });
    return stageCompiler({ ...arg, driver: "z" }).frame({
      z: 2,
      rate: 25,
      ...Object.fromEntries(ctrl.map((c) => [c.key, c.value])),
    }).objects[2].label;
  };
  assert.equal(make("20%"), "25%");
  assert.equal(make("基准20%"), "基准20%");
  assert.equal(make("20%", [{ key: "r2", min: 0, max: 60, value: 20, unit: "%" }]), "20%");
  assert.equal(make("T=12 kN"), "T=12 kN");
});
test("未声明的量、错位的坐标与不一致的单位都被拒绝", () => {
  for (const data of [
    { readout: "constructor" },
    { readout: "___" },
    { readout: "@xy" },
    { readout: "T", label: "T=1 kg" },
  ]) {
    const tmp = structuredClone(rig);
    Object.assign(tmp.objects[2], data);
    assert.throws(() => stageLab(tmp));
  }
});
