import test from "node:test";
import assert from "node:assert/strict";
import { orderedCoordinates, alignWindow, alignProjections } from "./stage-origin.mjs";
import { composeStage } from "./stage-tool.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { verifyAccumulation, compileAccumulation } from "./stage-accumulation.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";

test("恢复唯一显式折线，忽略区间、多条曲线和次序不确定的输入", () => {
  const vertices = [
    [-1.5, 2],
    [3, -4],
    [7, 0],
  ];
  const run = "（−1.5，2）→（3，-4）→（7，0）";
  assert.deepEqual(orderedCoordinates(run), vertices);
  assert.equal(orderedCoordinates("从 (2,4) 到 (5,1)"), null);
  assert.equal(orderedCoordinates(run + "；另一条 " + run), null);
  assert.equal(orderedCoordinates("(1,2),(1,3),(4,5)"), null);
  const source = {
    vertices: [
      [0, 3],
      [2, 5],
    ],
  };
  assert.deepEqual(alignWindow(source, "样本 " + run), source);
  assert.deepEqual(alignWindow(source, "折线第一部分 " + run + " 再补上末段。"), source);
  assert.deepEqual(alignWindow(source, "折线 " + run).vertices, vertices);
});
test("含零点的速度折线同时显示有向位移和路程，并用未切割的原线段独立校验", () => {
  const q = "速度折线依次连 (0,-3)、(3,3)、(6,3)。平移宽 3 的时间框，同时看位移与路程。";
  assert.equal(sceneAffinity(q)?.protocol, "accumulation");
  for (const mode of ["absolute", "signed"]) {
    const a = composeStage(
      {
        title: "速度变化",
        accumulation: {
          vertices: [
            [0, 1],
            [6, 2],
          ],
          width: 3,
          mode,
        },
      },
      undefined,
      q,
    );
    const r = a.verified.evidence.initial.read;
    assert.equal(r.integral, mode === "signed" ? 0 : 4.5);
    assert.equal(r.companion, mode === "signed" ? 4.5 : 0);
    const source = alignWindow({ vertices: [], width: 3, mode }, q);
    const input = compileAccumulation(source),
      compiler = stageCompiler(input);
    assert.deepEqual(
      input.readings
        .slice(0, 2)
        .map((r) => r.label)
        .sort(),
      ["位移", "路程"],
    );
    for (let i = 0; i <= 40; i++) {
      const shot = compiler.frame({ start: (i * 3) / 40 });
      verifyAccumulation(input.accumulation, shot);
      assert.throws(() =>
        verifyAccumulation(input.accumulation, {
          ...shot,
          measurements: { ...shot.measurements, companion: shot.measurements.companion + 1 },
        }),
      );
    }
  }
});
test("俯视行序与侧视列序分开读取，外接轮廓矛盾时不静默猜值", () => {
  const source = { front: [3, 2, 1], right: [2, 1], rowOrder: "backFirst", rightOrder: "backFirst" };
  assert.deepEqual(alignProjections(source, "正视图从右往左是 1,2,3，右视图从前向后为 2,1。"), {
    ...source,
    rightOrder: "frontFirst",
  });
  assert.deepEqual(alignProjections(source, "侧视图按后排、前排记为 2、1。"), {
    ...source,
    right: [1, 2],
    rightOrder: "frontFirst",
  });
  assert.deepEqual(alignProjections(source, "正视图从左到右，右视图从后到前，均未标注。"), source);
  assert.throws(() => alignProjections(source, "侧视图从前到后 3,1。"), /请重新核对/);
});
test("混合液交换优先于一般比例分割", () => {
  assert.equal(
    sceneAffinity("把 1 L 浓度为 20% 的果汁搅匀舀走 200 mL，补回豆奶，用条形图表示占比。")?.kind,
    "mixture",
  );
});
