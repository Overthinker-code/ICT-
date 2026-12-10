// All numeric tolerances are specified in the answer key's unit.
const groups = [
  [
    ["m", "米", 1],
    ["cm", "厘米", 0.01],
    ["mm", "毫米", 0.001],
    ["km", "千米", 1000],
  ],
  [
    ["s", "秒", 1],
    ["min", "分钟", 60],
    ["h", "小时", 3600],
    ["ms", "毫秒", 0.001],
  ],
  [
    ["kg", "千克", 1],
    ["g", "克", 0.001],
  ],
  [
    ["m/s", "米/秒", 1],
    ["km/h", "千米/时", 1 / 3.6],
  ],
  [
    ["N", "牛", 1],
    ["kN", "千牛", 1000],
  ],
  [
    ["J", "焦耳", 1],
    ["kJ", "千焦", 1000],
  ],
  [
    ["V", "伏", 1],
    ["mV", "毫伏", 0.001],
  ],
  [
    ["A", "安", 1],
    ["mA", "毫安", 0.001],
  ],
  [
    ["W", "瓦", 1],
    ["mW", "毫瓦", 0.001],
    ["kW", "千瓦", 1000],
    ["MW", "兆瓦", 1e6],
  ],
];
groups.push(
  [
    ["m/s^2", "米/秒^2", 1],
    ["cm/s^2", "厘米/秒^2", 0.01],
  ],
  [
    ["m^2", "平方米", 1],
    ["cm^2", "平方厘米", 0.0001],
  ],
  [
    ["L", "升", 1],
    ["mL", "毫升", 0.001],
    ["m^3", "立方米", 1000],
  ],
  [
    ["Ω", "欧姆", 1],
    ["kΩ", "千欧", 1000],
  ],
);
const units = new Map();
groups.forEach((group, dimension) =>
  group.forEach(([symbol, alias, scale]) =>
    [symbol, alias].forEach((key) =>
      units.set(key, { dimension, scale, symbol }),
    ),
  ),
);
const normalize = (x) =>
  String(x)
    .replaceAll("²", "^2")
    .replaceAll("³", "^3")
    .normalize("NFKC")
    .trim()
    .replaceAll("−", "-");
function quantity(text) {
  const m =
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?:\s*\/\s*([+-]?\d+))?\s*([a-zA-ZΩ\u4e00-\u9fff][\wΩ²³/^·\u4e00-\u9fff-]*|%)?$/i.exec(
      text,
    );
  if (!m) return null;
  const value = Number(m[1]) / Number(m[2] ?? 1);
  return Number.isFinite(value) ? { value, unit: m[3] || "" } : null;
}

// A model may return a bare number even though its own question specifies a unit.
export function gradingKey(gold, policy, prompt = "") {
  const key = quantity(normalize(gold));
  if (!key || !["auto", "exact-unit"].includes(policy)) return { gold, policy };
  const plain = normalize(prompt)
    .replace(/\\(?:mathrm|text)\{([^}]+)\}/g, "$1")
    .replace(/\\[,; ]|\$|\\[()]/g, "")
    .replace(/\^\{([23])\}/g, "^$1");
  const declared = new Set();
  for (const match of plain.matchAll(
    /(?:单位(?:为|是|取)?\s*[：:]?\s*|以\s*)([A-Za-zΩ一-龥][A-Za-z0-9Ω/^·一-龥-]*)/g,
  )) {
    const name = match[1].replace(/(?:为单位|作答|表示|填写|计算).*$/, "");
    if (units.has(name)) declared.add(units.get(name).symbol);
  }
  const onlyNumber =
    /只(?:需)?填(?:写)?(?:数值|数字)|仅填(?:写)?(?:数值|数字)/.test(plain);
  if (declared.size === 1) {
    const unit = [...declared][0];
    if (key.unit && units.get(key.unit)?.symbol !== unit)
      return { gold, policy: "open" };
    if (!onlyNumber && !key.unit)
      return { gold: String(gold).trim() + " " + unit, policy };
  }
  if (onlyNumber) return { gold: key.unit ? key.value : gold, policy: "auto" };
  return {
    gold,
    policy: policy === "exact-unit" && !key.unit ? "open" : policy,
  };
}

