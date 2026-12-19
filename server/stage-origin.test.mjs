import test from "node:test";
import assert from "node:assert/strict";
import { orderedCoordinates, alignWindow, alignProjections } from "./stage-origin.mjs";
import { composeStage } from "./stage-tool.mjs";
import { sceneAffinity } from "./scene-affinity.mjs";
import { verifyAccumulation, compileAccumulation } from "./stage-accumulation.mjs";
import { stageCompiler } from "../labs/stage-model.mjs";
import { solveProjections } from "./stage-projections-solver.mjs";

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

test("只有显式物理位置能纠正俯视行序，正视和侧视的顺序独立", () => {
  for (let h = 2; h <= 6; h++)
    for (let w = 2; w <= 6; w++) {
      for (const y of [0, h - 1])
        for (const x of [0, w - 1]) {
          const top = Array.from({ length: h }, (_, i) =>
            Array.from({ length: w }, (_, j) => Number(i !== y || j !== x)),
          );
          const source = { front: Array(w).fill(1), right: Array(h).fill(1), rightOrder: "backFirst" };
          const q = "俯视图仅" + (y ? "后" : "前") + "排第 " + (x + 1) + " 格为空，其余均有积木。";
          for (const data of [
            source,
            { ...source, top },
            { ...source, top, rowOrder: "backFirst" },
            { ...source, top: top.slice().reverse() },
            { ...source, variant: top, rowOrder: "backFirst" },
          ]) {
            const copy = structuredClone(data),
              bound = alignProjections(data, q);
            assert.deepEqual(data, copy);
            assert.deepEqual(solveProjections(bound).top, top);
            assert.equal(bound.rightOrder, "backFirst");
          }
        }
    }
});

test("物理前后排的语义采用中央格、从右数及明确标注的逐排位图", () => {
  const top = [
    [1, 1, 1],
    [1, 0, 1],
  ];
  const data = { front: [3, 2, 2], right: [3, 2], top, rowOrder: "backFirst" };
  for (const q of [
    "俯视只有后排正中是空格，其余五格都有。",
    "俯视图仅后排第二格为空。",
    "俯视图中后排从右数第 2 格空着。",
    "从上面看，从后数第一排中间是空的。",
    "俯视图后排 101，前排 111。",
    "俯视图前排为[1,1,1]，后排为[1,0,1]。",
  ]) {
    const output = composeStage({ title: "按排核对", projections: data }, undefined, q);
    assert.ok(!output.error, q + output.summary);
    assert.deepEqual(output.verified.evidence.initial.projected.top, top);
    const { ways, minimumWays, arrangements } = output.verified.evidence.projections;
    assert.equal(ways, "5");
    assert.equal(minimumWays, "1");
    assert.deepEqual(
      arrangements.map((a) => a.count),
      [9, 10, 10, 10, 11],
    );
    assert.ok(arrangements.every((a) => a.heights[1][1] === 0 && a.heights[0][1] === 2));
    assert.match(output.summary, /后排第 2 格留空/);
  }
});

test("缺少前后依据、偶数列的中间、假设与双向可行时不猜镜像", () => {
  const data = {
    front: [2, 2, 2, 2],
    right: [2, 2],
    top: [
      [1, 0, 1, 1],
      [1, 1, 0, 1],
    ],
    rowOrder: "backFirst",
  };
  for (const q of [
    "俯视图第一排第二列为空。",
    "俯视只有后排正中是空格。",
    "如果俯视前排第二格为空，可以怎样摆？",
    "俯视图前排第二格是否为空？",
    "俯视图前排第一格有积木。",
    "俯视图占了六格。",
    "正面与侧面每列都一样高。",
  ])
    assert.deepEqual(alignProjections(data, q), data);
  assert.throws(() => alignProjections(data, "俯视图后排第一列是空格。"), /请重新核对/);
  assert.throws(() => alignProjections(data, "俯视图仅前排第一格是空格，其余五格都有。"), /总数/);
  assert.throws(() => alignProjections(data, "俯视图前排第六格为空。"), /超出/);
  assert.throws(() => alignProjections({ ...data, top: undefined }, "俯视前排第二格为空。"), /部分格子/);
});

test("组合位置与互相矛盾的声明都要核对，给定搭法不能单独翻面", () => {
  const data = { front: [1, 1, 1], right: [1, 1] };
  const q = "俯视图仅左前角和右后角是空格。";
  const top = [
    [0, 1, 1],
    [1, 1, 0],
  ];
  assert.deepEqual(alignProjections(data, q).top, top);
  assert.throws(() => alignProjections({ ...data, top, variant: top.slice().reverse() }, q), /核对/);
  assert.throws(() => alignProjections(data, q + "俯视图前排第一格有积木。"), /矛盾/);
});
