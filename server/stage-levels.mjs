import { fail, same } from "./experiment-rules.mjs";
import { levelText as fmt, nodesOf, sliceGraph, levelStatus } from "../labs/stage-levels.mjs";

export const levelsGuide =
  "题图是分段折线函数，比较水平线交点、方程解的个数、判断端点取值时，仅传 title 和 levels:{paths:[{vertices:[[x,y],…],include?:[首端点是否实心,末端点是否实心]}],isolated?:[[孤立实心点x,y]],height?:首条水平线高度,probe?:查看函数值的横坐标,target?:所求根数}。每条折线从左到右，顶点实心，遇空心点分段填写，禁止把断开的段连在一起。不传答案。";
const check = (ok, why) => {
  if (!ok) fail("levels", why);
};
const valid = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6;
const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(valid);
const keys = (x, allowed) =>
  x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).every((t) => allowed.includes(t));
function order(all) {
  const sorted = [...new Set(all)].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++)
    check(sorted[i] - sorted[i - 1] >= 1e-8, "不同的坐标过于接近，请先换用适合读数的量纲。");
  return sorted;
}
function normalize(raw) {
  check(
    keys(raw, ["paths", "isolated", "height", "probe", "target"]) &&
      Array.isArray(raw.paths) &&
      raw.paths.length >= 1 &&
      raw.paths.length <= 12,
    "请给出折线及其端点类型。",
  );
  const isolated = raw.isolated ?? [];
  check(
    Array.isArray(isolated) && isolated.length <= 12 && isolated.every(pair),
    "孤立点用独立的坐标对给出。",
  );
  const paths = raw.paths
    .map((a) => {
      check(
        keys(a, ["vertices", "include"]) &&
          Array.isArray(a.vertices) &&
          a.vertices.length >= 2 &&
          a.vertices.length <= 32 &&
          a.vertices.every(pair),
        "每段至少需要两个明确的坐标。",
      );
      const include = a.include ?? [true, true];
      check(
        Array.isArray(include) && include.length === 2 && include.every((v) => typeof v === "boolean"),
        "首尾请分别注明是否实心，空心写 false。",
      );
      for (let i = 1; i < a.vertices.length; i++)
        check(a.vertices[i][0] > a.vertices[i - 1][0], "每条折线的横坐标应严格递增，间断处不可跨接。");
      return { vertices: a.vertices, include };
    })
    .sort((a, b) => a.vertices[0][0] - b.vertices[0][0]);
  for (let i = 1; i < paths.length; i++)
    check(paths[i].vertices[0][0] >= paths[i - 1].vertices.at(-1)[0], "折线定义域互相覆盖，请核对题图。");
  check(
    paths.reduce((n, k) => n + k.vertices.length, isolated.length) <= 36,
    "请保留折点及端点，删去多余的采样点。",
  );
  const source = { paths, isolated };
  const nodes = nodesOf(source),
    edges = paths.flatMap(({ vertices: v }) => v.slice(1).map(([x, y], i) => [...v[i], x, y]));
  const domain = new Map();
  for (const { x, y, closed } of nodes)
    if (closed) {
      check(!domain.has(x), "同一横坐标有不同的实心点，请核准题图。");
      domain.set(x, y);
      check(!edges.some(([a, , c]) => a < x && x < c), "孤立点不能与折线内部同横坐标。");
    }
  const columns = order(nodes.map((v) => v.x)),
    heights = order(nodes.map((v) => v.y));
  const x0 = columns[0],
    x1 = columns.at(-1);
  const dy = heights.at(-1) - heights[0] || Math.max(1, Math.abs(heights[0]) * 0.25);
  const y0 = heights[0] - dy * 0.14,
    y1 = heights.at(-1) + dy * 0.14;
  const probe = raw.probe ?? nodes.find((n) => !n.closed)?.x ?? x0;
  const height = raw.height ?? (heights[0] + heights.at(-1)) / 2;
  check(valid(probe) && probe >= x0 && probe <= x1 && valid(height), "请核对水平线初值和要读数的横坐标。");
  if (raw.target != null) {
    check(Number.isInteger(raw.target) && raw.target >= 0 && raw.target <= 36, "所求交点数应为非负整数。");
    source.target = raw.target;
  }
  Object.assign(source, { height, probe });
  const bottom = Math.min(y0, height),
    top = Math.max(y1, height);
  return {
    source,
    nodes,
    edges,
    heights,
    columns,
    x0,
    x1,
    y0: bottom,
    y1: top,
    xs: 8 / (x1 - x0),
    ys: 4.6 / (top - bottom),
  };
}

