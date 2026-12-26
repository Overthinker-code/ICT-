// Scaled partial pivoting for at most four simultaneous equations. A common
// implementation serves author-time inversion and parameter-dependent solves.
// Columns after the square block are independent right-hand sides.
export function eliminate(rows) {
  const n = rows.length;
  const a = rows.map((row, i) => {
    const norm = Math.max(...row.slice(0, n).map(Math.abs));
    if (!(norm > 0)) throw Error("联立约束第 " + (i + 1) + " 行系数全为零。请核对该状态的约束。");
    return row.map((v) => v / norm);
  });
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
    if (!(Math.abs(a[pivot][i]) > 1e-10))
      throw Error("联立约束不独立或接近退化，无法唯一求解。请核对独立条件或分开处理临界状态。");
    [a[pivot], a[i]] = [a[i], a[pivot]];
    const scale = a[i][i];
    for (let col = i; col < a[i].length; col++) a[i][col] /= scale;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const ratio = a[j][i];
      for (let col = i; col < a[j].length; col++) a[j][col] -= ratio * a[i][col];
    }
  }
  const answers = a.map((row) => row.slice(n));
  for (const [i, row] of rows.entries()) {
    for (let k = 0; k < row.length - n; k++) {
      const b = row[n + k];
      let diff = -b,
        size = Math.abs(b);
      for (let j = 0; j < n; j++) {
        const term = row[j] * answers[j][k];
        diff += term;
        size += Math.abs(term);
      }
      if (!Number.isFinite(size) || Math.abs(diff) > 1e-9 * size)
        throw Error("联立约束第 " + (i + 1) + " 行回代残差过大，请检查量级、单位与退化条件。");
    }
  }
  return answers;
}

// Every component references exactly the same argument list. Share one
// solution among them within this compiler only. Cache the complete numeric
// input, so inverse dragging, edits and out-of-order probes never share state.
export function linearOperators() {
  const operators = {};
  for (let n = 1; n <= 4; n++) {
    let prior, answer;
    const solve = (axis, ...data) => {
      if (!Number.isInteger(axis) || axis < 0 || axis >= n) throw Error("联立方程分量越界。");
      if (!prior || data.some((v, i) => !Object.is(v, prior[i]))) {
        const rows = Array.from({ length: n }, (_, i) => data.slice(i * (n + 1), (i + 1) * (n + 1)));
        answer = eliminate(rows);
        prior = data;
      }
      return answer[axis][0];
    };
    // The scalar grammar validates primitive arity before evaluation.
    operators["linear" + n] = Object.defineProperty(solve, "length", { value: 1 + n * (n + 1) });
  }
  return operators;
}
