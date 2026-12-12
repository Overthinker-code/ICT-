function difference(after, before) {
  const delta = after - before;
  if (!Number.isFinite(delta)) return null;
  const rounding = 8 * Number.EPSILON * Math.max(Math.abs(after), Math.abs(before));
  return Math.abs(delta) <= rounding ? 0 : delta;
}

function measurementDifference(after, before) {
  const delta = difference(after, before);
  // Integrators can differ in the last few digits after a harmless partition change.
  return delta !== null && Math.abs(delta) <= 1e-10 * Math.max(Math.abs(after), Math.abs(before)) ? 0 : delta;
}

export function compareReadings(a, b, quantities) {
  const points = [a, b].map(reading => ({ ...reading?.values, ...reading?.measurements }));
  const [first, second] = points;
  if(quantities.duality && (first.panel===2)!==(second.panel===2))return [];
  const rows = Object.entries(quantities).flatMap(([key, field]) => {
    if(quantities.duality && ["panel","duality"].includes(key))return [];
    const before = first[key], after = second[key];
    if (!Number.isFinite(before) && !Number.isFinite(after)) return [];
    const delta = !field.states && Number.isFinite(before) && Number.isFinite(after)
      ? (key === "positive" || key === "negative" ? measurementDifference : difference)(after, before) : null;
    return [{ key, ...field, before, after, delta }];
  });
  const metrics = [quantities.firstHeight, quantities.secondHeight];
  if (metrics.every(Boolean) && metrics[0].unit === metrics[1].unit) {
    const [before, after] = points.map(({ firstHeight, secondHeight }) => difference(secondHeight, firstHeight));
    if (before !== null || after !== null) rows.unshift({
      key: "heightGap", label: "两次最高点差（第 2 次 − 第 1 次）", unit: metrics[0].unit,
      before, after, delta: before !== null && after !== null ? difference(after, before) : null,
    });
  }
  return rows;
}
