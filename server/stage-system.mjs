import { transitionGuide } from "./stage-transition.mjs";
import { transitionSpec } from "../labs/stage-transition.mjs";
import { auditOperands } from "./plot-domain.mjs";
import { eliminate } from "../labs/stage-linear.mjs";

export const systemGuide = [
  transitionGuide,
  '给出原始线性约束即可。未知量1–4个，每个对应一条独立方程。示例 {unknowns:["u","v"],equations:["m*u+v=F","u-v=2"]}。显式写 *，未知量只可一次出现于每项，不可互乘或作分母。系数、右侧可含控件及已知量，拖动时重新求解。解直接用于 values、points、readings，勿重复定义。',
  "也可将 equations 换为 rows:[{coefficients:[按未知量顺序的系数],rhs:右端},...]。平面刚体的未知量依序为水平速度和逆时针角速度时，一行可简写 {contactY:相对中心的有向高度,speed:接触处水平速度}。上正下负，向右为正，单位须统一。",
].join("");

const tokens = /(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|[A-Za-z]\w*|[^\s]/g;
const scalar = (x) => Number.isFinite(x) || (typeof x === "string" && x.trim() && x.length <= 180);
const key = /^[a-zA-Z]\w{0,23}$/;

function combine(a, op, b) {
  if (Number.isFinite(a) && Number.isFinite(b)) {
    const result = op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : a / b;
    if (!Number.isFinite(result)) throw Error("联立方程含无效常数或零分母。");
    return result;
  }
  if (b === 0 && (op === "+" || op === "-")) return a;
  if (a === 0 && op === "+") return b;
  if ((a === 0 || b === 0) && op === "*") return 0;
  if ((op === "*" || op === "/") && b === 1) return a;
  if (op === "*" && a === 1) return b;
  return "(" + a + ")" + op + "(" + b + ")";
}

// Extract an affine form symbolically. Never infer linearity from agreement
// at a few probes. Unknown-free expressions remain in the bounded scalar
// language and are checked again in the original, unreduced equation.
function affine(expr, names) {
  const symbols = String(expr).match(tokens);
  if (!symbols || symbols.length > 100) throw Error("请简化联立方程。");
  const nonlinear = () => {
    throw Error("联立方程必须对未知量线性。请将已知因子独立定义，未知量不可互乘、作分母或进入函数。");
  };
  // Vector layout is coefficient per unknown, followed by the constant.
  function parse(seq) {
    if (!seq.length) throw Error("方程两侧都需要完整表达式。");
    const coeff = names.map(() => 0);
    if (!seq.some((t) => names.includes(t))) {
      const raw = seq.join("");
      return [...coeff, Number.isFinite(Number(raw)) ? Number(raw) : raw];
    }
    if (seq.length === 1) {
      coeff[names.indexOf(seq[0])] = 1;
      return [...coeff, 0];
    }
    let sum = -1,
      product = -1,
      depth = 0,
      outer = seq[0] === "(";
    for (let i = 0; i < seq.length; i++) {
      const t = seq[i];
      if (t === "(") depth++;
      if (t === ")") depth--;
      if (depth < 0) break;
      if (depth) continue;
      if (i < seq.length - 1) outer = false;
      if ((t === "+" || t === "-") && i > 0 && !["*", "/", "^", "-", "+"].includes(seq[i - 1])) sum = i;
      if (t === "*" || t === "/") product = i;
    }
    if (depth) throw Error("请检查联立方程中的括号。");
    if (outer) return parse(seq.slice(1, -1));
    const i = sum >= 0 ? sum : product;
    if (i < 0) {
      if (seq[0] === "+" || seq[0] === "-") return parse(seq.slice(1)).map((v) => combine(0, seq[0], v));
      return nonlinear();
    }
    const left = parse(seq.slice(0, i)),
      right = parse(seq.slice(i + 1)),
      op = seq[i];
    if (sum >= 0) return left.map((v, j) => combine(v, op, right[j]));
    const leftUnknown = seq.slice(0, i).some((t) => names.includes(t));
    const rightUnknown = seq.slice(i + 1).some((t) => names.includes(t));
    if (rightUnknown && (op === "/" || leftUnknown)) return nonlinear();
    return rightUnknown
      ? right.map((v) => combine(left.at(-1), "*", v))
      : left.map((v) => combine(v, op, right.at(-1)));
  }
  return parse(symbols);
}

function equation(row, names) {
  if (typeof row === "string") {
    if (row.length > 361) throw Error("请简化联立方程。");
    const parts = row.split(/(?<![<>=!])=(?!=)/);
    if (parts.length !== 2) throw Error("每条联立约束须给出一个等式，左右以 = 分开。");
    row = { left: parts[0].trim(), right: parts[1].trim() };
  }
  if (!row || typeof row !== "object") throw Error("每行需要一条独立的联立方程。");
  if (row.left != null || row.right != null) {
    const { left, right } = row;
    if (
      !scalar(left) ||
      !scalar(right) ||
      row.coefficients != null ||
      row.rhs != null ||
      row.contactY != null
    )
      throw Error("请用 left 和 right 分别指定完整的方程两侧。");
    const a = affine(left, names),
      b = affine(right, names);
    return {
      coefficients: names.map((_, i) => combine(a[i], "-", b[i])),
      rhs: combine(b.at(-1), "-", a.at(-1)),
      original: { left, right },
    };
  }
  if (row.contactY != null) {
    if (names.length !== 2 || !scalar(row.contactY) || row.coefficients != null || row.rhs != null)
      throw Error("接触约束的未知量依次是水平速度和逆时针角速度，contactY 应为带符号的相对高度。");
    return { coefficients: [1, combine(0, "-", row.contactY)], rhs: row.speed };
  }
  return row;
}

function linear(row, names) {
  return (
    row
      .map((c, i) => {
        if (typeof c === "number" && (!Number.isFinite(c) || Math.abs(c) > 1e12))
          throw Error("联立方程数值过大，请统一单位。");
        return c === 0 ? "" : "(" + c + ")*" + names[i];
      })
      .filter(Boolean)
      .join("+") || 0
  );
}

// A singular setting can lie strictly between sample positions. Reuse
// the same extrema/zero test as scalar denominators, on the determinant
// of the original coefficients. Do not interpolate a discrete control or
// claim interval coverage for formulae outside the polynomial grammar.
function checkRank(matrix, controls) {
  function det(rows) {
    if (rows.length === 1) return rows[0][0];
    return rows[0].reduce((sum, entry, i) => {
      if (entry === 0) return sum;
      const minor = rows.slice(1).map((row) => row.filter((_, j) => j !== i));
      return combine(sum, i % 2 ? "-" : "+", combine(entry, "*", det(minor)));
    }, 0);
  }
  const expr = String(det(matrix));
  if (expr.length > 220) return;
  const parts = expr.match(tokens);
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.value]));
  if (!parts || parts.some((t) => /^[a-zA-Z]/.test(t) && !Object.hasOwn(defaults, t))) return;
  const axes = controls.filter((c) => !c.discrete).map((c) => [c.key, c]);
  try {
    auditOperands([["/", parts]], axes, defaults);
  } catch (err) {
    // Preserve the measured interval so the next modelling turn can
    // distinguish rank loss from an undeclared variable or a syntax error.
    throw Error(
      "联立约束在可达范围内退化" + (matrix.length === 1 ? "（系数全为零）" : "") + "。" + err.message,
    );
  }
}

