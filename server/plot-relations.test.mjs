import test from "node:test";
import assert from "node:assert/strict";
import { preparePlot, auditPlot } from "./constructed-audit.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";
import { plotRelations } from "../math-mcp/domains/relations.mjs";

function verified(input, parameters) {
  const result = preparePlot({ type: "constructed_plot", inputs: input, parameters });
  assert.deepEqual(result, preparePlot(result));
  const { measurements } = evaluateDomain(result.type, parameters, result.inputs);
  assert.ok(auditPlot(parameters, measurements, result.inputs, true).checked);
  return result.inputs;
}
test("有序端点同时驱动区间线段及合法边界，拒绝反向读数；积分上下限可逆", () => {
  const input = {
    title: "日期交集",
    window: [0, 26, -1, 5],
    controls: {
      lo: { label: "重叠左端点", min: 3, max: 17, step: 1 },
      hi: { label: "重叠右端点", min: 3, max: 17, step: 1 },
    },
    readings: [{ key: "length", expression: "hi-lo+1", label: "共同日期数" }],
    points: [
      { label: "A", x: 11, y: 1 },
      { label: "B", x: 16, y: 1 },
    ],
    segments: [{ from: "A", to: "B" }],
  };
  const spec = verified(input, { lo: 11, hi: 16 });
  assert.equal(spec.points[0].dragX, "lo");
  assert.deepEqual(plotRelations(spec).bounds({ lo: 15, hi: 16 }, "hi"), [15, 17]);
  assert.throws(() => evaluateDomain("constructed_plot", { lo: 15, hi: 10 }, spec), /起点|上界/);
  assert.throws(() => auditPlot({ lo: 15, hi: 10 }, { length: -4 }, spec), /起点|上界/);
  assert.ok(!plotRelations({ controls: { a: { label: "积分下限" }, b: { label: "积分上限" } } }).bounded);
});
test("统计母体与多个互斥子集联合约束，区分重复计数", () => {
  const controls = {
    total: { label: "成年人口总数", min: 300, max: 1800 },
    e1: { label: "就业人数", min: 30, max: 1300 },
    e2: { label: "失业人数", min: 20, max: 520 },
  };
  const readings = [{ key: "active", label: "劳动人口", expression: "e1+e2" }];
  const p = { total: 870, e1: 450, e2: 160 };
  const spec = verified(
    {
      title: "劳动人口占比",
      window: [-1, 1900, -1, 5],
      controls,
      readings,
      points: [
        { label: "A", x: "e1", y: 0 },
        { label: "B", x: "e1+e2", y: 0 },
        { label: "N", x: "total", y: 0 },
      ],
    },
    p,
  );
  const r = plotRelations(spec);
  assert.deepEqual(r.bounds(p, "total"), [610, 1800]);
  assert.deepEqual(r.bounds(p, "e1"), [30, 710]);
  assert.ok(r.violation({ ...p, total: 609 }));
  assert.ok(!plotRelations({ ...spec, title: "问卷多选" }).bounded);
});
test("夹角必须能由点坐标复算，开弧排除重合端点", () => {
  const raw = {
    title: "圆周角",
    window: [-2, 2, -2, 2],
    controls: { u: { min: 0, max: 1, step: 0.01, label: "弧上位置" } },
    points: [
      { label: "A", x: 1, y: 0 },
      { label: "B", x: -1, y: 0 },
      { label: "P", x: "cos(pi*u)", y: "sin(pi*u)" },
    ],
    readings: [{ key: "alpha", label: "∠APB（度）", expression: 90 }],
  };
  const spec = verified(raw, { u: 0.5 });
  assert.equal(spec.controls.u.min, 0.01);
  assert.equal(spec.controls.u.max, 0.99);
  assert.throws(() => verified(raw, { u: 0 }), /重合/);
  assert.throws(
    () => verified({ ...raw, readings: [{ ...raw.readings[0], expression: 95 }] }, { u: 0.25 }),
    /夹角/,
  );
});
test("作图和读数单位保留到标签，不改变数值", () => {
  const spec = verified(
    {
      title: "管线",
      unit: "cm",
      controls: { u: { label: "位移", min: -3, max: 3, unit: "cm" } },
      readings: [{ key: "travel", label: "路程", expression: "abs(u)", unit: "cm" }],
      points: [{ label: "P", x: "u", y: 1 }],
    },
    { u: 0 },
  );
  assert.match(spec.title, /cm/);
  assert.match(spec.controls.u.label, /cm/);
  assert.equal(spec.readings[0].expression, "abs(u)");
});
