import { fail } from "./experiment-rules.mjs";

const expect = (ok, message) => {
  if (!ok) fail("table", message);
};
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const matrix = (r, c) => Array.from({ length: r + 1 }, () => Array(c + 1).fill(0));

// Count by the first obstacle on a route. This does not use the visual
// table's local addition rule, even when several obstacles share a row.
function walks(dr, dc) {
  if (dr < 0 || dc < 0) return 0;
  let answer = 1;
  for (let k = 1; k <= dr; k++) answer = (answer * (dc + k)) / k;
  return answer;
}
function pathsReference(s, p) {
  const [rows, cols] = s.shape, blocked = [], firstHits = [];
  const waysTo = (r, c) => firstHits.reduce(
    (n, [i, j, visits]) => n - visits * walks(r - i, c - j),
    walks(r - 1, c - 1),
  );
  const table = matrix(rows, cols);
  for (let r = 1; r <= rows; r++) {
    const mask = p["wall" + r];
    for (let c = 1; c <= cols; c++) {
      const closed = mask === undefined
        ? s.blocked?.some(([i, j]) => r === i && j === c)
        : Math.floor(mask / 2 ** (c - 1)) % 2;
      if (closed) {
        blocked.push([r, c]);
        firstHits.push([r, c, waysTo(r, c)]);
      } else table[r][c] = waysTo(r, c);
    }
  }
  return { rows, cols, table, blocked, open: walks(rows - 1, cols - 1) };
}

// Enumerate distinct subsequences of A. Ascending masks encounter each one
// in its shortest A prefix first. Greedy matching gives its shortest B prefix.
function sequenceReference(s) {
  const a = Array.from(s.a), b = Array.from(s.b);
  const rows = a.length, cols = b.length;
  const table = matrix(rows, cols), counts = matrix(rows, cols);
  const seen = new Set(), longest = new Set();
  for (let mask = 0; mask < 2 ** rows; mask++) {
    const tokens = a.filter((_, j) => mask & (1 << j));
    const key = JSON.stringify(tokens);
    if (seen.has(key)) continue;
    seen.add(key);
    let column = 0;
    for (const token of tokens) {
      column = b.indexOf(token, column) + 1;
      if (!column) break;
    }
    if (!column && tokens.length) continue;
    const row = mask ? Math.floor(Math.log2(mask)) + 1 : 0;
    if (tokens.length > table[rows][cols]) longest.clear();
    if (tokens.length >= table[rows][cols]) longest.add(key);
    for (let r = row; r <= rows; r++) for (let c = column; c <= cols; c++) {
      if (tokens.length < table[r][c]) continue;
      if (tokens.length > table[r][c]) {
        table[r][c] = tokens.length;
        counts[r][c] = 0;
      }
      counts[r][c]++;
    }
  }
  return { a, b, rows, cols, table, counts, longest };
}

function checkRoute(ref, f, sample) {
  const { rows, cols, table, blocked, open } = ref;
  const count = table[rows][cols];
  expect(f.count === count && f.open === open && same(f.blocked, blocked), "障碍或终点路径数与原始点阵不符。");
  const masks = Array(rows).fill(0);
  for (const [i, j] of blocked) masks[i - 1] += 2 ** (j - 1);
  expect(same(masks, f.walls), "图上障碍和原始输入不匹配。");
  expect(f.route.length === (count ? rows + cols - 1 : 0), "路线长度不符。");
  let rank = 1, r = 1, c = 1;
  for (const [i, j] of f.route) {
    if (i === r && j === c + 1) rank += table[i - 1][j];
    else expect((i === r + 1 && j === c) || (i === 1 && j === 1 && r === 1 && c === 1), "路线只能向右或向下走一步。");
    expect(table[i]?.[j] > 0, "路线经过了不可达的点。");
    r = i; c = j;
  }
  if (count) expect(r === rows && c === cols && rank === sample, "路径序号与终点不匹配。");
}

function checkMatches(ref, f, sample) {
  const { rows, cols, a, b, longest, table } = ref;
  expect(same(f.a, a) && same(f.b, b), "两条序列的行列顺序不符。");
  const keys = new Set(f.solutions.map((seq) => JSON.stringify(seq)));
  expect(
    f.count === longest.size && f.solutions.length === f.count && keys.size === f.count &&
      [...keys].every((key) => longest.has(key)) && same(f.solution, f.solutions[sample - 1]),
    "请按子序列内容去重，并检查最长解的取值和数量。",
  );
  const matches = [];
  let [r, c] = f.route[0];
  expect(r === 0 || c === 0, "回溯必须抵达空前缀。");
  for (const [i, j] of f.route.slice(1)) {
    const dr = i - r, dc = j - c;
    if (dr === 1 && dc === 1) {
      expect(a[i - 1] === b[j - 1] && table[i][j] === table[r][c] + 1, "斜向匹配的元素不相等。");
      matches.push([i, j]);
    } else expect(
      ((dr === 0 && dc === 1) || (dr === 1 && dc === 0)) && table[i][j] === table[r][c],
      "跳过字符时长度应保持不变。",
    );
    r = i; c = j;
  }
  expect(
    r === rows && c === cols && same(f.matches, matches) && same(matches.map(([i]) => a[i - 1]), f.solution),
    "表格高亮的字符与选中答案不一致。",
  );
}

