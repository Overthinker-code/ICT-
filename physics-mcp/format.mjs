import { createReadingText } from "../labs/reading-text.mjs";

// A saved MCP experiment runs in an isolated offline document. Instantiate
// once per document so an animation frame never allocates new formatters.
export const readingScript = `const readingText = (${createReadingText})();\n`;

// Select a common precision for an axis. Rounding each tick independently
// can make neighbouring marks indistinguishable after a close zoom.
export function axisLabels(ticks, format) {
  const distinct = new Set(ticks).size;
  let labels = ticks.map(format);
  for (let digits = 3; digits <= 17 && new Set(labels).size < distinct; digits++)
    labels = ticks.map(n => String(Number(n.toPrecision(digits))));
  return labels;
}

export { readingText as formatNumber } from "../labs/reading-text.mjs";
