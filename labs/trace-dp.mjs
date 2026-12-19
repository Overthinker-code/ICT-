// The outside edge of both tables is a zero row and column. Visible grid
// points and non-empty sequence prefixes start at (1, 1).
const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const need = (ok, reason) => {
  if (!ok) throw RangeError(reason);
};
const zeros = (rows, cols) => Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(0));
const field = (label, unit = "") => ({ label, unit });
const control = (key, label, min, max, value) => ({ key, label, min, max, value, step: 1 });

function gridInput({ shape, blocked = [] }) {
  need(
    Array.isArray(shape) && shape.length === 2 && shape.every((n) => integer(n, 1, 10)),
    "shape 用 [点的行数, 点的列数]，每维为 1 到 10。只允许向右或向下走一步。",
  );
  const [rows, cols] = shape;
  const masks = Array(rows).fill(0);
  need(Array.isArray(blocked) && blocked.length <= rows * cols, "障碍用 [行, 列] 坐标对组成的数组。");
  for (const point of blocked) {
    need(
      Array.isArray(point) && point.length === 2 && integer(point[0], 1, rows) && integer(point[1], 1, cols),
      "障碍坐标从 1 开始，先行后列，不得越出点阵。",
    );
    const [r, c] = point, bit = 1 << (c - 1);
    need(!(masks[r - 1] & bit), "同一障碍只需给一次。");
    masks[r - 1] |= bit;
  }
  // Persist one small integer per row. An edit and its inverse have the
  // same representation across the browser, saved experiments and replay.
  const barriers = masks.map((v, i) => control("wall" + (i + 1), "第 " + (i + 1) + " 行障碍编码", 0, (1 << cols) - 1, v));
  return { rows, cols, barriers };
}

function pathTable(rows, cols, walls) {
  const table = zeros(rows, cols), blocked = [];
  for (let i = 1; i <= rows; i++) {
    for (let j = 1; j <= cols; j++) {
      if (walls[i - 1] & (1 << (j - 1))) blocked.push([i, j]);
      else table[i][j] = i === 1 && j === 1 ? 1 : table[i - 1][j] + table[i][j - 1];
    }
  }
  return { table, blocked };
}

function selectPath(table, row, col, rank) {
  if (!table[row][col]) return [];
  // Read routes by rank. The top and left predecessor classes are disjoint.
  const route = [[row, col]];
  while (row > 1 || col > 1) {
    const above = table[row - 1][col];
    if (rank <= above) row--;
    else {
      rank -= above;
      col--;
    }
    route.push([row, col]);
  }
  return route.reverse();
}

function sequences(a, b) {
  const strings = typeof a === "string" && typeof b === "string";
  need(strings || (Array.isArray(a) && Array.isArray(b)), "a、b 使用两段原始字符串，或同类短标签数组。");
  need(a.length <= 24 && b.length <= 24, "每条序列为 1 至 12 项。");
  const x = Array.from(a), y = Array.from(b);
  need(integer(x.length, 1, 12) && integer(y.length, 1, 12), "每条序列为 1 至 12 项。");
  const items = x.concat(y);
  need(
    items.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6) ||
      items.every((v) => typeof v === "string" && v.trim() && v.length <= 8 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(v)),
    "请统一使用数值或非空短标签，每个标签最多 8 个字符。",
  );
  return { a: x, b: y };
}

function subsequences(x, y) {
  const rows = x.length, cols = y.length;
  const table = zeros(rows, cols);
  // Key by the entire token sequence. Different embeddings of the same
  // subsequence count once. JSON array keys preserve token boundaries.
  const empty = new Map([["[]", []]]);
  const sets = Array.from({ length: rows + 1 }, () => Array(cols + 1).fill(empty));
  for (let i = 1; i <= rows; i++) {
    for (let j = 1; j <= cols; j++) {
      if (x[i - 1] === y[j - 1]) {
        table[i][j] = table[i - 1][j - 1] + 1;
        const extended = new Map();
        for (const prefix of sets[i - 1][j - 1].values()) {
          const seq = prefix.concat(x[i - 1]);
          extended.set(JSON.stringify(seq), seq);
        }
        sets[i][j] = extended;
      } else {
        const top = table[i - 1][j], left = table[i][j - 1];
        table[i][j] = Math.max(top, left);
        const upSet = sets[i - 1][j], leftSet = sets[i][j - 1];
        sets[i][j] = top === left ? new Map([...upSet, ...leftSet]) : top > left ? upSet : leftSet;
      }
    }
  }
  const solutions = [...sets[rows][cols].values()];
  function trace(rank) {
    const solution = solutions[rank - 1];
    let i = rows, j = cols, remaining = solution.length;
    const route = [[i, j]], matches = [];
    while (i && j) {
      if (x[i - 1] === y[j - 1]) {
        matches.push([i, j]);
        remaining--;
        i--; j--;
      } else if (sets[i - 1][j].has(JSON.stringify(solution.slice(0, remaining)))) i--;
      else j--;
      route.push([i, j]);
    }
    return { route: route.reverse(), matches: matches.reverse(), solution };
  }
  return { table, sets, solutions, trace };
}

