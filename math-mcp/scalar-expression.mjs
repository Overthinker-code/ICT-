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
    // Conditions are a separate grammar used only by the first argument
    // of select. Arithmetic parentheses are still valid on either side.
    function comparison() {
      const left = expression(1, true);
      if (!["<", ">", "=", "!"].includes(tokens[i])) return left;
      if (left.predicate) throw Error("表达式中的比较不能串联，请用 and 连接两个完整条件。");
      let op = tokens[i++];
      if (tokens[i] === "=") op += tokens[i++];
      if (op === "!") throw Error("条件中的不等于请写为 !=。");
      const right = expression(1);
      if (["<", ">", "=", "!"].includes(tokens[i])) throw Error("表达式中的比较不能串联，请用 and 连接两个完整条件。");
      return Object.assign((p,t) => {
        const a = left(p,t), b = right(p,t);
        if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
        const ok = op === "<" ? a < b : op === ">" ? a > b : op === ">=" ? a >= b :
          op === "<=" ? a <= b : op === "!=" ? a !== b : a === b;
        return ok ? 1 : -1;
      }, { predicate: true });
    }
    function condition(conjunction = false) {
      const next = conjunction ? comparison : () => condition(true);
      const keyword = conjunction ? "and" : "or", sign = conjunction ? "&" : "|";
      let left = next();
      while (tokens[i] === keyword || (tokens[i] === sign && tokens[i + 1] === sign)) {
        i += tokens[i] === keyword ? 1 : 2;
        const a = left, b = next();
        if (!a.predicate || !b.predicate) throw Error("and、or 两侧均须明确比较，如 x>0 and x<1。");
        left = Object.assign((p,t) => {
          const x = a(p,t), y = b(p,t);
          // As with both branches of select, never mask a domain error.
          if (!Number.isFinite(x) || !Number.isFinite(y)) return NaN;
          return conjunction ? Math.min(x,y) : Math.max(x,y);
        }, { predicate: true });
      }
      return left;
    }
    // Sampling on a decimal grid can turn an exact frame boundary into
    // 2.9999999999999996. Require an exact safe-integer identity on the
    // printed decimal grid. A nearby value on either side must stay there.
    function gridQuotient(a,b) {
      const q = a/b, nearest = Math.round(q);
      if (q === nearest || !Number.isSafeInteger(nearest) || nearest === 0 ||
          Math.abs(q-nearest) > 2*Number.EPSILON*Math.abs(q)) return q;
      const grid = (n) => {
        const [mantissa, power = "0"] = String(n).split("e");
        return (mantissa.split(".")[1]?.length ?? 0) - Number(power);
      };
      const scale = 10**Math.max(0,grid(a),grid(b));
      const x = Math.round(a*scale), y = Math.round(b*scale);
      return Number.isSafeInteger(scale) && Number.isSafeInteger(x) && Number.isSafeInteger(y) &&
        x/scale === a && y/scale === b && x === nearest*y ? nearest : q;
    }
    function primary(allowCondition) {
      const token = tokens[i++];
      if (token === "+" || token === "-") {
        const part = expression(3);
        return (p,t) => (token === "-" ? -1 : 1) * part(p,t);
      }
      if (token === "(") {
        const part = allowCondition ? condition() : expression(1); take(")"); return part;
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
        const first = token === "select" ? condition() : expression(1);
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
        if ((token === "floor" || token === "ceil") && part.quotient) {
          const [a, b] = part.quotient;
          return (p,t) => math[token](gridQuotient(a(p,t),b(p,t)));
        }
        return (p,t) => math[token](part(p,t));
      }
      throw Error("表达式 " + value + " 中有未声明的变量或不支持的符号。");
    }
    function expression(minimum, allowCondition = false) {
      let left = primary(allowCondition);
      while (Object.hasOwn(binding,tokens[i]) && binding[tokens[i]] >= minimum) {
        if (left.predicate) throw Error("比较结果不能参与坐标算术，请用 select 明确返回值。");
        const op = tokens[i++], prior = left, start = i;
        const right = expression(binding[op] + (op === "^" ? 0 : 1));
        if (onDomain && !parameter && op === "/") onDomain("/", tokens.slice(start, i));
        left = (p,t) => operators[op](prior(p,t),right(p,t));
        if (op === "/") left.quotient = [prior, right];
        if (op === "+" || op === "-") left.sum = [prior, right, op === "+" ? 1 : -1];
      }
      return left;
    }
    const evaluate = expression(1);
    if (i !== tokens.length) throw Error("请明确写出乘号 *，并核对表达式 " + value + "。");
    return evaluate;
  };
}
