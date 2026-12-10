export function scalarCompiler(variables, limit = 1e6) {
  const text = (value, length) => typeof value === "string" && value.trim() && value.length <= length;
  const bounded = value => Number.isFinite(value) && Math.abs(value) <= limit;
  const math = { sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sin: Math.sin, cos: Math.cos,
    tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10,
    exp: Math.exp, floor: Math.floor, ceil: Math.ceil };
  const operators = { "+": (a,b) => a+b, "-": (a,b) => a-b, "*": (a,b) => a*b, "/": (a,b) => a/b, "^": (a,b) => a**b };
  const binding = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
  return function compile(value, parameter = false) {
    if (bounded(value)) return () => value;
    if (!text(value, 220)) throw Error("每个坐标或读数需要有限数值或短数学表达式。");
    const tokens = value.match(/(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|[A-Za-z][A-Za-z0-9_]*|[^\s]/g);
    if (!tokens?.length || tokens.length > 100) throw Error("请简化表达式 " + value + "。");
    let i = 0;
    function take(token) {
      if (tokens[i++] !== token) throw Error("请核对表达式 " + value + " 中的括号。");
    }
    function primary() {
      const token = tokens[i++];
      if (token === "+" || token === "-") {
        const part = expression(3);
        return (p,t) => (token === "-" ? -1 : 1) * part(p,t);
      }
      if (token === "(") {
        const part = expression(1); take(")"); return part;
      }
      if (token && /^(?:\d|\.)/.test(token) && bounded(Number(token))) return () => Number(token);
      if (token === "pi" || token === "e") return () => token === "pi" ? Math.PI : Math.E;
      if (parameter && (token === "t" || token === "x")) return (_p,t) => t;
      if (Object.hasOwn(variables, token)) return p => p[token];
      if (Object.hasOwn(math, token)) {
        take("("); const part = expression(1); take(")"); return (p,t) => math[token](part(p,t));
      }
      throw Error("表达式 " + value + " 中有未声明的变量或不支持的符号。");
    }
    function expression(minimum) {
      let left = primary();
      while (Object.hasOwn(binding,tokens[i]) && binding[tokens[i]] >= minimum) {
        const op = tokens[i++], prior = left;
        const right = expression(binding[op] + (op === "^" ? 0 : 1));
        left = (p,t) => operators[op](prior(p,t),right(p,t));
      }
      return left;
    }
    const evaluate = expression(1);
    if (i !== tokens.length) throw Error("请明确写出乘号 *，并核对表达式 " + value + "。");
    return evaluate;
  };
}
