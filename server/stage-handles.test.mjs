import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { invertPath } from "../labs/stage-layout.mjs";
import { bindHandles } from "./stage-handles.mjs";
import { stageLab } from "./stage-tool.mjs";

function rotary(unit, rad, factor = 1) {
  const max = { deg: 360, "°": 360, 圈: 1, rad: 2 * Math.PI }[unit];
  const input = {
    controls: [{ key: "a", min: 0, max, value: max * 0.29, label: "转角", unit }],
    driver: "a",
    values: [{ key: "t", expr: "a*" + rad + "*(" + factor + ")" }],
    points: [
      { id: "O", x: -2, y: 5 },
      { id: "Q", x: "-2+7*cos(t)", y: "5+7*sin(t)" },
    ],
    objects: [{ type: "rod", from: "O", to: "Q" }],
    readings: [{ key: "height", expr: "Q_y" }],
    linkage: { edges: [{ from: "O", to: "Q", length: 7 }] },
  };
  return bindHandles(input, stageCompiler(input));
}
test("自动发现偏心旋转的正反向把手，经过角度接缝及落在圆心时位置一致", () => {
  for (const [unit, rate] of [
    ["deg", Math.PI / 180],
    ["°", Math.PI / 180],
    ["圈", Math.PI * 2],
    ["rad", 1],
  ])
    for (const dir of [-1, 1]) {
      const m = rotary(unit, rate, dir),
        p = m.input.points[1],
        max = m.driver.max;
      assert.equal(p.drag, "a");
      assert.equal(m.input.rotaryHandles.length, 1);
      let prev = { a: 0.7 * max };
      for (let k = 140; k <= 680; k++) {
        const expected = ((k % 200) * max) / 200,
          t = expected * rate * dir;
        const measured = invertPath(m, prev, p, { x: -2 + 10 * Math.cos(t), y: 5 + 10 * Math.sin(t) }, 60);
        assert.ok(Math.abs(Math.sin(((measured - expected) * rate) / 2)) < 1e-8);
        assert.equal(invertPath(m, prev, p, { x: -2, y: 5 }, 60), prev.a);
        prev = { a: measured };
      }
    }
});
test("齿轮传动与间歇摆动不得误充直接曲柄", () => {
  for (const f of [0, 0.5, 1.01, 2, 3, -4]) {
    const m = rotary("°", Math.PI / 180, f);
    assert.equal(m.input.rotaryHandles, undefined);
    assert(!m.input.points[1].drag);
  }
});

function journey() {
  const points = [
    ["P", 5, 2],
    ["Q", 1, 2],
    ["R", 1, -2],
    ["S", 3, -2],
  ].map(([id, x, y]) => ({ id, x, y }));
  return {
    title: "按箭头回放",
    controls: [{ key: "idx", label: "当前步", min: 0, max: 3, value: 0, step: 1, discrete: true }],
    values: [
      { key: "mx", expr: "select(idx<1,5,3)" },
      { key: "my", expr: "select(idx<1,2,-2)" },
      { key: "dx", expr: "mx-5" },
    ],
    points: [...points, { id: "W", x: "mx", y: "my" }],
    objects: [
      ...points
        .slice(1)
        .map((p, i) => ({ type: "arrow", from: points[i].id, to: p.id, show: "idx-" + (i + 0.5) })),
      { type: "ball", at: "W", r: 0.2, label: "路标" },
    ],
    readings: [
      { key: "xval", label: "横坐标", expr: "mx" },
      { key: "net", label: "横向位移", expr: "dx" },
    ],
  };
}
test("离散点逐步到达每支箭头末端，共用的位移和点位同步", () => {
  const j = journey();
  const m = stageCompiler(stageLab(j).input);
  j.points.slice(0, 4).forEach(({ x, y }, idx) => {
    const f = m.frame({ idx });
    assert.deepEqual([f.points.W.x, f.points.W.y], [x, y]);
    assert.equal(f.measurements.net, x - 5);
    assert.equal(f.measurements.xval, x);
  });
  const n = stageCompiler(stageLab(j).input);
  assert.deepEqual(m.input.values, n.input.values);
});
test("不完整或分叉的箭头不强制改写轨迹", () => {
  const j = journey();
  j.objects[2].from = "P";
  assert.deepEqual(stageLab(j).input.values, j.values);
});