// Cache references only for the current audit, never across questions.
export function tableCheck(s) {
  const paths = s.kind === "paths";
  let ref = paths ? null : sequenceReference(s), last;
  return (p, f) => {
    if (paths) {
      const key = Array.from({ length: s.shape[0] }, (_, i) => p["wall" + (i + 1)] ?? "-").join("/");
      if (last !== key) ref = pathsReference(s, p);
      last = key;
    }
    const { rows, cols, table } = ref;
    const cursor = p.cursor ?? s.at ?? (paths && s.blocked === undefined ? 1 : rows * cols);
    const row = Math.ceil(cursor / cols), column = cursor - (row - 1) * cols;
    const sample = p.sample ?? 1;
    expect(f.rows === rows && f.cols === cols && f.row === row && f.column === column && f.sample === sample, "行列位置不符。");
    expect(same(f.table, table), "逐格计算结果与独立复算不符。");
    const up = [row - 1, column], left = [row, column - 1], value = table[row][column];
    if (paths) {
      checkRoute(ref, f, sample);
      const closed = ref.blocked.some(([r, c]) => r === row && c === column);
      const parents = [];
      if (!closed && row > 1) parents.push(up);
      if (!closed && column > 1) parents.push(left);
      expect(closed === f.closed && same(f.predecessors, parents), "点阵前驱或封闭状态不符。");
      return { row, column, ways: value, obstacles: ref.blocked.length, totalWays: table[rows][cols] };
    }
    checkMatches(ref, f, sample);
    const equal = ref.a[row - 1] === ref.b[column - 1];
    const parents = [];
    if (equal) parents.push([row - 1, column - 1]);
    else {
      if (table[row - 1][column] === value) parents.push(up);
      if (table[row][column - 1] === value) parents.push(left);
    }
    expect(f.equal === equal && same(f.predecessors, parents), "公共子序列的前驱不符。");
    return { row, column, length: value, distinct: ref.counts[row][column], totalLength: table[rows][cols], totalDistinct: ref.counts[rows][cols] };
  };
}

export function tableSamples(model, defaults) {
  const p = { ...defaults, cursor: model.total, view: 1 };
  const f = model.frame(p);
  const variants = [];
  if (model.source.kind === "paths") {
    for (const sample of new Set([Math.ceil(f.count / 2), f.count])) if (sample > 1) variants.push({ ...p, sample });
    for (const [r, c] of [[1, 1], [Math.ceil(f.rows / 2), Math.ceil(f.cols / 2)], [f.rows, f.cols]]) {
      const key = "wall" + r;
      variants.push({ ...p, [key]: p[key] ^ (1 << (c - 1)) });
    }
  } else {
    for (let sample = 2; sample <= f.count; sample++) variants.push({ ...p, sample });
  }
  return [...new Map(variants.map((v) => [JSON.stringify(v), v])).values()];
}

// The independent reference uses fixed preceding rows and explicit copy
// counts. It never sweeps the same row in-place in either direction.
export function bagCertificate(s) {
  const { capacity:C, items } = s;
  const once = matrix(items.length,C), forward = matrix(items.length,C), frames = [];
  let first = null;
  for (const [i,[name,w,v]] of items.entries()) {
    const row = i+1;
    for (let j=0;j<=C;j++) {
      once[row][j]=once[i][j];
      if(j>=w)once[row][j]=Math.max(once[row][j],once[i][j-w]+v);
      for(let n=0;n*w<=j;n++)
        forward[row][j]=Math.max(forward[row][j],forward[i][j-n*w]+n*v);
      const cursor=frames.length+1;
      const read={row,capacity:j,once:once[row][j],forward:forward[row][j]};
      if(j>=w)Object.assign(read,{origin:j-w,prior:once[i][j-w],current:forward[row][j-w]});
      if(!first && read.once!==read.forward)first={cursor,name,...read};
      frames.push({cursor,read});
    }
  }
  let best=0,chosen=[];
  for(let mask=1;mask<2**items.length;mask++){
    const picked=items.filter((_,i)=>mask&(1<<i));
    const value=picked.reduce((t,row)=>t+row[2],0);
    if(value>best&&picked.reduce((t,row)=>t+row[1],0)<=C){
      best=value;
      chosen=picked.map(row=>row[0]);
    }
  }
  expect(best===once.at(-1)[C],"逆序更新和独立子集枚举的最优值不一致。");
  return {frames,final:{once,forward,first,chosen,best,unbounded:forward.at(-1)[C]}};
}
export function borderCertificate(s){
  const {shape:[rows,cols],thickness:t}=s;
  const h=Math.max(rows-2*t,0),w=Math.max(cols-2*t,0);
  const total=rows*cols,white=h*w,blue=total-white,overlap=(rows-h)*(cols-w);
  const frames=Array.from({length:total},(_,i)=>{
    const cursor=i+1,row=Math.floor(i/cols)+1,column=i%cols+1;
    const middleRow=Math.min(row,rows-row+1)>t;
    const middleColumn=Math.min(column,cols-column+1)>t;
    const blank=Math.min(h,Math.max(0,row-1-t))*w+
      (middleRow?Math.min(w,Math.max(0,column-t)):0);
    return {cursor,read:{row,column,painted:Number(!(middleColumn&&middleRow)),
      cross:Number(!middleColumn&&!middleRow),blue:cursor-blank,white:blank}};
  });
  return {frames,final:{blue,white,overlap,total}};
}
