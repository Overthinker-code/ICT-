// Canonical coordinates: x grows from left to right, y from front to back.
// Screen-space mirroring belongs to the camera, never to the height matrix.
export const totalBlocks = (grid) => grid.reduce((n, row) => n + row.reduce((s, h) => s + h, 0), 0);
export function orthographic(grid) {
  return {
    front: grid[0].map((_, x) => Math.max(...grid.map((row) => row[x]))),
    right: grid.map((row) => Math.max(...row)),
    top: grid.map((row) => row.map((h) => Number(h > 0))),
    count: totalBlocks(grid),
  };
}
export function projectionGrid({ front, right }, shot) {
  return right.map((_, y) => front.map((_, x) => shot.points["S" + (y * front.length + x)].y));
}

// Every height is an integer in a short interval. Encode each row with
// mixed radices, so that up to 36 independently edited stacks, the selected
// cell and the view angle fit the eight numeric controls used for replay.
// Cells forced by a unique possible witness need no digit.
export function projectionEncoding({ front, right, top }) {
  const high = right.map((r, y) => front.map((f, x) => (top?.[y][x] === 0 ? 0 : Math.min(f, r))));
  const low = high.map((row, y) =>
    row.map((h, x) => {
      const onlyRow = h === right[y] && row.filter((v) => v === h).length === 1;
      const onlyCol = h === front[x] && high.filter((r) => r[x] === h).length === 1;
      return onlyRow || onlyCol ? h : (top?.[y][x] ?? 0);
    }),
  );
  const rows = high.map((row, y) => {
    let product = 1;
    const digits = row.map((h, x) => {
      const min = low[y][x],
        radix = h - min + 1,
        factor = product;
      product *= radix;
      return { min, radix, factor };
    });
    return { key: "row" + (y + 1), max: product - 1, digits };
  });
  return { high, low, rows };
}

export function encodeProjection(codec, grid) {
  const result = {};
  for (const [y, { key, max, digits }] of codec.rows.entries()) {
    if (!max) continue;
    result[key] = digits.reduce((n, { min, factor }, x) => n + (grid[y][x] - min) * factor, 0);
  }
  return result;
}

// All other stacks stay fixed. Removing a sole row/column maximum would
// change that silhouette. Raising any stack beyond either view is forbidden.
export function cellLimits({ front, right, top }, grid, index) {
  const x = index % front.length,
    y = Math.floor(index / front.length);
  const rowRequired = grid[y].every((h, j) => x === j || h < right[y]);
  const colRequired = grid.every((row, i) => y === i || row[x] < front[x]);
  const min = Math.max(top?.[y][x] ?? 0, rowRequired ? right[y] : 0, colRequired ? front[x] : 0);
  const max = top?.[y][x] === 0 ? 0 : Math.min(front[x], right[y]);
  return { x, y, min, max, height: grid[y][x], rowRequired, colRequired };
}

export function changeStack(protocol, grid, index, delta) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= grid.length * grid[0].length ||
    !Number.isInteger(delta)
  )
    return;
  const { x, y, min, max, height } = cellLimits(protocol, grid, index);
  const h = height + delta;
  if (h < min || h > max) return;
  return grid.map((row, i) => (y === i ? row.map((v, j) => (x === j ? h : v)) : [...row]));
}

export function occlusion(grid, index) {
  const cols = grid[0].length,
    x = index % cols,
    y = Math.floor(index / cols),
    h = grid[y][x];
  const front = Math.max(0, ...grid.slice(0, y).map((row) => row[x]));
  const right = Math.max(0, ...grid[y].slice(x + 1));
  return { front: Math.min(h, front), right: Math.min(h, right) };
}
