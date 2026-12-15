import test from "node:test";
import assert from "node:assert/strict";
import { routeLesson } from "./route-motion.mjs";
import { routeReading } from "../labs/route-motion.mjs";
import { verifyConcept } from "./experiment-probes.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { offlineDefinition } from "./scene-intent.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
test("有向分段路程与匀变速换向，包含未刹停、刚刹停和已静止", () => {
  for (const [q, d, x] of [
    ["往北走4米，向南走9米，再向北2米，路程和位移是多少？", 15, -3],
    ["速度从-6 m/s在8 s内均匀变到2 m/s，求路程位移", 20, -16],
    ["速度从6 m/s在8 s内均匀变到-2 m/s，求路程位移", 20, 16],
    ["车速12 m/s，以3 m/s²匀减速刹停，求2 s内位移", 18, 18],
    ["车速12 m/s，以3 m/s²匀减速刹停，求4 s内位移", 24, 24],
    ["车速12 m/s，以3 m/s²匀减速刹停，求7 s内位移", 24, 24],
  ]) {
    const lesson = routeLesson(q);
    assert.ok(verifyConcept(lesson).checked, q);
    const { defaults: p, input, kind } = lesson;
    const m = routeReading(p, input);
    assert.deepEqual([m.distance, m.displacement], [d, x]);
    let last = 0;
    for (let travelPercent = 0; travelPercent <= 100; travelPercent += 0.5) {
      const parameters = { travelPercent };
      const measurements = routeReading(parameters, input);
      assert.ok(measurements.distance >= last - 1e-10);
      assert.ok(verifyExperiment({ kind, input, parameters, measurements }).ok);
      last = measurements.distance;
    }
    assert.equal(
      verifyExperiment({ kind, input, parameters: p, measurements: { ...m, displacement: x + 1 } }).ok,
      false,
    );
  }
  for (const q of [
    "向东走5米再往北走12米，位移呢？",
    "东3米西2米，反复多次，求路程",
    "往西2千米，往东5米，求位移",
    "速度从1米每秒匀加速，位移多少？",
  ])
    assert.equal(routeLesson(q), undefined, q);
});
test("串并联切换和断路时，电源功率等于两支路之和，错误功率拒绝入库", () => {
  const defaults = { supply: 9, ohmsA: 2, ohmsB: 7, parallel: 0, removedA: 0, removedB: 0 };
  assert.equal(verifyConcept({ kind: "lamps", defaults, input: {} }).samples, 9);
  const measurements = circuitReadings(defaults);
  assert.equal(measurements.totalCurrent, 1);
  assert.equal(
    verifyExperiment({
      kind: "lamps",
      parameters: defaults,
      measurements: { ...measurements, powerA: 7, powerB: 2 },
    }).ok,
    false,
  );
});
test("文字解释遵守定义域，不把广义积分的柯西主值当作普通积分值", () => {
  assert.match(offlineDefinition("只用文字说明1/x在[-3,3]上的广义积分"), /发散.*柯西主值/);
  assert.match(offlineDefinition("只用文字说明常函数f(x)=-9的导数"), /差商/);
  for (const q of ["1/x在[1,2]上的积分", "f(x)=3x求导", "f(x)=3+sin(x)导数", "1/x²在[-1,1]广义积分"])
    assert.equal(offlineDefinition(q), undefined);
});
