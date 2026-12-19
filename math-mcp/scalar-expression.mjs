export function scalarCompiler(variables, limit = 1e6, onDomain, functions = {}, observeCall) {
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
      // A bound scalar may be called "step" or "max". The following
      // parenthesis resolves only to a host-supplied numeric primitive.
      // A scalar value itself can never become a call target.
      const primitive = tokens[i] === "(" && (Object.hasOwn(functions, token) || Object.hasOwn(math, token));
      if (!primitive && Object.hasOwn(variables, token)) return p => p[token];
      // Only the host may supply functions. Never infer a property or call
      // target from a parameter, dotted path or arbitrary model content.
      if (Object.hasOwn(functions, token)) {
        const fn = functions[token];
        take("(");
        const begin = i;
        let first = expression(1);
        // A conditional accepts either a signed threshold or a single
        // comparison. Comparisons cannot escape into coordinate arithmetic.
        if (token === "select" && ["<", ">", "=", "!"].includes(tokens[i])) {
          let op = tokens[i++];
          if (tokens[i] === "=") op += tokens[i++];
          if (op === "!") throw Error("条件中的不等于请写为 !=。");
          const left = first, right = expression(1);
          first = (p,t) => {
            const a = left(p,t), b = right(p,t);
            if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
            const ok = op === "<" ? a < b : op === ">" ? a > b : op === ">=" ? a >= b :
              op === "<=" ? a <= b : op === "!=" ? a !== b : a === b;
            return ok ? 1 : -1;
          };
        }
        const args = [first];
        const bare = observeCall && !parameter ? [i === begin + 1 ? tokens[begin] : null] : null;
        while (tokens[i] === ",") {
          const start = ++i;
          args.push(expression(1));
          bare?.push(i === start + 1 ? tokens[start] : null);
        }
        take(")");
        if (fn.length !== args.length) throw Error(token + " 需要 " + fn.length + " 个参数。");
        if (bare) observeCall(token, bare);
        return (p,t) => {
          const values = args.map(run => run(p,t));
          return values.every(Number.isFinite) ? fn(...values) : NaN;
        };
      }
      if (Object.hasOwn(math, token)) {
        take("(");
        const start = i, part = expression(1);
        if (onDomain && !parameter && ["sqrt", "asin", "acos", "ln", "log", "tan"].includes(token))
          onDomain(token, tokens.slice(start, i));
        take(")");
        // A tangent point can have (0.3 - 0.2)^2 - 0.01 just below zero.
        // Use the scale of the cancelling terms, never an absolute epsilon
        // that would turn a small negative constant into a valid square root.
        if (token === "sqrt" && part.sum) {
          const [a, b, sign] = part.sum;
          return (p, t) => {
            const u = a(p, t), v = sign * b(p, t), value = u + v;
            const limit = 4 * Number.EPSILON * (Math.abs(u) + Math.abs(v));
            return Math.sqrt(Number.isFinite(value) && value < 0 && -value <= limit ? 0 : value);
          };
        }
        return (p,t) => math[token](part(p,t));
      }
      throw Error("表达式 " + value + " 中有未声明的变量或不支持的符号。");
    }
    function expression(minimum) {
      let left = primary();
      while (Object.hasOwn(binding,tokens[i]) && binding[tokens[i]] >= minimum) {
        const op = tokens[i++], prior = left, start = i;
        const right = expression(binding[op] + (op === "^" ? 0 : 1));
        if (onDomain && !parameter && op === "/") onDomain("/", tokens.slice(start, i));
        left = (p,t) => operators[op](prior(p,t),right(p,t));
        if (op === "+" || op === "-") left.sum = [prior, right, op === "+" ? 1 : -1];
      }
      return left;
    }
    const evaluate = expression(1);
    if (i !== tokens.length) throw Error("请明确写出乘号 *，并核对表达式 " + value + "。");
    return evaluate;
  };
}
