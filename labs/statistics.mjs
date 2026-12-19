import { displayNumber, sampleExtent, statisticsMath } from "../math-mcp/domains/statistics-core.mjs";
export { displayNumber, sampleExtent };
export { statistics } from "./statistics-ui.mjs";

// Keep prediction and coaching light. Their original single-edit contract
// uses observations with at most four decimal places in the native lesson.
export function summarizeSample(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((n, x) => n + Math.round(x * 10000), 0) / 10000;
  const n = sorted.length;
  const median = (Math.round(sorted[(n - 1) >> 1] * 10000) + Math.round(sorted[n >> 1] * 10000)) / 20000;
  return { sorted, sum, mean: sum / n, median };
}

export function statisticsReadings({ index, value, bins }, input) {
  if (!Number.isFinite(value) || Math.abs(value - Number(value.toFixed(4))) > 1e-9) return null;
  try {
    return statisticsMath().frame(input.values, index, value, bins ?? input.bins, input.quartiles).readings;
  } catch {
    return null;
  }
}
