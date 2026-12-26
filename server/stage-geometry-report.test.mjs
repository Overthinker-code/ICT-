import test from "node:test";
import assert from "node:assert/strict";
import { composeStage } from "./stage-tool.mjs";
import { geometryWitnesses } from "./stage-geometry-report.mjs";

function example(coords, objects, value = 1) {
  return {
    title: "结构观测",
    unit: "cm",
    driver: "u",
    controls: [{ key: "u", label: "位移", min: 0, max: 4, value }],
    points: Object.entries(coords).map(([id, [x, y]]) => ({ id, x, y })),
    objects,
    readings: [{ key: "q", label: "观测", expr: "u" }],
  };
}
function compile(scene) {
  const artifact = composeStage(scene);
  assert.ok(artifact.verified, artifact.summary);
  return artifact.verified;
}
const raw = (s) => ({ stage: s, controls: s.controls, driver: s.driver });
const area = (...points) => ({ type: "area", points });
const line = (from, to) => ({ type: "line", from, to });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " ≠ " + b);

test("选择非退化的同一帧，保留原物件编号并跳过隐藏对象和箭头", () => {
  const spec = example(
    { A: [0, 0], B: ["u", 0], C: ["u", 3], D: [0, 3] },
    [
      { type: "arrow", from: "A", to: "B" },
      { type: "circle", at: "C", r: 1, show: 0 },
      area("A", "B", "C", "D"),
    ],
    0,
  );
  const v = compile(spec);
  v.values.q.value = 999;
  const before = structuredClone(v);
  const g = geometryWitnesses(v);
  assert.deepEqual(v, before);
  assert.ok(g.set.u > 0 && g.set.u < 4);
  assert.equal(g.readings.q, g.set.u);
  assert.equal(g.unit, "cm");
  assert.deepEqual(g.polygons, [
    { i: 2, corners: 4, area: 3 * g.set.u, box: [0, 0, g.set.u, 3], rectangle: true, square: false },
  ]);
  assert.equal(g.circles, undefined);
  assert.equal(g.segments, undefined);
});

test("菱形和旋转正方形按相邻边判定，合并重复闭合点和共线顶点", () => {
  const s = example({ A: [0, 1], B: [0.5, 1.5], C: [1, 2], D: [2, 1], E: [1, 0], F: [3, 1] }, [
    area("A", "B", "C", "D", "E", "A"),
    area("A", "C", "F", "E"),
    area("A", "D", "E", "C"),
  ]);
  const [square, skew, crossed] = geometryWitnesses(raw(s)).polygons;
  assert.deepEqual(square, { i: 0, corners: 4, area: 2, box: [0, 0, 2, 2], rectangle: true, square: true });
  assert.equal(skew.rectangle, false);
  assert.equal(skew.square, false);
  assert.equal(crossed.crossed, true);
  assert.equal(crossed.area, null);
});

test("平移到远离原点处的单位图形保留尺寸，零长线段不编造方向", () => {
  const a = 998877661;
  const s = example({ A: [a, a], B: [a + 1, a], C: [a + 1, a + 1], D: [a, a + 1] }, [
    area("A", "B", "C", "D"),
    line("A", "A"),
  ]);
  const g = geometryWitnesses(raw(s));
  assert.deepEqual(g.polygons[0].box, [a, a, a + 1, a + 1]);
  assert.equal(g.polygons[0].area, 1);
  assert.equal(g.segments[0].deg, null);
});

test("贝壳形凹多边形沿边界测面积，不能用包围盒代替", () => {
  const s = example({ A: [0, 0], B: [3, 0], C: [3, 2], D: [2, 1], E: [0, 2] }, [
    area("A", "B", "C", "D", "E"),
  ]);
  const [p] = geometryWitnesses(raw(s)).polygons;
  assert.equal(p.corners, 5);
  assert.equal(p.area, 4.5);
  assert.equal(p.rectangle, false);
});

