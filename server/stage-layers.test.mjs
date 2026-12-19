import { test } from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { displayRGB } from "../labs/stage-layers-model.mjs";
import { compileLayers, verifyLayers } from "./stage-layers.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { reviseStage } from "./stage-revision.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { readConceptScene } from "./concept-artifact.mjs";
const raw = {
  background: [0, 0, 0],
  layers: [
    { label: "C", rgb: [0, 1, 1], alpha: 0.6 },
    { label: "M", rgb: [1, 0, 1], alpha: 0.3 },
  ],
};
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-13, [x, y].join(" vs "));
test("color composition: a partly visible lower sheet is neither opaque nor absent", () => {
  const r = composeStage({ title: "底色与叠放", layers: raw });
  assert.ok(r.verification.checked);
  const {
    experiments: [a, b],
  } = r.verified.evidence.layers;
  close(a.backgroundWeight, 0.28);
  a.result.forEach((c, i) => close(c, [0.3, 0.42, 0.72][i]));
  b.result.forEach((c, i) => close(c, [0.12, 0.6, 0.72][i]));
  assert.equal(displayRGB([0, 0.5, 1]), "rgb(0,188,255)");
  const original = readConceptScene(r.html);
  const prior = { ...original, version: "new", state: { alpha0: 0.1, alpha1: 0.55, order: 1 } };
  const revised = reviseStage(prior, { version: "new", layers: { background: [1, 1, 1] } });
  assert.deepEqual(readConceptScene(revised.html).defaults, prior.state);
  assert.deepEqual(original.input.layers.source.background, [0, 0, 0]);
  assert.equal(reviseStage(prior, { version: "new", layers: { order: [1, 1] } }).error, true);
});
test("for every ordering and edge opacity the independent transmittance expansion matches front-over-back blending", () => {
  const input = stageLab({
    layers: {
      ...raw,
      background: [0.2, 0.5, 0.87],
      layers: [
        ...raw.layers,
        { label: "Y", rgb: [1, 1, 0], alpha: 0.4 },
        { label: "K", rgb: [0, 0, 0], alpha: 1 },
      ],
    },
  }).input;
  const m = stageCompiler(input);
  assert.equal(input.layers.orders.length, 24);
  const samples = [0, 0.34, 1];
  for (let order = 0; order < 24; order++) {
    for (const alpha0 of samples)
      for (const alpha1 of samples)
        for (const alpha2 of samples)
          for (const alpha3 of samples) {
            const frame = m.frame({ order, alpha0, alpha1, alpha2, alpha3 });
            verifyLayers(input.layers, frame);
            const { weight0: a, weight1: b, weight2: c, weight3: d, background } = frame.measurements;
            close(a + b + c + d + background, 1);
          }
  }
  const bad = m.frame();
  bad.measurements.blue = 0.87;
  assert.throws(() => verifyLayers(input.layers, bad));
});
test("no accidental switch to gamma correction, hidden channels or spectral filters", () => {
  const q = "黑底上两张半透明图层普通叠加，想换序看重叠处线性 RGB 值";
  assert.equal(sceneAffinity(q).protocol, "layers");
  assert.notEqual(sceneAffinity("按光谱计算滤光片的叠加。" + q)?.protocol, "layers");
  for (const patch of [
    { background: [8, 4, 255] },
    { background: [NaN, 0, 1] },
    { order: [1, 2] },
    { result: [1, 1, 1] },
    { layers: [raw.layers[0], raw.layers[0]] },
  ])
    assert.throws(() => compileLayers({ ...raw, ...patch }));
});
