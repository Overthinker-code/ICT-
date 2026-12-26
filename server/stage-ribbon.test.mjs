import test from "node:test";
import assert from "node:assert/strict";
import { stageLab } from "./stage-tool.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";

const bowl = {
  title: "两条抛物线的交叠",
  controls: [{ key: "h", value: 2, min: -1, max: 4, step: 0.1, label: "开口差" }],
  driver: "h",
  values: [
    { key: "a", expr: "sqrt(max(0,h/2))" },
    { key: "neg", expr: "-a" },
  ],
  points: [
    { id: "A", x: "neg", y: "a*a" },
    { id: "B", x: "a", y: "a*a" },
  ],
  objects: [
    { type: "curve", param: "s", x: "s", y: "s*s", min: -2, max: 2 },
    { type: "curve", param: "q", x: "q", y: "h-q^2", min: -2, max: 2 },
    { type: "area", vertices: ["A", "B"], show: "h>0", fill: 0.2 },
    { type: "point", at: "A", show: "h>0" },
    { type: "point", at: "B", show: "h>0" },
  ],
  readings: [
    { key: "L", label: "交点左", expr: "neg" },
    { key: "R", label: "交点右", expr: "a" },
    { key: "S", label: "所围面积", expr: "8*a^3/3" },
  ],
};
test("真实两条函数边界通过交点与独立积分校验，分离、重合与相交不沿用占位数", () => {
  const { input } = stageLab(bowl),
    model = stageCompiler(input);
  assert.deepEqual(input.objects[2].boundaries, [0, 1]);
  for (let i = -10; i <= 40; i++) {
    const h = i / 10;
    const { objects, measurements } = model.frame({ h });
    const visible = stageReadings(input, measurements);
    assert.equal(objects.filter((o) => o.type === "point").length, h < 0 ? 0 : h === 0 ? 1 : 2);
    assert.equal(Object.hasOwn(visible, "L"), h >= 0);
    const face = objects.find((o) => o.type === "area");
    if (h <= 0) assert.equal(face, undefined);
    else assert.ok(Math.abs(face.integral - visible.S) < 1e-10);
  }
});
test("错误端点、歧义边界和与图形不符的读数不可通过", () => {
  const wrong = structuredClone(bowl);
  wrong.readings[2].expr = "2*a^3";
  assert.throws(() => stageLab(wrong), /积分/);
  const p = structuredClone(bowl);
  p.points[0].y = "a*a+0.01";
  assert.throws(() => stageLab(p), /端点/);
  const v = structuredClone(bowl);
  v.objects.push({ type: "line", from: "A", to: "B" });
  assert.throws(() => stageLab(v), /顶点/);
  v.objects[2].boundaries = [0, 0];
  assert.throws(() => stageLab(v), /边界/);
});
const capped = (formula, area) => ({
  title: "截面",
  controls: [{ key: "k", value: 1, min: 1, max: 3, label: "比例" }],
  points: [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 1, y: 0 },
  ],
  objects: [
    { type: "line", from: "A", to: "B" },
    { type: "curve", param: "s", min: 0, max: 1, x: "s", y: "k*(" + formula + ")" },
    { type: "area", vertices: ["B", "A"] },
  ],
  readings: [{ key: "S", label: "截面面积", expr: "k*(" + area + ")" }],
});
test("分段折点自适应积分，不允许近端漏交或错误积分", () => {
  const f = "s*(1-s)+min(0.775*s,0.225*(1-s))";
  assert.doesNotThrow(() => stageLab(capped(f, "1/6+0.775*0.225/2")));
  assert.throws(() => stageLab(capped(f, "1/6+0.087")), /积分/);
  assert.throws(() => stageLab(capped("s*(1-s)*(s-0.003)", "1/12-.003/6")), /交叉/);
});
test("弧长和圆半径在临界点可收缩，负值和固定无效范围仍然报错", () => {
  const data = {
    title: "弧长",
    driver: "k",
    controls: [{ key: "k", value: 1, min: 0, max: 2, label: "行程" }],
    points: [{ id: "O", x: 0, y: 0 }],
    objects: [
      { type: "circle", at: "O", r: "k" },
      { type: "curve", param: "t", min: 0, max: "k", x: "cos(t)", y: "sin(t)" },
    ],
    readings: [{ key: "s", label: "长度", expr: "k" }],
  };
  const view = stageCompiler(stageLab(data).input);
  assert.deepEqual(
    view.frame({ k: 0 }).objects.map((o) => o.type),
    ["point"],
  );
  assert.deepEqual(
    view.frame({ k: 1 }).objects.map((o) => o.type),
    ["circle", "curve"],
  );
  for (const r of ["0", -1, "k-1"])
    assert.throws(() => stageLab({ ...data, objects: [{ ...data.objects[0], r }, data.objects[1]] }));
  assert.throws(() => stageLab({ ...data, objects: [data.objects[0], { ...data.objects[1], max: 0 }] }));
});
test("额外指定的极值必须与计算结果一致", () => {
  const data = capped("s*(1-s)", "1/6");
  data.events = [{ op: "max", key: "S", target: 0.5 }];
  assert.doesNotThrow(() => stageLab(data));
  data.events[0].target = 0.51;
  assert.throws(() => stageLab(data), /极值/);
});