export function compileSystem(input, { unknowns, rows, equations, transition }) {
  if (transition != null) {
    if (unknowns != null || rows != null || equations != null)
      throw Error("transition 不可与额外联立方程并用。");
    input.transition = transitionSpec(transition);
    return;
  }
  if (rows != null && equations != null) throw Error("联立方程只需提供 rows 或 equations 中的一种。");
  rows ??= equations;
  if (
    !Array.isArray(unknowns) ||
    unknowns.length < 1 ||
    unknowns.length > 4 ||
    new Set(unknowns).size !== unknowns.length ||
    !unknowns.every((k) => typeof k === "string" && key.test(k)) ||
    !Array.isArray(rows) ||
    rows.length !== unknowns.length
  )
    throw Error("system 需要 1–4 个不同的未知量名和等量的独立方程。");
  const used = new Set([...input.controls, ...input.values].map((v) => v.key));
  if (unknowns.some((k) => used.has(k)))
    throw Error("联立方程中的未知量将自动求解，请移除重名控件和重复定义。");
  const n = unknowns.length;
  const data = rows.map((r) => equation(r, unknowns));
  const additions = [];
  const independent = (x) =>
    scalar(x) && !(typeof x === "string" && x.match(tokens)?.some((token) => unknowns.includes(token)));
  for (const { coefficients, rhs } of data) {
    if (
      !Array.isArray(coefficients) ||
      coefficients.length !== n ||
      !coefficients.every(independent) ||
      !independent(rhs)
    )
      throw Error("每条方程需要按未知量顺序的系数与独立右端。复杂系数请先写入 values。");
  }
  function define(k, expr) {
    if (used.has(k) || unknowns.includes(k))
      throw Error("联立方程内部名称 " + k + " 与已有定义重复，请更名。");
    additions.push({ key: k, expr });
    return k;
  }
  const fixed = data.every((r) => r.coefficients.every(Number.isFinite));
  if (!fixed)
    checkRank(
      data.map((r) => r.coefficients),
      input.controls,
    );
  const matrix = data.map(({ coefficients }, i) =>
    coefficients.map((x, j) =>
      Number.isFinite(x) && (fixed || String(x).length <= 5) ? x : define("sysA" + i + j, x),
    ),
  );
  const rhs = data.map((r, i) => define(fixed ? "systemRhs" + i : "sysB" + i, r.rhs));
  if (fixed) {
    // Constant systems need a single inversion, including when RHS varies.
    const inv = eliminate(matrix.map((row, i) => [...row, ...row.map((_, j) => Number(i === j))]));
    inv.forEach((row, i) => additions.push({ key: unknowns[i], expr: linear(row, rhs) }));
  } else {
    // Short scalar expressions preserve the ordinary dependency ordering,
    // saved frame format, editing and independent browser replay.
    const arg = matrix.flatMap((row, i) => [...row, rhs[i]]).join(",");
    unknowns.forEach((k, i) => additions.push({ key: k, expr: "linear" + n + "(" + i + "," + arg + ")" }));
  }
  const residuals = data.map((row, i) => {
    const expr = linear(row.coefficients, unknowns);
    const left =
      typeof expr === "string" && expr.length <= 220 && expr.match(tokens).length <= 100
        ? expr
        : linear(matrix[i], unknowns);
    return { label: "联立约束 " + (i + 1), ...(row.original ?? { left, right: row.rhs }), op: "eq" };
  });
  input.values.push(...additions);
  input.checks.push(...residuals);
}
