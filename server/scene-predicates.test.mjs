import test from "node:test";
import assert from "node:assert/strict";
import { checkPredicates } from "./scene-predicates.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";

const q = "滑块在水平线上移动，连杆始终垂直，两轨平行，固定端保持等距。能否总是平行？";
const verified = {
  driver: "p",
  controls: [{ key: "p", label: "行程", value: 0, min: 0, max: 2, step: 0.1 }],
  stage: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 2, y: 0 },
      { id: "M", x: "p", y: 0 },
      { id: "D", x: 0, y: 2 },
      { id: "E", x: 2, y: 2 },
    ],
    objects: [
      { type: "line", from: "A", to: "B" },
      { type: "line", from: "D", to: "E" },
      { type: "point", at: "M" },
    ],
    readings: [{ key: "fraction", expr: "p/2", label: "进度" }],
  },
};
const trial = (kind, ids, quote = "滑块在水平线上移动") => ({ kind, ids: ids.split(""), quote });
test("独立关系验证从可见点重算，逐档检查四种关系", () => {
  assert.deepEqual(
    checkPredicates(
      [
        trial("onSegment", "ABM"),
        trial("perpendicular", "ABAD", "连杆始终垂直"),
        trial("parallel", "ABDE", "两轨平行"),
        trial("equalLength", "ABDE", "固定端保持等距"),
      ],
      q,
      verified,
    ),
    { tests: 20, failures: 0 },
  );
  const bad = structuredClone(verified);
  bad.stage.points[2].y = "p*(2-p)";
  const witness = checkPredicates([trial("onLine", "ABM")], q, bad);
  assert.equal(witness.failures, 3);
  assert.match(witness.issue, /3\/5.*0.5/);
});
test("区分有限线段和延长线，未声明关系与不可见点不能产生修复指令", () => {
  const v = structuredClone(verified);
  v.stage.points[2].x = "2*p";
  assert.equal(checkPredicates([trial("onLine", "ABM")], q, v).failures, 0);
  assert.equal(checkPredicates([trial("onSegment", "ABM")], q, v).failures, 2);
  assert.equal(
    checkPredicates(
      [
        trial("parallel", "ABAD", "能否总是平行？"),
        trial("onLine", "ABZ"),
        trial("equalLength", "ABAD", "题干没有"),
      ],
      q,
      v,
    ),
    undefined,
  );
  v.stage.objects[2].show = 0;
  assert.equal(checkPredicates([trial("onSegment", "ABM")], q, v).tests, 0);
});
test("仅省略一个元素时保留其余交互请求，整体明确不要图仍优先", () => {
  const show = "请画出两条射线，拖动夹角从 10 到 60 度，联动显示交点。";
  assert.equal(sceneAffinity(show + "但不用画辅助线。")?.interactive, true);
  for (const end of ["不用画图。", "只要文字。", "不要画任何东西。", "别画了。", "不要画图，给提示。"])
    assert.equal(sceneAffinity(show + end), null);
});

test("以有向射线核对声明角及滑杆角，禁止把余角替代原角", async () => {
  const { regressedGeometry } = await import("./scene-predicates.mjs");
  const v = structuredClone(verified);
  const question = "两条边夹角为 α，另一个角恒为 90°";
  Object.assign(v.controls[0], { label: "α", unit: "°", min: 0, max: 90, step: 1, value: 45 });
  v.stage.points[2] = { id: "M", x: "cos(p*pi/180)", y: "sin(p*pi/180)" };
  const turn = { ...trial("angle", "ABAM", "两条边夹角为 α"), control: "p" };
  const fixed = { ...trial("angle", "ABAD", "另一个角恒为 90°"), degrees: 90 };
  const predicates = [turn, fixed];
  assert.deepEqual(checkPredicates(predicates, question, v), { tests: 10, failures: 0 });
  assert.equal(checkPredicates([{ ...fixed, degrees: 60 }], question, v), undefined);
  const bad = structuredClone(v);
  Object.assign(bad.stage.points[2], { x: "sin(p*pi/180)", y: "cos(p*pi/180)" });
  const structural = checkPredicates(predicates, question, bad);
  assert.equal(structural.failures, 4);
  const verdict = { predicates, structural, status: "consistent" };
  assert.equal(regressedGeometry(v, bad, question, verdict), true);
  assert.equal(regressedGeometry(v, bad, question, { ...verdict, status: "conflict" }), false);
  assert.equal(regressedGeometry(bad, bad, question, verdict), false);
  bad.controls[0].max = 75;
  assert.equal(regressedGeometry(v, bad, question, verdict), false);
});

test("关系声明必须由原句支持，不能从两点相距推出第三点共线", () => {
  for (const quote of ["两个支点间隔 32 厘米", "P 在正北 8 米处", "三点不共线"])
    assert.equal(checkPredicates([trial("onLine", "ABD", quote)], quote, verified), undefined);
  assert.equal(checkPredicates([trial("onLine", "ABD", "三点共线")], "三点共线", verified).failures, 5);
});

test("同一估计分歧只能在两次几何复核都通过后结束建议重试", async () => {
  const { repeatedEstimate } = await import("./scene-predicates.mjs");
  const v = {
    lawOnly: true,
    status: "consistent",
    discrepancy: "x",
    structural: { tests: 5, failures: 0 },
    predicates: [trial("onLine", "ABM")],
    lawMismatches: 5,
    lawChecks: 5,
  };
  assert.equal(repeatedEstimate(v, structuredClone(v)), true);
  for (const x of [
    { lawOnly: false },
    { unchecked: "条件缺失" },
    { status: "conflict" },
    { constraintFailures: 2 },
    { structural: undefined },
    { structural: { tests: 5, failures: 1 } },
    { discrepancy: "y" },
    { predicates: [] },
  ]) {
    assert.equal(repeatedEstimate(v, { ...v, ...x }), false);
    assert.equal(repeatedEstimate({ ...v, ...x }, v), false);
  }
});

test("角度名称的字母与希腊符号一致，短标识符不匹配单词内部", () => {
  const v = structuredClone(verified);
  Object.assign(v.controls[0], {
    key: "theta",
    unit: "°",
    min: 0,
    max: 90,
    step: 1,
    value: 30,
    label: "转角",
  });
  v.driver = "theta";
  v.stage.points[2] = { id: "M", x: "sin(theta*pi/180)", y: "cos(theta*pi/180)" };
  v.stage.readings[0].expr = "theta/2";
  const pred = (quote) =>
    checkPredicates([{ kind: "angle", ids: ["A", "B", "A", "M"], quote, control: "theta" }], quote, v);
  assert.equal(pred("两边夹角 θ").failures, 4);
  assert.equal(pred("角度 theta").failures, 4);
  assert.equal(pred("两边夹角 theta2"), undefined);
});
