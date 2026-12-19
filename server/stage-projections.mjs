import { fail, same } from "./experiment-rules.mjs";
import { checkGrid, equalGrid, solveProjections } from "./stage-projections-solver.mjs";
import {
  cellLimits,
  encodeProjection,
  orthographic,
  projectionComparison,
  projectionEncoding,
  projectionGrid,
  totalBlocks,
} from "../labs/stage-projections-model.mjs";

export const projectionsGuide =
  "正投影反推无悬空的单位积木，只给 projections:{front:[正视左到右各列最大高度],right:[右视前到后各排最大高度],top?:[[0空或1占位,…],…],variant?:二维合法堆高}。每轴1至6格，高0至12。文字说前后排时，top 与 variant 首行写前排，省略 rowOrder。仅照抄首行为后排的表时用 rowOrder:'backFirst'，不要重复翻转。右视从后到前列出时用rightOrder:'backFirst'。没给俯视占位就省略top，不可擅填。自动求最少最多，逐格调整、旋转及三视图联动。";

const check = (test, msg) => {
  if (!test) fail("projections", msg);
};
const maxExpr = (a) => a.reduce((l, r) => "max(" + l + "," + r + ")");
const lookup = (expr, items) =>
  items.reduce((prior, value, i) => "select(" + expr + ">=" + i + "," + value + "," + prior + ")");
const closeMask = (column, qty, code) =>
  "select(" + maxExpr(column) + "<" + qty + "," + qty + "," + code + ")";

function settings(p, codec) {
  const { front, right, plans, initial } = p;
  const current = plans[initial].heights,
    at = encodeProjection(codec, current);
  let first = -1;
  for (let k = 0; k < front.length * right.length; k++) {
    const { min, max } = cellLimits(p, current, k);
    if (max > min) {
      first = k;
      break;
    }
  }
  const cell = first < 0 ? current.flat().indexOf(Math.max(...front)) : first;
  const controls = [{ key: "yaw", label: "立体视角", min: -180, max: 180, value: 32, unit: "°" }];
  const integer = (key, label, max, value) =>
    controls.push({ key, label, max, value, min: 0, step: 1, discrete: true });
  if (front.length * right.length > 1) integer("cell", "选中网格", front.length * right.length - 1, cell);
  for (const [i, { key, max }] of codec.rows.entries())
    if (max) integer(key, "第 " + (i + 1) + " 排组合", max, at[key]);
  return controls;
}

function planStops(p, codec) {
  const { plans, unique, minimum } = p;
  if (unique)
    return [
      { title: "唯一搭法", set: { yaw: 32 }, note: "每格堆高都已确定，旋转后仍是同一种搭法。" },
      { title: "转向正面", set: { yaw: 0 }, note: "俯角保持不变，对照正视图逐列核对最大高度。" },
      { title: "转向右侧", set: { yaw: 90 }, note: "右视图左边对应前排，右边对应后排。" },
    ];
  return plans.map(({ kind, heights }) => {
    const n = totalBlocks(heights);
    const title =
      (kind === "minimum"
        ? "最少"
        : kind === "maximum"
          ? "最多"
          : n === minimum
            ? "另一种最少"
            : "另一种搭法") +
      " " +
      n +
      " 块";
    const note =
      kind === "minimum"
        ? "逐格核对两向轮廓，同时满足两向最高点的格子可以共用。"
        : kind === "maximum"
          ? "每个允许占用的格子都取所在排与列中较小的限高。"
          : "与另一搭法对照，哪些格子的高度变了，哪些投影保持不变？";
    return { title, set: encodeProjection(codec, heights), note };
  });
}

// The bounded scene graph is the replay format. A cell contributes a
// vertex at its true height to the corresponding front-view column.
// For a synthetic control combination lacking a required maximum, fill
// its designated witness. Already legal inputs pass through unchanged.
export function compileProjections(raw, unit = "") {
  const p = solveProjections(raw),
    codec = projectionEncoding(p);
  return projectionScene(p, codec, unit);
}

