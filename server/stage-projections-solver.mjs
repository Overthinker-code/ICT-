import { fail } from "./experiment-rules.mjs";
import { orthographic, totalBlocks } from "../labs/stage-projections-model.mjs";

const check = (test, message) => {
  if (!test) fail("projections", message);
};
export const equalGrid = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const natural = (v, max = 12) => Number.isInteger(v) && v >= 0 && v <= max;
function profile(values, label) {
  check(
    Array.isArray(values) &&
      values.length > 0 &&
      values.length <= 6 &&
      Array.from(values).every((h) => natural(h)),
    label + "需要 1 至 6 个整数高度，每项为 0 至 12 层。",
  );
  return [...values];
}

function normalize(raw) {
  const keys = ["front", "right", "top", "variant", "rowOrder", "rightOrder"];
  check(
    raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).every((k) => keys.includes(k)),
    "正投影请给 front、right 和可选的 top、variant、rowOrder、rightOrder。",
  );
  const source = {
    front: profile(raw.front, "正视图"),
    right: profile(raw.right, "右视图"),
    rowOrder: raw.rowOrder === undefined ? "frontFirst" : raw.rowOrder,
    rightOrder: raw.rightOrder === undefined ? "frontFirst" : raw.rightOrder,
  };
  for (const order of [source.rowOrder, source.rightOrder])
    check(order === "frontFirst" || order === "backFirst", "排的顺序只能选 frontFirst 或 backFirst。");
  const front = [...source.front],
    right = [...source.right];
  if (source.rightOrder === "backFirst") right.reverse();
  const grid = (key, max) => {
    if (raw[key] === undefined) return null;
    const title = key === "top" ? "俯视图" : "给定搭法";
    const data = raw[key];
    check(
      Array.isArray(data) &&
        data.length === right.length &&
        Array.from(data).every(
          (row) =>
            Array.isArray(row) &&
            row.length === front.length &&
            Array.from(row).every((h) => natural(h, max)),
        ),
      title +
        "应有 " +
        right.length +
        " 排，每排 " +
        front.length +
        " 格。" +
        (key === "top" ? "1 表示有积木，0 表示空格。" : "每格填写 0 至 12 的整数堆高。"),
    );
    source[key] = data.map((row) => [...row]);
    const copy = data.map((row) => [...row]);
    if (source.rowOrder === "backFirst") copy.reverse();
    return copy;
  };
  const top = grid("top", 1),
    variant = grid("variant", 12);
  return { source, front, right, top, variant };
}

export function checkGrid({ front, right, top }, grid, title = "当前搭法") {
  check(
    Array.isArray(grid) &&
      grid.length === right.length &&
      grid.every((row) => Array.isArray(row) && row.length === front.length && row.every((h) => natural(h))),
    title + "的堆高必须为非负整数。",
  );
  const projected = orthographic(grid);
  for (const [x, h] of front.entries())
    check(
      projected.front[x] === h,
      title + "的正视图第 " + (x + 1) + " 列为 " + projected.front[x] + " 层，题设要求 " + h + " 层。",
    );
  for (const [y, h] of right.entries()) {
    check(
      projected.right[y] === h,
      title + "从前数第 " + (y + 1) + " 排最高为 " + projected.right[y] + " 层，题设要求 " + h + " 层。",
    );
    if (top)
      for (const [x, hit] of top[y].entries())
        check(
          projected.top[y][x] === hit,
          title + "从前数第 " + (y + 1) + " 排、第 " + (x + 1) + " 列与俯视图占位不一致。",
        );
  }
  return projected.count;
}

