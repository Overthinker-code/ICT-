import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCaptions } from "../labs/stage-captions.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { readConceptScene } from "./concept-artifact.mjs";

const spec = {
  title: "探针偏移量",
  unit: "cm",
  driver: "t",
  controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: 4, step: 0.5, value: 2 }],
  values: [{ key: "bias", expr: "(t-2)/3" }],
  points: [
    { id: "A", x: 0, y: 2 },
    { id: "B", x: "t+1", y: "bias", drag: "t" },
  ],
  objects: [
    { type: "arrow", from: "A", to: "B", label: "偏差", readout: "bias" },
    { type: "block", at: "B", label: "探针", readout: "bias", w: 0.4, h: 0.4 },
    { type: "point", at: "A", label: "原点", readout: "@xy" },
  ],
  readings: [{ key: "other", label: "偏差平方", expr: "bias^2", unit: "cm²" }],
};

test("declared computed captions follow every frame, without adding a reading, markup or guessed units", () => {
  const original = structuredClone(spec);
  const result = composeStage(spec);
  assert.ok(result.html, result.summary);
  const prior = { ...readConceptScene(result.html), version: result.scene.version, state: { t: 1 } };
  assert.deepEqual(spec, original);
  assert.equal(prior.input.readings.length, 1);
  const model = stageCompiler(prior.input);
  for (const [t, shown] of [
    [1, "−0.33"],
    [2, "0"],
    [4, "0.67"],
    [1, "−0.33"],
  ]) {
    const frame = model.frame({ t });
    assert.deepEqual(
      frame.objects.map((o) => o.label),
      ["偏差 = " + shown, "探针 = " + shown, "原点 (0, 2)"],
    );
    assert.deepEqual(frame.measurements, { other: ((t - 2) / 3) ** 2 });
    assert.equal(frame.points.B.y, (t - 2) / 3);
  }
  const revised = reviseStage(prior, { version: prior.version, values: [{ key: "bias", expr: "t-2" }] });
  assert.ok(revised.html, revised.summary);
  const next = readConceptScene(revised.html);
  assert.equal(next.defaults.t, 1);
  assert.equal(stageCompiler(next.input).frame().objects[0].label, "偏差 = −1");
  assert.equal(model.frame({ t: 1 }).objects[0].label, "偏差 = −0.33");
});

test("declared readings still win and implicit fixed labels never acquire a scalar", () => {
  const lab = stageLab({ ...spec, readings: [{ key: "offset", label: "偏差", expr: "(bias)", unit: "cm" }] });
  assert.equal(lab.input.objects[0].readout, "offset");
  assert.equal(stageCompiler(lab.input).frame({ t: 4 }).objects[0].label, "偏差 = 0.67 cm");
  const bind = stageCaptions(spec);
  assert.equal(bind({ label: "bias=4" })({ bias: 7 }), "bias=4");
  assert.equal(bind({ label: "时间", readout: "t" })({ t: 3 }), "时间 = 3 s");
  for (const label of [undefined, "", " ", "bias=4 cm", "20%"])
    assert.throws(() => bind({ readout: "bias", label }), /readout/);
  assert.throws(
    () =>
      stageLab({
        ...spec,
        readings: [
          { key: "a", expr: "(bias)" },
          { key: "b", expr: "bias" },
        ],
      }),
    /readout/,
  );
  assert.throws(
    () => stageCaptions({ ...spec, values: [...spec.values, ...spec.values] })(spec.objects[0]),
    /readout/,
  );
});

test("only exact declared own numeric frame properties are eligible", () => {
  const bind = stageCaptions(spec);
  for (const readout of ["unknown", "bias+1", "bias.x", "B_x", "A", "bias()", "@xx", " pi ", ""])
    assert.throws(() => bind({ label: "偏差", readout }), /readout/);
  for (const key of [
    "e",
    "pi",
    "NaN",
    "Infinity",
    "constructor",
    "toString",
    "prototype",
    "__proto__",
    "1",
    "a.b",
  ]) {
    const f = stageCaptions({ ...spec, values: [{ key, expr: 1 }] });
    assert.throws(() => f({ label: "偏差", readout: key }), /readout/);
  }
  const draw = bind(spec.objects[0]);
  let reads = 0;
  for (const state of [
    Object.create({ bias: 2 }),
    {
      get bias() {
        reads++;
        return 3;
      },
    },
    { bias: Infinity },
    { bias: "1" },
    { bias: null },
    {},
  ])
    assert.throws(() => draw(state), /readout/);
  assert.equal(reads, 0);
  assert.throws(() => stageLab({ ...spec, values: [{ key: "bias", expr: "missing" }] }));
});

test("口播范围使用与读数相同的精度，保留实际端点", async () => {
  const { stageOpening } = await import("./stage-evidence.mjs");
  const input = {
    driver: "t",
    controls: [{ key: "t", label: "时间", unit: "s", min: 0, max: Math.PI }],
    readings: [{ key: "y", label: "位移", unit: "m" }],
    stops: [{ set: { t: 0 }, event: { key: "y", op: "min", value: 0 } }],
  };
  assert.match(stageOpening(input, {}), /从 0s 到 约 3\.14s/);
  assert.match(stageOpening(input, { displayQuestion: "保留四位小数" }), /3\.1416s/);
  assert.equal(input.controls[0].max, Math.PI);
});
