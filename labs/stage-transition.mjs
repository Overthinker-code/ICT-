// A finite conservative transfer system. T[i][j] is the share of source i
// transferred to destination j, including retention along the diagonal.
const sum = (row) => row.reduce((a, b) => a + b, 0);
function quantity(raw, title, max) {
  let v = raw;
  if (typeof raw === "string" && raw.length < 48) {
    const match = raw.trim().match(/^([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:\s*\/\s*([0-9]+(?:\.[0-9]+)?)|(%))?$/);
    if (match) v = Number(match[1]) / (match[3] ? 100 : Number(match[2] ?? 1));
  }
  if (!Number.isFinite(v) || v < 0 || v > max)
    throw Error(title + "须为 0 到 " + max + " 的有限数，可直接写分数。");
  return v;
}
function name(raw, limit) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > limit || /[<>\u0000-\u001f]/.test(raw))
    throw Error("请给出简短的状态名或单位。");
  return raw.trim();
}
export function transitionSpec(source) {
  const { labels, initial, matrix, steps, orientation = "rows", unit = "", start = 1 } = source ?? {};
  if (
    Object.keys(source ?? {}).some(
      (k) => !["labels", "initial", "matrix", "steps", "unit", "orientation", "start"].includes(k),
    )
  )
    throw Error("transition 仅支持 labels、initial、matrix、steps、unit、start 和 orientation。");
  if (!Number.isInteger(start) || start < 0 || start > steps)
    throw Error("初始观察步 start 须落在 0 到 steps 之间。");
  if (!Array.isArray(labels) || labels.length < 2 || labels.length > 7)
    throw Error("transition.labels 需要 2–7 个状态名称。");
  const names = Array.from(labels, (v) => name(v, 12));
  if (new Set(names).size !== names.length) throw Error("转移状态名不可重复。");
  if (!Number.isInteger(steps) || steps < 1 || steps > 80) throw Error("transition.steps 须为 1–80 的整数。");
  const size = names.length;
  const full = (a) => Array.isArray(a) && a.length === size;
  if (!full(initial) || !full(matrix) || !Array.from(matrix).every(full))
    throw Error("initial 须与状态数一致，matrix 须为同阶方阵，按来源逐行填写。");
  const first = Array.from(initial, (v, i) => quantity(v, names[i] + "初值", 1e10));
  if (sum(first) < 1e-10) throw Error("状态初值总量太小或全为零。");
  if (!["rows", "columns"].includes(orientation))
    throw Error("orientation 只能为 rows 或 columns，按来源选择行或列。");
  const rows = names.map((label, i) => {
    const sourceRow = names.map((_, j) => (orientation === "columns" ? matrix[j][i] : matrix[i][j]));
    const missing = sourceRow.indexOf(null);
    const row = sourceRow.map((v, j) =>
      j === missing ? 0 : quantity(v, label + " → " + names[j] + " 的转移比例", 1),
    );
    // Conservation determines precisely one explicitly omitted entry. Never
    // normalize a bad row, guess the missing destination or transpose by sum.
    const residual = 1 - sum(row);
    if (missing !== -1 && residual >= -1e-14) row[missing] = Math.max(0, residual);
    if (Math.abs(sum(row) - 1) > 1e-12)
      throw Error("状态「" + label + "」的转移比例之和必须为 1。请核对去向，或把唯一待求的一项写为 null。");
    return row;
  });
  return {
    labels: names,
    initial: first,
    matrix: rows,
    steps,
    start,
    unit: unit === "" ? "" : name(unit, 12),
  };
}

export function terminalStates({ matrix }) {
  return matrix.flatMap((row, i) => (row.every((v, j) => (i === j ? v === 1 : v === 0)) ? [i] : []));
}

// Precompute the bounded prefix once per compiler. Seeking backward, dragging
// and sampling probes all use the same full-precision snapshot, in any order.
export function transitionOperator(raw) {
  const { initial, matrix, steps } = transitionSpec(raw);
  const table = [initial];
  for (let n = 1; n <= steps; n++) {
    const previous = table[n - 1];
    table.push(initial.map((_, j) => previous.reduce((v, mass, i) => v + mass * matrix[i][j], 0)));
  }
  return function massAt(index, turn) {
    if (
      !Number.isInteger(turn) ||
      turn < 0 ||
      turn > steps ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= initial.length
    )
      throw Error("请按有效状态编号和整数步读取转移量。");
    return table[turn][index];
  };
}
