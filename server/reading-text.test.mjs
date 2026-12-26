import assert from "node:assert/strict";
import test from "node:test";
import { readingText } from "../labs/reading-text.mjs";
import { arrange } from "../labs/stage-layout.mjs";

test("读数保留至多两位小数，无负零、分组和补零，十进制中点按常用规则舍入", () => {
  assert.deepEqual(
    [86.533, 15.29, Math.sqrt(8), Math.sqrt(13), -1.005, -0, 4000, 10.1, 0.009999999, 123.456].map(
      readingText,
    ),
    ["86.53", "15.29", "2.83", "3.61", "-1.01", "0", "4000", "10.1", "1E-2", "123.46"],
  );
});
test("微小测量不抹成零，缺测不显示 NaN", () => {
  assert.deepEqual([1.234e-12, -9.876e-5, 1e12, NaN, Infinity, null].map(readingText), [
    "1.23E-12",
    "-9.88E-5",
    "1E12",
    "—",
    "—",
    "—",
  ]);
});
test("共点向量标签优先沿向量尖端放置，避免指向同一原点的另一侧", () => {
  const labels = [-1, 1].map((x) => ({
    id: x,
    anchor: { x: 200 + x * 12, y: 100 },
    outward: { x, y: 0 },
    w: 70,
    h: 22,
  }));
  const placed = arrange(labels, [], { width: 400, height: 240 });
  assert.equal(placed.length, 2);
  for (const { id, box } of placed) assert.ok((box.x + box.w / 2 - 200) * id > 12);
});

test("同名物件不按位置猜测，只有明确且唯一的绑定才显示定位", async () => {
  const { readingLinks } = await import("../labs/stage-focus.mjs");
  const readings = [
    { key: "a", label: "温度" },
    { key: "b", label: "压力" },
  ];
  const objects = [{ label: "温度" }, { label: "温度" }, { label: "压力", show: "t>1" }];
  assert.deepEqual(readingLinks({ objects, readings }), []);
  objects[0].readout = "a";
  assert.deepEqual(
    readingLinks({ objects, readings }).map((x) => [x.key, x.index]),
    [["a", 0]],
  );
});
