import test from "node:test";
import assert from "node:assert/strict";
import { stageCompiler } from "../labs/stage-model.mjs";
import {
  cellLimits,
  changeStack,
  encodeProjection,
  occlusion,
  orthographic,
  projectionComparison,
  projectionEncoding,
  projectionGrid,
} from "../labs/stage-projections-model.mjs";
import { hitProjection, projectionLayout } from "../labs/stage-projections-painter.mjs";
import { composeStage, stageLab } from "./stage-tool.mjs";
import { checkStageFrame, scanStage } from "./stage-audit.mjs";
import { conceptSource, readConceptScene, refreshConceptView } from "./concept-artifact.mjs";
import {
  compileProjections,
  projectionEvidence,
  projectionOpening,
  verifyProjectionsFrame,
} from "./stage-projections.mjs";
import { solveProjections } from "./stage-projections-solver.mjs";

const core = {
  front: [3, 2, 1],
  right: [2, 3],
  top: [
    [1, 1, 0],
    [1, 1, 1],
  ],
};
const solve = (raw) => stageLab({ title: "投影与搭法", projections: raw });
function scene(raw) {
  const original = structuredClone(raw);
  const lab = solve(raw);
  assert.deepEqual(raw, original);
  const input = JSON.parse(JSON.stringify(lab.input)),
    p = input.projections;
  const model = stageCompiler(input),
    codec = projectionEncoding(p);
  const frame = (patch) => {
    const state = { ...model.defaults, ...patch },
      shot = model.frame(state);
    verifyProjectionsFrame(p, shot, input);
    assert.ok(checkStageFrame(input, state, shot.measurements).checked);
    return shot;
  };
  return { input, p, model, codec, frame };
}

test("占位格只给底层，未给俯视图时不擅自填满", () => {
  const occupied = scene(core);
  const open = scene({ front: core.front, right: core.right });
  assert.deepEqual([occupied.p.minimum, occupied.p.maximum], [8, 10]);
  assert.deepEqual([open.p.minimum, open.p.maximum], [6, 11]);
  assert.equal(open.p.top, null);
  assert.equal(occupied.p.footprint, 5);
  assert.equal(open.p.footprint, 0);
  for (const { p, frame, input } of [occupied, open])
    for (const [i, item] of input.stops.entries()) {
      const shot = frame(item.set),
        ev = projectionEvidence(p, shot);
      assert.deepEqual(ev.front, core.front);
      assert.deepEqual(ev.right, core.right);
      assert.equal(ev.count, shot.measurements.count);
      assert.equal(ev.topGiven, !!p.top);
      if (p.top) assert.deepEqual(ev.top, p.top);
      assert.deepEqual(ev.heights, p.plans[i].heights);
    }
});

test("等高见证的增广路径避免贪心配错，最少搭法仍覆盖全部要求", () => {
  const p = solveProjections({
    front: [3, 3],
    right: [3, 3],
    top: [
      [1, 1],
      [1, 0],
    ],
  });
  assert.equal(p.minimum, 7);
  assert.equal(p.maximum, 9);
  assert.deepEqual(p.plans[0].heights, [
    [1, 3],
    [3, 0],
  ]);
  assert.deepEqual(p.groups, [
    {
      height: 3,
      rows: 2,
      columns: 2,
      shared: 2,
      witnesses: 2,
      added: 4,
      pairs: [
        { row: 1, column: 2 },
        { row: 2, column: 1 },
      ],
      cover: { rows: [1, 2], columns: [] },
    },
  ]);
  const all = solveProjections({ front: [3, 3], right: [3, 3] });
  assert.equal(all.minimum, 6);
  assert.equal(all.maximum, 12);
  assert.notDeepEqual(all.plans[0].heights, all.plans[2].heights);
  assert.equal(orthographic(all.plans[2].heights).count, 6);
});

test("局部禁放会减少共用格，配对和覆盖分别给出可达数与上界", () => {
  const raw = {
    front: [3, 3, 3],
    right: [3, 3, 3],
    top: [
      [1, 1, 1],
      [1, 0, 0],
      [1, 0, 0],
    ],
  };
  const { p, frame } = scene(raw);
  const evidence = projectionEvidence(p, frame());
  const [{ pairs, cover, shared, added }] = evidence.matching;
  assert.deepEqual([p.minimum, p.maximum, shared, added], [13, 15, 2, 8]);
  assert.deepEqual(cover, { rows: [1], columns: [1] });
  assert.equal(new Set(pairs.map((pair) => pair.row)).size, shared);
  assert.equal(new Set(pairs.map((pair) => pair.column)).size, shared);
  for (const { row, column } of pairs) assert.equal(evidence.heights[row - 1][column - 1], 3);
  for (const [y, row] of raw.top.entries())
    for (const [x, occupied] of row.entries())
      if (occupied) assert.ok(cover.rows.includes(y + 1) || cover.columns.includes(x + 1));
  assert.equal(cover.rows.length + cover.columns.length, shared);
});