test("半透明块按中心旋转，射线从块内到边界外，实际非零间隙保留", () => {
  const s = example({ A: ["u", 2], P: [1, 2], Q: [4, 6] }, [
    { type: "block", at: "A", w: 4, h: 2, angle: "pi/2", fill: 0.4 },
    { type: "ray", from: "P", to: "Q" },
  ]);
  const g = geometryWitnesses(compile(s));
  assert.deepEqual(g.solids[0], { i: 0, type: "block", box: [0, 0, 2, 4], deg: 90 });
  assert.deepEqual(g.segments[0].from, [1, 2]);
  assert.equal(g.segments[0].length, 5);
  close(g.segments[0].deg, (Math.atan2(4, 3) * 180) / Math.PI);
  assert.deepEqual(g.ends[0], { i: 1, end: "from", nearest: 0, gap: 1, inside: true });
  close(g.ends[1].gap, Math.sqrt(8));
});

test("敞口容器没有上盖，入口中央与侧壁存在真实间隙", () => {
  const s = example({ A: [0, 0], P: [0, 1], Q: [1, 0] }, [
    { type: "tank", at: "A", w: 2, h: 2, fill: "u/4" },
    line("P", "Q"),
  ]);
  const g = geometryWitnesses(compile(s));
  assert.deepEqual(g.solids[0], { i: 0, type: "tank", box: [-1, -1, 1, 1], fill: 0.25 });
  assert.equal(g.ends.find((e) => e.end === "from").gap, 1);
  assert.equal(g.ends.find((e) => e.end === "to").gap, 0);
});

test("接触使用有限线段，延长线上的点不算相接", () => {
  const s = example({ A: [0, 0], B: [2, 0], C: [3, 0], D: [1, 0] }, [line("A", "B"), line("C", "D")]);
  const g = geometryWitnesses(raw(s));
  assert.equal(g.ends.find((e) => e.i === 1 && e.end === "from").gap, 1);
  assert.equal(g.ends.find((e) => e.i === 1 && e.end === "to").gap, 0);
});

test("圆与多边形根据真实物件测重叠面积，拒绝采信图名或重复标签", () => {
  const s = example({ A: [0, -3], B: [3, -3], C: [3, 3], D: [0, 3], E: [0, 0] }, [
    { ...area("A", "B", "C", "D"), label: "忽略实际图形" },
    { type: "circle", at: "E", r: "(u+1)/2", label: "半径三百" },
  ]);
  const g = geometryWitnesses(compile(s));
  assert.deepEqual(g.circles, [{ i: 1, center: [0, 0], r: 1 }]);
  close(g.overlaps[0].area, Math.PI / 2);
  assert.doesNotMatch(JSON.stringify(g), /忽略|三百/);
});

test("曲线给出端点与采样包围盒，零接触位于曲线内部", () => {
  const s = example({ A: [0, 0], B: [0, -1] }, [
    { type: "curve", param: "v", min: -1, max: 1, x: "v", y: "v^2" },
    line("A", "B"),
  ]);
  const g = geometryWitnesses(raw(s));
  assert.deepEqual(g.curves, [{ i: 0, from: [-1, 1], to: [1, 1], box: [-1, 0, 1, 1] }]);
  assert.equal(g.ends.find((e) => e.end === "from").gap, 0);
});

test("尺寸上限明确告知省略，无效、未核实及无几何的场景不生成证据", () => {
  const s = example(
    { A: [0, 0], B: [4, 3] },
    Array.from({ length: 64 }, () => line("A", "B")),
  );
  const g = geometryWitnesses(raw(s));
  assert.ok(JSON.stringify(g).length <= 2300 && g.omitted && g.segments.length > 0);
  assert.equal(geometryWitnesses(null), undefined);
  assert.equal(geometryWitnesses({ ...raw(s), verification: { checked: false, ok: true } }), undefined);
  assert.equal(geometryWitnesses(raw({ ...s, objects: [line("A", "X")] })), undefined);
  assert.equal(geometryWitnesses(raw({ ...s, objects: [{ type: "arrow", from: "A", to: "B" }] })), undefined);
});

