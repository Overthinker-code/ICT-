import { onGrid } from "../labs/stage-model.mjs";

// A trace is an observation of the same system as the canvas, not an
// answer key. Bind only exact columns, explicit selectors, and the last
// row's own conclusion. No inference from similarity to a displayed value.
const stepName = /^(?:步号|步数|步骤|步骤号|第几步|步骤编号|已读(?:符号|记号|元素|字符)数|step)$/i;
const finalName = /^(?:最终(?:值|结果|答案)|终值)$/;
const uncertain =
  /[?？]|反例|有误|错误|假设|假如|猜想|猜测|预计|不符|估计|不对|不成立|不是|并非|误解|可能|示意|比较|对比|误差|预测|[~\x60]/;
const numberList = /^\[(?:[+-]?\d+(?:\.\d+)?(?:,[+-]?\d+(?:\.\d+)?)*)?\]$/;
// Do not turn ranges ("4-7") or a calculation in an operation column
// into a scalar observation. Compact TeX fractions are normalized earlier.
const literal =
  /^[+-]?(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|frac\{\d+\}\{\d+\})(?:[\p{L}°%Ωμ]+(?:\/[\p{L}]+)?(?:\^?[23])?)?$/u;

function* tables(text, normalize) {
  const lines = text.split("\n");
  let fence;
  const cells = (s) => {
    // Escaped delimiters, raw markup and code spans need a full parser.
    if (!s || s.length > 600 || !s.includes("|") || /\\\||[<>\x60]|\d\s+\d/.test(s)) return;
    return normalize(s.trim())
      .replace(/^\||\|$/g, "")
      .split("|");
  };
  for (let i = 0; i < lines.length - 2; i++) {
    const marker = /^\s*(```|~~~)/.exec(lines[i])?.[1];
    if (marker) {
      if (!fence || fence === marker) fence = fence ? undefined : marker;
      continue;
    }
    if (fence) continue;
    const headers = cells(lines[i]),
      sep = cells(lines[i + 1]);
    if (
      !headers ||
      headers.length < 2 ||
      headers.length > 12 ||
      sep?.length !== headers.length ||
      headers.some((h) => !h || h.length > 48) ||
      new Set(headers).size !== headers.length ||
      sep.some((s) => !/^:?-{2,}:?$/.test(s))
    )
      continue;
    const rows = [];
    let end = i + 2;
    while (end < lines.length && lines[end].includes("|") && rows.length < 25) {
      const data = cells(lines[end]);
      if (data?.length !== headers.length) break;
      rows.push({ line: end++, data });
    }
    if (rows.length < 2 || rows.length > 24 || lines[end]?.includes("|")) continue;
    if (uncertain.test(lines.slice(Math.max(0, i - 3), end).join("\n"))) continue;
    if (lines[end]?.trim() === "") end++;
    yield { headers, rows, after: { line: end, text: normalize(lines[end] ?? "") } };
    i = rows.at(-1).line;
  }
}

function unique(items) {
  if (items.length === 1) return items[0];
}

function bindRows({ headers, rows }, axis, controls, { normalize, quantity, scale }) {
  const columns = new Map();
  for (const c of controls) {
    const matches = headers.flatMap((h, i) =>
      h === c.key ||
      h === normalize(c.label ?? "") ||
      (c === axis && stepName.test(c.label) && stepName.test(h))
        ? [i]
        : [],
    );
    if (matches.length > 1) return;
    if (matches.length) columns.set(c.key, matches[0]);
  }
  if (!columns.has(axis.key) || new Set(columns.values()).size !== columns.size) return;
  const missing = controls.filter((c) => !columns.has(c.key));
  // An explicit “第 1 个记号: 8” on step 1 also names an input. A lone
  // number in an output column never supplies a missing initial condition.
  const input = unique(missing);
  let first;
  if (missing.length) {
    if (!input || input.unit || !/^(?:第一个数|首个数|首个输入|首个元素)$/.test(input.label)) return;
    const col = unique(
      headers.flatMap((h, i) => (/^(?:当前读到|读入符号|当前输入|输入记号)$/.test(h) ? [i] : [])),
    );
    if (col == null || [...columns.values()].includes(col)) return;
    const row = rows.find((r) => r.data[columns.get(axis.key)] === "1");
    const token = /^第1个(?:记号|符号|数|元素):([+-]?\d+(?:\.\d+)?)$/.exec(row?.data[col]);
    if (!token) return;
    first = Number(token[1]);
  }
  const states = [];
  for (const { line, data } of rows) {
    const set = {};
    for (const c of controls) {
      const cell = data[columns.get(c.key)];
      const q = c === input ? { value: first, unit: "" } : literal.test(cell) && quantity(cell);
      if (!q) return;
      const count = c === axis && /^(?:个|步|次|轮|项|帧)$/.test(c.unit) && !q.unit;
      const value = q.value * (count ? 1 : scale(q.unit, c.unit));
      if (!Number.isFinite(value) || onGrid(c, value) !== value) return;
      set[c.key] = value;
    }
    if (states.length && set[axis.key] !== states.at(-1).set[axis.key] + 1) return;
    states.push({ line, data, set });
  }
  return { states, selectors: new Set(columns.values()) };
}

export function discreteClaims(text, verified, context) {
  const { normalize, quantity, scale, replay } = context;
  if (verified.evidence?.unchecked || text.length > 16000 || !text.includes("|")) return [];
  const axis = verified.controls.find((c) => c.key === verified.driver);
  if (!axis?.discrete || axis.step !== 1) return [];
  const results = [];
  for (const table of tables(text, normalize)) {
    const bound = bindRows(table, axis, verified.controls, context);
    if (!bound) continue;
    const { states, selectors } = bound;
    const terminal = states.at(-1);
    const last =
      terminal.set[axis.key] === axis.max &&
      states.every(({ set }) =>
        verified.controls.every((c) => c === axis || set[c.key] === terminal.set[c.key]),
      );
    // Reserve a frame for the terminal comparison before visiting other rows.
    for (const row of [terminal, ...states.slice(0, -1)]) {
      const fields = replay(row.set);
      if (!fields) continue;
      function compare(field, cell, q, line = row.line) {
        if (!q || !field || field.geometry || !Number.isFinite(field.value)) return;
        const value = field.value * scale(field.unit, q.unit);
        if (!Number.isFinite(value)) return;
        // An explicit unitless integer answer is exact. In particular, an
        // extra half from a non-integral operation is not rounding noise.
        const integerAnswer = line === table.after.line && !q.unit && /[:=为是][+-]?\d+[。.]?$/.test(cell);
        const epsilon = Math.max(integerAnswer ? 0 : q.rounding, 1e-9 * Math.abs(value));
        results.push({
          source: "离散回放",
          line,
          claim: cell,
          field: field.label || field.key,
          set: row.set,
          reported: q.value,
          expected: +value.toPrecision(9),
          unit: q.unit,
          conflict: Math.abs(value - q.value) > epsilon,
        });
      }
      if (row === terminal && last) {
        const match = /^(?:原式|本例)?(最终值|最终结果|最终答案|终值)[:=为是](.+?)[。.]?$/.exec(
          table.after.text,
        );
        const final = unique(verified.stage.readings.filter((f) => finalName.test(f.label)));
        if (match && final && literal.test(match[2]))
          compare(fields.get(final.key), match[0], quantity(match[2]), table.after.line);
      }
      for (const [i, name] of table.headers.entries()) {
        const cell = row.data[i];
        if (selectors.has(i)) continue;
        if (numberList.test(cell)) {
          // Cardinality is independent of display order. Do not guess
          // which end is the front, the top, or the selected element.
          const count = cell === "[]" ? 0 : cell.split(",").length;
          // The depth of a tree or the length of a vector is not the
          // number of printed values. Require an explicit container type.
          const suffixes = ["元素数"];
          if (/栈$/.test(name)) suffixes.push("深", "深度");
          if (/(?:栈|队列|数组|链表|列表|序列)$/.test(name)) suffixes.push("长度", "大小");
          const size = unique(suffixes.map((s) => fields.get(name + s)).filter(Boolean));
          if (size && /^(?:个|项|层)?$/.test(size.unit ?? ""))
            compare(size, name + "=" + cell, { value: count, unit: size.unit ?? "", rounding: 0 });
        } else if (fields.has(name) && literal.test(cell))
          compare(fields.get(name), name + "=" + cell, quantity(cell));
      }
    }
  }
  return results;
}