// At height h every demanded row and column needs a witness. A single
// stack can serve both only at a crossing with the same demanded height.
// Maximal savings are a maximum bipartite matching, separately at each h.
function matchMinimum({ front, right, top }, cap) {
  const base = top ? 1 : 0,
    grid = cap.map((row, y) => row.map((_, x) => top?.[y][x] ?? 0));
  const footprint = totalBlocks(grid),
    groups = [];
  let bound = footprint;
  const levels = [...new Set([...front, ...right])].filter((h) => h > base).sort((a, b) => a - b);
  for (const h of levels) {
    const rows = right.flatMap((v, y) => (v === h ? [y] : [])),
      cols = front.flatMap((v, x) => (v === h ? [x] : []));
    const match = new Map();
    const assign = (y, seen) => {
      for (const x of cols) {
        if (seen.has(x) || cap[y][x] !== h) continue;
        seen.add(x);
        if (!match.has(x) || assign(match.get(x), seen)) {
          match.set(x, y);
          return true;
        }
      }
      return false;
    };
    for (const y of rows) assign(y, new Set());
    const matchedRows = new Set(match.values());
    // An equally small set of rows/columns meeting every legal crossing
    // proves that no matching can share more stacks. Follow alternating
    // paths from the unmatched rows to obtain this cover.
    const seenRows = new Set(),
      seenCols = new Set();
    function visit(y) {
      if (seenRows.has(y)) return;
      seenRows.add(y);
      for (const x of cols)
        if (cap[y][x] === h) {
          seenCols.add(x);
          if (match.has(x)) visit(match.get(x));
        }
    }
    for (const y of rows) if (!matchedRows.has(y)) visit(y);
    const coverRows = rows.filter((y) => !seenRows.has(y)),
      coverCols = cols.filter((x) => seenCols.has(x));
    check(
      coverRows.length + coverCols.length === match.size &&
        rows.every((y) =>
          cols.every((x) => cap[y][x] !== h || coverRows.includes(y) || coverCols.includes(x)),
        ),
      "无法复核同高共用格的数量。",
    );
    const pairs = Array.from(match, ([x, y]) => ({ row: y + 1, column: x + 1 })).sort(
      (a, b) => a.row - b.row,
    );
    const cover = { rows: coverRows.map((y) => y + 1), columns: coverCols.map((x) => x + 1) };
    for (const [x, y] of match) grid[y][x] = h;
    for (const y of rows) if (!matchedRows.has(y)) grid[y][cap[y].indexOf(h)] = h;
    for (const x of cols) if (!match.has(x)) grid[cap.findIndex((row) => row[x] === h)][x] = h;
    const witnesses = rows.length + cols.length - match.size;
    const added = witnesses * (h - base);
    bound += added;
    groups.push({
      height: h,
      rows: rows.length,
      columns: cols.length,
      shared: match.size,
      witnesses,
      added,
      pairs,
      cover,
    });
  }
  return { grid, bound, footprint, groups };
}

// Independent exact optimum. In a minimum, a stack is either at its floor
// or is a row/column maximum, hence at its cap. Keep one best prefix per
// mask of witnessed columns, plus one bit for this row. Ties favour a
// different optimal layout, exposing ambiguity even at equal block counts.
function independentMinimum({ front, right, top }, cap, reference) {
  const done = 1 << front.length;
  let states = new Map([[0, { cost: 0, difference: 0, path: [], ways: 1n, minimumWays: 1n }]]);
  for (const [y, row] of cap.entries())
    for (const [x, high] of row.entries()) {
      const low = top?.[y][x] ?? 0;
      const next = new Map();
      for (const [mask, s] of states)
        for (const h of low === high ? [low] : [low, high]) {
          let k = mask | (h === front[x] ? 1 << x : 0) | (h === right[y] ? done : 0);
          if (x === front.length - 1) {
            if (!(k & done)) continue;
            k -= done;
          }
          const cost = s.cost + h,
            difference = s.difference + Number(h !== reference[y][x]),
            old = next.get(k);
          // All heights strictly below the cap satisfy the same maxima.
          // Count their full multiplicity, but only the floor can be optimal.
          const ways = (old?.ways ?? 0n) + s.ways * BigInt(h === high ? 1 : high - low);
          const minimumWays =
            !old || cost < old.cost
              ? s.minimumWays
              : cost === old.cost
                ? old.minimumWays + s.minimumWays
                : old.minimumWays;
          if (!old || cost < old.cost || (cost === old.cost && difference > old.difference))
            next.set(k, { cost, difference, path: [...s.path, h], ways, minimumWays });
          else {
            old.ways = ways;
            old.minimumWays = minimumWays;
          }
        }
      states = next;
    }
  const best = states.get(done - 1);
  check(best, "没有能同时满足正视图、右视图与俯视占位的搭法。");
  return {
    cost: best.cost,
    ways: best.ways,
    minimumWays: best.minimumWays,
    grid: right.map((_, y) => best.path.slice(y * front.length, (y + 1) * front.length)),
  };
}

