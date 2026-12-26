// Lower authored arithmetic to the scalar VM. Never evaluate source text.
// Only hoist complete, eager expressions. Local curve indices and conditional
// predicates must stay in their own scope. The same token, variable and size
// limits apply to all compiled nodes, including synthesized ones.
const pattern = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z]\w*|[^\s]/g;
const valid = /^[a-zA-Z]\w*$/;
const groups = new Set(["min", "max"]);
const supported = new Set(
  "sqrt cbrt abs sin cos asin acos tan atan ln log exp floor ceil hypot atan2 select min max clamp".split(
    " ",
  ),
);

function lower(source, temp) {
  if (typeof source !== "string" || source.length > 620) return source;
  const parts = [...source.matchAll(pattern)];
  if (!parts.length || parts.length > 300) return source;
  const stack = [];
  let best, compact;
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i][0];
    if (word === "(") {
      const name = parts[i - 1]?.[0];
      stack.push({ index: i, fn: valid.test(name ?? "") ? name : "", cuts: [parts[i].index + 1] });
    } else if (word === "," && stack.length) stack.at(-1).cuts.push(parts[i].index + 1);
    else if (word === ")") {
      const s = stack.pop();
      if (!s) return source;
      const end = parts[i].index + 1;
      const start = parts[s.index - Number(!!s.fn)].index;
      if (groups.has(s.fn) && s.cuts.length > 2 && s.cuts.length <= 12) {
        const args = s.cuts.map((a, k) => source.slice(a, (s.cuts[k + 1] ?? end) - 1).trim());
        if (args.every(Boolean)) {
          const value = args.reduce((a, b) => s.fn + "(" + a + "," + b + ")");
          compact = source.slice(0, start) + value + source.slice(end);
          break;
        }
      }
      const count = i - s.index;
      if (
        !temp ||
        !supported.has(s.fn) ||
        count < 6 ||
        count > 88 ||
        end - start > 212 ||
        count <= (best?.count ?? 0) ||
        (!stack.length && start === 0 && end === source.length)
      )
        continue;
      best = { start, end, count };
    }
  }
  if (compact) return compact;
  if (!temp || stack.length || !best || (parts.length <= 100 && source.length <= 220)) return source;
  const key = temp(source.slice(best.start, best.end));
  return key ? source.slice(0, best.start) + " " + key + " " + source.slice(best.end) : source;
}

export function expandExpressions(data) {
  if (!Array.isArray(data.values) && data.values != null) return;
  const added = [],
    common = new Map();
  let n = 0;
  const busy = new Set(JSON.stringify(data).match(/[A-Za-z]\w*/g) ?? []);
  function temp(value) {
    if (common.has(value)) return common.get(value);
    if (added.length >= 12 || added.length + (data.values?.length ?? 0) >= 42) return;
    let key;
    do {
      key = "calcPart" + ++n;
    } while (busy.has(key));
    added.push({ key, expr: value });
    common.set(value, key);
    return key;
  }
  for (const [group, fields] of [
    ["values", ["expr"]],
    ["points", ["x", "y"]],
    ["readings", ["expr"]],
  ]) {
    if (!Array.isArray(data[group])) continue;
    for (const row of data[group])
      for (const field of fields) {
        if (typeof row?.[field] !== "string") continue;
        for (let i = 0; i < 12; i++) {
          const value = lower(row[field], temp);
          if (value === row[field]) break;
          row[field] = value;
        }
      }
  }
  if (added.length) data.values = [...(data.values ?? []), ...added];
}