// Exact, bounded single-variable integer polynomials. Unsupported syntax stays ungraded.
function polynomial(input) {
  const src = input
    .replace(/\s+/g, "")
    .replaceAll("²", "^2")
    .replaceAll("×", "*");
  const tokens = src.match(/\d+|[a-zA-Z]|[()+*^-]/g) || [];
  if (!src || tokens.join("") !== src || tokens.length > 80) return null;
  let at = 0,
    variable = "";
  const add = (a, b, sign) =>
    Array.from(
      { length: Math.max(a.length, b.length) },
      (_, i) => (a[i] || 0n) + sign * (b[i] || 0n),
    );
  function multiply(a, b) {
    if (a.length + b.length > 18) throw Error();
    const c = Array(a.length + b.length - 1).fill(0n);
    a.forEach((x, i) =>
      b.forEach((y, j) => {
        c[i + j] += x * y;
      }),
    );
    if (c.some((x) => x.toString().length > 60)) throw Error();
    return c;
  }
  const atomStart = (t) => t && /^(?:\d+|[a-zA-Z]|\()$/.test(t);
  function signed() {
    if (tokens[at] === "-" || tokens[at] === "+") {
      const sign = tokens[at++];
      return signed().map((x) => (sign === "-" ? -x : x));
    }
    const t = tokens[at++];
    let p;
    if (t === "(") {
      p = sum();
      if (tokens[at++] !== ")") throw Error();
    } else if (/^\d+$/.test(t || "") && t.length <= 12) p = [BigInt(t)];
    else if (t && /^[a-zA-Z]$/.test(t)) {
      if (variable && variable !== t) throw Error();
      variable = t;
      p = [0n, 1n];
    } else throw Error();
    if (tokens[at] === "^") {
      at++;
      const n = tokens[at++];
      if (!/^[0-8]$/.test(n || "")) throw Error();
      let power = [1n];
      for (let i = 0; i < Number(n); i++) power = multiply(power, p);
      return power;
    }
    return p;
  }
  function term() {
    let p = signed();
    while (tokens[at] === "*" || atomStart(tokens[at])) {
      if (tokens[at] === "*") at++;
      p = multiply(p, signed());
    }
    return p;
  }
  function sum() {
    let p = term();
    while (tokens[at] === "+" || tokens[at] === "-") {
      const sign = tokens[at++];
      p = add(p, term(), sign === "+" ? 1n : -1n);
    }
    return p;
  }
  try {
    const coefficients = sum();
    if (at !== tokens.length) return null;
    while (coefficients.length > 1 && coefficients.at(-1) === 0n)
      coefficients.pop();
    return { variable, coefficients: coefficients.join(",") };
  } catch {
    return null;
  }
}
export function assessAnswer(answer, gold, tolerance = 0, policy = "auto") {
  const a = normalize(answer),
    b = normalize(gold);
  const result = (status, reason) => ({
    status,
    reason,
    correct: status === "check" ? null : status === "correct",
  });
  if (policy === "open") return result("check", "开放作答需对照评分依据核对");
  if (a === b) return result("correct", "与参考答案一致");
  const expected = quantity(b),
    actual = quantity(a);
  if (policy !== "expression" && policy !== "text" && expected) {
    if (!actual) return result("check", "输入形式无法按数值核对");
    let value = actual.value;
    if (actual.unit !== expected.unit) {
      if (
        !expected.unit ||
        !actual.unit ||
        (policy === "exact-unit" &&
          (!units.has(actual.unit) ||
            units.get(actual.unit).symbol !== units.get(expected.unit)?.symbol))
      )
        return result("wrong", "请核对题目要求的单位");
      const u = units.get(actual.unit),
        v = units.get(expected.unit);
      if (!u || !v) return result("check", "这个单位组合需要核对");
      if (u.dimension !== v.dimension) return result("wrong", "答案的量纲不同");
      value = (value * u.scale) / v.scale;
    }
    const ok =
      Math.abs(value - expected.value) <=
      tolerance +
        Number.EPSILON * Math.max(Math.abs(expected.value), Math.abs(value));
    return result(
      ok ? "correct" : "wrong",
      ok ? "数值与单位相符" : "数值超出这道题的允许误差",
    );
  }
  if (
    policy === "expression" ||
    (policy === "auto" && /[xyt()^]/.test(b) && /^[\dxyt ()*+^-]+$/.test(b))
  ) {
    const x = polynomial(a),
      y = polynomial(b);
    if (!x || !y) return result("check", "超出当前代数式可验证范围");
    return result(
      x.coefficients === y.coefficients &&
        (x.variable === y.variable || !x.coefficients.includes(","))
        ? "correct"
        : "wrong",
      "比较展开后的多项式系数",
    );
  }
  if (policy === "text" || /^[A-D]$/i.test(b))
    return result(
      a.toLowerCase() === b.toLowerCase() ? "correct" : "wrong",
      "已按指定答案比对",
    );
  return result("check", "表述不同，需对照参考答案核对");
}
export function gradeAnswer(answer, gold, tolerance) {
  return assessAnswer(answer, gold, tolerance).correct === true;
}

export {practiceHint} from "./methods.mjs";
export function numberInUnit(answer,unit){
  const q=quantity(normalize(answer));
  if(!q)return null;
  if(q.unit===unit)return q.value;
  const from=units.get(q.unit),to=units.get(unit);
  if(!from||!to||from.dimension!==to.dimension)return null;
  return q.value*from.scale/to.scale;
}