function projectionScene(p, codec, unit) {
  const { front, right } = p,
    cols = front.length;
  const controls = settings(p, codec),
    points = [],
    values = [],
    objects = [];
  const vertex = (id, x, y, visible = true) => {
    points.push({ id, x, y });
    if (visible) objects.push({ type: "point", at: id });
  };
  if (cols * right.length === 1) values.push({ key: "cell", expr: 0 });
  const q = (y, x) => "q" + (y * cols + x),
    s = (y, x) => "S" + (y * cols + x);
  const reference = p.plans[0].heights;
  const rowWitness = right.map((h, y) => reference[y].indexOf(h));
  const colWitness = front.map((h, x) => reference.findIndex((row) => row[x] === h));
  for (const [y, row] of codec.rows.entries()) {
    for (const [x, { min, factor, radix }] of row.digits.entries()) {
      const proposal = radix === 1 ? min : min + "+mod(floor(" + row.key + "/" + factor + ")," + radix + ")";
      values.push({ key: q(y, x), expr: proposal });
      let height = q(y, x);
      if (radix > 1 && x === rowWitness[y])
        height = closeMask(
          front.map((_, j) => q(y, j)),
          right[y],
          height,
        );
      if (radix > 1 && y === colWitness[x])
        height = closeMask(
          right.map((_, i) => q(i, x)),
          front[x],
          height,
        );
      vertex(s(y, x), x, height);
    }
    vertex(
      "L" + y,
      y,
      lookup(
        "mod(cell," + cols + ")",
        front.map((_, x) => s(y, x) + "_y"),
      ),
      false,
    );
  }
  vertex("heading", "cos(yaw*pi/180)", "sin(yaw*pi/180)");
  vertex("pick", "mod(cell," + cols + ")", "floor(cell/" + cols + ")");
  const readings = [
    {
      key: "count",
      label: "当前积木",
      unit: "块",
      expr: right.flatMap((_, y) => front.map((_, x) => s(y, x) + "_y")).join("+"),
    },
    { key: "minimum", label: "最少需要", unit: "块", expr: p.minimum },
    { key: "maximum", label: "最多可搭", unit: "块", expr: p.maximum },
    {
      key: "height",
      label: "选中格堆高",
      unit: "层",
      expr: lookup(
        "pick_y",
        right.map((_, i) => "L" + i + "_y"),
      ),
    },
  ];
  return {
    projections: p,
    unit,
    controls,
    driver: "yaw",
    values,
    points,
    objects,
    readings,
    stops: planStops(p, codec),
  };
}

const certificates = new WeakMap();
function certify(protocol) {
  const fingerprint = JSON.stringify(protocol);
  const old = certificates.get(protocol);
  if (old?.fingerprint === fingerprint) return old;
  // Never import claims of optimality from a saved scene. Both the matching
  // bound and the independent dynamic program are re-run on the source.
  const p = solveProjections(protocol.source);
  check(
    Object.keys(protocol).every((k) => Object.hasOwn(p, k)),
    "正投影中包含未核验的附加结论。",
  );
  for (const key of Object.keys(p)) {
    // Older archives have no breakdown. Omitted data can be recomputed,
    // but a supplied count for any total has to match exactly.
    if (key === "waysByCount" && !Object.hasOwn(protocol, key)) continue;
    if (key !== "source")
      check(equalGrid(protocol[key], p[key]), "投影题设、解的唯一性或极值搭法与重新计算的结果不符。");
  }
  const codec = projectionEncoding(p);
  const { controls, stops, readings } = projectionScene(p, codec, "");
  const value = { p, codec, fingerprint, controls, stops, readings };
  certificates.set(protocol, value);
  return value;
}

function replay(p, codec, vars) {
  const board = codec.rows.map(({ key, max, digits }) => {
    const n = max ? vars[key] : 0;
    check(Number.isInteger(n) && n >= 0 && n <= max, "某排的积木状态超出有效范围。");
    return digits.map(({ min, radix, factor }) => min + (Math.floor(n / factor) % radix));
  });
  const preview = orthographic(board),
    reference = p.plans[0].heights;
  for (const [y, h] of p.right.entries()) if (preview.right[y] < h) board[y][reference[y].indexOf(h)] = h;
  for (const [x, h] of p.front.entries())
    if (preview.front[x] < h) board[reference.findIndex((row) => row[x] === h)][x] = h;
  return board;
}

