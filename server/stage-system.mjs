// Eliminate a small fixed matrix at authoring time. Only scalar expressions
// and the *original* equations enter the runtime. Each replay, including an
// edit, checks the residual against the unreduced equations at that setting.
export const systemGuide = [
  "可选，同时求解 2–4 个连续量。{unknowns:[未知量名,...],rows:[{coefficients:[各未知量的数值系数],rhs:右端数值或控件表达式},...]}，每个未知量一条独立方程。解可直接用于 values、points、readings。",
  "平面刚体运动的两个未知量依序为中心水平速度和逆时针角速度时，一行可简写为 {contactY:接触处相对中心的有向高度数值,speed:该处水平速度或表达式}，上正下负，向右为正。所有单位须统一。",
].join("");

function inverse(matrix) {
  const size = matrix.length;
  // Scale each equation separately so that a change of units in one row
  // cannot hide an almost dependent pivot. Scale the identity with it.
  const a = matrix.map((row, i) => {
    const norm = Math.max(...row.map(Math.abs));
    if (!(norm > 0)) throw Error("方程系数不能全为零。");
    return [...row, ...row.map((_, j) => Number(i === j))].map((v) => v / norm);
  });
  for (let i = 0; i < size; i++) {
    let p = i;
    for (let j = i + 1; j < size; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
    if (!(Math.abs(a[p][i]) > 1e-10)) throw Error("约束不独立或接近退化，请补充独立条件。");
    [a[p], a[i]] = [a[i], a[p]];
    const pivot = a[i][i];
    a[i] = a[i].map((v) => v / pivot);
    for (let j = 0; j < size; j++) {
      if (i === j) continue;
      const mult = a[j][i];
      a[j] = a[j].map((v, k) => v - mult * a[i][k]);
    }
  }
  return a.map((row) => row.slice(size));
}

function linear(row, names) {
  return row
    .map((c, i) => {
      if (!Number.isFinite(c) || Math.abs(c) > 1e9) throw Error("联立方程数值过大，请统一单位。");
      return c === 0 ? "" : "(" + c + ")*" + names[i];
    })
    .filter(Boolean)
    .join("+");
}

export function compileSystem(input, { unknowns, rows }) {
  if (
    !Array.isArray(unknowns) ||
    unknowns.length < 2 ||
    unknowns.length > 4 ||
    new Set(unknowns).size !== unknowns.length ||
    !unknowns.every((k) => typeof k === "string" && /^[A-Za-z]\w{0,23}$/.test(k)) ||
    !Array.isArray(rows) ||
    rows.length !== unknowns.length
  )
    throw Error("system 需要 2–4 个不同的未知量名和等量的独立方程。");
  const rhs = [];
  const matrix = rows.map((row, i) => {
    const contact = row?.contactY != null;
    if (
      contact &&
      (unknowns.length !== 2 || !Number.isFinite(row.contactY) || row.coefficients || row.rhs != null)
    )
      throw Error("接触约束的未知量依次是水平速度和逆时针角速度，contactY 应为带符号的相对高度。");
    const factors = contact ? [1, -row.contactY] : row?.coefficients;
    const expr = contact ? row.speed : row?.rhs;
    if (
      !(Number.isFinite(expr) || (typeof expr === "string" && expr.trim() && expr.length <= 140)) ||
      !Array.isArray(factors) ||
      factors.length !== unknowns.length ||
      !factors.every(Number.isFinite)
    )
      throw Error("每条方程需要与未知量一一对应的常数系数和独立右端。");
    rhs.push({ key: "systemRhs" + i, expr });
    return factors;
  });
  const names = rhs.map((r) => r.key);
  const solved = inverse(matrix).map((row, i) => ({ key: unknowns[i], expr: linear(row, names) }));
  const used = new Set([...input.controls, ...input.values].map((v) => v.key));
  if ([...unknowns, ...names].some((k) => used.has(k)) || unknowns.some((k) => names.includes(k)))
    throw Error("联立方程中的未知量将自动求解，请移除重名控件和重复定义。");
  input.values.push(...rhs, ...solved);
  input.checks.push(
    ...matrix.map((row, i) => ({
      label: "联立约束 " + (i + 1),
      left: linear(row, unknowns),
      right: names[i],
      op: "eq",
    })),
  );
}