test("小尺寸旋转矩形平移后，边中点不产生额外顶点，交集与独立面积一致", () => {
  for (let i = 1; i <= 30; i++) {
    const angle = i / 7,
      w = 0.001 + i / 1000,
      h = w / 2,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const point = (a, b) => [15 + w * a * c - h * b * s, 7 + w * a * s + h * b * c];
    const v = example(
      {
        A: point(0, 0),
        M: point(0.5, 0),
        B: point(1, 0),
        C: point(1, 1),
        D: point(0, 1),
        O: point(0.5, 0.5),
      },
      [area("A", "M", "B", "C", "D"), { type: "block", at: "O", w, h, angle }],
    );
    const g = geometryWitnesses(raw(v));
    assert.equal(g.polygons[0].corners, 4);
    assert.equal(g.polygons[0].rectangle, true);
    close(g.overlaps[0].area / (w * h), 1);
  }
});

test("原题指明的轮廓按同一帧去重计数，排除初态退化和跨帧凑数", async () => {
  const { inspectOutlines } = await import("./stage-geometry-report.mjs");
  const q = "要看两个正方形";
  const rules = [{ shape: "square", count: 2, quote: "两个正方形" }];
  const s = example(
    { A: [0, 0], B: ["u", 0], C: ["u", "u"], D: [0, "u"], E: [4, 0], F: [4, 1], G: [5, 1], H: [5, 0] },
    [area("A", "B", "C", "D"), area("B", "C", "D", "A"), area("F", "G", "H")],
    0,
  );
  const missing = inspectOutlines(raw(s), rules, q);
  assert.equal(missing.observed, 1);
  assert.equal(inspectOutlines(raw(s), rules, "别的问题"), undefined);
  s.objects[2] = area("E", "F", "G", "H");
  assert.equal(inspectOutlines(raw(s), rules, q), undefined);
  s.objects[0].show = s.objects[1].show = "u<2";
  s.objects[2].show = "u>=2";
  assert.equal(inspectOutlines(raw(s), rules, q).observed, 1);
});

test("杆长按真实端点回代，拒绝用与端点脱节的恒等式作证", async () => {
  const { changingRod } = await import("./stage-geometry-report.mjs");
  const s = example({ A: [0, 0], B: ["u", "sqrt(25-u*u)"] }, [{ type: "rod", from: "A", to: "B" }]);
  assert.equal(changingRod(raw(s)), undefined);
  s.points[1].y = "sqrt(25-u*u)/2";
  assert.equal(changingRod(raw(s)).index, 0);
  s.objects[0].type = "line";
  assert.equal(changingRod(raw(s)), undefined);
});

test("实测嵌套区域占比与过小运动，不能拿读数反推画面、不能依据无关百分比直接否决", async () => {
  const { sweepEvidence } = await import("./stage-geometry-report.mjs");
  const input = example({ A: [0, 0], B: [10, 0], C: [10, 10], D: [0, 10], E: ["u", 0], F: ["u", 10] }, [
    area("A", "B", "C", "D"),
    area("A", "E", "F", "D"),
  ]);
  input.readings = [{ key: "p", label: "占比", unit: "%", expr: "10*u" }];
  assert.equal(sweepEvidence(raw(input)), undefined);
  input.readings[0].expr = "5*u";
  const evidence = sweepEvidence(raw(input));
  assert.equal(evidence.ratios[0].percent, 10);
  assert.equal(evidence.ratios[0].shown.p, 5);
  input.points[4].x = input.points[5].x = "1+u/10000";
  input.readings[0].unit = "cm";
  const result = sweepEvidence(raw(input));
  assert.equal(result.tiny[0].i, 1);
  assert.equal(result.ratios, undefined);
  input.points[4].x = input.points[5].x = "1";
  assert.equal(sweepEvidence(raw(input)), undefined);
});