test("输入的前后顺序只换算一次，右视的镜像独立于俯视行序", () => {
  const request = {
    front: [1, 3, 2],
    right: [3, 1],
    rightOrder: "backFirst",
    rowOrder: "backFirst",
    top: [
      [0, 1, 1],
      [1, 0, 1],
    ],
    variant: [
      [0, 3, 2],
      [1, 0, 1],
    ],
  };
  const { p, frame } = scene(request);
  const heights = projectionGrid(p, frame());
  assert.deepEqual(heights, [
    [1, 0, 1],
    [0, 3, 2],
  ]);
  assert.deepEqual(p.right, [1, 3]);
  assert.deepEqual(p.top, [
    [1, 0, 1],
    [0, 1, 1],
  ]);
  assert.deepEqual(p.source.top, request.top);
  assert.deepEqual(p.source.right, request.right);
  assert.throws(() => solve({ ...request, rightOrder: "frontFirst" }), /无解|搭法/);
  const same = solveProjections({ ...request, right: [1, 3], rightOrder: "frontFirst" });
  assert.deepEqual(same.plans, p.plans);
  assert.equal(same.initial, p.initial);
});

test("允许的一种高度表为初始状态，状态重开后逐格保持", () => {
  const variant = [
    [2, 1, 0],
    [3, 2, 1],
  ];
  const artifact = composeStage({
    title: "积木",
    projections: { front: core.front, right: core.right, variant },
  });
  assert.ok(!artifact.error);
  const html = refreshConceptView(conceptSource(artifact.html)),
    lab = readConceptScene(html);
  assert.equal(lab.kind, "dynamicScene");
  const shot = stageCompiler(lab.input).frame();
  verifyProjectionsFrame(lab.input.projections, shot, lab.input);
  assert.deepEqual(projectionGrid(lab.input.projections, shot), variant);
  assert.equal(shot.measurements.count, 9);
  assert.match(artifact.summary, /最少 6 块，最多 11 块/);
  assert.deepEqual(artifact.verified.evidence.initial.projected.heights, variant);
  assert.ok(
    artifact.verified.evidence.observations.every(({ projected }) => projected.rowOrder === "frontFirst"),
  );
});

test("逐格增减可以转移最高堆的责任，不锁死最少解里的见证格", () => {
  const { p, frame, codec } = scene({ front: [2, 2], right: [2, 2] });
  let board = [
    [2, 0],
    [0, 2],
  ];
  const edit = (i, n) => {
    const next = changeStack(p, board, i, n);
    if (!next) return false;
    const shot = frame({ ...encodeProjection(codec, next), cell: i });
    assert.deepEqual(projectionGrid(p, shot), next);
    assert.equal(shot.measurements.height, next[Math.floor(i / 2)][i % 2]);
    board = next;
    return true;
  };
  assert.equal(edit(0, -1), false);
  assert.ok(edit(1, 2) && edit(2, 2));
  assert.equal(edit(1, 1), false);
  assert.ok(edit(0, -2) && edit(3, -2));
  assert.deepEqual(board, [
    [0, 2],
    [2, 0],
  ]);
  assert.equal(edit(0, -1), false);
  assert.equal(edit(1, -1), false);
});

test("右侧近处与正面前排分别决定遮挡，不因旋转模型改变投影视线", () => {
  const grid = [
    [1, 2, 0],
    [3, 1, 1],
  ];
  assert.deepEqual(occlusion(grid, 0), { front: 0, right: 1 });
  assert.deepEqual(occlusion(grid, 3), { front: 1, right: 1 });
  assert.deepEqual(occlusion(grid, 4), { front: 1, right: 1 });
  const { frame, p } = scene(core);
  for (const yaw of [-180, -90, -44.8, 0, 32, 90, 180]) {
    const s = frame({ yaw, cell: 3 });
    assert.deepEqual(projectionGrid(p, s), grid);
    assert.deepEqual([s.points.pick.x, s.points.pick.y], [0, 1]);
    assert.equal(s.measurements.height, 3);
  }
});

