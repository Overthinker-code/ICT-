import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import { rodAssemblyLesson } from "./rod-assembly.mjs";

const original =
  "固定铰点 A(0,0)，滑块 B 沿 y=1 cm 的水平导轨移动，AC=4 cm，BC=3 cm。为什么同一个 B 能有两种装配？做个可以拖动和切换分支的实验。";
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
test("两种装配保留杆长，内切和外切时分别合并", () => {
  const lab = rodAssemblyLesson(original);
  assert.equal(lab.kind, "dynamicScene");
  assert.match(
    lab.opening,
    /d² = x² \+ 1²，可达范围为 x ∈ \[-6.9282, 6.9282\]/,
  );
  assert.equal(lab.input.points.find((p) => p.id === "T").drag, "gx");
  const model = stageCompiler(lab.input);
  for (const gx of [-5, 0, 2.37, Math.sqrt(48)]) {
    const { O, J, K, T } = model.frame({ gx, branch: 1 }).points;
    const alternate = model.frame({ gx, branch: 0 }).points.J;
    assert.ok(distance(alternate, K) < 1e-6);
    assert.ok(Math.abs(distance(O, J) - 4) < 1e-6);
    assert.ok(Math.abs(distance(T, J) - 3) < 1e-6);
    assert.equal(distance(J, K) < 1e-6, gx === 0 || gx === Math.sqrt(48));
  }
});
test("竖直导轨支持重命名、逆序、单位换算和分段可达域", () => {
  const lab = rodAssemblyLesson(
    "P(1,2)cm, Z沿竖直滑轨x=1cm, QZ长20mm,PQ长4厘米, y∈[-6,10],演示两个装配分支",
  );
  assert.deepEqual(lab.input.chain.names, ["P", "Q", "Z"]);
  assert.deepEqual(lab.input.chain.lengths, [4, 2]);
  assert.match(lab.opening, /y ∈ \[-4, 0\] ∪ \[4, 8\]/);
});
test("口语、无解与重合两圆", () => {
  assert.ok(
    rodAssemblyLesson(
      "A在原点 B沿y=1厘米的滑槽滑动 AC长4厘米 BC长3厘米 怎么有两种接法呀",
    ),
  );
  assert.match(
    rodAssemblyLesson(original.replace("y=1", "y=10")).opening,
    /没有可达/,
  );
  assert.match(
    rodAssemblyLesson(original.replace("y=1", "y=0").replace("BC=3", "BC=4"))
      .opening,
    /无穷多解/,
  );
});
test("未覆盖的限制条件与错误模型不截取为简单实验", () => {
  for (const q of [
    original + "求角速度",
    original + "x=1 时",
    original.replace("BC", "DE"),
    original.replace("B 沿", "C 沿"),
    original.replace("水平", "竖直"),
    original.replace("BC=3", "BC=0"),
    original + "仅用文字解释，不要画图",
  ])
    assert.equal(rodAssemblyLesson(q)?.kind, undefined, q);
});
