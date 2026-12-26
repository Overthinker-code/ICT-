import { compareReadings } from "../shared/lab-comparison.mjs";
import { readingText as numberText } from "../labs/reading-text.mjs";

export function displayReading(value) {
  return typeof value === "number" ? numberText(value) : value ?? "—";
}

// Saved physics snapshots contain "label number unit" strings. Only touch
// fields whose complete label and unit match. Other text may be a formula.
export function snapshotReading(text, quantities = {}) {
  for (const field of Object.values(quantities)) {
    if (!field?.label || field.states) continue;
    const prefix = field.label + " ", suffix = field.unit ? " " + field.unit : "";
    if (!text.startsWith(prefix) || !text.endsWith(suffix)) continue;
    const token = text.slice(prefix.length, text.length - suffix.length);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(token) && Number.isFinite(Number(token)))
      return prefix + numberText(Number(token)) + suffix;
  }
  return text;
}

export function readingCell(field, value, roundedPair = false) {
  if (value === undefined || value === null) return "—";
  if (field.states?.[value] != null) return field.states[value];
  if (field.key === "head" && Number.isInteger(value)) return String(value + 1);
  // The delta column still uses the original samples, even when A and B round alike.
  return roundedPair && Number.isFinite(value) ? "≈" + numberText(value) : displayReading(value);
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
