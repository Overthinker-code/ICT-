import { planeDomains } from "../math-mcp/domains/plane.mjs";
import { domainUtilities } from "../math-mcp/domains/shared.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { graphLesson } from "./plot-lesson.mjs";
import { evaluateDomain } from "../math-mcp/domains/index.mjs";

function lesson(q) {
  const plan = graphLesson(q);
  assert.ok(plan, q);
  for (const [, tex] of plan.body.matchAll(/\$([^$]+)\$/g)) katex.renderToString(tex, { throwOnError: true });
  return plan;
}

test("改变符号、相位和平移不改变振幅和周期，画布保留两峰", () => {
  for (const q of [
    "画 y=-4sin(-5x+π/3)+2 的振幅和周期。",
    "把正弦改成 4sin(5x)，多高？多久重复一次？",
    "我觉得 y=4sin(5x) 的周期也变五倍了，对吗？",
  ]) {
    const { args, body } = lesson(q);
    assert.match(body, /振幅是 \$4\$/);
    assert.ok(body.includes("\\frac{2\\pi}{5}"));
    const { measurements } = evaluateDomain(args.type, args.parameters);
    assert.equal(measurements.period, (2 * Math.PI) / 5);
    const peaks = planeDomains(domainUtilities())
      .sine_wave.solve(args.parameters, {})
      .diagram.markers.filter((m) => m.y === args.parameters.offset + 4);
    assert.equal(peaks.length, 2);
  }
});

test("长轴方向、焦点坐标、焦半径之和与引擎一致", () => {
  for (const q of [
    "画椭圆 y²/169+x²/25=1 并标出动点到两焦点的距离和。",
    "椭圆长半轴竖直为13，短半轴5，焦点在哪？",
    "x²/25+y²/169=1 的焦点是 (0,±13) 吗？两段距离加起来是不是24？",
  ]) {
    const { args, body } = lesson(q);
    assert.ok(body.includes("(0,-12)") && body.includes("2a=26"));
    for (const angle of [0, 30, 90, 212]) {
      const { measurements: m } = evaluateDomain(args.type, { ...args.parameters, angle });
      assert.ok(Math.abs(m.r1 + m.r2 - 26) < 1e-9);
    }
  }
});

test("不猜测方向、不截断复合题、不处理退化函数", () => {
  for (const q of [
    "椭圆长半轴8，短半轴4，焦点在哪？",
    "(x-1)²/25+y²/9=1 的焦点",
    "画 y=2sin(3x)+x 的振幅和周期。",
    "y=sin(0x) 周期",
    "y=sin(3x)的周期和零点",
    "只要文字，y=sin(4x)的周期",
  ])
    assert.equal(graphLesson(q), null, q);
});
