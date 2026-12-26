import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStage } from "./stage-recovery.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";

function diagram() {
  return {
    title: "平移与标度",
    controls: [{ key: "s", min: 1, max: 4, step: 0.5, value: 2, label: "位置" }],
    values: [
      { key: "P", expr: "2e-1" },
      { key: "width", expr: "P*5" },
      { key: "P_xx", expr: "P+1" },
      { key: "X", expr: "P.x+P_y+P+P_xx" },
    ],
    points: [
      { id: "P", x: "s", y: 1 },
      { id: "A", x: "P_x+P", y: "P.y+1" },
      { id: "B", x: 0, y: 0 },
    ],
    objects: [
      { type: "line", from: "P", to: "A", label: "P_x 和 P" },
      { type: "circle", at: "P", r: "P", label: "P" },
      { type: "line", from: { id: "P" }, to: ["P.x+P", "P_y+3"] },
      { type: "point", at: ["P", "P_x"] },
    ],
    readings: [
      { key: "X", expr: "X", label: "标度", unit: "P" },
      { key: "dist", distance: ["B", "P"] },
      { key: "P", expr: "P" },
    ],
    checks: [{ left: "P_x", right: "s", label: "P_x 保持位置" }],
  };
}

test("同名常量、点和坐标各按其作用域绑定，逐档回放不改变标量、单位和文字", () => {
  const raw = diagram(),
    before = structuredClone(raw);
  const out = normalizeStage(raw),
    id = out.points[0].id;
  assert.notEqual(id, "P");
  assert.deepEqual(raw, before);
  assert.deepEqual(normalizeStage(out), out);
  assert.equal(out.values[1].expr, "P*5");
  assert.equal(out.values[3].expr, id + "_x+" + id + "_y+P+P_xx");
  assert.equal(out.objects[0].from, id);
  assert.equal(out.objects[0].label, "P_x 和 P");
  assert.equal(out.objects[1].at, id);
  assert.equal(out.objects[1].r, "P");
  assert.deepEqual(out.objects[2].from, { id });
  assert.deepEqual(out.objects[2].to, [id + "_x+P", id + "_y+3"]);
  assert.deepEqual(out.objects[3].at, ["P", id + "_x"]);
  assert.equal(out.readings[0].unit, "P");
  assert.deepEqual(out.readings[1].distance, ["B", id]);
  const model = stageCompiler(stageLab(raw).input);
  for (let s = 1; s <= 4; s += 0.5) {
    const frame = model.frame({ s });
    assert.equal(frame.vars.P, 0.2);
    assert.equal(frame.vars.width, 1);
    assert.equal(frame.measurements.P, 0.2);
    assert.ok(Math.abs(frame.measurements.X - (s + 2.4)) < 1e-10);
    assert.ok(Math.abs(frame.measurements.dist - Math.hypot(s, 1)) < 1e-10);
    assert.deepEqual(frame.objects[2].nodes, [
      { x: s, y: 1 },
      { x: s + 0.2, y: 4 },
    ]);
  }
});

