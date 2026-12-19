// HTML range performs decimal step alignment. A span split into e.g. 180
// recurring fractions can otherwise lose the final tick in WebKit. Preserve
// native alignment for discrete and terminating grids whenever possible.
export function rangeGrid(min, max, step) {
  if (!Number.isFinite(step) || step <= 0 || !(max > min)) return null;
  const n = (max - min) / step;
  const count = Math.round(n);
  if (!Number.isSafeInteger(count) || count < 1 || Math.abs(count - n) > 1e-9 * Math.max(1, n)) return null;
  if ([step, min, max].every((v) => Number(v.toFixed(8)) === v)) return null;
  const at = (i) => (i <= 0 ? min : i >= count ? max : min + (max - min) * (i / count));
  const index = (v) => Math.max(0, Math.min(count, Math.round(((v - min) / (max - min)) * count)));
  function key(v, k) {
    if (k === "Home") return min;
    if (k === "End") return max;
    if (k === "ArrowLeft" || k === "ArrowDown") return at(index(v) - 1);
    if (k === "ArrowRight" || k === "ArrowUp") return at(index(v) + 1);
    if (k === "PageDown" || k === "PageUp")
      return at(index(v) + (k === "PageDown" ? -1 : 1) * Math.max(1, Math.round(count * 0.1)));
  }
  return { snap: (v) => at(index(v)), key };
}
