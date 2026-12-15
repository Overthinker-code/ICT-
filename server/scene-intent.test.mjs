import test from "node:test";
import assert from "node:assert/strict";
import { modelVisualBrief } from "./scene-intent.mjs";
test("给有明确图示需求的定量问题补充建模建议，尊重只要文字的要求", () => {
  assert.match(modelVisualBrief("点P沿椭圆运动，画出它到直线的距离变化并标出轨迹"), /constructed_plot/);
  for (const q of ["别画图，只要说面积是多少", "翻译可视化", "演示一个历史事件", "计算2+2"])
    assert.equal(modelVisualBrief(q), "");
});
