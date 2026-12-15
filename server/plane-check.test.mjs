import test from "node:test";
import assert from "node:assert/strict";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { verifyExperiment, verifyToolExperiment } from "./experiment-verification.mjs";
import { currentObservation } from "./lab-replay.mjs";

function exercise(kind, parameters, undefinedKeys = []) {
  const { measurements } = evaluateDomain(kind, parameters, {});
  const scene = { type: kind, parameters, inputs: {} };
  const report = verifyToolExperiment("math", { scene, measurements });
  assert.ok(report?.ok && report.checked, JSON.stringify(report));
  for (const key of [...Object.keys(measurements), ...undefinedKeys]) {
    const wrong = { ...measurements, [key]: (measurements[key] ?? 0) + 0.1 };
    assert.equal(verifyExperiment({ kind, parameters, measurements: wrong }).ok, false, key);
  }
  const item = {
    parameter_keys: JSON.stringify(Object.keys(parameters)),
    server: "math",
    scene: JSON.stringify(scene),
    defaults: JSON.stringify(parameters),
    measurements: JSON.stringify(measurements),
  };
  const copy = currentObservation(item, { values: parameters, measurements: { sum: -200, norm: -300 } });
  assert.deepEqual(copy.measurements, measurements);
  assert.equal(copy.verification.checked, true);
}

test("水平、竖直、圆形与高偏心率椭圆的焦半径逐项复核", () => {
  for (const [rx, ry] of [
    [5, 3],
    [3, 5],
    [1, 1],
    [100, 0.1],
  ])
    for (const angle of [0, 32.5, 90, 180, 270, 360]) exercise("ellipse_foci", { rx, ry, angle });
});
test("复数旋转逆变换、零向量与主辐角边界", () => {
  for (const [ux, uy, vx, vy] of [
    [2, 3, 4, 5],
    [0, 0, 1, 2],
    [0, 0, 0, 0],
    [3, 4, 0, 0],
    [1, 0, -3, 0],
    [30, -30, 30, 30],
  ]) {
    const missing = [];
    if (!ux && !uy) missing.push("argument");
    if (!vx && !vy) missing.push("projection");
    if (missing.length) missing.push("between");
    for (const angle of [-720, -180, -90, -45, 0, 30, 90, 180, 720])
      exercise("vector_complex", { ux, uy, vx, vy, angle }, missing);
  }
});
