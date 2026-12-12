import { compareReadings } from "../shared/lab-comparison.mjs";

const decimal = new Intl.NumberFormat("zh-CN", { useGrouping: false, maximumFractionDigits: 4 });
const scientific = new Intl.NumberFormat("zh-CN", { notation: "scientific", maximumSignificantDigits: 4 });

export function displayReading(value) {
  if (!Number.isFinite(value)) return value ?? "—";
  const magnitude = Math.abs(value);
  const formatter = magnitude > 0 && (magnitude < 0.0001 || magnitude >= 1e8) ? scientific : decimal;
  return formatter.format(value === 0 ? 0 : value);
}

export function readingCell(field, value, precise = false) {
  if (value === undefined || value === null) return "—";
  if (field.states?.[value] != null) return field.states[value];
  if (field.key === "head" && Number.isInteger(value)) return String(value + 1);
  return precise && Number.isFinite(value) ? String(value) : displayReading(value);
}

const excluded = new Set(["seed", "sampleSeed", "fontSize"]);
function describe(key, field = {}) {
  if (key === "rays" && field.label === "光路" && !field.states)
    return { key, ...field, states: ["隐藏", "显示"] };
  return { key, ...field };
}

// A controllable quantity may also be a measured result. Merge only if both
// the label and units match and every value agrees (e.g. distance / object).
export function readingLines(reading, fields = {}) {
  const lines = new Set();
  const items = { ...reading.values, ...reading.measurements };
  for (const [key, value] of Object.entries(items)) {
    if (excluded.has(key) || value == null) continue;
    if (fields.duality) {
      if (key === "panel") {
        lines.add([items.blocked?"单缝衍射":"双缝干涉", "单光子累积", "光电效应"][value] ?? "");
        continue;
      }
      if (key === "collected") {
        lines.add(value ? "可到达收集极" : "收集极无电流");
        continue;
      }
      if (key === "marked") {
        lines.add(value ? "路径有标记" : "路径无标记");
        continue;
      }
    }
    const field = describe(key, fields[key]);
    lines.add((field.label || key) + " " + readingCell(field, value) + (field.unit ? " " + field.unit : ""));
  }
  return [...lines].filter(Boolean);
}

export function readingText(reading, fields) {
  return readingLines(reading, fields).join(" · ");
}

export function comparisonRows(readings, quantities = {}) {
  const seen = new Set(),
    main = [],
    changed = [],
    other = [];
  const priority = new Set(["heightGap", "rampFriction", "firstHeight", "secondHeight"]);
  if (readings?.length !== 2) return { main, other };
  for (const record of compareReadings(...readings, quantities)) {
    if (excluded.has(record.key)) continue;
    const row = describe(record.key, record);
    const signature = JSON.stringify([row.label ?? row.key, row.unit, row.before, row.after, row.states]);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const varies = row.states || row.delta === null ? row.before !== row.after : row.delta !== 0;
    row.precise = varies && !row.states && displayReading(row.before) === displayReading(row.after);
    if (priority.has(row.key)) main.push(row);
    else if (varies) changed.push(row);
    else other.push(row);
  }
  return main.length ? { main, other: [...changed, ...other] } : { main: changed, other };
}
