// Continuous polygonal signals. All panel coordinates, meters and messages
// use the same variable u; the shaded region is never inferred from pixels.
export const accumulationKeys = [
  "endX",
  "leftHeight",
  "rightHeight",
  "areaNow",
  "marginal",
  "oriented",
  "magnitude",
];
export const numberLabel = (n) => String(+n.toPrecision(6)).replace("-", "−");
export function heightAt(points, x) {
  const i = points.findIndex(([s]) => s >= x);
  if (i < 0) return points.at(-1)[1];
  if (!i || points[i][0] === x) return points[i][1];
  const [x0, y0] = points[i - 1],
    [x1, y1] = points[i];
  return y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
}
export function crop(points, x0, x1) {
  return [
    [x0, heightAt(points, x0)],
    ...points.filter(([t]) => x0 < t && t < x1),
    [x1, heightAt(points, x1)],
  ];
}
export function accumulationTerms(p, { start }) {
  const endX = start + p.width;
  const segments = crop(p.nodes, start, endX);
  let oriented = 0,
    magnitude = 0;
  const weight = (y) => (p.absolute ? Math.abs(y) : y);
  for (let i = 1; i < segments.length; i++) {
    const [a, y] = segments[i - 1],
      [b, z] = segments[i];
    const area = ((b - a) * (y + z)) / 2;
    // The compiler splits every zero crossing; each trapezoid has one sign.
    oriented += area;
    magnitude += Math.abs(area);
  }
  const leftHeight = segments[0][1],
    rightHeight = segments.at(-1)[1];
  const marginal = weight(rightHeight) - weight(leftHeight);
  return {
    endX,
    leftHeight,
    rightHeight,
    areaNow: p.absolute ? magnitude : oriented,
    marginal,
    oriented,
    magnitude,
  };
}
export function affineLabel([m, b]) {
  const fmt = numberLabel;
  const sign = (z) => (z < 0 ? "−" : "+");
  const term = m === 0 ? "" : m === 1 ? "u" : m === -1 ? "−u" : fmt(m) + "u";
  return !term ? fmt(b) : !b ? term : term + " " + sign(b) + " " + fmt(Math.abs(b));
}
export function accumulationCaption(p, start) {
  const { endX, areaNow, marginal, oriented, magnitude } = accumulationTerms(p, { start }),
    f = numberLabel;
  const atEnd = Math.abs(start - p.high) < p.xtol;
  const text = atEnd
    ? "窗口已到右端。向左拖，比较先前移出和新移入的两条窄带。"
    : Math.abs(marginal) < p.ytol
      ? "右边移入与左边移出的瞬时变化相抵。比较两侧，判断这里是否取得极值。"
      : marginal > 0
        ? "右端贡献较大，向右微移时读数增大。"
        : "左端贡献较大，向右微移时读数减小。";
  if (p.source.signal === "velocity")
    return (
      "在 [" +
      f(start) +
      ", " +
      f(endX) +
      "] 内，位移 " +
      f(oriented) +
      "，路程 " +
      f(magnitude) +
      "。" +
      text
    );
  return (
    "[" +
    f(start) +
    ", " +
    f(endX) +
    "] 内的" +
    (p.absolute ? "几何面积" : "定积分") +
    "是 " +
    f(areaNow) +
    "。" +
    text
  );
}