test("唯一解、整排零高度、空底盘和单格不制造无效变体", () => {
  for (const raw of [
    { front: [2], right: [2] },
    { front: [2, 0, 3, 1], right: [3] },
    { front: [0, 0], right: [0, 0, 0] },
    {
      front: [1, 2, 3],
      right: [3, 2, 1],
      top: [
        [0, 0, 1],
        [0, 1, 0],
        [1, 0, 0],
      ],
    },
  ]) {
    const { input, p, frame } = scene(raw);
    assert.equal(p.unique, true);
    assert.equal(p.minimum, p.maximum);
    assert.equal(p.plans.length, 1);
    assert.ok(input.controls.every((c) => ["yaw", "cell"].includes(c.key)));
    for (const stop of input.stops) assert.equal(frame(stop.set).measurements.count, p.minimum);
  }
});

test("不一致的高度、占位和候选搭法保留原数据并明确拒绝", () => {
  for (const patch of [
    { front: [3.1, 2, 1] },
    { right: [-1, 3] },
    { front: [] },
    { right: [13, 3] },
    { right: [1, 2] },
    { top: [[1, 1, 1]] },
    {
      top: [
        [1, 2, 0],
        [1, 1, 1],
      ],
    },
    {
      top: [
        [1, 1, 1],
        [0, 1, 1],
      ],
    },
    { front: [3, 2, 0] },
    {
      variant: [
        [0, 1, 0],
        [3, 1, 1],
      ],
    },
    {
      variant: [
        [1, 2],
        [3, 1],
      ],
    },
    { rightOrder: "auto" },
    { rowOrder: "mirror" },
    { rowOrder: null },
    { checked: true },
    { minimum: 3 },
    { plans: [] },
  ])
    assert.throws(() => compileProjections({ ...core, ...patch }));
  const source = {
    ...core,
    top: [
      [1, 1, 1],
      [0, 1, 1],
    ],
  };
  const before = structuredClone(source);
  const issue = composeStage({ title: "积木", projections: source });
  assert.ok(issue.error && issue.repairCanvas);
  assert.match(issue.summary, /无解.*第 1 列/);
  assert.deepEqual(source, before);
});

test("回传的极值、格高、总数、镜像、控件及保存的约束都需独立核对", () => {
  const { p, input, model } = scene(core);
  for (const change of [
    (shot) => shot.measurements.minimum++,
    (shot) => shot.measurements.maximum++,
    (shot) => shot.measurements.count--,
    (shot) => shot.measurements.height++,
    (shot) => (shot.points.heading.y *= -1),
    (shot) => shot.points.pick.x++,
    (shot) => (shot.points.S0.y = 0),
    (shot) => (shot.points.S2.y = 1),
    (shot) => (shot.vars.row1 = 1000),
    (shot) => shot.objects.pop(),
  ]) {
    const shot = model.frame();
    change(shot);
    assert.throws(() => verifyProjectionsFrame(p, shot, input));
  }
  for (const change of [
    (p) => p.minimum--,
    (p) => p.maximum++,
    (p) => (p.unique = true),
    (p) => (p.top[0][2] = 1),
    (p) => (p.source.front[1] = 1),
    (p) => p.plans[0].heights[0][0]++,
    (p) => p.groups[0].shared++,
    (p) => p.groups[0].pairs[0].row++,
    (p) => p.groups[0].cover.rows.pop(),
    (p) => (p.ways = "99"),
    (p) => (p.minimumWays = "99"),
  ]) {
    const corrupted = structuredClone(input);
    verifyProjectionsFrame(corrupted.projections, model.frame(), corrupted);
    change(corrupted.projections);
    assert.throws(() => scanStage(corrupted));
  }
  for (const change of [
    (s) => (s.driver = "row1"),
    (s) => (s.controls[0].max = 45),
    (s) => s.controls[2].max++,
    (s) => s.stops[1].set.row1--,
    (s) => (s.stops[1].title = "最多 9 块"),
    (s) => (s.readings[0].unit = "层"),
    (s) => (s.readings[2].label = "最少需要"),
    (s) => (s.readings[3].expr = "0"),
  ]) {
    const corrupted = structuredClone(input);
    change(corrupted);
    assert.throws(() => verifyProjectionsFrame(corrupted.projections, model.frame(), corrupted));
  }
});

