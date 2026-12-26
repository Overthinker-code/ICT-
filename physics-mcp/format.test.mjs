import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { axisLabels, readingScript } from "./format.mjs";

test("导出的独立画布内嵌读数规则，四舍五入只作用于标签", () => {
  const label = runInNewContext(readingScript + "readingText");
  assert.equal(label(7.125), "7.13");
  assert.equal(label(-0), "0");
  assert.equal(label(-0.0000123), "-1.23E-5");
  assert.equal(label(12), "12");
  assert.equal(label(null), "—");
});

test("放大后的相邻刻度不能因两位显示精度而重名", () => {
  const labels = runInNewContext(readingScript + "(" + axisLabels + ")");
  const format = runInNewContext(readingScript + "readingText");
  for (const axis of [[0, 1/3, 2/3, 1], [3.12341, 3.12342, 3.12343], [1e9, 1e9 + 1, 1e9 + 2]]) {
    const ticks = labels(axis, format);
    assert.equal(new Set(ticks).size, axis.length);
    assert.ok(ticks.every((x,i) => !i || Number(x) > Number(ticks[i-1])));
    if (!axis[0]) assert.equal(ticks[1], "0.33");
  }
});