// A separate counting proof works directly on the submitted polylines and
// endpoint flags. No scene coordinates or drawing samples enter this pass.
function checkSlice({ paths, isolated }, level, probe) {
  const ends = new Map();
  let flat = false,
    crossings = 0,
    ordinate;
  for (const { vertices, include } of paths) {
    for (let i = 0; i < vertices.length; i++) {
      const [x, y] = vertices[i];
      if ((i !== 0 || include[0]) && (i !== vertices.length - 1 || include[1])) ends.set(x, y);
      if (!i) continue;
      const [a, b] = vertices[i - 1];
      if (b === level && y === level) flat = true;
      if ((b - level) * (y - level) < 0) crossings++;
      if (a < probe && probe < x) ordinate = ((x - probe) * b + (probe - a) * y) / (x - a);
    }
  }
  for (const [x, y] of isolated) ends.set(x, y);
  for (const y of ends.values()) if (y === level) crossings++;
  return { count: flat ? -1 : crossings, ordinate: ends.get(probe) ?? ordinate };
}
export function verifyLevelFrame(p, shot) {
  const { height, abscissa } = shot.vars;
  const { count, ordinate } = checkSlice(p.source, height, abscissa);
  same("不同交点数", shot.measurements.count, count);
  same("探针是否落在定义域内", shot.measurements.defined, Number(ordinate != null));
  if (ordinate != null)
    same("探针对应的函数值", shot.measurements.fvalue, ordinate, Math.max(Math.abs(p.y0), Math.abs(p.y1)));
  same("横线位置", shot.points.Slice.y, (height - p.y0) * p.ys);
  same("探针位置", shot.points.ReadX.x, (abscissa - p.x0) * p.xs);
}
export function compileLevels(raw) {
  const p = normalize(raw);
  const { source, heights, x0, x1, y0, y1 } = p;
  const events = [];
  function add(a, b, k) {
    const { count } = sliceGraph(p, k, source.probe);
    same("临界高度分区计数", count, checkSlice(source, k, source.probe).count);
    events.push({
      range:
        a === b
          ? "k = " + fmt(k)
          : (a == null ? "(−∞" : "(" + fmt(a)) + ", " + (b == null ? "+∞)" : fmt(b) + ")"),
      k,
      count,
    });
  }
  add(null, heights[0], y0);
  for (const [i, k] of heights.entries()) {
    add(k, k, k);
    if (i + 1 < heights.length) add(k, heights[i + 1], (k + heights[i + 1]) / 2);
  }
  add(heights.at(-1), null, y1);
  const target = source.target;
  const marked = events.find((s) => s.count === target);
  p.events = events;
  p.law =
    "将折点、端点和孤立点的纵坐标分界，开区间和每个分界值分别计数。共享顶点只计一次，空心端点不计，整段重合记无穷多（count=-1）。";
  const samples = [source.height, marked?.k, ...heights, ...events.map((s) => s.k)];
  const stops = [...new Set(samples.filter(Number.isFinite))].slice(0, 5).map((k) => ({
    title: "k = " + fmt(k),
    set: { height: k },
    note: levelStatus(p, { vars: { height: k, abscissa: source.probe } }).split("。")[0] + "。",
  }));
  const xExpr = "(abscissa-(" + x0 + "))*" + p.xs,
    yExpr = "(height-(" + y0 + "))*" + p.ys;
  return {
    levels: p,
    driver: "height",
    controls: [
      { key: "height", label: "水平线 k", min: y0, max: y1, value: source.height },
      { key: "abscissa", label: "探针 x", min: x0, max: x1, value: source.probe },
    ],
    points: [
      { id: "Slice", x: 8, y: yExpr, drag: "height" },
      { id: "ReadX", x: xExpr, y: 0, drag: "abscissa" },
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 4.6 },
    ],
    objects: [
      { type: "point", at: "Slice" },
      { type: "point", at: "ReadX" },
      { type: "guide", from: "A", to: "B" },
    ],
    readings: [
      { key: "level", expr: "height", label: "水平线 k" },
      { key: "count", expr: "nRoots", label: "交点数" },
      { key: "defined", expr: "isDefined", label: "定义域内" },
      { key: "fvalue", expr: "probeValue", label: "探针 f(x)" },
    ],
    stops,
  };
}