test("六乘六的高塔保持有界，任意合法编辑和相机角均可回放", () => {
  const { input, p, model, codec } = scene({ front: Array(6).fill(12), right: Array(6).fill(12) });
  assert.equal(p.minimum, 72);
  assert.equal(p.maximum, 432);
  // A minimum has one full stack in each row and column, hence 6! layouts.
  assert.equal(p.minimumWays, "720");
  assert.equal(p.ways, "3810409611345623197378623030980464657");
  assert.equal(p.waysByCount.length, 361);
  assert.equal(p.waysByCount[0], "720");
  assert.deepEqual(p.waysByCount.slice(-3), ["666", "36", "1"]);
  assert.equal(p.waysByCount.reduce((n, s) => n + BigInt(s), 0n), BigInt(p.ways));
  assert.equal(input.controls.length, 8);
  assert.ok(input.points.length <= 44 && input.values.length <= 42);
  let seed = 105;
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 2 ** 32);
  };
  for (let i = 0; i < 150; i++) {
    const state = Object.fromEntries(input.controls.map((c) => [c.key, c.min + random(c.max - c.min + 1)]));
    const shot = model.frame(state);
    verifyProjectionsFrame(p, shot, input);
    const grid = projectionGrid(p, shot);
    const packed = encodeProjection(codec, grid);
    assert.deepEqual(projectionGrid(p, model.frame({ ...state, ...packed })), grid);
  }
});

test("独立穷举所有二乘三格三层以下的堆叠，按真实投影分组对照解集", () => {
  const groups = new Map();
  for (let code = 0; code < 3 ** 6; code++) {
    const board = Array.from({ length: 2 }, (_, i) =>
      Array.from({ length: 3 }, (_, j) => Math.floor(code / 3 ** (3 * i + j)) % 3),
    );
    const total = board.flat().reduce((a, b) => a + b, 0);
    const front = [0, 1, 2].map((x) => Math.max(board[0][x], board[1][x]));
    const right = board.map((r) => Math.max(...r));
    for (const top of [undefined, board.map((r) => r.map((h) => Number(h > 0)))]) {
      const key = JSON.stringify({ front, right, top });
      const g = groups.get(key) ?? { min: Infinity, max: 0, n: 0, minWays: 0, byCount: [] };
      g.byCount[total] = (g.byCount[total] ?? 0) + 1;
      if (total < g.min) g.minWays = 1;
      else if (total === g.min) g.minWays++;
      g.min = Math.min(g.min, total);
      g.max = Math.max(g.max, total);
      g.n++;
      groups.set(key, g);
    }
  }
  assert.ok(groups.size > 500);
  for (const [key, expected] of groups) {
    const p = solveProjections(JSON.parse(key));
    assert.deepEqual([p.ways, p.minimumWays], [String(expected.n), String(expected.minWays)]);
    assert.deepEqual(p.waysByCount, expected.byCount.slice(expected.min).map(String));
    assert.deepEqual(
      [p.minimum, p.maximum, p.unique, p.plans.length],
      [expected.min, expected.max, expected.n === 1, Math.min(3, expected.n)],
    );
  }
});

test("点选正、右视图能在同高遮挡格间轮换，俯视图自下向上为前到后", () => {
  for (const [w, h] of [
    [372, 424],
    [624, 356],
    [790, 435],
  ]) {
    const layout = projectionLayout(w, h, 2, 2, 2);
    const { front, right, top, u } = layout;
    const grid = [
        [2, 2],
        [2, 2],
      ],
      tiles = [];
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) tiles.push({ x: top.x + x * u, y: top.y + (1 - y) * u, w: u, h: u });
    const at = (b, i) =>
      hitProjection({ layout, hits: [], tiles }, { x: b.x + u / 2, y: b.y + u / 2 }, grid, i);
    assert.equal(at(front, 0), 2);
    assert.equal(at(front, 2), 0);
    assert.equal(at(right, 0), 1);
    assert.equal(at(right, 1), 0);
    assert.equal(at(top, 0), 2);
    const bounds = cellLimits({ front: [2, 2], right: [2, 2], top: null }, grid, 0);
    assert.deepEqual([bounds.min, bounds.max], [0, 2]);
  }
});