test("显式几何点、嵌入坐标和测量引用一起迁移，区域名与曲线局部变量留在各自作用域", () => {
  const raw = diagram();
  raw.points.push(
    { id: "K", center: "P", radius: "P", angle: "P_y" },
    { id: "M", between: ["P", "A"], ratio: "P" },
    { id: "N", meet: ["P", "B"], radii: ["P_x", "P"], side: "P_y" },
  );
  raw.objects.push(
    { type: "area", shape: "P", vertices: ["P", "A", ["P", "P_y"]] },
    { type: "line", from: "B", to: "A", tangentTo: ["P"] },
    { type: "curve", param: "P_x", min: "P_x", max: "P_x+1", x: "P_x", y: "P_y+P*P_x" },
  );
  raw.readings.push(
    { key: "S", area: ["P", "A", "B"] },
    { key: "theta", angle: ["P", "A", "B"] },
    { key: "poly", region: "P" },
  );
  const out = normalizeStage(raw),
    id = out.points[0].id;
  assert.equal(out.points[3].center, id);
  assert.deepEqual(out.points[4].between, [id, "A"]);
  assert.deepEqual(out.points[5].meet, [id, "B"]);
  assert.deepEqual(out.points[5].radii, [id + "_x", "P"]);
  assert.deepEqual(out.objects[4].vertices, [id, "A", ["P", id + "_y"]]);
  assert.equal(out.objects[4].shape, "P");
  assert.deepEqual(out.objects[5].tangentTo, [id]);
  const curve = out.objects[6];
  assert.notEqual(curve.param, id + "_x");
  assert.equal(curve.min, id + "_x");
  assert.equal(curve.x, curve.param);
  assert.equal(curve.y, id + "_y+P*" + curve.param);
  assert.deepEqual(out.readings[3].area, [id, "A", "B"]);
  assert.deepEqual(out.readings[4].angle, [id, "A", "B"]);
  assert.equal(out.readings[5].region, "P");
});

test("多个点同名时生成未占用的新标识，不捕获未定义引用或相似名称", () => {
  const input = diagram();
  input.values.push({ key: "A", expr: 1 }, { key: "ptP", expr: 2 });
  input.checks.push({ left: "A_x", right: "P_x+P" });
  const out = normalizeStage(input);
  assert.notEqual(out.points[0].id, "ptP");
  assert.notEqual(out.points[1].id, "A");
  assert.equal(out.checks[1].left, out.points[1].id + "_x");
  assert.equal(out.checks[1].right, out.points[0].id + "_x+P");
  assert.ok(stageLab(input).verification.ok);
  input.readings.push({ key: "unknown", expr: out.points[0].id + "_x" });
  assert.notEqual(normalizeStage(input).points[0].id, out.points[0].id);
  assert.throws(() => stageLab(input));
});

test("拒绝歧义坐标生产者、未知作用域、冲突声明和真环路，不借改名放宽校验", () => {
  for (const change of [
    (g) => g.values.push({ key: "P_x", expr: 123 }),
    (g) => g.points.push({ id: "P", x: 9, y: 0 }),
    (g) => g.values.push({ key: "P", expr: "2*s" }),
    (g) => g.controls.push({ key: "P", value: 2, min: 1, max: 3 }),
    (g) => {
      g.readings[2].expr = "P+1";
    },
    (g) => {
      g.system = { unknowns: ["P"], equations: ["P=0"] };
    },
  ]) {
    const raw = diagram();
    change(raw);
    assert.equal(normalizeStage(raw).points[0].id, "P");
    assert.throws(() => stageLab(raw));
  }
  const cycle = diagram();
  cycle.points[0].x = "P_x+1";
  assert.throws(() => stageLab(cycle), /循环/);
  const inert = diagram();
  inert.points[0].x = 1;
  inert.checks = [];
  inert.readings[0] = { key: "test", expr: "s+P" };
  assert.match(composeStage(inert).summary, /物体没有响应/);
});

test("联立关系中的点坐标只替换标识符，等号、未知量和系数不移位", () => {
  for (const source of [
    {equations:["u+P=P_x"]},
    {equations:[{left:"u+P", right:"P.x"}]},
    {rows:[{coefficients:["P_y"],rhs:"P.x-P"}]},
  ]) {
    const raw = diagram();
    raw.system = {unknowns:["u"],...source};
    raw.readings.push({key:"u",expr:"u"});
    const before=structuredClone(raw);
    const model=stageCompiler(stageLab(raw).input);
    for (const s of [1,2.5,4]) assert.ok(Math.abs(model.frame({s}).measurements.u-(s-.2))<1e-9);
    assert.deepEqual(raw,before);
    raw.system.unknowns=["P_x"];
    assert.equal(normalizeStage(raw).points[0].id,"P");
  }
});