export function dpModel(source) {
  const paths = source.kind === "paths";
  const data = paths ? gridInput(source) : sequences(source.a, source.b);
  const rows = paths ? data.rows : data.a.length, cols = paths ? data.cols : data.b.length;
  const total = rows * cols;
  const lcs = paths ? null : subsequences(data.a, data.b);
  const open = paths ? pathTable(rows, cols, Array(rows).fill(0)).table[rows][cols] : 0;
  const showResult = source.at === total || (source.at === undefined && (!paths || source.blocked !== undefined));
  const at = source.at === undefined ? (showResult ? total : 1) : source.at;
  need(integer(at, 1, total), "观察位置 at 从 1 到 " + total + "，从左上逐行填写。");
  const lenses = { label: "显示范围", items: ["逐格推演", "全表回溯"], value: Number(showResult) };
  const controls = [
    control("cursor", "观察位置", 1, total, at),
    control("view", lenses.label, 0, 1, lenses.value),
    control("sample", paths ? "路径序号" : "答案序号", 1, paths ? open : lcs.solutions.length, 1),
    ...(data.barriers ?? []),
  ];
  const quantities = {
    row: field("当前行"),
    column: field("当前列"),
    ...(paths
      ? { ways: field("到此路径", "条"), obstacles: field("已封点数", "个"), totalWays: field("终点路径总数", "条") }
      : { length: field("当前最长长度"), distinct: field("当前最长解数", "种"), totalLength: field("全串最长长度"), totalDistinct: field("全串最长解数", "种") }),
  };
  function frame(state) {
    const values = controls.map((c) => {
      const value = state[c.key] === undefined ? c.value : state[c.key];
      need(integer(value, c.min, c.max), c.label + "须为范围内的整数。");
      return value;
    });
    const [cursor, , sample, ...walls] = values;
    const row = Math.floor((cursor - 1) / cols) + 1, column = (cursor - 1) % cols + 1;
    const up = [row - 1, column], left = [row, column - 1], core = { rows, cols, row, column, sample };
    if (paths) {
      const { table, blocked } = pathTable(rows, cols, walls);
      const count = table[rows][cols], closed = !!(walls[row - 1] & (1 << (column - 1)));
      need(sample <= Math.max(1, count), "当前路径序号超过可走的路线数。");
      return {
        ...core, table, walls, blocked, closed, count, open,
        route: selectPath(table, rows, cols, sample),
        predecessors: closed ? [] : [up, left].filter(([r, c]) => r && c),
        read: { row, column, ways: table[row][column], obstacles: blocked.length, totalWays: count },
      };
    }
    const { a, b } = data, { table, sets, solutions } = lcs;
    const equal = a[row - 1] === b[column - 1];
    const predecessors = equal ? [[row - 1, column - 1]] : [up, left].filter(([i, j]) => table[i][j] === table[row][column]);
    return {
      ...core, a, b, table, equal, predecessors,
      ...lcs.trace(sample), count: solutions.length, solutions,
      read: { row, column, length: table[row][column], distinct: sets[row][column].size, totalLength: table[rows][cols], totalDistinct: solutions.length },
    };
  }
  return { source, total, controls, quantities, lenses, frame };
}

