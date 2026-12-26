import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
const source = {
  title: "伸缩构件",
  unit: "m",
  driver: "u",
  controls: [{ key: "u", label: "位移", unit: "m", min: -2, max: 2, step: 0.05, value: 0 }],
  points: [
    { id: "A", x: 1, y: "u" },
    { id: "B", x: "1+u", y: "u+2" },
    { id: "C", x: 5, y: -2 },
  ],
  objects: [
    { type: "band", from: "A", to: "B", h: 0.2, shape: "span" },
    { type: "band", from: "B", to: "C", h: 0.4 },
  ],
  readings: [
    { key: "length", unit: "m", distance: ["A", "B"] },
    { key: "areaRead", unit: "m²", region: "span" },
  ],
};
test("两端面中心同时驱动可变长度、转角、共用接头与实际面积", () => {
  const lab = stageLab(source);
  assert.equal(lab.input.shapeSource.objects[0].type, "band");
  const m = stageCompiler(lab.input);
  const mid = (p, q) => [(p.x + q.x) / 2, (p.y + q.y) / 2];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9);
  for (let k = -40; k <= 40; k++) {
    const u = k / 20,
      { objects, measurements } = m.frame({ u }),
      [a, b, c, d] = objects[0].nodes,
      [p, , , z] = objects[1].nodes;
    const [x, y] = mid(b, c);
    near(x, 1 + u);
    near(y, 2 + u);
    near(x, mid(p, z)[0]);
    near(y, mid(p, z)[1]);
    near(Math.hypot(a.x - d.x, a.y - d.y), 0.2);
    near(measurements.length, Math.hypot(u, 2));
    near(measurements.areaRead, 0.2 * measurements.length);
  }
});
test("条带拒绝相交退化端点、非正厚度、位置定义冲突", () => {
  for (const patch of [{ h: -1 }, { h: 0 }, { w: 5 }, { from: "B" }, { at: [0, 0] }]) {
    const v = structuredClone(source);
    Object.assign(v.objects[0], patch);
    assert.throws(() => stageLab(v));
  }
  const zero = structuredClone(source);
  zero.points[1].y = "u";
  assert.throws(() => stageLab(zero));
});
test("同一视图中无厚度的传动带保留原画法，实体构件按实际厚度展开", () => {
  const data = structuredClone(source);
  data.objects.push({ type: "band", from: "A", to: "C" });
  const { input } = stageLab(data);
  assert.deepEqual(input.objects.map(o => o.type), ["area", "area", "band"]);
});
