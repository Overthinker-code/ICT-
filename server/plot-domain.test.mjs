import { scalarCompiler } from "../math-mcp/scalar-expression.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { auditPlot } from "./constructed-audit.mjs";
import { axisSamples, jointSamples } from "./plot-domain.mjs";

const control = { min: 0, max: 1, step: 0.01 };
function audit(y, field = control, extra = {}) {
  return auditPlot(
    { u: 0 },
    {},
    {
      controls: { u: field },
      points: [{ x: "u", y, label: "A" }],
      ...extra,
    },
    true,
  );
}
test("在输入范围内检查窄负区间、切触零点和不落在滑块刻度上的极点", () => {
  for (const y of [
    "sqrt((u-0.12)*(u-0.14))",
    "sqrt((u-0.62145)*(u-0.62146))",
    "1/(4*u-0.121)",
    "1/(u-0.3311)^2",
    "1/((u-0.001)*(u-0.003)*(u-0.008))",
    "ln((u-0.891524)^2)",
    "acos(1.0000001-(u-0.12345)^2)",
    "tan(2*u)",
  ])
    assert.throws(
      () => audit(y),
      (e) => e.rule === "domain",
      y,
    );
  // In contrast, at a removable corner of |u-c| the value is finite.
  assert.equal(audit("sqrt((u-0.222)^2)").checked, true);
  assert.equal(audit("1/(1+u^2)").checked, true);
  assert.equal(audit("sqrt(1-u^2)").checked, true);
});
test("按键步长、数值输入和拖动均需验证，曲线的合法间断不等同于读数无定义", () => {
  const xs = axisSamples(control, 1);
  assert(xs.has(0.13) && xs.has(0.125));
  assert.equal(audit("u", control, { curves: [{ x: "t", y: "1/(t-u)" }] }).checked, true);
  assert.throws(
    () => audit("u", control, { readings: [{ key: "r", expression: "1/(u-0.03333)", label: "斜率" }] }),
    /分母/,
  );
  assert(axisSamples({ ...control, step: 1e-18 }, 1).size < 64);
});
test("两个滑块的内部组合使读数失效，单轴和边角都正常时也能定位", () => {
  const spec = { min: 0, max: 1, step: 0.1 };
  const check = () =>
    auditPlot(
      { u: 0, v: 0 },
      {},
      {
        controls: { u: spec, v: spec },
        points: [{ label: "P", x: "u+v", y: "sqrt((u-0.3)^2+(v-0.8)^2-0.01)" }],
      },
      true,
    );
  assert.throws(check, /联调.*u=0\.3.*v=0\.8/);
  const grid = jointSamples(
    [
      ["u", spec],
      ["v", spec],
    ],
    { u: 0, v: 0 },
  );
  assert(grid.grid);
  const visited = new Set(grid.states.map(({ u, v }) => [u, v].join(",")));
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 10; j++) assert(visited.has([i / 10, j / 10].join(",")));
  assert(visited.size > 121);
});
test("十个参数也能控制校验开销，覆盖每一对控件的四种边界", () => {
  const entries = Array.from({ length: 10 }, (_, i) => ["u" + i, control]);
  const params = Object.fromEntries(entries.map(([key]) => [key, 0.4]));
  const { grid, states } = jointSamples(entries, params);
  assert(!grid && states.length < 512);
  for (const [i, [a]] of entries.entries())
    for (const [b] of entries.slice(i + 1))
      for (const x of [0, 1])
        for (const y of [0, 1]) assert(states.some((p) => p[a] === x && p[b] === y));
});

test("平方根边界只吸收相消的舍入噪声，保留微小负数和分母错误", () => {
  const compile = scalarCompiler({ u: {} });
  assert.equal(compile("sqrt((u-0.3)^2-0.01)")({ u: 0.2 }), 0);
  assert(Number.isNaN(compile("sqrt(-1e-18)")({})));
  assert(Number.isNaN(compile("sqrt(1e-18-2e-18)")({})));
  assert(Number.isNaN(compile("sqrt(-1/0-1)")({})));
});