// Row snapshots come from two actual one-dimensional, in-place passes.
// A later disagreement need not be a new reuse, so keep both source cells.
export function bagTable(raw) {
  const { capacity, items, unit = "", at } = raw;
  need(Object.keys(raw).every(k => ["kind","items","capacity","unit","at"].includes(k)),
    "背包只需容量、物品原始数据和单位，不传已算好的行、方案或最大价值。");
  need(integer(capacity, 1, 32) && Array.isArray(items) && integer(items.length, 1, 10),
    "背包容量用 1 到 32 的整数，按原顺序给出 1 到 10 件物品。");
  need(typeof unit === "string" && /^[\p{L}]{0,8}$/u.test(unit), "重量单位请用短名称。");
  const names = new Set();
  const rows = Array.from(items, item => {
    need(Array.isArray(item) && item.length === 3, "每件物品用 [名称,重量,价值]。");
    const [name,w,v] = item;
    need(typeof name === "string" && /^[\p{L}\p{N}_-]{1,12}$/u.test(name) && !names.has(name),
      "每件物品要有一个不同的短名称。");
    names.add(name);
    need(integer(w,1,1e6) && integer(v,0,1e9), "每件物品的重量须为正整数，价值为非负整数，单位保持一致。");
    return [name,w,v];
  });
  const source = { kind:"knapsack", capacity, items:rows, unit, ...(at !== undefined && {at}) };
  const once = [Array(capacity+1).fill(0)], forward = [Array(capacity+1).fill(0)];
  const down = [...once[0]], up = [...forward[0]];
  for (const [,w,v] of rows) {
    for (let j = capacity; j >= w; j--) down[j] = Math.max(down[j], down[j-w]+v);
    for (let j = w; j <= capacity; j++) up[j] = Math.max(up[j], up[j-w]+v);
    once.push([...down]);
    forward.push([...up]);
  }
  let first = null;
  const frames = [];
  for (const [i,[name,w]] of rows.entries()) for (let j = 0; j <= capacity; j++) {
    const row = i+1, cursor = frames.length+1;
    const read = {row,capacity:j,once:once[row][j],forward:forward[row][j]};
    if (j >= w) Object.assign(read,{origin:j-w,prior:once[i][j-w],current:forward[row][j-w]});
    if (!first && read.once !== read.forward) first = {cursor,name,...read};
    frames.push({cursor,read});
  }
  const chosen = [];
  for (let i = rows.length, j = capacity; i > 0; i--) {
    if (once[i][j] !== once[i-1][j]) {
      chosen.unshift(rows[i-1][0]);
      j -= rows[i-1][1];
    }
  }
  const final = {once,forward,first,chosen,best:down[capacity],unbounded:up[capacity]};
  const quantities = { row:field("物品序号"),capacity:field("当前容量",unit),once:field("逆序更新"),
    forward:field("正序更新"),origin:field("来源容量",unit),prior:field("逆序读取"),current:field("正序读取") };
  return {source,frames,quantities,final,initial:first?.cursor ?? frames.length};
}

export function borderTable(raw) {
  const { shape, thickness = 1, at } = raw;
  need(Object.keys(raw).every(k=>["kind","shape","thickness","at"].includes(k)),
    "格子边框只需行列数和外圈层数，格数由程序计算。");
  need(Array.isArray(shape) && shape.length===2 && Array.from(shape).every(n=>integer(n,1,20)),
    "shape 给出 [小方格行数,小方格列数]，每维 1 至 20，不能填格点数。");
  const [rows,cols]=shape;
  need(integer(thickness,1,Math.ceil(Math.min(rows,cols)/2)), "外圈层数须在实际格子范围内。");
  const source={kind:"border",shape:[rows,cols],thickness,...(at!==undefined&&{at})};
  const frames=[];
  let blue=0,white=0,overlap=0;
  for(let row=1;row<=rows;row++)for(let column=1;column<=cols;column++){
    const across=row<=thickness || row>rows-thickness;
    const side=column<=thickness || column>cols-thickness;
    if(across||side)blue++;else white++;
    if(across&&side)overlap++;
    const cursor=frames.length+1;
    frames.push({cursor,read:{row,column,painted:Number(across||side),cross:Number(across&&side),blue,white}});
  }
  const quantities={row:field("当前行"),column:field("当前列"),painted:field("位于外圈"),
    cross:field("横竖重合"),blue:field("已数外圈格"),white:field("已数内部格")};
  return {source,frames,quantities,initial:frames.length,final:{blue,white,overlap,total:frames.length}};
}

export function tableDetail(s,f,final) {
  const r=f.read;
  if(s.kind==="border") {
    const region=r.cross?"属于横边和竖边重合的区域，只能算一次":r.painted?"属于外圈":"落在内部留白区";
    return "第 "+r.row+" 行第 "+r.column+" 列"+region+"。按行数到这里，外圈 "+r.blue+" 格，内部 "+r.white+" 格。";
  }
  const [name,,v]=s.items[r.row-1];
  const start=name+" 后，容量 "+r.capacity+s.unit+"。";
  if(r.origin===undefined)return start+"放不下这件物品，保留上一行的值。";
  const reuse=r.current>final.forward[r.row-1][r.origin];
  return start+"逆序从上一行读 dp["+r.origin+"] = "+r.prior+"，加 "+v+" 后与原值取较大者，得 "+r.once+
    "。正序读本行的 "+r.current+"，得 "+r.forward+"。"+
    (reuse?"该来源格本轮已被更新，再加 "+name+" 会重复使用同一件物品。":"");
}
