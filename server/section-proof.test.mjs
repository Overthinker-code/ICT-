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
      const { sweep: { offsets, at, between }, critical } = check({ ...base, offset: 0 }).polygon;
      const count = (offset) => boxSection({ ...base, offset }).section.length;
      offsets.forEach((d, i) => {
        assert.equal(at[i], count(d));
        const cut = critical[i];
        assert.equal(cut.d, d);
        const actual = boxSection({ ...base, offset: d }).section;
        assert.equal(cut.vertices.length, actual.length);
        const near = (x, y) => x.every((v, k) => Math.abs(v - y[k]) < 1e-10);
        const positions = cut.vertices.map(v => actual.findIndex(w => near(v, w)));
        assert.ok(!positions.includes(-1) && new Set(positions).size === actual.length);
        for (const [j, relation] of cut.sides.entries()) {
          const next = (j + 1) % positions.length;
          assert.ok([1, actual.length - 1].includes(Math.abs(positions[j] - positions[next])));
          const a = cut.vertices[j], b = cut.vertices[next];
          const changed = a.filter((x, k) => x !== b[k]).length;
          if (relation === "原体棱") assert.equal(changed, 1);
          if (relation === "面对角线") assert.equal(changed, 2);
        }
        if (i) {
          for (const t of [0.1, 0.43, 0.87])
            assert.equal(between[i - 1], count(offsets[i - 1] + t * (d - offsets[i - 1])));
        }
      });
    }
  }
});

test("截面相邻的原顶点不一定共棱，临界三角形有三条面对角线", () => {
  const { critical, corners, sides } = check({
    width: 6, depth: 4, height: 3, nx: 2, ny: 3, nz: 4, offset: 12,
  }).polygon;
  assert.deepEqual(critical[1].vertices.map(v => v.join(",")).sort(), ["0,0,3","0,4,0","6,0,0"]);
  assert.deepEqual(corners, [1, 2, 3]);
  assert.deepEqual(sides, Array(3).fill("面对角线"));
  for (const state of critical.slice(1, 3)) assert.deepEqual(state.sides, sides);
  for (const endpoint of [critical[0], critical.at(-1)]) assert.deepEqual(endpoint.sides, []);
  const middle = check(p).polygon;
  assert.deepEqual(middle.corners, []);
  assert.deepEqual(middle.sides, Array(6).fill("面内线段"));
});

test("过整面的边界仅含原棱，沿对角面截取时原棱与面对角线交替", () => {
  const face = check({ ...p, nx: 0, ny: 0, offset: 0 }).polygon;
  for (const state of face.critical) assert.deepEqual(state.sides, Array(4).fill("原体棱"));
  const diagonal = check({ ...p, ny: -1, nz: 0, offset: 0 }).polygon.critical;
  assert.deepEqual(diagonal[0].sides, ["原体棱"]);
  assert.deepEqual(diagonal[2].sides, ["原体棱"]);
  const loop = diagonal[1].sides;
  assert.equal(loop.length, 4);
  assert.equal(loop.filter(s => s === "面对角线").length, 2);
  assert.ok(loop.every((s, i) => s !== loop[(i + 1) % loop.length]));
});

test("临近顶点仍保留棱内坐标，极小法向量等比缩放不改变邻接", () => {
  const near = check({ ...p, offset: 2 - 1e-13 }).polygon;
  assert.deepEqual(near.corners, []);
  assert.ok(near.vertices.every(point => Math.max(...point) < 2));
  const scaled = check({ ...p, nx: 1e-18, ny: 1e-18, nz: 1e-18, offset: 3e-18 }).polygon;
  const shape = states => states.map(({ vertices, corners, sides }) => ({ vertices, corners, sides }));
  assert.deepEqual(shape(scaled.critical), shape(check(p).polygon.critical));
});
test("端点和空截面不附多边形断言，错误顶点不能流入讲解", () => {
  for (const offset of [0, 6, 7, -1]) assert.equal(check({ ...p, offset }).polygon.regular, undefined);
  const { section, measurements } = boxSection(p);
  section[0][1] += 0.1;
  const rejected = verifyExperiment({ kind: "solid_section", parameters: p, measurements, section });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.polygon, undefined);
});
