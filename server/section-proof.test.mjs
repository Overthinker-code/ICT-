import { test } from "node:test";
import assert from "node:assert/strict";
import { boxSection } from "../math-mcp/geometry.mjs";
import { verifyExperiment } from "./experiment-verification.mjs";
import { narrationGuide } from "./scene-narration.mjs";

const p = { width: 2, depth: 2, height: 2, nx: 1, ny: 1, nz: 1, offset: 3 };
function check(parameters) {
  const { section, measurements } = boxSection(parameters);
  const report = verifyExperiment({ kind: "solid_section", parameters, section, measurements });
  assert.ok(report.ok, JSON.stringify(report.issues));
  return report;
}
test("截面正多边形判据同时需要边长及转角，不能从六个共圆点推出", () => {
  const report = check(p);
  const { sideSquared, turnCos, regular, allEdgeMidpoints, sweep } = report.polygon;
  assert.deepEqual(sweep, { offsets: [0, 2, 4, 6], at: [1, 3, 3, 1], between: [3, 6, 3] });
  assert.ok(regular && allEdgeMidpoints);
  assert.deepEqual(sideSquared, Array(6).fill(2));
  assert.deepEqual(turnCos, Array(6).fill(0.5));
  const guide = narrationGuide({ type: "solid_section", verification: report });
  assert.match(guide, /转角余弦/);
  const unequal = check({ ...p, offset: 2.5 }).polygon;
  assert.equal(unequal.vertices.length, 6);
  assert.equal(unequal.regular, false);
  assert.equal(unequal.allEdgeMidpoints, false);
  assert.equal(new Set(unequal.sideSquared).size, 2);
  assert.deepEqual(unequal.turnCos, Array(6).fill(0.5));
});
test("带符号的法向量、共面棱和重合顶点均独立对照棱交法", () => {
  for (const [nx, ny, nz] of [
    [-1, 2, -3],
    [0, 0, 1],
    [1, 0, -1],
    [2, 1, 1],
    [2, -1, 0],
    [2, 4, 1],
  ]) {
    for (const [width, depth, height] of [
      [8, 4, 2],
      [5, 2, 7],
      [1, 1, 1],
    ]) {
      const base = { nx, ny, nz, width, depth, height };
      const { offsets, at, between } = check({ ...base, offset: 0 }).polygon.sweep;
      const count = (offset) => boxSection({ ...base, offset }).section.length;
      offsets.forEach((d, i) => {
        assert.equal(at[i], count(d));
        if (i) {
          for (const t of [0.1, 0.43, 0.87])
            assert.equal(between[i - 1], count(offsets[i - 1] + t * (d - offsets[i - 1])));
        }
      });
    }
  }
});
test("端点和空截面不附多边形断言，错误顶点不能流入讲解", () => {
  for (const offset of [0, 6, 7, -1]) assert.equal(check({ ...p, offset }).polygon.regular, undefined);
  const { section, measurements } = boxSection(p);
  section[0][1] += 0.1;
  const rejected = verifyExperiment({ kind: "solid_section", parameters: p, measurements, section });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.polygon, undefined);
});
