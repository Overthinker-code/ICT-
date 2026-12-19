import test from "node:test";
import assert from "node:assert/strict";
import { canVerify, currentObservation, withSampleControls } from "./lab-replay.mjs";

const legacy = {
  server: "math",
  html: '<canvas id="plot"></canvas>',
  scene: JSON.stringify({
    type: "sample_statistics",
    parameters: { item: 2, bins: 2 },
    inputs: { values: [10, 4, 10, 8] },
  }),
  defaults: '{"bins":2,"item":2}',
  parameter_keys: '["bins","item"]',
  preference_keys: "[]",
  measurements: '{"mean":8}',
  quantities: "{}",
};

test("旧样本画布按行号恢复可拖动的值，原档、偏好与输入序列均不改写", () => {
  const base = structuredClone(legacy);
  const next = withSampleControls(legacy);
  assert.deepEqual(legacy, base);
  assert.equal(withSampleControls(next), next);
  assert.equal(next.preference_keys, base.preference_keys);
  assert.equal(JSON.parse(next.defaults).value, 4);
  assert.ok(JSON.parse(next.parameter_keys).includes("value"));
  assert.ok(JSON.parse(next.measurement_keys).includes("iqr"));
  assert.equal(next.scene, legacy.scene);
  assert.ok(canVerify(next));
  const reading = currentObservation(next, {
    values: { bins: 2, item: 3, value: 18, stale: 200 },
    measurements: { mean: 0, selected: -1 },
  });
  assert.equal(reading.verification.checked, true);
  assert.deepEqual(reading.values, { bins: 2, item: 3, value: 18 });
  assert.equal(reading.measurements.mean, 10);
  assert.equal(reading.measurements.median, 9);
  assert.equal(reading.measurements.selected, 18);
  assert.equal(reading.measurements.sampleSize, 4);
  const oldSelection = currentObservation(next, { values: { item: 4 } });
  assert.equal(oldSelection.measurements.mean, 8);
  assert.equal(oldSelection.measurements.selected, 8);
  for (const values of [{ item: 0 }, { item: 5 }, { item: 1.2 }, { value: 1e9 }])
    assert.throws(
      () => currentObservation(next, { values }),
      (e) => e.status === 422,
    );
});

test("配对数据不获得改值权限，回归读数在服务端重算", () => {
  const other = {
    ...legacy,
    scene: JSON.stringify({
      type: "sample_statistics",
      parameters: { item: 1, bins: 2 },
      inputs: {
        points: [
          [1, 3],
          [2, 5],
          [3, 7],
        ],
      },
    }),
  };
  assert.equal(withSampleControls(other), other);
  const obs = currentObservation(other, { values: { item: 1, value: 99 } });
  assert.ok(!Object.hasOwn(obs.values, "value"));
  assert.equal(obs.measurements.mean, 5);
  assert.ok(obs.verification.checked);
});