test("核对上下限的说明同时保留两份可达见证与逐排总数", async () => {
  const { stageEvidence } = await import("./stage-evidence.mjs");
  for (const spec of [core, { front: [2], right: [2] }]) {
    const lab = solve(spec);
    const { minimum, maximum, witnesses } = stageEvidence(lab).projections;
    assert.equal(witnesses.length, minimum === maximum ? 1 : 2);
    for (const { kind, heights, rowTotals } of witnesses) {
      assert.equal(
        rowTotals.reduce((a, b) => a + b),
        kind === "minimum" ? minimum : maximum,
      );
      assert.deepEqual(orthographic(heights).front, spec.front);
      assert.deepEqual(orthographic(heights).right, spec.right);
    }
  }
});

test("小型歧义投影给出每种搭法，画布、首句和交给讲解器的证据相同", async () => {
  const { compactArrangements, totalBlocks } = await import("../labs/stage-projections-model.mjs");
  const source = {
    front: [2, 3, 3],
    right: [2, 3],
    top: [
      [1, 0, 1],
      [1, 1, 1],
    ],
  };
  const { verified, summary } = composeStage({ title: "投影计数", projections: source });
  const { arrangements, ways, minimumWays } = verified.evidence.projections;
  assert.equal(ways, "5");
  assert.equal(minimumWays, "1");
  assert.ok(summary.includes("共 5 种搭法"));
  assert.deepEqual(
    arrangements.map((a) => a.count),
    [10, 11, 11, 11, 12],
  );
  assert.equal(new Set(arrangements.map((a) => JSON.stringify(a.heights))).size, 5);
  for (const { heights, count } of arrangements) {
    assert.deepEqual(orthographic(heights), { ...source, count });
    assert.equal(totalBlocks(heights), count);
  }
  assert.equal(compactArrangements(solveProjections({ front: [8, 8, 8], right: [8, 8, 8] })), undefined);
});

test("块数相同的另一种最少搭法仍须指出位置及占位变化", () => {
  const { p, codec, frame } = scene({ front: [3, 3], right: [3, 3] });
  const other = p.plans[2].heights;
  const evidence = projectionEvidence(p, frame(encodeProjection(codec, other)));
  assert.deepEqual(evidence.comparison, {
    initialCount: 6, count: 6, delta: 0, changed: 4, taller: 2, shorter: 2,
    added: 6, removed: 6, footprintChanges: 4,
  });
  assert.equal(evidence.waysAtCount, "2");
  assert.equal(projectionComparison(p, p.plans[p.initial].heights).changed, 0);
});

test("给定搭法是对照基准，选中格、相机和其他搭法不能改写初始数量", () => {
  const source = {
    front: [2, 3, 3],
    right: [2, 3],
    top: [[1, 0, 1], [1, 1, 1]],
    variant: [[2, 0, 2], [1, 3, 3]],
  };
  const { p, frame, input } = scene(source);
  assert.equal(p.initial, 2);
  assert.deepEqual(p.waysByCount, ["1", "3", "1"]);
  const first = frame({ yaw: -180, cell: 5 });
  assert.equal(projectionEvidence(p, first).waysAtCount, "3");
  const intro = projectionOpening(p, first);
  assert.match(intro, /初始搭法用了 11 块/);
  assert.match(intro, /10 块有 1 种、11 块有 3 种、12 块有 1 种/);
  for (const [i, delta] of [-1, 1, 0].entries()) {
    const shot = frame({ ...input.stops[i].set, yaw: 95, cell: i });
    const { comparison, count, waysAtCount } = projectionEvidence(p, shot);
    assert.equal(count, 11 + delta);
    assert.equal(comparison.delta, delta);
    assert.equal(comparison.footprintChanges, 0);
    assert.equal(comparison.initialCount, 11);
    assert.equal(waysAtCount, delta ? "1" : "3");
    assert.equal(projectionOpening(p, shot), intro);
  }
});

test("旧档案可补算分布，伪造分项、改写初始方案或细小非整数读数被拒绝", () => {
  const { p, frame } = scene(core);
  const shot = frame();
  const old = structuredClone(p);
  delete old.waysByCount;
  assert.deepEqual(projectionEvidence(old, shot), projectionEvidence(p, shot));
  old.waysByCount = [...p.waysByCount];
  verifyProjectionsFrame(old, shot);
  old.waysByCount[1] = "125";
  assert.throws(() => verifyProjectionsFrame(old, shot));
  assert.throws(() => verifyProjectionsFrame({ ...p, initial: 1 }, shot));
  for (const key of ["count", "height", "minimum", "maximum"]) {
    const edited = structuredClone(shot);
    edited.measurements[key] += 1e-9;
    assert.throws(() => verifyProjectionsFrame(p, edited));
  }
});
