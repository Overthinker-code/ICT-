import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { stageCaptions } from "../labs/stage-captions.mjs";
import { stageLab } from "./stage-tool.mjs";

const ramp = {
  title: "动图关键帧",
  driver: "s",
  controls: [{ key: "s", value: 0, min: 0, max: 30, step: 1, discrete: true, label: "帧", unit: "帧" }],
  points: [{ id: "O", x: "s", y: 0 }],
  values: [{ key: "alpha", expr: "min(1,s/20)" }],
  objects: [
    {
      type: "block",
      at: "O",
      label: "可见度",
      tone: "blue",
      texture: "landscape",
      fill: "alpha",
      readout: "visible",
      w: 13,
      h: 8,
    },
  ],
  readings: [{ key: "visible", label: "可见度", expr: "alpha*100", unit: "%" }],
};
test("texture strength, caption and measured percentage use the same bounded frame", () => {
  const lab = stageLab(ramp);
  const m = stageCompiler(lab.input);
  for (let s = 0; s <= 30; s++) {
    const shot = m.frame({ s }),
      obj = shot.objects[0];
    assert.equal(obj.texture, "landscape");
    assert.equal(obj.fill, Math.min(1, s / 20));
    assert.equal(obj.label, "可见度 = " + Math.min(s * 5, 100) + "%");
    assert.equal(obj.fill * 100, shot.measurements.visible);
  }
});
test("objects without opacity or level support cannot silently consume varying fill", () => {
  for (const mix of [
    { type: "lens", texture: undefined },
    { type: "pin", texture: undefined },
    { texture: "data:ignored" },
    { fill: 1.1 },
    { readout: "notHere" },
  ]) {
    assert.throws(() => stageLab({ ...ramp, objects: [{ ...ramp.objects[0], ...mix }] }));
  }
});
test("live labels bind unambiguous measurements, fixed values stay fixed", () => {
  const input = {
    controls: [{ key: "p", value: 10, unit: "%" }],
    readings: [{ key: "T", unit: "N" }],
    objects: [{ type: "arrow", label: "10%" }],
  };
  const f = stageCaptions(input),
    state = { p: 40, T: 4.5 };
  for (const [item, label] of [
    [{ at: "P", label: "P (−3, 2)" }, "P (1, −2)"],
    [{ at: "P", readout: "@xy", label: "Q" }, "Q (1, −2)"],
    [{ label: "T=12 N" }, "T = 4.5 N"],
    [{ label: "T=12 s" }, "T=12 s"],
    [input.objects[0], "40%"],
    [{ label: "参考 10%" }, "参考 10%"],
  ])
    assert.equal(f(item)(state, { P: { x: 1, y: -2 } }), label);
  assert.throws(() => f({ readout: "@xy", type: "arrow" }));
  assert.throws(() => f({ readout: "T", label: "T=4 m" }));
  input.objects.push({ type: "arrow", label: "20%" });
  assert.equal(stageCaptions(input)(input.objects[0])(state), "10%");
});
