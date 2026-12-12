import test from "node:test";
import assert from "node:assert/strict";
import { prepareMarkdown, wantsMarkdownSource } from "../src/markdown.js";
import { assessAnswer, gradingKey } from "./grading.mjs";
import { contextFor } from "./memory.mjs";

test("讲解去掉外层 Markdown，包括同宽的内层代码围栏", () => {
  const prose = "# 二次函数\n\n示例\n\n~~~js\nconst formula = '$x$';\n~~~";
  for (const fence of ["```", "~~~~"])
    for (const lang of ["markdown", "md"]) {
      assert.equal(
        prepareMarkdown(fence + lang + "\n" + prose + "\n" + fence),
        prose + "\n",
      );
      assert.equal(prepareMarkdown(fence + lang + "\n# 二次", true), "# 二次");
    }
  const inner = "```python\nprint('hi')\n```",
    old = "```md\n# 标题\n" + inner + "\n```";
  assert.equal(prepareMarkdown(old).trim(), "# 标题\n" + inner);
  assert.equal(prepareMarkdown(old, false, true), old);
  assert.equal(prepareMarkdown(old + "\n其他").trim(), old + "\n其他");
});
test("两个绝对值的竖线不能把行间公式拆成表格", () => {
  const math = "$$\n|x|+|y|\n$$";
  for (const partial of [true, false]) {
    assert.equal(prepareMarkdown(math, partial).trim(), math);
  }
});
test("保留真正的代码、货币及明确请求的源文件", () => {
  const snippet = "`\\(x\\)` 与 \\(x+1\\)\n\n```js\nconst price = '$5';\n```";
  assert.match(prepareMarkdown(snippet), /`\\\(x\\\)` 与 \$x\+1\$/);
  assert.ok(prepareMarkdown(snippet).includes("const price = '$5'"));
  assert.ok(prepareMarkdown("价格 $5–$10 美元。").includes("\\$5–\\$10"));
  assert.equal(
    prepareMarkdown("数值为 $5$，价格为 $10 元。"),
    "数值为 $5$，价格为 \\$10 元。",
  );
  assert.equal(
    prepareMarkdown("集合 $1, 2, 3$，金额 $5 元。"),
    "集合 $1, 2, 3$，金额 \\$5 元。",
  );
  assert.ok(wantsMarkdownSource("请给我 Markdown 源码"));
  assert.ok(!wantsMarkdownSource("讲一讲这个 Markdown 文件"));
});
test("等价分数、换算、量纲、单位大小写、未覆盖表达式", () => {
  for (const [a, b, p, expected] of [
    ["1/2", 0.5, "auto", "correct"],
    ["100 cm", "1 m", "auto", "correct"],
    ["1 kW", "1000 W", "auto", "correct"],
    ["1 MW", "1 mW", "auto", "wrong"],
    ["1 kg", "1 s", "auto", "wrong"],
    ["100 cm", "1 m", "exact-unit", "wrong"],
    ["1 foo", "1 bar", "auto", "check"],
    ["(x+1)(x-1)", "x²-1", "expression", "correct"],
    ["2x+1", "2x-1", "expression", "wrong"],
    ["sin(x)", "x²", "expression", "check"],
    ["相等", "相等", "open", "check"],
    ["B", "b", "text", "correct"],
  ])
    assert.equal(
      assessAnswer(a, b, 0, p).status,
      expected,
      JSON.stringify([a, b, p]),
    );
});
test("记忆召回只使用当前范围、有效期及启用状态", () => {
  const item = {
    key: "guidance:units",
    topic: "物理",
    value: "先列单位",
    updated: 5,
    project: "A",
  };
  assert.equal(contextFor([item], "物理", true, "A").length, 1);
  for (const scope of ["B", null])
    assert.deepEqual(contextFor([item], "物理", true, scope), []);
  assert.deepEqual(
    contextFor([{ ...item, expires_at: 5 }], "物理", true, "A"),
    [],
  );
  assert.deepEqual(contextFor([{ ...item, paused: 1 }], "物理", true, "A"), []);
});

test("模型漏写单位时，以题干的明确要求核对；不明确时交还学生核对", () => {
  const k = gradingKey(
    "6",
    "exact-unit",
    "求小球的水平初速度，单位 m/s。【S1】",
  );
  assert.deepEqual(k, { gold: "6 m/s", policy: "exact-unit" });
  assert.equal(assessAnswer("6 m/s", k.gold, 0, k.policy).correct, true);
  assert.equal(assessAnswer("6 米/秒", k.gold, 0, k.policy).correct, true);
  assert.equal(assessAnswer("21.6 km/h", k.gold, 0, k.policy).correct, false);
  assert.equal(gradingKey(6, "exact-unit", "求速度。").policy, "open");
  assert.equal(
    gradingKey("6 s", "exact-unit", "速度单位为 m/s").policy,
    "open",
  );
  assert.deepEqual(gradingKey(6, "exact-unit", "用 m/s 作答，只填数值。"), {
    gold: 6,
    policy: "auto",
  });
});

test("magnification and absolute values stay inside display math, a following table remains Markdown",()=>{
  const block="$$\n|m|=\\frac{v}{u}=1 \\quad\\Rightarrow\\quad v=u\n$$";
  const table="| 物距 | 像距 |\n|---|---|\n| 20 | 20 |";
  for (const streaming of [true,false]) {
    const result=prepareMarkdown("放大率\n\n"+block+"\n\n"+table,streaming);
    assert.ok(result.includes(block));
    assert.ok(result.includes(table));
  }
});
