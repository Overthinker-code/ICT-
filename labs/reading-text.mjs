// String boundary only. Keep the original number for the solver, replay,
// telemetry and editable inputs. The factory is self-contained for MCP
// documents that embed an offline copy of the renderer.
export function createReadingText() {
  const options = { useGrouping: false, maximumFractionDigits: 2 };
  const plain = new Intl.NumberFormat("zh-CN", options);
  const scientific = new Intl.NumberFormat("zh-CN", { ...options, notation: "scientific" });
  return function readingText(value) {
    if (!Number.isFinite(value)) return "—";
    if (value === 0) return "0";
    const magnitude = Math.abs(value);
    return (magnitude < 0.01 || magnitude >= 1e8 ? scientific : plain).format(value);
  };
}

export const readingText = createReadingText();

// The drawing and the live readout must use the same scale. Only a
// dimensionless distribution of total mass one represents a probability.
export function transitionText({ unit, initial }, value) {
  if (!Number.isFinite(value)) return "—";
  const total = initial.reduce((a, b) => a + b, 0);
  return !unit && Math.abs(total - 1) < 1e-10 ? readingText(value * 100) + "%" : readingText(value) + (unit ? " " + unit : "");
}