// Coefficient n counts the layouts with exactly n blocks. Multiplication by
// z^low + ... + z^high adds one stack in a sliding window of integer heights.
function addStack(poly, low, high) {
  if (!poly.length || low > high) return [];
  const out = Array(poly.length + high).fill(0n);
  let sum = 0n;
  for (let i = low; i < out.length; i++) {
    if (i - low < poly.length) sum += poly[i - low];
    if (i > high) sum -= poly[i - high - 1];
    out[i] = sum;
  }
  return out;
}

// Inclusion-exclusion over columns missing their maximum. Within each
// row subtract the layouts missing its own maximum. No enumeration of
// boards is needed, even for totals whose counts exceed safe integers.
function countAssignments({ front, right, top }, cap) {
  const count = Array(totalBlocks(cap) + 1).fill(0n);
  for (let mask = 0; mask < 1 << front.length; mask++) {
    let sign = 1n;
    for (let bits = mask; bits; bits &= bits - 1) sign = -sign;
    let ways = [sign];
    for (let y = 0; y < right.length && ways.length; y++) {
      let all = ways,
        short = ways;
      for (let x = 0; x < front.length; x++) {
        const low = top?.[y][x] ?? 0;
        const high = Math.min(cap[y][x], front[x] - ((mask >> x) & 1));
        all = addStack(all, low, high);
        short = addStack(short, low, Math.min(high, right[y] - 1));
      }
      ways = all.map((v, i) => v - (short[i] ?? 0n));
      if (!ways.some(Boolean)) break;
    }
    for (const [i, waysAtTotal] of ways.entries()) count[i] += waysAtTotal;
  }
  return count;
}

export function solveProjections(raw) {
  const { source, front, right, top, variant } = normalize(raw);
  const request = { front, right, top };
  check(Math.max(...front) === Math.max(...right), "无解。正视图和右视图的最高层数不同，请核对两组列高。");
  const cap = right.map((r, y) =>
    front.map((f, x) => {
      if (top?.[y][x] === 0) return 0;
      check(
        !top || Math.min(f, r) > 0,
        "无解。俯视图从前数第 " + (y + 1) + " 排、第 " + (x + 1) + " 列有积木，对应侧面高度却是 0。",
      );
      return Math.min(f, r);
    }),
  );
  const maximum = checkGrid(request, cap, "无解。按俯视占位与两向限高，能搭出的最高形状");
  if (variant) checkGrid(request, variant, "给定搭法");
  const { grid, bound, footprint, groups } = matchMinimum(request, cap);
  const minimum = checkGrid(request, grid, "最少搭法");
  const independent = independentMinimum(request, cap, grid);
  check(minimum === bound && minimum === independent.cost, "最少块数的独立核对不一致，请核对各方向的投影。");
  const totals = countAssignments(request, cap);
  const count = totals.reduce((sum, n) => sum + n, 0n);
  check(
    count === independent.ways &&
      totals[minimum] === independent.minimumWays &&
      totals[maximum] === 1n &&
      totals.every((n, i) => (i < minimum ? n === 0n : n > 0n)),
    "符合投影的搭法计数复核不一致。",
  );
  const plans = [{ kind: "minimum", heights: grid }];
  if (maximum > minimum) {
    plans.push({ kind: "maximum", heights: cap });
    const distinct = (g) => g && !plans.some((plan) => equalGrid(plan.heights, g));
    let other = distinct(variant) ? variant : independent.grid;
    if (!distinct(other) && maximum > minimum + 1) {
      other = grid.map((row) => [...row]);
      const y = grid.findIndex((row, i) => row.some((h, x) => h < cap[i][x]));
      const x = grid[y].findIndex((h, j) => h < cap[y][j]);
      other[y][x] += Math.ceil((cap[y][x] - other[y][x]) / 2);
    }
    if (distinct(other)) {
      checkGrid(request, other, "对照搭法");
      plans.push({ kind: "variant", heights: other });
    }
  }
  const initial = variant ? plans.findIndex((p) => equalGrid(p.heights, variant)) : 0;
  return {
    source,
    front,
    right,
    top,
    minimum,
    maximum,
    unique: count === 1n,
    ways: String(count),
    minimumWays: String(independent.minimumWays),
    waysByCount: totals.slice(minimum).map(String),
    plans,
    initial,
    footprint,
    groups,
  };
}