export function verifyProjectionsFrame(protocol, shot, input) {
  if (!protocol) return;
  const { p, codec, controls, stops, readings } = certify(protocol);
  const { vars, points, measurements: m } = shot;
  const grid = projectionGrid(p, shot);
  const count = checkGrid(p, grid);
  check(equalGrid(grid, replay(p, codec, vars)), "逐格堆高与保存的搭法不一致。");
  const w = p.front.length,
    n = w * p.right.length;
  check(Number.isInteger(vars.cell) && vars.cell >= 0 && vars.cell < n, "选中格子超出俯视网格。");
  check(Number.isFinite(vars.yaw) && Math.abs(vars.yaw) <= 180, "视角超出一整圈。");
  const { x, y, height } = cellLimits(p, grid, vars.cell);
  same("选中列", points.pick.x, x);
  same("选中排", points.pick.y, y);
  same("立体视角横向分量", points.heading.x, Math.cos((vars.yaw * Math.PI) / 180), 1);
  same("立体视角纵向分量", points.heading.y, Math.sin((vars.yaw * Math.PI) / 180), 1);
  for (let i = 0; i < n; i++) same("投影列号", points["S" + i].x, i % w);
  check(m.height === height, "选中格堆高与实际层数不符。");
  check(m.count === count, "积木总数与逐格求和不符。");
  check(m.minimum === p.minimum, "最少块数与复算结果不符。");
  check(m.maximum === p.maximum, "最多块数与复算结果不符。");
  check(count >= p.minimum && count <= p.maximum, "积木总数超出已证明的可达范围。");
  if (input) {
    check(
      input.driver === "yaw" &&
        input.controls.length === controls.length &&
        controls.every((c, i) => {
          const a = input.controls[i];
          return (
            a.key === c.key &&
            a.label === c.label &&
            (a.unit ?? "") === (c.unit ?? "") &&
            a.min === c.min &&
            a.max === c.max &&
            a.step === c.step &&
            !!a.discrete === !!c.discrete &&
            a.value === c.value
          );
        }),
      "视角、网格或可调堆高范围与题设不一致。",
    );
    check(
      input.readings.length === readings.length &&
        readings.every((expected, i) =>
          Object.entries(expected).every(([k, v]) => input.readings[i][k] === v),
        ),
      "积木读数的名称、单位或计算方式与模型不一致。",
    );
    check(
      input.stops.length === stops.length &&
        stops.every(({ set, title }, i) => {
          const actual = input.stops[i].set;
          return (
            input.stops[i].title === title &&
            Object.keys(set).length === Object.keys(actual).length &&
            Object.entries(set).every(([k, v]) => actual[k] === v)
          );
        }),
      "最少、最多或对照位置与求解所得搭法不一致。",
    );
    check(
      shot.objects.length === n + 2 &&
        shot.objects.every((o, i) => {
          const id = i < n ? "S" + i : i === n ? "heading" : "pick";
          return (
            o.type === "point" &&
            o.refs[0] === id &&
            o.nodes[0].x === points[id].x &&
            o.nodes[0].y === points[id].y
          );
        }),
      "缺少立体视角、选中位置或投影所需的列高。",
    );
  }
}

export function projectionEvidence(protocol, shot) {
  verifyProjectionsFrame(protocol, shot);
  const heights = projectionGrid(protocol, shot),
    projection = orthographic(heights),
    { x, y, min, max, height } = cellLimits(protocol, heights, shot.vars.cell);
  return {
    heights,
    rowOrder: "frontFirst",
    ...projection,
    waysAtCount: certificates.get(protocol).p.waysByCount[projection.count - protocol.minimum],
    comparison: projectionComparison(protocol, heights),
    topGiven: !!protocol.top,
    selected: { row: y + 1, column: x + 1, height, min, max },
    base: protocol.footprint,
    matching: protocol.groups,
    ways: protocol.ways,
    minimumWays: protocol.minimumWays,
  };
}

export function projectionOpening(p, shot) {
  const { comparison } = projectionEvidence(p, shot);
  const bounds = p.unique
    ? "只有一种搭法，共 " + p.minimum + " 块。"
    : "固定前后和左右方向，共 " +
      p.ways +
      " 种搭法。最少 " +
      p.minimum +
      " 块，最多 " +
      p.maximum +
      " 块。初始搭法用了 " +
      comparison.initialCount +
      " 块。切换搭法后，画布会显示与初始搭法的差别。";
  const gaps = p.top?.flatMap((row,y) => row.flatMap((v,x) =>
    v ? [] : [(y===0?"前排":y===p.top.length-1?"后排":"第 "+(y+1)+" 排")+"第 "+(x+1)+" 格"]));
  const orientation = "俯视图下方是前排，右视图从左到右对应前排到后排。" +
    (gaps?.length && gaps.length<=4 ? "从左数，"+gaps.join("、")+"留空。" : "");
  if (p.unique) return bounds + orientation + "旋转立体图，逐列核对最高点。";
  const lower = p.top
    ? "俯视图有 " +
      p.footprint +
      " 个占位格，先各放一块，满足两向高度至少还需 " +
      (p.minimum - p.footprint) +
      " 块。"
    : "未给俯视占位，可以留空。若同一格能同时满足一排和一列的最高点，就能少用积木。";
  const totals = certificates.get(p).p.waysByCount;
  const cardinality = totals.length <= 6
    ? "按块数分，" + totals.map((n, i) => p.minimum + i + " 块有 " + n + " 种").join("、") + "。"
    : p.minimumWays === "1"
      ? "最少块数的搭法只有一种。"
      : "恰好用 " + p.minimum + " 块的有 " + p.minimumWays + " 种。";
  return (
    bounds +
    cardinality +
    lower +
    "每个允许占用的格都搭到本排与本列限高中的较小值，就得到最多搭法。" +
    orientation
  );
}
